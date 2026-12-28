import * as path from 'node:path';
import { RemoteCoreClient } from '@core/core/remoteCore';
import type { RemoteCoreStatus } from '@pcd/protocol';
import type { ServiceContext } from '../context';
import { RpcFailure } from '../rpc/server';
import { object, parseUrl } from './lib-files';

function validEndpoint(endpoint: string): boolean {
  if (/[\r\n\0?#]/.test(endpoint)) return false;
  if (path.isAbsolute(endpoint.replace(/^unix:\/\//, ''))) return true;
  if (!endpoint.startsWith('wss://')) return false;
  const url = parseUrl(endpoint);
  return !!url && !url.username && !url.password && !!url.hostname;
}

export function registerRemote(ctx: ServiceContext): void {
  let client: RemoteCoreClient | undefined;
  let status: RemoteCoreStatus = { connected: false };
  let generation = 0;
  let watch: NodeJS.Timeout | undefined;
  // A peer exists before the bearer handshake returns. Expose only authenticated connections.
  // Each host remains bound to its original client: reconnecting cannot redirect a running task.
  const active = () => (status.connected && client?.connected ? client : undefined);
  ctx.providers.remote = {
    connected: () => !!active(),
    cwd: () => active()?.cwd,
    createAgentHost: () => active()?.createAgentHost(),
  };
  function update(next: RemoteCoreStatus) {
    status = next;
    ctx.rpc.emit('remote.changed', { status });
    return status;
  }
  function close(error?: string) {
    ++generation;
    clearInterval(watch);
    client?.close();
    client = undefined;
    return update({ connected: false, error });
  }
  ctx.onShutdown(() => {
    close();
  });
  ctx.rpc.register('remote.status', () => status);
  ctx.rpc.register('remote.disconnect', () => close());
  ctx.rpc.register('remote.connect', async (params) => {
    const endpoint = params.endpoint.trim();
    if (!validEndpoint(endpoint) || 'token' in params) {
      throw new RpcFailure('bad_request', 'Use an absolute socket path or wss:// endpoint and store the token separately.');
    }
    const id = generation;
    let stored: unknown;
    if (!ctx.rpc.hasShell()) throw new RpcFailure('keychain_unavailable', 'Remote access requires the desktop keychain.');
    try {
      const key = 'remote.core.token';
      // The native set_remote_token command always writes to the keychain, even in development.
      const value = ctx.secrets.backend() === 'keychain' ? await ctx.secrets.get(key) : (await ctx.rpc.host('secrets.get', { key })).value;
      stored = JSON.parse(value || 'null');
    } catch (error) {
      if (error instanceof RpcFailure && error.code === 'keychain_unavailable') throw error;
      throw new RpcFailure('denied', 'Could not read the remote credential.');
    }
    if (!object(stored) || stored.endpoint !== endpoint || typeof stored.token !== 'string' || !stored.token) {
      throw new RpcFailure('denied', 'Save a bearer token for this endpoint first.');
    }
    if (generation !== id) return status;
    const attempt = ++generation;
    clearInterval(watch);
    client?.close();
    if (status.connected) update({ connected: false });
    const token = stored.token;
    const connection = new RemoteCoreClient({ endpoint, token });
    client = connection;
    const pending = connection.connect();
    let timer: NodeJS.Timeout | undefined;
    try {
      const info = await Promise.race([
        pending,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('Timeout')), 15000);
        }),
      ]);
      if (generation !== attempt) {
        connection.close();
        return status;
      }
      if (
        !connection.connected ||
        typeof info.cwd !== 'string' ||
        !info.cwd ||
        info.cwd.includes('\0') ||
        !(path.posix.isAbsolute(info.cwd) || path.win32.isAbsolute(info.cwd)) ||
        info.cwd.includes(token)
      ) {
        return close('Missing or invalid remote workspace.');
      }
      watch = setInterval(() => {
        if (!connection.connected) close('Remote connection closed.');
      }, 1000);
      watch.unref();
      const clean = (s: string) => (typeof s === 'string' ? s.replaceAll(token, '[redacted]') : '');
      return update({ connected: true, endpoint, remoteCwd: clean(info.cwd), version: clean(info.version) });
    } catch {
      void pending.finally(() => connection.close()).catch(() => {});
      return generation === attempt ? close('Could not connect to the remote core.') : status;
    } finally {
      clearTimeout(timer);
    }
  });
}
