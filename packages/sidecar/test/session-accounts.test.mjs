import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { createInterface } from 'node:readline';
import { bundle, hello, testEnv } from '../../../tests/support/sidecar-client.mjs';

const fakeToken = 'fake-session-token-for-rollback-test-0042';

/** A shell whose keychain can be switched off, to exercise the keychain_unavailable path. */
function startWithKeychain(home) {
  const child = spawn(process.execPath, [bundle], { cwd: home, env: testEnv(home), stdio: ['pipe', 'pipe', 'ignore'] });
  const keychain = new Map();
  const state = { available: true, frames: [] };
  const waiting = new Map();
  let seq = 0;
  const send = (frame) => child.stdin.write(JSON.stringify(frame) + '\n');
  createInterface({ input: child.stdout }).on('line', (line) => {
    const frame = JSON.parse(line);
    state.frames.push(frame);
    if (frame.hostId) {
      const { hostId, host, params } = frame;
      if (host.startsWith('secrets.') && !state.available) {
        return send({ hostId, error: { code: 'keychain_unavailable', message: 'The test keychain is locked.' } });
      }
      if (host === 'secrets.get') return send({ hostId, result: { value: keychain.get(params.key) ?? null } });
      if (host === 'secrets.set') keychain.set(params.key, params.value);
      else if (host === 'secrets.delete') keychain.delete(params.key);
      else return send({ hostId, error: { code: 'unsupported', message: 'Unknown test host method' } });
      return send({ hostId, result: { ok: true } });
    }
    const resolve = frame.id && waiting.get(frame.id);
    if (resolve) {
      waiting.delete(frame.id);
      resolve(frame);
    }
  });
  async function call(method, params = {}) {
    const id = `rb-${++seq}`;
    const response = new Promise((resolve) => waiting.set(id, resolve));
    send({ id, method, params });
    const frame = await response;
    if (frame.error) throw Object.assign(new Error(frame.error.message), { code: frame.error.code });
    return frame.result;
  }
  async function close() {
    child.stdin.end();
    await new Promise((resolve) => child.once('close', resolve));
  }
  return { call, close, state, keychain };
}

test('session accounts: a keychain failure leaves no phantom account, and a retry succeeds', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'pcd-accounts-'));
  const sidecar = startWithKeychain(home);
  try {
    await sidecar.call('app.hello', hello);
    const cookie = `__Secure-next-auth.session-token=${fakeToken}`;
    sidecar.state.available = false;
    await assert.rejects(sidecar.call('accounts.addCookie', { cookie }), (error) => error.code === 'keychain_unavailable');
    assert.deepEqual(await sidecar.call('accounts.list'), [], 'the failed add is rolled back');

    sidecar.state.available = true;
    const added = await sidecar.call('accounts.addCookie', { cookie, alias: 'Retry' });
    assert.equal(added.alias, 'Retry');
    const accounts = await sidecar.call('accounts.list');
    assert.equal(accounts.length, 1);

    // Overlapping adds are serialized: a failing add never rolls back a concurrent one,
    // and the same cookie sent twice at once is added only once.
    const other = `__Secure-next-auth.session-token=${fakeToken}-second`;
    const results = await Promise.allSettled([
      sidecar.call('accounts.addCookie', { cookie: other }),
      sidecar.call('accounts.addCookie', { cookie: other }),
      sidecar.call('accounts.addCookie', { cookie }),
    ]);
    assert.deepEqual(
      results.map((result) => result.status),
      ['fulfilled', 'rejected', 'rejected'],
    );
    assert.equal((await sidecar.call('accounts.list')).length, 2);
    assert.ok([...sidecar.keychain.values()].includes(fakeToken), 'the retry stored the token in the keychain');
    assert.ok(!JSON.stringify(sidecar.state.frames.filter((frame) => !frame.hostId)).includes(fakeToken), 'the token never appears in an RPC frame');
  } finally {
    await sidecar.close();
    fs.rmSync(home, { recursive: true, force: true });
  }
});
