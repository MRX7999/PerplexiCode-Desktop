import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import { startSidecar, testEnv } from '../support/sidecar-client.mjs';

test('workspace policy: only the registered project is readable and writable', async (t) => {
  const c = await startSidecar();
  t.after(c.close);
  const root = join(c.home, 'authorized');
  const sibling = join(c.home, 'other');
  await Promise.all([mkdir(root), mkdir(sibling)]);
  await writeFile(join(sibling, 'note.txt'), 'unchanged');
  await symlink(sibling, join(root, 'alias'), process.platform === 'win32' ? 'junction' : 'dir');
  await c.call('projects.create', { path: root, name: 'Fixture' });
  const within = { root, path: 'note.txt' };
  await c.call('fs.write', { ...within, content: 'local' });
  assert.equal((await c.call('fs.read', within)).content, 'local');
  for (const target of [
    { root: sibling, path: 'note.txt' },
    { root, path: '../other/note.txt' },
    { root, path: 'alias/note.txt' },
  ]) {
    await assert.rejects(c.call('fs.read', target), { code: /^(denied|bad_request|not_trusted)$/ });
    await assert.rejects(c.call('fs.write', { ...target, content: 'local' }), { code: /^(denied|bad_request|not_trusted)$/ });
  }
  assert.equal(await readFile(join(sibling, 'note.txt'), 'utf8'), 'unchanged');
});

test('project lifecycle: create, edit, filter linked sessions, remove', async (t) => {
  const c = await startSidecar();
  t.after(c.close);
  const project = await c.call('projects.create', { name: 'Fixture', instructions: 'Use plain text.' });
  assert.ok(project.id);
  assert.equal(project.instructions, 'Use plain text.');
  const id = project.id;
  const patch = { name: 'Проверка', pinned: true };
  const updated = await c.call('projects.update', { id, patch });
  assert.equal(updated.name, patch.name);
  assert.equal(updated.pinned, true);
  assert.deepEqual(await c.call('projects.list'), [updated]);
  const linked = await c.call('sessions.create', { kind: 'chat', projectId: id });
  await c.call('sessions.create', { kind: 'chat' });
  assert.deepEqual((await c.call('sessions.list', { projectId: id })).map((s) => s.id), [linked.summary.id]);
  await c.call('projects.delete', { id, deleteSessions: true });
  assert.deepEqual(await c.call('projects.list'), []);
  assert.equal((await c.call('sessions.list')).length, 1);
});

test('project root: write/read/search/list, git status, staged and unstaged diffs', async (t) => {
  const c = await startSidecar();
  t.after(c.close);
  const root = join(c.home, 'Workspace с пробелами');
  await mkdir(root);
  const git = (...args) => execFileSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid',
    '-c', 'core.autocrlf=false', ...args], { cwd: root, env: testEnv(c.home), stdio: 'pipe' });
  await c.call('projects.create', { path: root, name: 'Fixture repo' });
  assert.equal((await c.call('git.status', { root })).isRepo, false);
  git('init', '--quiet');
  const path = 'example.txt';
  await writeFile(join(root, path), 'before\n');
  git('add', '--', path);
  git('commit', '--quiet', '-m', 'Initial fixture');
  const content = 'after\n';
  await c.call('fs.write', { root, path, content });
  assert.equal(await readFile(join(root, path), 'utf8'), content);
  const result = await c.call('fs.read', { root, path });
  assert.equal(result.content, content);
  assert.equal(result.truncated, false);
  assert.equal(result.binary, false);
  assert.ok((await c.call('fs.list', { root })).entries.some((entry) => entry.path === path && entry.kind === 'file'));
  assert.ok((await c.call('fs.search', { root, query: 'exam' })).paths.includes(path));
  for (const staged of [false, true]) {
    if (staged) git('add', '--', path);
    const status = await c.call('git.status', { root });
    assert.equal(status.isRepo, true);
    assert.ok(status.changes.some((f) => f.path === path && f.staged === staged && f.status === 'modified'));
    const diff = await c.call('git.diff', { root, path, staged });
    assert.match(diff.unifiedDiff, /-before\r?\n\+after/);
  }
});
