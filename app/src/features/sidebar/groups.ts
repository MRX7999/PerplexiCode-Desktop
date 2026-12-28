import type { SessionSummary } from '@pcd/protocol';

export type GroupKey = 'pinned' | 'today' | 'yesterday' | 'previous7' | 'older' | 'archived';

export type SidebarRow = { type: 'header'; key: GroupKey; count: number } | { type: 'session'; session: SessionSummary };

const DAY = 24 * 60 * 60 * 1000;

function startOfDay(ts: number): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function groupOf(session: SessionSummary, now: number): GroupKey {
  if (session.archived) return 'archived';
  if (session.pinned) return 'pinned';
  const today = startOfDay(now);
  if (session.updatedAt >= today) return 'today';
  if (session.updatedAt >= today - DAY) return 'yesterday';
  if (session.updatedAt >= today - 7 * DAY) return 'previous7';
  return 'older';
}

const ORDER: GroupKey[] = ['pinned', 'today', 'yesterday', 'previous7', 'older', 'archived'];

export function matchesQuery(session: SessionSummary, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return session.title.toLowerCase().includes(q) || (session.preview ?? '').toLowerCase().includes(q) || session.cwd.toLowerCase().includes(q);
}

/** Flat row list (headers + sessions) for the virtualized sidebar. Input is sorted by updatedAt desc. */
export function buildRows(sessions: SessionSummary[], options: { query: string; projectId?: string; now: number }): SidebarRow[] {
  const buckets = new Map<GroupKey, SessionSummary[]>();
  for (const session of sessions) {
    if (options.projectId && session.projectId !== options.projectId) continue;
    if (!matchesQuery(session, options.query)) continue;
    const key = groupOf(session, options.now);
    const list = buckets.get(key);
    if (list) list.push(session);
    else buckets.set(key, [session]);
  }
  const rows: SidebarRow[] = [];
  for (const key of ORDER) {
    const list = buckets.get(key);
    if (!list?.length) continue;
    rows.push({ type: 'header', key, count: list.length });
    for (const session of list) rows.push({ type: 'session', session });
  }
  return rows;
}
