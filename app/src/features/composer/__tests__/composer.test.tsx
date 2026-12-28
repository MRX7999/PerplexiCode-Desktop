import type { SessionSnapshot } from '@pcd/protocol';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TooltipProvider } from '@/components/ui';
import { rpc } from '@/lib/rpc';
import { useSessions } from '@/stores/sessions';
import snapshots from '@/features/conversation/__fixtures__/core-snapshots.json';
import { Composer } from '../Composer';
import { fuzzyFilter, fuzzyScore } from '../fuzzy';
import { buildSlashItems, matchSlash, parsePromptArgs } from '../slash';
import { isLargePaste, toWire, pastedTextAttachment } from '../attachments';

const snapshot = (snapshots as unknown as Record<string, SessionSnapshot>).plain!;

function spy() {
  return vi.spyOn(rpc, 'call').mockImplementation((async (method: string) => {
    if (method === 'sessions.send') return { accepted: true, queued: false };
    if (method === 'library.list') return { items: [] };
    if (method === 'mcp.list') return { servers: [] };
    if (method === 'git.status') return { isRepo: false };
    return {};
  }) as unknown as typeof rpc.call);
}

function mount() {
  act(() => useSessions.getState().receiveSnapshot(structuredClone({ ...snapshot, status: { ...snapshot.status, state: 'idle' } })));
  return render(
    <TooltipProvider>
      <Composer sessionId={snapshot.summary.id} kind="chat" />
    </TooltipProvider>,
  );
}

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Composer', () => {
  it('sends on Enter with the session id', async () => {
    const call = spy();
    mount();
    const input = screen.getByTestId('composer-input');
    expect(input).toHaveAccessibleName('Message');
    fireEvent.change(input, { target: { value: 'Hello there' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(call).toHaveBeenCalledWith('sessions.send', { sessionId: snapshot.summary.id, text: 'Hello there', attachments: undefined }));
    await waitFor(() => expect((input as HTMLTextAreaElement).value).toBe(''));
  });

  it('does not send while an IME composition is active, nor on Shift+Enter', () => {
    const call = spy();
    mount();
    const input = screen.getByTestId('composer-input');
    fireEvent.change(input, { target: { value: 'こんにちは' } });
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
    fireEvent.keyDown(input, { key: 'Enter', keyCode: 229 });
    fireEvent.keyDown(input, { key: 'Enter', shiftKey: true });
    expect(call.mock.calls.filter(([m]) => m === 'sessions.send')).toHaveLength(0);
  });

  it('send button is disabled when empty', () => {
    spy();
    mount();
    expect(screen.getByTestId('composer-send')).toBeDisabled();
  });
});

describe('slash commands', () => {
  const items = buildSlashItems({ hasSession: true, modes: [], checkpoints: [{ seq: 2, path: 'a.ts', ts: 1, created: false }], library: [], mcp: [] });
  it('matches exact commands with trailing text', () => {
    expect(matchSlash('/compact', items)?.item.id).toBe('compact');
    expect(matchSlash('/rewind 2', items)?.item.id).toBe('rewind:2');
    expect(matchSlash('/clear keep this', items)).toMatchObject({ rest: 'keep this' });
    expect(matchSlash('/nope', items)).toBeUndefined();
    expect(matchSlash('hello /compact', items)).toBeUndefined();
  });
  it('parses MCP prompt arguments', () => {
    expect(parsePromptArgs('a=1 b="two words" c=\'x\'', [{ name: 'a' }, { name: 'b' }, { name: 'c' }])).toEqual({ a: '1', b: 'two words', c: 'x' });
  });
});

describe('fuzzy and attachments', () => {
  it('scores subsequences and filters', () => {
    expect(fuzzyScore('cmp', 'src/Composer.tsx')).not.toBeNull();
    expect(fuzzyScore('zzz', 'src/Composer.tsx')).toBeNull();
    expect(fuzzyFilter(['a/b/Composer.tsx', 'x/y.ts'], 'comp', (s) => s)).toEqual(['a/b/Composer.tsx']);
  });
  it('collapses large pastes into a text attachment and strips draft fields', () => {
    expect(isLargePaste('short')).toBe(false);
    expect(isLargePaste('x\n'.repeat(100))).toBe(true);
    const att = pastedTextAttachment('body', 'Pasted text 1');
    expect(toWire([att])).toEqual([{ kind: 'text', name: 'Pasted text 1', path: undefined, dataUrl: undefined, text: 'body' }]);
  });
});
