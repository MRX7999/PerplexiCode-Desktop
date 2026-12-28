import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

export const bundle = fileURLToPath(new URL('../../packages/sidecar/dist/sidecar.cjs', import.meta.url));
export const hello = { protocolVersion: 1, clientVersion: 'desktop-tests' };

// Do not inherit provider configuration, CLI accounts, project settings or user hooks.
export function testEnv(home) {
  const env = { HOME: home, USERPROFILE: home, PERPLEXICODE_HOME: join(home, '.perplexicode'), PCD_OFFLINE: '1' };
  for (const key of ['PATH', 'SystemRoot', 'ComSpec', 'PATHEXT', 'TEMP', 'TMP', 'TMPDIR', 'LANG']) {
    if (process.env[key]) env[key] = process.env[key];
  }
  return env;
}

/** Caller-owned homes and fake keychains can be reused across a restart. */
export async function startSidecar({ node = process.execPath, sidecar = bundle, home, keychain = new Map(), timeout = 15000, env = {} } = {}) {
  const dir = home ?? (await mkdtemp(join(tmpdir(), 'pcd-test-')));
  const child = spawn(node, [resolve(sidecar)], {
    cwd: dir,
    env: { ...testEnv(dir), ...env },
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'ignore'],
  });
  const frames = [];
  const pending = new Set();
  let seq = 0;
  let failure;
  function fail(error) {
    failure ??= error;
    for (const waiter of pending) waiter.reject(failure);
  }
  const exited = new Promise((done) => {
    child.on('error', fail);
    child.stdin.on('error', fail);
    child.once('close', (code, signal) => {
      fail(new Error(`Sidecar closed (${signal ?? code})`));
      done();
    });
  });
  function send(frame) {
    child.stdin.write(JSON.stringify(frame) + '\n');
  }
  function hostReply({ hostId, host, params }) {
    switch (host) {
      case 'secrets.get':
        return send({ hostId, result: { value: keychain.get(params.key) ?? null } });
      case 'secrets.set':
        keychain.set(params.key, params.value);
        break;
      case 'secrets.delete':
        keychain.delete(params.key);
        break;
      case 'notify':
        return send({ hostId, result: { shown: false } });
      default:
        return send({ hostId, error: { code: 'unsupported', message: 'Unknown test host method' } });
    }
    send({ hostId, result: { ok: true } });
  }
  createInterface({ input: child.stdout, crlfDelay: Infinity }).on('line', (line) => {
    try {
      const frame = JSON.parse(line);
      if (frame.hostId) return hostReply(frame);
      frames.push(frame);
      for (const waiter of pending) waiter.inspect(frame);
    } catch (error) {
      fail(error);
    }
  });
  function waitFor(label, predicate, since, ms) {
    if (failure) return Promise.reject(failure);
    return new Promise((resolveWait, rejectWait) => {
      function clear() {
        pending.delete(waiter);
        clearTimeout(timer);
      }
      const waiter = {
        reject(error) {
          clear();
          rejectWait(error);
        },
        inspect(frame) {
          try {
            if (!predicate(frame)) return false;
            clear();
            resolveWait(frame);
          } catch (error) {
            waiter.reject(error);
          }
          return true;
        },
      };
      const timer = setTimeout(() => waiter.reject(new Error(`Timeout waiting for ${label}`)), ms);
      pending.add(waiter);
      for (let i = since; i < frames.length; i++) if (waiter.inspect(frames[i])) break;
    });
  }
  /** @type {import('../../packages/protocol/src/rpc').RpcClient['call']} */
  async function call(method, params = {}) {
    const id = `qa-${++seq}`;
    const response = waitFor(method, (frame) => frame.id === id, frames.length, timeout);
    if (!failure) send({ id, method, params });
    const frame = await response;
    if (frame.error) throw Object.assign(new Error(`${method}: ${frame.error.message}`), { code: frame.error.code });
    return frame.result;
  }
  /**
   * @template {import('../../packages/protocol/src/rpc').RpcEventName} E
   * @param {E} event
   * @param {(data: import('../../packages/protocol/src/rpc').RpcEvents[E]) => boolean} predicate
   */
  async function waitForEvent(event, predicate = () => true, { since = 0, ms = timeout } = {}) {
    return (await waitFor(event, (frame) => frame.event === event && predicate(frame.data), since, ms)).data;
  }
  let closing;
  async function cleanup() {
    if (child.stdin.writable) child.stdin.end();
    const timer = setTimeout(() => child.kill('SIGKILL'), 3000);
    await exited;
    clearTimeout(timer);
    if (!home) await rm(dir, { recursive: true, force: true, maxRetries: 4 });
  }
  const close = () => (closing ??= cleanup());
  return { call, waitForEvent, frames, home: dir, close, [Symbol.asyncDispose]: close };
}
