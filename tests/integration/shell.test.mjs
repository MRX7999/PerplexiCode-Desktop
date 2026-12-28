import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { test } from 'node:test';

const shell = new URL('../../src-tauri/', import.meta.url);
const parse = async (file) => JSON.parse(await readFile(new URL(file, shell), 'utf8'));

test('production shell CSP keeps script execution local and connections on IPC', async () => {
  const config = await parse('tauri.conf.json');
  const csp = config.app.security.csp;
  const rules = new Map(
    csp.split(';').map((rule) => {
      const [name, ...values] = rule.trim().split(/\s+/);
      return [name, values];
    }),
  );
  assert.deepEqual(rules.get('default-src'), ["'none'"]);
  assert.deepEqual(rules.get('script-src'), ["'self'"]);
  assert.deepEqual(rules.get('base-uri'), ["'none'"]);
  assert.deepEqual(rules.get('form-action'), ["'none'"]);
  assert.deepEqual(rules.get('connect-src')?.sort(), ['http://ipc.localhost', 'ipc:']);
  assert.equal(config.app.withGlobalTauri, false);
});

test('Tauri capabilities are local to workspace windows and exclude sign-in', async () => {
  const files = await readdir(new URL('capabilities/', shell));
  const windows = new Set();
  for (const file of files) {
    if (!/\.(json5?|toml)$/.test(file)) continue;
    const entry = await parse('capabilities/' + file);
    assert.equal(entry.remote, undefined);
    assert.ok(entry.windows.length);
    assert.equal(entry.webviews, undefined);
    for (const label of entry.windows) windows.add(label);
    for (const permission of entry.permissions) {
      const name = typeof permission === 'string' ? permission : permission.identifier;
      assert.doesNotMatch(name, /^(shell|fs|http|secrets):/);
      if (name === 'preferences') assert.deepEqual(entry.windows, ['main']);
    }
  }
  assert.deepEqual([...windows].sort(), ['main', 'quick-entry']);
});
