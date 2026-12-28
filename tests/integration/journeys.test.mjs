import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { startMockOpenAI } from '../support/mock-openai.mjs';
import { startSidecar } from '../support/sidecar-client.mjs';

async function fixture(t, scenario, kind = 'chat', autoTitle = false, env = {}) {
  const home = await mkdtemp(join(tmpdir(), 'pcd-journey-'));
  const cwd = join(home, 'project');
  const keychain = new Map();
  const clients = [];
  const mock = await startMockOpenAI({ scenario });
  t.after(async () => {
    await Promise.all(clients.map((client) => client.close()));
    await mock.close();
    await rm(home, { recursive: true, force: true, maxRetries: 4 });
  });
  async function connect() {
    const client = await startSidecar({ home, keychain, timeout: 10000, env });
    clients.push(client);
    return client;
  }
  await mkdir(cwd);
  const file = join(cwd, 'example.txt');
  await writeFile(file, 'before\n');
  const c = await connect();
  const patch = {
    provider: 'openai',
    openai: { baseUrl: mock.url, model: 'fixture' },
    ui: { autoTitle },
    agent: {
      maxRequests: 8,
      autoSkills: false,
      fullAuto: false,
      autoApprove: { enabled: true, read: true, write: false, execute: false, retry: false, todo: true, subtasks: false },
    },
  };
  const settings = await c.call('settings.update', { patch });
  assert.equal(settings.provider, 'openai');
  assert.equal(settings.openai.baseUrl, mock.url);
  const create = async () => (await c.call('sessions.create', { kind, cwd: kind === 'chat' ? undefined : cwd })).summary.id;
  const sessionId = await create();
  const send = (text = 'Please process the fixture.', id = sessionId) => c.call('sessions.send', { sessionId: id, text });
  const message = async (predicate, id = sessionId) =>
    (await c.waitForEvent('session.message', (e) => e.sessionId === id && e.root && predicate(e.message))).message;
  const done = async () => {
    const result = await message((m) => m.type === 'completion' && !m.partial && !!m.text);
    await c.waitForEvent('session.status', (e) => e.sessionId === sessionId && e.status.state === 'completed');
    return result;
  };
  const respond = async (askKind, response, text) => {
    const { status } = await c.waitForEvent('session.status', (e) => e.sessionId === sessionId && e.status.askKind === askKind && !!e.status.askId);
    return c.call('sessions.respond', { sessionId, askId: status.askId, response, text });
  };
  const open = (client = c) => client.call('sessions.open', { sessionId });
  return { c, connect, mock, create, sessionId, file, send, message, done, respond, open };
}

test('chat: real provider streams an answer from a full conversation prompt', async (t) => {
  const f = await fixture(t, 'plain');
  assert.deepEqual(await f.send('offline-chat-request'), { accepted: true, queued: false });
  const answer = await f.message((m) => m.type === 'text' && !m.partial && !!m.text);
  assert.equal(answer.text, 'Hello from the offline fixture.');
  const running = f.c.frames.findIndex((e) => e.event === 'session.status' && e.data.status.state === 'running');
  assert.ok(running >= 0);
  await f.c.waitForEvent('session.status', (e) => e.sessionId === f.sessionId && e.status.state === 'idle', { since: running + 1 });
  assert.equal(f.mock.requests.length, 1);
  assert.equal(f.mock.requests[0].stream, true);
  assert.match(f.mock.requests[0].messages[0].content, /offline-chat-request/);
});

test('automatic title uses the first exchange and does not replace the assistant message', async (t) => {
  const f = await fixture(t, ['Offline answer.', 'Fixture conversation'], 'chat', true);
  await f.send('offline-title-request');
  await f.c.waitForEvent('session.updated', (e) => e.summary.id === f.sessionId && e.summary.title === 'Fixture conversation');
  assert.equal(f.mock.requests.length, 2);
  assert.match(f.mock.requests[1].messages[0].content, /offline-title-request/);
  const snapshot = await f.open();
  assert.ok(snapshot.messages.some((m) => m.type === 'text' && m.text === 'Offline answer.'));
  assert.ok(!snapshot.messages.some((m) => m.text === 'Fixture conversation'));
});

test('JSON fallback: session survives sidecar restart, restores history and continues', async (t) => {
  const f = await fixture(t, [{ stream: false, text: 'Saved answer.' }, 'Second answer.']);
  await f.send('persist-me');
  await f.message((m) => !m.partial && m.text === 'Saved answer.');
  await f.c.close();
  const next = await f.connect();
  const state = await f.open(next);
  assert.ok(state.messages.some((m) => m.text === 'Saved answer.'));
  assert.ok(state.messages.some((m) => m.type === 'user' && m.text.includes('persist-me')));
  await next.call('sessions.send', { sessionId: f.sessionId, text: 'Continue the chat' });
  await next.waitForEvent('session.message', (e) => e.sessionId === f.sessionId && !e.message.partial && e.message.text === 'Second answer.');
  assert.match(f.mock.requests[1].messages[0].content, /Saved answer/);
});

for (const scenario of ['write_to_file', 'apply_diff']) {
  test(`code: ${scenario} waits for approval, changes disk and rewinds from checkpoint`, async (t) => {
    const f = await fixture(t, scenario, 'code');
    await f.send();
    const pending = await f.message((m) => m.ask?.kind === 'tool' && !m.ask.resolved);
    assert.equal(pending.tool.name, scenario);
    assert.equal(await readFile(f.file, 'utf8'), 'before\n');
    await f.respond('tool', 'yes');
    await f.done();
    assert.equal((await readFile(f.file, 'utf8')).trim(), 'after');
    const { checkpoints } = await f.open();
    assert.equal(checkpoints.length, 1);
    assert.equal(checkpoints[0].created, false);
    await f.c.call('sessions.rewind', { sessionId: f.sessionId, seq: checkpoints[0].seq });
    assert.equal(await readFile(f.file, 'utf8'), 'before\n');
  });
}

test('code: deny a write, retain original file and no checkpoint', async (t) => {
  const f = await fixture(t, 'write_to_file', 'code');
  await f.send();
  await f.respond('tool', 'no');
  await f.done();
  assert.equal(await readFile(f.file, 'utf8'), 'before\n');
  assert.deepEqual((await f.open()).checkpoints, []);
  await f.message((m) => m.ask?.kind === 'tool' && m.ask.response === 'no' && m.ask.resolved);
});

test('follow-up: suggested replies and selected answer reach the next prompt', async (t) => {
  const f = await fixture(t, 'ask_followup_question', 'code');
  await f.send();
  const question = await f.message((m) => m.type === 'followup' && !m.partial && m.suggestions?.length);
  assert.deepEqual(
    question.suggestions.map((s) => s.text),
    ['Blue', 'Green'],
  );
  await f.respond('followup', 'message', 'Choose turquoise');
  await f.done();
  assert.match(f.mock.requests[1].messages[0].content, /Choose turquoise/);
});

test('retry after a local provider failure', async (t) => {
  const f = await fixture(t, 'retry', 'code');
  await f.send();
  await f.respond('api_failed', 'yes');
  assert.equal((await f.done()).text, 'Recovered.');
  assert.equal(f.mock.requests.length, 2);
});

test('queue while streaming, then send buffered text exactly once', async (t) => {
  const f = await fixture(t, [{ text: 'One long first streaming answer.'.repeat(6), delayMs: 50, chunkSize: 8 }, 'Queued reply.']);
  await f.send();
  await f.message((m) => m.type === 'text' && m.partial && !!m.text);
  assert.deepEqual(await f.send('queued-marker'), { accepted: true, queued: true });
  await f.message((m) => m.type === 'text' && !m.partial && m.text === 'Queued reply.');
  assert.equal(f.mock.requests.length, 2);
  assert.equal(f.mock.requests[1].messages[0].content.split('queued-marker').length - 1, 1);
});

test('abort an active reasoning and Markdown stream', async (t) => {
  const f = await fixture(t, 'long');
  await f.send();
  await f.message((m) => m.type === 'reasoning' && !!m.text);
  await f.message((m) => m.type === 'text' && m.partial && !!m.text);
  await f.c.call('sessions.abort', { sessionId: f.sessionId });
  await f.c.waitForEvent('session.status', (e) => e.sessionId === f.sessionId && e.status.state === 'aborted');
  assert.ok(!(await f.open()).messages.some((m) => m.text?.includes('End of stream.')));
});

test('parallel chats: streamed messages are scoped to their own session', async (t) => {
  const f = await fixture(t, (body) => {
    const tag = body.messages[0].content.match(/parallel-\d+/)?.[0];
    return { text: `Received ${tag}.`, delayMs: 25, chunkSize: 5 };
  });
  const ids = [f.sessionId, ...(await Promise.all([f.create(), f.create()]))];
  assert.equal(new Set(ids).size, 3);
  await Promise.all(
    ids.map(async (id, i) => {
      await f.send(`parallel-${i}`, id);
      const m = await f.message((msg) => msg.type === 'text' && !msg.partial && !!msg.text, id);
      assert.equal(m.text, `Received parallel-${i}.`);
    }),
  );
  assert.equal(f.mock.requests.length, ids.length);
});

test('approved command returns output to the model', async (t) => {
  const f = await fixture(t, 'execute_command', 'code');
  await f.send();
  await f.respond('command', 'yes');
  await f.done();
  const m = await f.message((msg) => msg.type === 'command' && msg.command?.exitCode === 0);
  assert.match(m.command.output, /fixture-output/);
  assert.match(f.mock.requests[1].messages[0].content, /fixture-output/);
});

// The core falls back to /bin/zsh, which most Linux systems do not ship; the sidecar must pick a real shell.
test('approved command still runs when SHELL is unset or points to a missing shell', { skip: process.platform === 'win32' }, async (t) => {
  for (const env of [{}, { SHELL: '/nonexistent/pcd-missing-shell' }]) {
    const f = await fixture(t, 'execute_command', 'code', false, env);
    await f.send();
    await f.respond('command', 'yes');
    await f.done();
    const m = await f.message((msg) => msg.type === 'command' && msg.command?.exitCode === 0);
    assert.match(m.command.output, /fixture-output/);
  }
});

test('Cowork: todo list appears in events and snapshot', async (t) => {
  const f = await fixture(t, 'update_todo_list', 'cowork');
  await f.send();
  const event = await f.c.waitForEvent('session.todos', (e) => e.sessionId === f.sessionId && e.todos.length === 3);
  assert.deepEqual(
    event.todos.map((todo) => todo.status),
    ['completed', 'in_progress', 'pending'],
  );
  assert.deepEqual((await f.open()).todos, event.todos);
});

test('Cowork: approved delegation returns the child result to its parent', async (t) => {
  const f = await fixture(t, 'new_task', 'cowork');
  await f.send();
  await f.respond('new_task', 'yes');
  assert.equal((await f.done()).text, 'Parent finished.');
  assert.match(f.mock.requests[2].messages[0].content, /Child finished/);
  const snapshot = await f.open();
  assert.ok(snapshot.subtasks.some((s) => snapshot.subtaskMessages[s.taskId]?.some((m) => m.text === 'Child finished.')));
});
