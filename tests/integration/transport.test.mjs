import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import WebSocket from 'ws';
import { startDevServer } from '../support/dev-server.mjs';
import { hello, startSidecar } from '../support/sidecar-client.mjs';

const localOrigin = 'http://127.0.0.1:1440';

async function refusal(url, origin) {
  const socket = new WebSocket(url, { origin, handshakeTimeout: 3000 });
  try {
    return await new Promise((resolve, reject) => {
      socket.once('open', () => reject(new Error('Expected refusal')));
      socket.once('error', reject);
      socket.once('unexpected-response', (_request, response) => {
        response.resume();
        resolve(response.statusCode);
      });
    });
  } finally {
    socket.terminate();
  }
}

async function connect(url) {
  const socket = new WebSocket(url, { origin: localOrigin, handshakeTimeout: 3000 });
  await once(socket, 'open');
  return socket;
}

async function handshake(url) {
  const socket = await connect(url);
  try {
    const reply = once(socket, 'message', { signal: AbortSignal.timeout(5000) });
    socket.send('not JSON');
    socket.send('null');
    socket.send(JSON.stringify({ id: 'qa', method: 'app.hello', params: hello }));
    const [data] = await reply;
    assert.equal(JSON.parse(data).result.protocolVersion, hello.protocolVersion);
  } finally {
    socket.terminate();
  }
}

test('dev server: requires matching token and local origin; skips malformed messages', async (t) => {
  const server = await startDevServer({ port: 0, token: randomUUID() });
  t.after(server.close);
  const invalid = new URL(server.url);
  invalid.searchParams.set('token', 'incorrect-fixture-token');
  assert.equal(await refusal(invalid, localOrigin), 401);
  assert.equal(await refusal(server.url, 'https://test.invalid'), 401);
  await handshake(server.url);
});

test('dev server: enforces the 32 MiB message cap and accepts a subsequent client', async (t) => {
  const server = await startDevServer({ port: 0, token: randomUUID() });
  t.after(server.close);
  const socket = await connect(server.url);
  try {
    const closed = once(socket, 'close', { signal: AbortSignal.timeout(10000) });
    socket.send(Buffer.alloc(32 * 1024 * 1024 + 1), { compress: false });
    const [code] = await closed;
    assert.equal(code, 1009);
  } finally {
    socket.terminate();
  }
  await handshake(server.url);
});

test('offline keychain: public events and responses expose no synthetic values', async (t) => {
  const keychain = new Map();
  const c = await startSidecar({ keychain });
  t.after(c.close);
  const token = 'fixture-' + randomUUID();
  const apiKey = 'fixture-' + randomUUID();
  const account = await c.call('accounts.addCookie', { cookie: '__Secure-next-auth.session-token=' + token, alias: 'Fixture' });
  const provider = await c.call('settings.setOpenAIKey', { apiKey });
  assert.equal(provider.hasApiKey, true);
  assert.ok(account.id);
  assert.ok(keychain.size > 0, 'Expected calls to the fake host keychain');
  assert.ok((await c.call('accounts.list')).some((entry) => entry.id === account.id));
  await c.call('settings.get');
  await c.call('app.bootstrap');
  await c.call('accounts.remove', { id: account.id });
  assert.equal((await c.call('settings.setOpenAIKey', { apiKey: '' })).hasApiKey, false);
  assert.ok(c.frames.some((f) => f.event === 'accounts.changed'));
  assert.ok(c.frames.some((f) => f.event === 'settings.changed'));
  for (const frame of c.frames) {
    const text = JSON.stringify(frame);
    assert.ok(!text.includes(token) && !text.includes(apiKey), `Unexpected value in ${frame.event ?? frame.id}`);
  }
});
