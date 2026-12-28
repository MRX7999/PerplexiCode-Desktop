import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { startMockOpenAI } from '../../../tests/support/mock-openai.mjs';
import { hello, startSidecar } from '../../../tests/support/sidecar-client.mjs';

const apiKey = 'sk-session-test-key-5f1c9a7e33';

async function configureOpenAI(sidecar, url, { autoTitle = false } = {}) {
  await sidecar.call('app.hello', hello);
  await sidecar.call('settings.update', { patch: { provider: 'openai', openai: { baseUrl: url, model: 'fixture' }, ui: { autoTitle } } });
  const openai = await sidecar.call('settings.setOpenAIKey', { apiKey });
  assert.equal(openai.hasApiKey, true);
}

function assertNoSecretOnWire(sidecar) {
  const wire = JSON.stringify(sidecar.frames);
  assert.ok(!wire.includes(apiKey), 'the API key never appears in a frame');
}

test('session: create, approve a write, complete, reopen from disk, rewind', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'pcd-session-'));
  const project = path.join(home, 'project');
  fs.mkdirSync(project);
  fs.writeFileSync(path.join(project, 'example.txt'), 'before');
  const keychain = new Map();
  const mock = await startMockOpenAI({ scenario: 'write_to_file' });
  try {
    let sessionId;
    {
      const sidecar = await startSidecar({ home, keychain, timeout: 30000 });
      try {
        await configureOpenAI(sidecar, mock.url);
        assert.equal([...keychain.values()].includes(apiKey), true, 'the key went to the shell keychain');
        const created = await sidecar.call('sessions.create', { kind: 'code', cwd: project });
        sessionId = created.summary.id;
        assert.equal(created.summary.mode, 'code');
        assert.equal(created.summary.state, 'idle');

        const since = sidecar.frames.length;
        const sent = await sidecar.call('sessions.send', { sessionId, text: 'Replace the content of example.txt with "after".' });
        assert.deepEqual(sent, { accepted: true, queued: false });

        const waiting = await sidecar.waitForEvent('session.status', (data) => data.sessionId === sessionId && data.status.state === 'waiting', { since });
        assert.equal(waiting.status.askKind, 'tool');
        assert.ok(waiting.status.askId);
        const ask = await sidecar.waitForEvent('session.message', (data) => data.message.id === waiting.status.askId, { since });
        assert.equal(ask.root, true);
        assert.equal(ask.message.ask.kind, 'tool');
        assert.equal(fs.readFileSync(path.join(project, 'example.txt'), 'utf8'), 'before', 'nothing is written before approval');

        await sidecar.call('sessions.respond', { sessionId, askId: waiting.status.askId, response: 'yes', remember: 'session' });
        await sidecar.waitForEvent('session.status', (data) => data.sessionId === sessionId && data.status.state === 'completed', { since });
        assert.equal(fs.readFileSync(path.join(project, 'example.txt'), 'utf8'), 'after');

        const snapshot = await sidecar.call('sessions.open', { sessionId });
        assert.equal(snapshot.summary.state, 'completed');
        assert.ok(snapshot.messages.some((message) => message.type === 'user'));
        assert.ok(snapshot.messages.some((message) => message.type === 'completion'));
        assert.ok(snapshot.checkpoints.length >= 1, 'the write recorded a checkpoint');
        assert.equal(mock.requests.length, 2);
        assertNoSecretOnWire(sidecar);
      } finally {
        await sidecar.close();
      }
    }

    // Restart: the session comes back from <dataDir>/desktop/sessions and can be rewound.
    const sidecar = await startSidecar({ home, keychain, timeout: 30000 });
    try {
      await sidecar.call('app.hello', hello);
      const boot = await sidecar.call('app.bootstrap', {});
      assert.deepEqual(boot.issues, []);
      const listed = boot.sessions.find((summary) => summary.id === sessionId);
      assert.ok(listed, 'the session is in the index after a restart');
      assert.equal(listed.live, false);
      const reopened = await sidecar.call('sessions.open', { sessionId });
      assert.ok(reopened.messages.length > 0);
      const exported = await sidecar.call('sessions.export', { sessionId, format: 'markdown' });
      assert.match(exported.content, /## You/);
      assert.match(exported.content, /## Result/);
      const seq = Math.min(...reopened.checkpoints.map((checkpoint) => checkpoint.seq));
      const rewound = await sidecar.call('sessions.rewind', { sessionId, seq });
      assert.equal(fs.readFileSync(path.join(project, 'example.txt'), 'utf8'), 'before', 'rewind restores the file');
      assert.ok(rewound.checkpoints.every((checkpoint) => checkpoint.seq < seq));
      assertNoSecretOnWire(sidecar);
    } finally {
      await sidecar.close();
    }
  } finally {
    await mock.close();
    fs.rmSync(home, { recursive: true, force: true });
  }
});

const answered = (sessionId, text) => (data) =>
  data.sessionId === sessionId && !data.message.partial && ['text', 'completion'].includes(data.message.type) && (data.message.text || '').includes(text);

test('session: chat answers, a message queued while streaming, follow-up, delete', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'pcd-session-'));
  const mock = await startMockOpenAI({
    scenario: [
      { text: `First answer. ${'x'.repeat(400)}`, delayMs: 20, chunkSize: 8 },
      'Second answer.',
      'Third answer.',
    ],
  });
  const sidecar = await startSidecar({ home, timeout: 30000 });
  try {
    await configureOpenAI(sidecar, mock.url);
    const created = await sidecar.call('sessions.create', { kind: 'chat' });
    const sessionId = created.summary.id;
    assert.equal(created.summary.mode, 'ask');
    assert.ok(fs.realpathSync(created.summary.cwd).startsWith(fs.realpathSync(path.join(home, '.perplexicode', 'desktop', 'chats'))));

    const since = sidecar.frames.length;
    await sidecar.call('sessions.send', { sessionId, text: 'First question' });
    await sidecar.waitForEvent('session.message', (data) => data.sessionId === sessionId && data.message.partial === true, { since });
    const queued = await sidecar.call('sessions.send', { sessionId, text: 'Second question' });
    assert.equal(queued.queued, true);
    await sidecar.waitForEvent('session.message', answered(sessionId, 'First answer.'), { since });
    await sidecar.waitForEvent('session.message', answered(sessionId, 'Second answer.'), { since });
    await sidecar.waitForEvent('session.status', (data) => data.sessionId === sessionId && data.status.state === 'idle' && data.status.requestCount === 2, { since });

    // Streaming partials do not repeat identical status frames.
    const statuses = sidecar.frames.slice(since).filter((frame) => frame.event === 'session.status').map((frame) => JSON.stringify(frame.data));
    assert.equal(new Set(statuses).size, statuses.length);

    const followUp = sidecar.frames.length;
    const sent = await sidecar.call('sessions.send', { sessionId, text: 'Third question' });
    assert.equal(sent.queued, false);
    await sidecar.waitForEvent('session.message', answered(sessionId, 'Third answer.'), { since: followUp });
    assert.equal(mock.requests.length, 3);
    assert.ok(JSON.stringify(mock.requests[2].messages).includes('Second question'), 'the follow-up carries the history');

    await assert.rejects(sidecar.call('sessions.respond', { sessionId, askId: 'missing', response: 'yes' }), (error) => error.code === 'not_found');
    await sidecar.waitForEvent('session.status', (data) => data.sessionId === sessionId && data.status.state === 'idle' && data.status.requestCount === 3, { since: followUp });
    const deleted = await sidecar.call('sessions.delete', { sessionId });
    assert.deepEqual(deleted, { ok: true });
    assert.equal(fs.existsSync(created.summary.cwd), false, 'the chat scratch folder is removed with the session');
    assertNoSecretOnWire(sidecar);
  } finally {
    await sidecar.close();
    await mock.close();
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test('session: abort stops a streaming request', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'pcd-session-'));
  const mock = await startMockOpenAI({ scenario: [{ text: 'y'.repeat(4000), delayMs: 25, chunkSize: 4 }] });
  const sidecar = await startSidecar({ home, timeout: 30000 });
  try {
    await configureOpenAI(sidecar, mock.url);
    const { summary } = await sidecar.call('sessions.create', { kind: 'chat' });
    const since = sidecar.frames.length;
    await sidecar.call('sessions.send', { sessionId: summary.id, text: 'Talk for a long time' });
    await sidecar.waitForEvent('session.message', (data) => data.sessionId === summary.id && data.message.partial === true, { since });
    await sidecar.call('sessions.abort', { sessionId: summary.id });
    const stopped = await sidecar.waitForEvent('session.status', (data) => data.sessionId === summary.id && data.status.state !== 'running', { since });
    assert.ok(['aborted', 'idle'].includes(stopped.status.state), `stopped as ${stopped.status.state}`);
  } finally {
    await sidecar.close();
    await mock.close();
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test('session: a subtask is linked to its card and both tasks finish', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'pcd-session-'));
  const project = path.join(home, 'project');
  fs.mkdirSync(project);
  const mock = await startMockOpenAI({ scenario: 'new_task' });
  const sidecar = await startSidecar({ home, timeout: 30000 });
  try {
    await configureOpenAI(sidecar, mock.url);
    const { summary } = await sidecar.call('sessions.create', { kind: 'code', cwd: project });
    const sessionId = summary.id;
    const since = sidecar.frames.length;
    await sidecar.call('sessions.send', { sessionId, text: 'Delegate a summary.' });
    const approved = new Set();
    for (;;) {
      const status = await sidecar.waitForEvent('session.status', (data) => data.sessionId === sessionId
        && (data.status.state === 'completed' || (data.status.askId && !approved.has(data.status.askId))), { since });
      if (status.status.state === 'completed') break;
      approved.add(status.status.askId);
      await sidecar.call('sessions.respond', { sessionId, askId: status.status.askId, response: 'yes' });
    }
    const snapshot = await sidecar.call('sessions.open', { sessionId });
    assert.equal(snapshot.subtasks.length, 1);
    const card = snapshot.messages.find((message) => message.type === 'subtask');
    assert.ok(card, 'the parent shows a subtask card');
    assert.equal(card.subtaskId, snapshot.subtasks[0].taskId);
    assert.equal(snapshot.subtasks[0].state, 'completed');
    const lastSubtasks = sidecar.frames.filter((frame) => frame.event === 'session.subtasks').at(-1);
    assert.equal(lastSubtasks.data.subtasks[0].state, 'completed', 'the final subtasks event reports the child as completed');
    assert.equal(mock.requests.length, 3);
  } finally {
    await sidecar.close();
    await mock.close();
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test('session: the first answer triggers one automatic title', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'pcd-session-'));
  const mock = await startMockOpenAI({ scenario: ['The answer.', '"Fixture Title."', 'Second answer.'] });
  const sidecar = await startSidecar({ home, timeout: 30000 });
  try {
    await configureOpenAI(sidecar, mock.url, { autoTitle: true });
    const { summary } = await sidecar.call('sessions.create', { kind: 'chat' });
    const since = sidecar.frames.length;
    await sidecar.call('sessions.send', { sessionId: summary.id, text: 'A question that becomes the first title' });
    const titled = await sidecar.waitForEvent('session.updated', (data) => data.summary.id === summary.id && data.summary.title === 'Fixture Title', { since });
    assert.equal(titled.summary.title, 'Fixture Title');
    assert.match(JSON.stringify(mock.requests[1].messages), /short title/);

    const next = sidecar.frames.length;
    await sidecar.call('sessions.send', { sessionId: summary.id, text: 'Another question' });
    await sidecar.waitForEvent('session.message', answered(summary.id, 'Second answer.'), { since: next });
    await sidecar.waitForEvent('session.status', (data) => data.sessionId === summary.id && data.status.state === 'idle' && data.status.requestCount === 2, { since: next });
    assert.equal(mock.requests.length, 3, 'the title is generated only once');
  } finally {
    await sidecar.close();
    await mock.close();
    fs.rmSync(home, { recursive: true, force: true });
  }
});
