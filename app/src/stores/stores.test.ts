import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DesktopSettings, Project, UiMessage } from '@pcd/protocol';
import { rpc } from '../lib/rpc';
import { buildSnapshots, mockProjects, mockSettings } from '../lib/rpc.mock.fixtures';
import { useProjects, useSessions, useSettings } from './index';
import { deepMerge } from './util';

afterEach(() => vi.restoreAllMocks());

describe('deepMerge', () => {
  it('merges nested objects, replaces arrays and ignores undefined', () => {
    const base = { a: { b: 1, c: [1, 2] }, d: 'x' };
    expect(deepMerge(base, { a: { c: [3] }, d: undefined })).toEqual({ a: { b: 1, c: [3] }, d: 'x' });
    expect(base.a.c).toEqual([1, 2]);
  });
});

describe('sessions store', () => {
  const now = Date.UTC(2026, 11, 28, 10);
  const settings = mockSettings('en', 'dark');
  const snapshot = [...buildSnapshots(now, settings.defaults).values()].find((s) => s.messages.length > 1)!;
  const id = snapshot.summary.id;

  it('streams partial updates in place and keeps the id list stable', () => {
    useSessions.getState().receiveSnapshot(snapshot);
    const before = useSessions.getState().views[id]!.messages;
    const last = snapshot.messages[snapshot.messages.length - 1]!;
    const partial: UiMessage = { ...last, text: `${last.text ?? ''} more` } as UiMessage;
    useSessions.getState().reduce('session.message', { sessionId: id, taskId: 'root', root: true, message: partial });
    const after = useSessions.getState().views[id]!.messages;
    expect(after.ids).toBe(before.ids);
    expect(after.byId[last.id]).toBe(partial);

    const fresh = { ...last, id: 'm-new' } as UiMessage;
    useSessions.getState().reduce('session.message', { sessionId: id, taskId: 'root', root: true, message: fresh });
    expect(useSessions.getState().views[id]!.messages.ids.at(-1)).toBe('m-new');

    useSessions.getState().reduce('session.messageRemoved', { sessionId: id, taskId: 'root', messageId: 'm-new' });
    expect(useSessions.getState().views[id]!.messages.ids).not.toContain('m-new');

    // A late throttled partial for a removed id must not resurrect it.
    useSessions.getState().reduce('session.message', { sessionId: id, taskId: 'root', root: true, message: { ...fresh, text: 'late' } as UiMessage });
    expect(useSessions.getState().views[id]!.messages.ids).not.toContain('m-new');
  });

  it('patches the summary on status changes and applies live checkpoints', () => {
    useSessions.getState().receiveSnapshot(snapshot);
    const status = { ...snapshot.status, state: 'running' as const, requestCount: snapshot.status.requestCount + 1 };
    useSessions.getState().reduce('session.status', { sessionId: id, status });
    expect(useSessions.getState().summaries[id]!.state).toBe('running');
    expect(useSessions.getState().summaries[id]!.requestCount).toBe(status.requestCount);

    useSessions.getState().reduce('session.checkpoints', { sessionId: id, checkpoints: [] });
    expect(useSessions.getState().views[id]!.checkpoints).toEqual([]);

    useSessions.getState().reduce('session.deleted', { sessionId: id });
    expect(useSessions.getState().summaries[id]).toBeUndefined();
    expect(useSessions.getState().views[id]).toBeUndefined();
  });
});

describe('settings store', () => {
  it('applies patches optimistically and rolls back on failure', async () => {
    const base: DesktopSettings = mockSettings('en', 'dark');
    useSettings.setState({ settings: base, pending: 0 });
    let reject: (e: Error) => void = () => undefined;
    vi.spyOn(rpc, 'call').mockImplementation((() => new Promise((_, r) => (reject = r))) as typeof rpc.call);
    const pending = useSettings.getState().update({ ui: { language: 'ru' } });
    expect(useSettings.getState().settings!.ui.language).toBe('ru');
    reject(new Error('nope'));
    await expect(pending).rejects.toThrow('nope');
    expect(useSettings.getState().settings!.ui.language).toBe('en');
    expect(useSettings.getState().pending).toBe(0);
  });
});

describe('projects store', () => {
  it('sets trust through trust.set and rolls back on failure', async () => {
    const projects: Project[] = mockProjects(Date.now());
    const target = projects[0]!;
    useProjects.setState({ projects });
    const call = vi.spyOn(rpc, 'call').mockRejectedValue(new Error('denied'));
    await expect(useProjects.getState().setTrusted(target.id, !target.trusted)).rejects.toThrow('denied');
    expect(call.mock.calls[0]![0]).toBe('trust.set');
    expect(useProjects.getState().projects.find((p) => p.id === target.id)!.trusted).toBe(target.trusted);
  });
});
