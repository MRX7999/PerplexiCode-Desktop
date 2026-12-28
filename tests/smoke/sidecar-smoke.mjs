import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { hello, startSidecar, testEnv } from '../support/sidecar-client.mjs';

const [node, sidecar] = process.argv.slice(2);
const client = await startSidecar({ node: node && resolve(node), sidecar });
try {
  const info = await client.call('app.hello', hello);
  assert.equal(info.protocolVersion, hello.protocolVersion);
  assert.equal(info.platform, process.platform);
  assert.equal(info.dataDir, testEnv(client.home).PERPLEXICODE_HOME);
  assert.ok(info.nodeVersion && info.appVersion && info.coreVersion);
  const state = await client.call('app.bootstrap', {});
  assert.deepEqual(state.info, info);
  assert.deepEqual(state.issues, [], 'Expected clean bootstrap with a fresh home');
  assert.ok(state.settings.ui && state.settings.agent);
  for (const name of ['accounts', 'sessions', 'projects', 'models', 'computeModes', 'modes']) {
    assert.ok(Array.isArray(state[name]), `Expected bootstrap.${name} array`);
  }
  console.log(`OK app.hello + app.bootstrap: ${info.platform}/${info.arch}, Node ${info.nodeVersion}, core ${info.coreVersion}`);
} finally {
  await client.close();
}
