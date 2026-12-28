import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { PROTOCOL_VERSION, type RpcError } from '@pcd/protocol';
import { NodeAgentHost } from '@core/core/nodeHost';
import type { ServiceContext } from '../context';
import { RpcFailure } from '../rpc/server';
import type { ProjectStore } from '../stores/projects';
import { probeKeychain } from '../stores/secrets';
import type { SessionManager } from '../session/manager';
import type { AccountsBackend } from './accounts';
import type { ModelsService } from './models';

const MIN_NODE_MAJOR = 20;

interface Check {
  id: string;
  label: string;
  ok: boolean;
  detail: string;
}

function toolVersion(command: string, args: string[]): Promise<string | undefined> {
  return new Promise((resolve) => {
    execFile(command, args, { timeout: 5000, windowsHide: true }, (error, stdout) => {
      resolve(error ? undefined : String(stdout).split('\n')[0].trim());
    });
  });
}

/** Finds core/UPSTREAM.json above the bundle (development checkout); packaged apps ship no core sources. */
function findCoreManifest(start: string): string | undefined {
  let dir = start;
  for (let depth = 0; depth < 6; depth += 1) {
    const candidate = path.join(dir, 'core', 'UPSTREAM.json');
    if (fs.existsSync(candidate)) return candidate;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return undefined;
}

/** Same check as `node scripts/sync-core.mjs --verify`: every pinned file hashes to its SHA-256. */
function coreIntegrity(ctx: ServiceContext): Check {
  const label = 'Vendored core';
  const manifestPath = findCoreManifest(__dirname);
  if (!manifestPath) {
    return { id: 'core', label, ok: true, detail: `PerplexiCode Kilo ${ctx.info.coreVersion} (${ctx.info.coreCommit.slice(0, 7)}), bundled.` };
  }
  try {
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as { commit: string; version: string; files: Record<string, string> };
    const upstream = path.join(path.dirname(manifestPath), 'upstream');
    const problems: string[] = [];
    for (const [file, hash] of Object.entries(manifest.files)) {
      const abs = path.join(upstream, ...file.split('/'));
      if (!fs.existsSync(abs)) problems.push(`missing ${file}`);
      else if (createHash('sha256').update(fs.readFileSync(abs)).digest('hex') !== hash) problems.push(`modified ${file}`);
    }
    return problems.length
      ? {
          id: 'core',
          label,
          ok: false,
          detail: `core/upstream differs from ${manifest.commit.slice(0, 7)}: ${problems.slice(0, 5).join(', ')}${problems.length > 5 ? ` (+${problems.length - 5})` : ''}`,
        }
      : { id: 'core', label, ok: true, detail: `${Object.keys(manifest.files).length} files match v${manifest.version} (${manifest.commit.slice(0, 7)}).` };
  } catch (error) {
    return { id: 'core', label, ok: false, detail: `Could not read core/UPSTREAM.json: ${(error as Error).message}` };
  }
}

/** Sessions, settings and accounts live in the data folder: it must be writable. */
function dataFolderCheck(desktopDir: string): Check {
  try {
    fs.accessSync(desktopDir, fs.constants.R_OK | fs.constants.W_OK);
    return { id: 'data', label: 'Data folder', ok: true, detail: desktopDir };
  } catch (error) {
    return { id: 'data', label: 'Data folder', ok: false, detail: `${desktopDir} is not writable (${(error as NodeJS.ErrnoException).code || 'error'}).` };
  }
}

export function registerApp(
  ctx: ServiceContext,
  deps: { accounts: AccountsBackend; models: ModelsService; projects: ProjectStore; sessions: SessionManager },
): void {
  ctx.rpc.register('app.hello', (params) => {
    if (params.protocolVersion !== PROTOCOL_VERSION) {
      throw new RpcFailure('unsupported', `UI speaks protocol ${params.protocolVersion}, sidecar speaks ${PROTOCOL_VERSION}`);
    }
    return ctx.info;
  });

  ctx.rpc.register('app.bootstrap', async () => {
    const issues: RpcError[] = [];
    const accounts = await deps.accounts.summaries().catch((error: Error) => {
      issues.push({ code: error instanceof RpcFailure ? error.code : 'internal', message: error.message });
      return [];
    });
    const catalog = await deps.models.catalog().catch((error: Error) => {
      issues.push({ code: error instanceof RpcFailure ? error.code : 'internal', message: error.message });
      return { models: [], computeModes: [], modes: [] };
    });
    return {
      info: ctx.info,
      settings: ctx.settings.get(),
      accounts,
      sessions: deps.sessions.list(),
      projects: deps.projects.list(),
      models: catalog.models,
      computeModes: catalog.computeModes,
      modes: catalog.modes,
      issues,
    };
  });

  ctx.rpc.register('app.doctor', async () => {
    const checks: Check[] = [];
    const major = Number(process.versions.node.split('.')[0]);
    checks.push({
      id: 'node',
      label: 'Node.js',
      ok: major >= MIN_NODE_MAJOR,
      detail: `v${process.versions.node}${major >= MIN_NODE_MAJOR ? '' : ` (needs ${MIN_NODE_MAJOR}+)`}`,
    });
    const git = await toolVersion('git', ['--version']);
    checks.push({
      id: 'git',
      label: 'Git',
      ok: Boolean(git),
      detail: git || 'git not found on PATH: worktrees, diffs and checkpoints in repositories need it.',
    });
    const rgPath = new NodeAgentHost(ctx.desktopDir).ripgrepPath();
    const rg = rgPath ? await toolVersion(rgPath, ['--version']) : undefined;
    checks.push({
      id: 'ripgrep',
      label: 'ripgrep',
      ok: Boolean(rg),
      detail: rg ? `${rg} (${rgPath})` : 'rg not found: search falls back to a slower built-in scan.',
    });
    checks.push(dataFolderCheck(ctx.desktopDir));
    const keychain = await probeKeychain(ctx.secrets);
    checks.push({ id: 'keychain', label: 'Secret storage', ok: keychain.ok, detail: keychain.detail });
    const settings = ctx.settings.get();
    if (settings.provider === 'openai') {
      checks.push({ id: 'accounts', label: 'Provider', ok: true, detail: `OpenAI-compatible endpoint ${settings.openai.baseUrl} (${settings.openai.model}).` });
    } else {
      try {
        const accounts = await deps.accounts.summaries();
        const usable = accounts.filter((account) => account.enabled && account.status !== 'expired');
        checks.push({
          id: 'accounts',
          label: 'Perplexity accounts',
          ok: usable.length > 0,
          detail: accounts.length === 0 ? 'No account connected.' : `${usable.length} of ${accounts.length} usable.`,
        });
      } catch (error) {
        checks.push({ id: 'accounts', label: 'Perplexity accounts', ok: false, detail: (error as Error).message });
      }
    }
    checks.push(coreIntegrity(ctx));
    return { checks };
  });
}
