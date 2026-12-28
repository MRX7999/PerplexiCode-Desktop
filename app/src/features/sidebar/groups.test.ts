import { describe, expect, it } from 'vitest';
import type { SessionSummary } from '@pcd/protocol';
import { buildRows, groupOf } from './groups';

const now = new Date(2026, 11, 28, 15).getTime();
const DAY = 86_400_000;

function s(id: string, updatedAt: number, extra: Partial<SessionSummary> = {}): SessionSummary {
  return {
    id,
    kind: 'chat',
    title: id,
    cwd: `/tmp/${id}`,
    mode: 'ask',
    selection: { baseModelId: 'm', thinking: false },
    permissionMode: 'default' as SessionSummary['permissionMode'],
    fullAuto: false,
    worktree: false,
    state: 'idle',
    pinned: false,
    archived: false,
    createdAt: updatedAt,
    updatedAt,
    requestCount: 1,
    live: false,
    ...extra,
  };
}

describe('sidebar groups', () => {
  it('groups by pin, archive and day', () => {
    expect(groupOf(s('a', now - 1000), now)).toBe('today');
    expect(groupOf(s('b', now - DAY), now)).toBe('yesterday');
    expect(groupOf(s('c', now - 3 * DAY), now)).toBe('previous7');
    expect(groupOf(s('d', now - 30 * DAY), now)).toBe('older');
    expect(groupOf(s('e', now, { pinned: true }), now)).toBe('pinned');
    expect(groupOf(s('f', now, { pinned: true, archived: true }), now)).toBe('archived');
  });

  it('builds header + session rows in group order, filtered by query and project', () => {
    const list = [s('today-one', now - 1000, { projectId: 'p1' }), s('old', now - 40 * DAY), s('pin', now - 50 * DAY, { pinned: true, projectId: 'p1' })];
    const rows = buildRows(list, { query: '', now });
    expect(rows.map((r) => (r.type === 'header' ? `#${r.key}:${r.count}` : r.session.id))).toEqual([
      '#pinned:1',
      'pin',
      '#today:1',
      'today-one',
      '#older:1',
      'old',
    ]);
    expect(buildRows(list, { query: 'OLD', now }).length).toBe(2);
    expect(buildRows(list, { query: '', projectId: 'p1', now }).filter((r) => r.type === 'session').length).toBe(2);
  });
});
