import * as path from 'node:path';
import type { AccountSummary } from '@pcd/protocol';
import { CapabilityFetcher, formatQuotaSummary, getQuotaItem } from '@core/api/capabilityFetcher';
import { setRuntimeModelCatalog } from '@core/api/modelCatalog';
import { ModelFetcher } from '@core/api/modelFetcher';
import { RotationEngine } from '@core/api/rotationEngine';
import type { AccountMeta, AccountSession, QuotaBucket } from '@core/api/types';
import { PerplexityTransport } from '@core/agent/transport';
import { cliStores, FileMemento, parseCookieInput } from '@core/core/nodeStores';
import { AccountManager } from '@core/storage/accountManager';
import type { AccountsAccess, SecretStore, ServiceContext } from '../context';
import { RpcFailure } from '../rpc/server';
import type { SecretRegistry } from '../stores/secrets';

/** true when the sidecar must not talk to perplexity.ai at all (tests, air-gapped use). */
export function isOffline(): boolean {
  return process.env.PCD_OFFLINE === '1';
}

const ACCOUNTS_META_KEY = 'perplexicode.accounts';
const SECRET_PREFIXES = ['perplexicode.session.', 'perplexicode.csrf.', 'perplexicode.cookies.'] as const;

const QUOTA_LINES: Array<{ bucket: QuotaBucket; label: string }> = [
  { bucket: 'pro_search', label: 'Pro searches' },
  { bucket: 'research', label: 'Research' },
  { bucket: 'agentic_research', label: 'Agentic research' },
  { bucket: 'labs', label: 'Labs' },
  { bucket: 'computer', label: 'Computer' },
];

/** vscode.SecretStorage shape AccountManager uses, backed by the desktop SecretStore. */
function secretStorageAdapter(store: SecretStore) {
  return {
    get: (key: string) => store.get(key),
    store: (key: string, value: string) => store.set(key, value),
    delete: (key: string) => store.delete(key),
  };
}

export function toAccountSummary(account: AccountSession): AccountSummary {
  const quotaLines: string[] = [];
  if (account.quotas || account.capabilities) {
    for (const { bucket, label } of QUOTA_LINES) {
      const item = getQuotaItem(account, bucket);
      if (item) quotaLines.push(`${label}: ${formatQuotaSummary(item)}`);
    }
  }
  return {
    id: account.id,
    alias: account.alias,
    status: account.status,
    enabled: account.status !== 'disabled',
    plan: account.capabilities?.plan,
    email: account.capabilities?.email,
    displayName: account.capabilities?.displayName,
    color: account.color,
    addedAt: account.addedAt,
    lastUsedAt: account.lastUsedAt,
    queriesToday: account.queriestoday,
    cooldownUntil: account.cooldownUntil,
    errorCount: account.errorCount,
    quotaLines,
  };
}

/**
 * The Perplexity backend of the desktop app: the core's AccountManager (metadata in
 * <desktopDir>/accounts.json, tokens in the SecretStore), RotationEngine, CapabilityFetcher and one
 * shared PerplexityTransport for every session.
 */
export class AccountsBackend implements AccountsAccess {
  private ready?: Promise<AccountManager>;
  readonly capabilityFetcher = new CapabilityFetcher();
  readonly modelFetcher = new ModelFetcher();
  private rotation: RotationEngine;
  private transportInstance?: PerplexityTransport;
  private rotationKey = '';

  constructor(
    private readonly ctx: ServiceContext,
    private readonly registry: SecretRegistry,
  ) {
    this.rotation = this.buildRotation();
    setRuntimeModelCatalog(this.modelFetcher.getFallbackModels());
    ctx.settings.onDidChange(() => {
      if (this.currentRotationKey() !== this.rotationKey) {
        this.rotation = this.buildRotation();
        this.transportInstance = undefined;
      }
    });
  }

  private currentRotationKey(): string {
    const rotation = this.ctx.settings.get().rotation;
    return `${rotation.enabled}:${rotation.maxRequestsPerMinute ?? ''}`;
  }

  private buildRotation(): RotationEngine {
    const rotation = this.ctx.settings.get().rotation;
    this.rotationKey = this.currentRotationKey();
    return new RotationEngine({ strategy: rotation.enabled ? 'round-robin' : 'failover-only', maxRequestsPerMinute: rotation.maxRequestsPerMinute });
  }

  manager(): Promise<AccountManager> {
    if (!this.ready) {
      this.ready = (async () => {
        const state = new FileMemento(path.join(this.ctx.desktopDir, 'accounts.json'));
        const manager = new AccountManager(state as never, secretStorageAdapter(this.ctx.secrets) as never);
        await manager.initialize();
        this.remember(manager.getAccounts());
        return manager;
      })();
      this.ready.catch(() => {
        this.ready = undefined;
      });
    }
    return this.ready;
  }

  async transport(): Promise<PerplexityTransport> {
    const manager = await this.manager();
    if (!this.transportInstance) {
      this.transportInstance = new PerplexityTransport(manager, this.rotation, this.capabilityFetcher);
    }
    return this.transportInstance;
  }

  async selectAccount(): Promise<AccountSession | undefined> {
    const manager = await this.manager();
    return this.rotation.selectAccount(manager.getAccounts()) || undefined;
  }

  async summaries(): Promise<AccountSummary[]> {
    return (await this.manager()).getAccounts().map(toAccountSummary);
  }

  private remember(accounts: AccountSession[]): void {
    for (const account of accounts) {
      this.registry.add(account.sessionToken);
      this.registry.add(account.csrfToken);
      this.registry.add(account.fullCookies);
    }
  }

  /**
   * The core manager adds an account to memory before its secrets and metadata are written.
   * If a write fails (for example keychain_unavailable), drop the half-added account so it does not
   * appear in accounts.list or block a retry as a duplicate.
   */
  private mutations: Promise<unknown> = Promise.resolve();

  /** Adds and imports run one at a time so a rollback never removes a concurrent, independent addition. */
  private withRollback<T>(manager: AccountManager, operation: () => Promise<T>): Promise<T> {
    const run = this.mutations.then(() => this.rollbackOnFailure(manager, operation));
    this.mutations = run.catch(() => undefined);
    return run;
  }

  private async rollbackOnFailure<T>(manager: AccountManager, operation: () => Promise<T>): Promise<T> {
    const before = new Set(manager.getAccounts().map((account) => account.id));
    try {
      return await operation();
    } catch (error) {
      for (const account of manager.getAccounts().filter((entry) => !before.has(entry.id))) {
        try {
          await manager.removeAccount(account.id);
        } catch (cleanup) {
          this.ctx.log('warn', `Cleanup of a partially added account failed: ${(cleanup as Error).message}`);
        }
      }
      throw error;
    }
  }

  async emitChanged(): Promise<AccountSummary[]> {
    const accounts = await this.summaries();
    this.ctx.rpc.emit('accounts.changed', { accounts });
    return accounts;
  }

  async addCookie(cookie: string, alias?: string): Promise<AccountSummary> {
    const parsed = parseCookieInput(cookie);
    if (!parsed) {
      throw new RpcFailure('bad_request', 'No __Secure-next-auth.session-token found in the input.');
    }
    this.registry.add(parsed.sessionToken);
    this.registry.add(parsed.fullCookies);
    const manager = await this.manager();
    // '' lets the core fetch the CSRF token now; offline it stays 'auto' (fetched on first request).
    const csrf = parsed.csrfToken === 'auto' ? (isOffline() ? 'auto' : '') : parsed.csrfToken;
    const added = await this.withRollback(manager, () => {
      // Checked inside the serialized step so two identical adds cannot both pass.
      const existing = manager.getAccounts().find((account) => account.sessionToken === parsed.sessionToken);
      if (existing) {
        throw new RpcFailure('bad_request', `This session is already connected as "${existing.alias}".`);
      }
      return manager.addAccount(alias?.trim() || '', parsed.sessionToken, csrf, { fullCookies: parsed.fullCookies });
    });
    if (!added.success || !added.account) {
      throw new RpcFailure('bad_request', added.error || 'Could not add the account.');
    }
    this.remember([added.account]);
    if (!isOffline()) {
      try {
        await this.capabilityFetcher.refreshAccount(added.account, true);
        await manager.saveMetas();
      } catch (error) {
        this.ctx.log('warn', `Plan refresh for the new account skipped: ${(error as Error).message}`);
      }
    }
    await this.emitChanged();
    return toAccountSummary(added.account);
  }

  /** Imports the accounts of the pcode CLI / the extension's "Share Accounts with CLI" (<dataDir>/state.json + credentials.json). */
  async importCli(): Promise<{ imported: number; accounts: AccountSummary[] }> {
    const cli = cliStores(this.ctx.dataDir);
    const metas = cli.state.get<AccountMeta[]>(ACCOUNTS_META_KEY, []);
    const manager = await this.manager();
    let imported = 0;
    for (const meta of Array.isArray(metas) ? metas : []) {
      const sessionToken = await cli.secrets.get(SECRET_PREFIXES[0] + meta.id);
      const csrfToken = await cli.secrets.get(SECRET_PREFIXES[1] + meta.id);
      const fullCookies = await cli.secrets.get(SECRET_PREFIXES[2] + meta.id);
      if (!sessionToken) continue;
      this.registry.add(sessionToken);
      this.registry.add(csrfToken);
      this.registry.add(fullCookies);
      const result = await this.withRollback(manager, () => manager.importAccount(meta, sessionToken, csrfToken || 'auto', fullCookies));
      if (result === 'imported') {
        imported += 1;
      }
    }
    const accounts = await this.emitChanged();
    return { imported, accounts };
  }

  async remove(id: string): Promise<AccountSummary[]> {
    const manager = await this.manager();
    const account = manager.getAccounts().find((entry) => entry.id === id);
    if (!account) throw new RpcFailure('not_found', `Account ${id} not found.`);
    await manager.removeAccount(id);
    return this.emitChanged();
  }

  async update(params: { id: string; alias?: string; enabled?: boolean; color?: string }): Promise<AccountSummary> {
    const manager = await this.manager();
    const account = manager.getAccounts().find((entry) => entry.id === params.id);
    if (!account) throw new RpcFailure('not_found', `Account ${params.id} not found.`);
    if (typeof params.alias === 'string' && params.alias.trim()) account.alias = params.alias.trim().slice(0, 80);
    if (typeof params.color === 'string') account.color = params.color || undefined;
    if (typeof params.enabled === 'boolean' && params.enabled !== (account.status !== 'disabled')) {
      await manager.toggleAccount(account.id);
    } else {
      await manager.saveMetas();
    }
    await this.emitChanged();
    return toAccountSummary(account);
  }

  /** Re-reads plan, quotas and the model catalog. Offline it only returns the stored state. */
  async refresh(): Promise<AccountSummary[]> {
    const manager = await this.manager();
    if (!isOffline() && manager.getAccounts().length > 0) {
      await this.capabilityFetcher.refreshAccounts(manager.getAccounts(), true);
      await manager.saveMetas();
      const account = this.rotation.selectAccount(manager.getAccounts());
      if (account) {
        setRuntimeModelCatalog(await this.modelFetcher.getModels(account));
      }
    }
    return this.emitChanged();
  }
}

export function registerAccounts(ctx: ServiceContext, backend: AccountsBackend): void {
  ctx.rpc.register('accounts.list', () => backend.summaries());
  ctx.rpc.register('accounts.addCookie', (params) => {
    if (typeof params.cookie !== 'string') throw new RpcFailure('bad_request', 'cookie must be a string');
    return backend.addCookie(params.cookie, params.alias);
  });
  ctx.rpc.register('accounts.importCli', () => backend.importCli());
  ctx.rpc.register('accounts.remove', (params) => backend.remove(params.id));
  ctx.rpc.register('accounts.update', (params) => backend.update(params));
  ctx.rpc.register('accounts.refresh', () => backend.refresh());
  // Cookies captured by the isolated sign-in window: straight into accounts, never to the UI.
  ctx.rpc.onShell('shell.loginCookies', async (data) => {
    try {
      const account = await backend.addCookie(data.cookie, data.alias);
      ctx.log('info', `Signed in: account "${account.alias}" added.`);
      ctx.rpc.emit('accounts.loginResult', { ok: true, account });
    } catch (error) {
      const code = error instanceof RpcFailure ? error.code : 'internal';
      const message = (error as Error).message;
      ctx.log('warn', `Sign-in cookies were not accepted: ${message}`);
      ctx.rpc.emit('accounts.loginResult', { ok: false, code, message });
    }
  });
}
