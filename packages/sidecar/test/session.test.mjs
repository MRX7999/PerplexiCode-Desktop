import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { execFileSync } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { finish, startMockOpenAI } from '../../../tests/support/mock-openai.mjs';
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
        const live = sidecar.frames.filter((frame) => frame.event === 'session.checkpoints' && frame.data.sessionId === sessionId).at(-1);
        assert.deepEqual(live?.data.checkpoints, snapshot.checkpoints, 'session.checkpoints keeps /rewind current while live');
        assert.equal(snapshot.checkpoints[0].path, 'example.txt');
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
      const beforeRewind = sidecar.frames.length;
      const rewound = await sidecar.call('sessions.rewind', { sessionId, seq });
      assert.equal(fs.readFileSync(path.join(project, 'example.txt'), 'utf8'), 'before', 'rewind restores the file');
      assert.ok(rewound.checkpoints.every((checkpoint) => checkpoint.seq < seq));
      const after = await sidecar.waitForEvent('session.checkpoints', (data) => data.sessionId === sessionId && data.checkpoints.length === 0, {
        since: beforeRewind,
      });
      assert.deepEqual(after.checkpoints, rewound.checkpoints);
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
    scenario: [{ text: `First answer. ${'x'.repeat(600)}`, delayMs: 45, chunkSize: 10 }, 'Second answer.', 'Third answer.'],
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
    await sidecar.waitForEvent('session.status', (data) => data.sessionId === sessionId && data.status.state === 'idle' && data.status.requestCount === 2, {
      since,
    });

    // A message core removed (a replaced streamed text) never comes back through a late throttled partial.
    const removedAt = new Map();
    sidecar.frames.forEach((frame, index) => {
      if (frame.event === 'session.messageRemoved') removedAt.set(frame.data.messageId, index);
    });
    assert.ok(removedAt.size > 0, 'the streamed text was replaced');
    sidecar.frames.forEach((frame, index) => {
      if (frame.event !== 'session.message') return;
      const removed = removedAt.get(frame.data.message.id);
      assert.ok(removed === undefined || index < removed, `message ${frame.data.message.id} was emitted after its removal`);
    });

    // Streaming partials do not repeat identical status frames.
    const statuses = sidecar.frames
      .slice(since)
      .filter((frame) => frame.event === 'session.status')
      .map((frame) => JSON.stringify(frame.data));
    assert.equal(new Set(statuses).size, statuses.length);

    const followUp = sidecar.frames.length;
    const sent = await sidecar.call('sessions.send', { sessionId, text: 'Third question' });
    assert.equal(sent.queued, false);
    await sidecar.waitForEvent('session.message', answered(sessionId, 'Third answer.'), { since: followUp });
    assert.equal(mock.requests.length, 3);
    assert.ok(JSON.stringify(mock.requests[2].messages).includes('Second question'), 'the follow-up carries the history');

    await assert.rejects(sidecar.call('sessions.respond', { sessionId, askId: 'missing', response: 'yes' }), (error) => error.code === 'not_found');
    await sidecar.waitForEvent('session.status', (data) => data.sessionId === sessionId && data.status.state === 'idle' && data.status.requestCount === 3, {
      since: followUp,
    });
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
      const status = await sidecar.waitForEvent(
        'session.status',
        (data) => data.sessionId === sessionId && (data.status.state === 'completed' || (data.status.askId && !approved.has(data.status.askId))),
        { since },
      );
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

test('session: new sessions default to Search and preserve an explicit compute mode', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'pcd-session-'));
  const sidecar = await startSidecar({ home, timeout: 30000 });
  try {
    await sidecar.call('app.hello', hello);
    const first = await sidecar.call('sessions.create', { kind: 'chat' });
    assert.equal(first.summary.selection.computeMode, 'search');

    const explicit = await sidecar.call('sessions.create', {
      kind: 'chat',
      selection: { computeMode: 'research' },
    });
    assert.equal(explicit.summary.selection.computeMode, 'research');
  } finally {
    await sidecar.close();
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test('session: independent orchestrator subtasks run concurrently', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'pcd-session-'));
  const project = path.join(home, 'project');
  fs.mkdirSync(project);
  const childCalls = new Map();
  let activeChildren = 0;
  let maxActiveChildren = 0;
  const mock = await startMockOpenAI({
    scenario: async (body, index) => {
      if (index === 0) {
        return [
          '<new_task><mode>ask</mode><message>ALPHA_CHILD first independent task</message></new_task>',
          '<new_task><mode>ask</mode><message>BETA_CHILD second independent task</message></new_task>',
        ].join('\n');
      }
      const prompt = String(body.messages[0]?.content ?? '');
      const isChild = prompt.startsWith('You are PerplexiCode, a knowledgeable technical assistant');
      const child = prompt.includes('ALPHA_CHILD') ? 'alpha' : prompt.includes('BETA_CHILD') ? 'beta' : undefined;
      if (isChild && child) {
        childCalls.set(child, (childCalls.get(child) ?? 0) + 1);
        activeChildren += 1;
        maxActiveChildren = Math.max(maxActiveChildren, activeChildren);
        await sleep(250);
        activeChildren -= 1;
        return finish(child === 'alpha' ? 'Alpha finished.' : 'Beta finished.');
      }
      return finish('Parent finished.');
    },
  });
  const sidecar = await startSidecar({ home, timeout: 30000 });
  try {
    await configureOpenAI(sidecar, mock.url);
    const { summary } = await sidecar.call('sessions.create', { kind: 'code', cwd: project, mode: 'orchestrator' });
    assert.equal(summary.selection.computeMode, 'search');
    const since = sidecar.frames.length;
    await sidecar.call('sessions.send', { sessionId: summary.id, text: 'Delegate two independent jobs.' });
    const approved = new Set();
    for (;;) {
      const status = await sidecar.waitForEvent(
        'session.status',
        (data) => data.sessionId === summary.id && (data.status.state === 'completed' || (data.status.askId && !approved.has(data.status.askId))),
        { since },
      );
      if (status.status.state === 'completed') break;
      approved.add(status.status.askId);
      await sidecar.call('sessions.respond', { sessionId: summary.id, askId: status.status.askId, response: 'yes' });
    }

    const initialPrompt = JSON.stringify(mock.requests[0]?.messages ?? []);
    assert.match(initialPrompt, /PARALLEL DELEGATION/);
    assert.deepEqual([...childCalls.keys()].sort(), ['alpha', 'beta'], 'both child agents were called');
    assert.ok(maxActiveChildren >= 2, `expected overlapping child requests, got max concurrency ${maxActiveChildren}`);
    assert.equal(mock.requests.length, 4, 'one orchestrator request, two child requests, one final orchestrator request');

    const snapshot = await sidecar.call('sessions.open', { sessionId: summary.id });
    assert.equal(snapshot.subtasks.length, 2);
    assert.ok(snapshot.subtasks.every((subtask) => subtask.state === 'completed'));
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
    await sidecar.waitForEvent('session.status', (data) => data.sessionId === summary.id && data.status.state === 'idle' && data.status.requestCount === 2, {
      since: next,
    });
    assert.equal(mock.requests.length, 3, 'the title is generated only once');
  } finally {
    await sidecar.close();
    await mock.close();
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test('session: a worktree session survives a restart and its changes can still be applied', async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'pcd-session-'));
  const repo = path.join(home, 'repo');
  fs.mkdirSync(repo);
  const git = (...args) =>
    execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: repo, stdio: 'pipe' });
  git('init', '-q');
  fs.writeFileSync(path.join(repo, 'example.txt'), 'before');
  git('add', 'example.txt');
  git('commit', '-q', '-m', 'init');
  const keychain = new Map();
  const mock = await startMockOpenAI({ scenario: 'write_to_file' });
  try {
    let sessionId;
    let worktreePath;
    {
      const sidecar = await startSidecar({ home, keychain, timeout: 30000 });
      try {
        await configureOpenAI(sidecar, mock.url);
        const { summary } = await sidecar.call('sessions.create', { kind: 'code', cwd: repo, worktree: true, permissionMode: 'acceptEdits' });
        sessionId = summary.id;
        const since = sidecar.frames.length;
        await sidecar.call('sessions.send', { sessionId, text: 'Write after into example.txt' });
        for (;;) {
          const status = await sidecar.waitForEvent(
            'session.status',
            (data) => data.sessionId === sessionId && (data.status.state === 'completed' || Boolean(data.status.askId)),
            { since },
          );
          if (status.status.state === 'completed') {
            worktreePath = status.status.worktreeCard?.worktreePath;
            break;
          }
          await sidecar.call('sessions.respond', { sessionId, askId: status.status.askId, response: 'yes' });
        }
        assert.ok(worktreePath, 'the completed status carries the worktree card');
        assert.equal(fs.readFileSync(path.join(worktreePath, 'example.txt'), 'utf8'), 'after');
        assert.equal(fs.readFileSync(path.join(repo, 'example.txt'), 'utf8'), 'before', 'the main checkout is untouched');
      } finally {
        await sidecar.close();
      }
    }
    const sidecar = await startSidecar({ home, keychain, timeout: 30000 });
    try {
      await sidecar.call('app.hello', hello);
      const info = await sidecar.call('sessions.open', { sessionId });
      assert.equal(info.summary.worktree, true);
      const status = await sidecar.call('sessions.worktree', { sessionId, action: 'apply' });
      assert.equal(status.worktreeCard?.state, 'applied');
      assert.equal(fs.readFileSync(path.join(repo, 'example.txt'), 'utf8'), 'after', 'apply works after a restart');
    } finally {
      await sidecar.close();
    }
  } finally {
    await mock.close();
    fs.rmSync(home, { recursive: true, force: true });
  }
});
