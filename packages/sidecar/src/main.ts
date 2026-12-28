import * as fs from 'node:fs';
import * as path from 'node:path';
import { buildAppInfo, resolveDataDir, ServiceContext } from './context';
import { RpcServer } from './rpc/server';
import { serveDevWebSocket, serveStdio } from './rpc/transports';
import { registerAllServices } from './services';

/**
 * PerplexiCode Desktop sidecar.
 *
 *   sidecar                     stdio transport (spawned by the Tauri shell)
 *   sidecar --dev-ws [port]     loopback WebSocket for browser development; prints the URL to stderr
 *   sidecar --methods           list the registered RPC methods and exit
 */
async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const dataDir = resolveDataDir();
  const desktopDir = path.join(dataDir, 'desktop');
  fs.mkdirSync(desktopDir, { recursive: true, mode: 0o700 });

  const log: ServiceContext['log'] = (level, line) => {
    process.stderr.write(`[sidecar:${level}] ${line}\n`);
    if (level !== 'debug') {
      rpc.emit('app.log', { level, line, ts: Date.now() });
    }
  };
  const rpc: RpcServer = new RpcServer((level, line) => log(level, line));
  const ctx: ServiceContext = { rpc, info: buildAppInfo(dataDir), dataDir, desktopDir, log };
  registerAllServices(ctx);

  if (argv.includes('--methods')) {
    process.stdout.write(rpc.methods().join('\n') + '\n');
    return;
  }

  const shutdown = (): void => {
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  rpc.onShell('shell.shutdown', shutdown);

  const wsIndex = argv.indexOf('--dev-ws');
  if (wsIndex >= 0) {
    const requested = Number(argv[wsIndex + 1]);
    const handle = await serveDevWebSocket(rpc, Number.isInteger(requested) && requested >= 0 ? requested : 47821);
    process.stderr.write(`[sidecar] dev WebSocket: ws://127.0.0.1:${handle.port}/?token=${handle.token}\n`);
  } else {
    serveStdio(rpc, shutdown);
  }
  rpc.emit('app.ready', { info: ctx.info });
}

main().catch((error) => {
  process.stderr.write(`[sidecar] fatal: ${error instanceof Error ? error.stack || error.message : String(error)}\n`);
  process.exit(1);
});
