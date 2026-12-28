import * as fs from 'node:fs';
import * as path from 'node:path';
import { buildAppInfo, resolveDataDir, resolveUserHome, type ServiceContext } from './context';
import { RpcServer } from './rpc/server';
import { serveDevWebSocket, serveStdio } from './rpc/transports';
import { registerAllServices } from './services';
import { AccountsBackend } from './services/accounts';
import { ModelsService } from './services/models';
import { SessionManager } from './session/manager';
import { DesktopProvider } from './session/provider';
import { ensureUsableShell } from './shellEnv';
import { ProjectStore } from './stores/projects';
import { createFrameGuard, HostSecretStore, SecretRegistry } from './stores/secrets';
import { SettingsStore } from './stores/settings';

const SHUTDOWN_BUDGET_MS = 5000;

const registry = new SecretRegistry();
// The same redaction covers outgoing frames, stderr, app.log lines and fatal startup errors.
const redactLog = createFrameGuard(registry, () => undefined);

/**
 * PerplexiCode Desktop sidecar.
 *
 *   sidecar                     stdio transport (spawned by the Tauri shell)
 *   sidecar --dev-ws [port]     loopback WebSocket for browser development; prints the URL to stderr
 *   sidecar --methods           list the registered RPC methods and exit
 */
async function main(): Promise<void> {
  ensureUsableShell();
  const argv = process.argv.slice(2);
  const dataDir = resolveDataDir();
  const desktopDir = path.join(dataDir, 'desktop');
  // --methods only lists the contract: it must not create anything in the user's data folder.
  if (!argv.includes('--methods')) fs.mkdirSync(desktopDir, { recursive: true, mode: 0o700 });

  const log: ServiceContext['log'] = (level, line) => {
    const safe = redactLog(line);
    process.stderr.write(`[sidecar:${level}] ${safe}\n`);
    if (level !== 'debug') {
      rpc.emit('app.log', { level, line: safe, ts: Date.now() });
    }
  };
  const rpc: RpcServer = new RpcServer((level, line) => log(level, line));
  rpc.setFrameGuard(createFrameGuard(registry, (count) => process.stderr.write(`[sidecar:warn] redacted ${count} secret value(s) from an outgoing frame\n`)));

  const settings = new SettingsStore(desktopDir);
  settings.onDidChange((next) => rpc.emit('settings.changed', { settings: next }));
  const shutdownHandlers: Array<() => void | Promise<void>> = [];
  // The context facades are built before the services they forward to.
  const late: { accounts?: AccountsBackend; sessions?: SessionManager } = {};
  const needSessions = (): SessionManager => {
    if (!late.sessions) throw new Error('session manager not ready');
    return late.sessions;
  };
  const needAccounts = (): AccountsBackend => {
    if (!late.accounts) throw new Error('accounts not ready');
    return late.accounts;
  };

  const ctx: ServiceContext = {
    rpc,
    info: buildAppInfo(dataDir),
    dataDir,
    desktopDir,
    userHome: resolveUserHome(dataDir),
    log,
    secrets: new HostSecretStore(rpc, desktopDir, registry),
    settings,
    accounts: {
      manager: () => needAccounts().manager(),
      selectAccount: () => needAccounts().selectAccount(),
    },
    sessions: {
      getCoreSession: (id) => needSessions().getCoreSession(id),
      getRootTask: (id) => needSessions().getRootTask(id),
      info: (id) => needSessions().info(id),
      knownRoots: () => needSessions().knownRoots(),
    },
    providers: {},
    onShutdown: (fn) => {
      shutdownHandlers.push(fn);
    },
  };

  const accounts = new AccountsBackend(ctx, registry);
  late.accounts = accounts;
  const models = new ModelsService(ctx, accounts);
  const projects = new ProjectStore(path.join(desktopDir, 'projects.json'), (folder) => Boolean(ctx.providers.isTrusted?.(folder)));
  const sessions = new SessionManager(ctx, projects, models, new DesktopProvider(ctx, accounts));
  late.sessions = sessions;
  registerAllServices(ctx, { settings, accounts, models, projects, sessions });

  if (argv.includes('--methods')) {
    process.stdout.write(rpc.methods().join('\n') + '\n');
    return;
  }

  let shuttingDown = false;
  const shutdown = (): void => {
    if (shuttingDown) return;
    shuttingDown = true;
    const budget = new Promise<void>((resolve) => setTimeout(resolve, SHUTDOWN_BUDGET_MS).unref());
    const work = Promise.allSettled(shutdownHandlers.map(async (fn) => fn()));
    void Promise.race([work, budget]).finally(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  rpc.onShell('shell.shutdown', shutdown);

  const wsIndex = argv.indexOf('--dev-ws');
  if (wsIndex >= 0) {
    const requested = Number(argv[wsIndex + 1]);
    const supplied = Boolean(process.env.PCD_DEV_TOKEN);
    const handle = await serveDevWebSocket(rpc, Number.isInteger(requested) && requested >= 0 ? requested : 47821);
    // Child processes (MCP servers, commands) inherit process.env: the dev token must not travel along.
    delete process.env.PCD_DEV_TOKEN;
    registry.add(handle.token);
    if (supplied) {
      // The caller already knows its own token: never echo it.
      process.stderr.write(`[sidecar] dev WebSocket on ws://127.0.0.1:${handle.port}/ (token from PCD_DEV_TOKEN)\n`);
    } else {
      // Written directly, not through the redactor, so the developer can connect. The URL grants full
      // control of this sidecar: do not share it or paste it into issues.
      process.stderr.write(`[sidecar] dev WebSocket (private, do not share): ws://127.0.0.1:${handle.port}/?token=${handle.token}\n`);
    }
  } else {
    serveStdio(rpc, shutdown);
  }
  rpc.emit('app.ready', { info: ctx.info });
}

main().catch((error) => {
  process.stderr.write(`[sidecar] fatal: ${redactLog(error instanceof Error ? error.stack || error.message : String(error))}\n`);
  process.exit(1);
});
