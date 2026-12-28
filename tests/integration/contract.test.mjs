import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import ts from 'typescript';
import { startMockOpenAI } from '../support/mock-openai.mjs';
import { bundle, hello, startSidecar, testEnv } from '../support/sidecar-client.mjs';

async function names(file, name) {
  const source = await readFile(new URL(`../../packages/protocol/src/${file}.ts`, import.meta.url), 'utf8');
  const ast = ts.createSourceFile(file + '.ts', source, ts.ScriptTarget.Latest);
  const declaration = ast.statements.find((s) => ts.isInterfaceDeclaration(s) && s.name.text === name);
  assert.ok(declaration?.members.length, `Missing protocol interface ${name}`);
  return declaration.members.map((member) => member.name.text);
}

test('registered RPCs exactly match both public protocol interfaces', async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'pcd-methods-'));
  t.after(() => rm(home, { recursive: true, force: true, maxRetries: 4 }));
  const expected = [...(await names('rpc', 'CoreMethods')), ...(await names('services', 'ServiceMethods'))];
  const actual = execFileSync(process.execPath, [bundle, '--methods'], {
    encoding: 'utf8',
    env: testEnv(home),
    cwd: home,
    timeout: 15000,
  })
    .trim()
    .split(/\r?\n/);
  assert.deepEqual(actual.sort(), expected.sort());
  t.diagnostic(`${actual.length} public methods`);
});

test('ready matches handshake; version mismatch and unknown method are unsupported', async (t) => {
  const c = await startSidecar();
  t.after(c.close);
  const info = await c.call('app.hello', hello);
  assert.deepEqual((await c.waitForEvent('app.ready')).info, info);
  assert.equal(info.protocolVersion, hello.protocolVersion);
  await assert.rejects(c.call('app.hello', { ...hello, protocolVersion: -1 }), { code: 'unsupported' });
  await assert.rejects(c.call('qa.unknown'), { code: 'unsupported' });
  assert.deepEqual(await c.call('app.hello', hello), info);
});

test('provider connectivity check reads model list from configured loopback endpoint', async (t) => {
  const mock = await startMockOpenAI();
  t.after(mock.close);
  const c = await startSidecar();
  t.after(c.close);
  const settings = await c.call('settings.update', { patch: { provider: 'openai', openai: { baseUrl: mock.url, model: 'fixture' } } });
  assert.equal(settings.openai.baseUrl, mock.url);
  const result = await c.call('settings.testOpenAI');
  assert.equal(result.ok, true, result.detail);
  assert.deepEqual(result.models, ['fixture']);
  assert.equal(mock.requests.length, 0);
});

test('settings deep patch preserves adjacent values, emits and persists across restart', async (t) => {
  const home = await mkdtemp(join(tmpdir(), 'pcd-patch-'));
  const c = await startSidecar({ home });
  const clients = [c];
  t.after(async () => {
    await Promise.all(clients.map((client) => client.close()));
    await rm(home, { recursive: true, force: true, maxRetries: 4 });
  });
  const before = await c.call('settings.get');
  const ui = { theme: before.ui.theme === 'dark' ? 'light' : 'dark', language: before.ui.language === 'en' ? 'ru' : 'en' };
  const autoApprove = { write: !before.agent.autoApprove.write };
  const after = await c.call('settings.update', { patch: { ui, agent: { autoApprove } } });
  assert.deepEqual(after.ui, { ...before.ui, ...ui });
  assert.deepEqual(after.agent.autoApprove, { ...before.agent.autoApprove, ...autoApprove });
  assert.deepEqual((await c.waitForEvent('settings.changed', (e) => e.settings.ui.theme === ui.theme)).settings, after);
  await c.close();
  const next = await startSidecar({ home });
  clients.push(next);
  assert.deepEqual(await next.call('settings.get'), after);
  assert.deepEqual((await next.call('app.bootstrap')).settings, after);
});
