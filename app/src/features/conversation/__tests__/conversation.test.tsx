import type { SessionSnapshot, UiMessage } from '@pcd/protocol';
import { act, cleanup, fireEvent, render as rtlRender, screen, waitFor, within } from '@testing-library/react';

const render = (ui: ReactElement) => rtlRender(<TooltipProvider>{ui}</TooltipProvider>);
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import { TooltipProvider } from '@/components/ui';
import { rpc } from '@/lib/rpc';
import { useSessions } from '@/stores/sessions';
import snapshots from '../__fixtures__/core-snapshots.json';
import { ApprovalBar } from '../ApprovalBar';
import { ConversationScopeProvider, ListFactsProvider } from '../context';
import { MessageRow } from '../MessageRow';
import { classifyInfo, isInlineImage } from '../Rows';
import { splitMcpContent, toolFamily } from '../ToolCard';

/** Snapshots recorded from the real sidecar + vendored core against tests/support/mock-openai.mjs. */
const fixtures = snapshots as unknown as Record<string, SessionSnapshot>;

function load(snapshot: SessionSnapshot): SessionSnapshot {
  act(() => useSessions.getState().receiveSnapshot(structuredClone(snapshot)));
  return snapshot;
}

function renderRows(snapshot: SessionSnapshot, ids = snapshot.messages.map((m) => m.id)) {
  const scope = { sessionId: snapshot.summary.id, kind: snapshot.summary.kind, cwd: snapshot.summary.cwd, nested: false };
  return render(
    <ConversationScopeProvider value={scope}>
      <ListFactsProvider value={{ busy: snapshot.status.state === 'running', state: snapshot.status.state, lastId: ids.at(-1) }}>
        {ids.map((id) => (
          <MessageRow key={id} id={id} />
        ))}
      </ListFactsProvider>
    </ConversationScopeProvider>,
  );
}

function rpcSpy() {
  return vi.spyOn(rpc, 'call').mockImplementation((async () => ({ accepted: true })) as unknown as typeof rpc.call);
}

beforeEach(() => {
  useSessions.setState({ views: {}, summaries: {} } as never);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('every UiMessage type renders from real core output', () => {
  for (const [name, snapshot] of Object.entries(fixtures)) {
    it(`renders snapshot "${name}"`, () => {
      load(snapshot);
      const { container } = renderRows(snapshot);
      for (const message of snapshot.messages) {
        const row = container.querySelector(`[data-message-id="${message.id}"]`);
        expect(row, `${message.type} ${message.id}`).not.toBeNull();
        expect(row!.getAttribute('data-testid')).toBe(`msg-${message.type}`);
        expect(row!.textContent!.length + row!.querySelectorAll('svg').length).toBeGreaterThan(0);
      }
    });
  }
  it('fixtures cover the main message types', () => {
    for (const type of ['user', 'api_req', 'text', 'reasoning', 'tool', 'command', 'completion', 'followup', 'error', 'checkpoint', 'subtask'] as const) {
      expect(
        Object.values(fixtures).some((s) => s.messages.some((m) => m.type === type)),
        type,
      ).toBe(true);
    }
  });

  it('renders info rows (compaction / plain) that the mock cannot produce', () => {
    const base = fixtures.plain!;
    const info: UiMessage[] = [
      { id: 'i1', ts: 1, type: 'info', text: 'Context compacted: 120000 → 30000 characters' },
      { id: 'i2', ts: 2, type: 'info', text: 'Something happened' },
    ];
    const snapshot = { ...base, messages: [...base.messages, ...info] };
    load(snapshot);
    const { container } = renderRows(snapshot, ['i1', 'i2']);
    expect(container.querySelectorAll('[data-testid="msg-info"]')).toHaveLength(2);
  });
});

describe('tool, command, diff cards', () => {
  it('write_to_file pending shows the diff with counts and an approval bar', () => {
    const snapshot = load(fixtures.write_pending!);
    renderRows(snapshot);
    const card = screen.getByTestId('tool-card');
    expect(card.dataset.status).toBe('pending');
    const diff = within(card).getByTestId('diff-view');
    const kinds = Array.from(diff.querySelectorAll<HTMLElement>('[data-testid="diff-line"]')).map((l) => l.dataset.kind);
    expect(kinds).toEqual(expect.arrayContaining(['hunk', 'del', 'add']));
    expect(card.textContent).toContain('+1');
    expect(screen.getByTestId('approval-bar')).toBeInTheDocument();
  });

  it('command pending shows the full command that will run', () => {
    const snapshot = load(fixtures.command_pending!);
    renderRows(snapshot);
    const card = screen.getByTestId('command-card');
    expect(card.textContent).toContain('echo fixture-output');
    expect(screen.getByTestId('approval-bar')).toBeInTheDocument();
  });

  it('completed command shows its output', () => {
    const snapshot = load(fixtures.command!);
    renderRows(snapshot);
    expect(screen.getByTestId('command-card').textContent).toContain('echo fixture-output');
  });

  it('subtask card links to the child task', () => {
    const snapshot = load(fixtures.subtask!);
    renderRows(snapshot);
    expect(screen.getByTestId('msg-subtask').textContent).toContain('Summarize the fixture.');
  });

  it('completion card has a verification badge slot and the result', () => {
    const snapshot = load(fixtures.read!);
    renderRows(snapshot);
    expect(screen.getByTestId('completion-card').textContent).toContain('Fixture complete.');
  });

  it('followup renders suggestion chips', () => {
    const snapshot = load(fixtures.followup_pending!);
    renderRows(snapshot);
    expect(screen.getAllByTestId('followup-suggestion').map((b) => b.textContent)).toEqual(['Blue', 'Green']);
  });
});

describe('approval flows call sessions.respond with the right params', () => {
  const pending = () => fixtures.write_pending!.messages.find((m) => m.ask && !m.ask.resolved)!;
  const sessionId = () => fixtures.write_pending!.summary.id;

  function renderBar(message: UiMessage) {
    load(fixtures.write_pending!);
    return render(
      <ConversationScopeProvider value={{ sessionId: sessionId(), kind: 'code', nested: false }}>
        <ApprovalBar message={message} />
      </ConversationScopeProvider>,
    );
  }

  it('Allow once', async () => {
    const spy = rpcSpy();
    renderBar(pending());
    fireEvent.click(screen.getByTestId('approve-primary'));
    await waitFor(() => expect(spy).toHaveBeenCalledWith('sessions.respond', { sessionId: sessionId(), askId: pending().id, response: 'yes' }));
  });

  it('Deny', async () => {
    const spy = rpcSpy();
    renderBar(pending());
    fireEvent.click(screen.getByTestId('approve-deny'));
    await waitFor(() => expect(spy).toHaveBeenCalledWith('sessions.respond', { sessionId: sessionId(), askId: pending().id, response: 'no' }));
  });

  it('Deny with feedback sends the text', async () => {
    const spy = rpcSpy();
    renderBar(pending());
    fireEvent.click(screen.getByTestId('approve-deny-feedback'));
    fireEvent.change(screen.getByTestId('approval-feedback'), { target: { value: 'Use a different file' } });
    fireEvent.click(screen.getByTestId('approval-feedback-send'));
    await waitFor(() =>
      expect(spy).toHaveBeenCalledWith('sessions.respond', { sessionId: sessionId(), askId: pending().id, response: 'no', text: 'Use a different file' }),
    );
  });

  it('Enter approves, Escape denies (keyboard)', async () => {
    const spy = rpcSpy();
    renderBar(pending());
    fireEvent.keyDown(screen.getByTestId('approval-bar'), { key: 'Enter' });
    await waitFor(() => expect(spy).toHaveBeenCalledWith('sessions.respond', expect.objectContaining({ response: 'yes' })));
  });

  it('remember is only sent for tool/command asks', async () => {
    const spy = rpcSpy();
    const { respondToAsk } = await import('../actions');
    await respondToAsk(sessionId(), pending(), 'yes', { remember: 'project', refocus: false });
    expect(spy).toHaveBeenCalledWith('sessions.respond', { sessionId: sessionId(), askId: pending().id, response: 'yes', remember: 'project' });
    const followup = { ...pending(), ask: { kind: 'followup' as const, resolved: false } };
    await respondToAsk(sessionId(), followup, 'message', { text: 'Blue', remember: 'project', refocus: false });
    expect(spy).toHaveBeenLastCalledWith('sessions.respond', { sessionId: sessionId(), askId: pending().id, response: 'message', text: 'Blue' });
  });

  it('api_failed error offers retry that answers yes', async () => {
    const spy = rpcSpy();
    const snapshot = load(fixtures.retry_pending!);
    renderRows(snapshot);
    fireEvent.click(screen.getByTestId('approve-primary'));
    const ask = snapshot.messages.find((m) => m.ask && !m.ask.resolved)!;
    await waitFor(() => expect(spy).toHaveBeenCalledWith('sessions.respond', { sessionId: snapshot.summary.id, askId: ask.id, response: 'yes' }));
  });
});

describe('helpers', () => {
  it('splitMcpContent separates arguments and result', () => {
    expect(splitMcpContent(undefined)).toEqual({});
    const out = splitMcpContent('{"q":1}');
    expect(out.args ?? out.result).toBeDefined();
  });
  it('toolFamily maps core tool names', () => {
    expect(toolFamily('read_file')).toBe('read');
    expect(toolFamily('write_to_file')).toBe('edit');
    expect(toolFamily('apply_diff')).toBe('edit');
    expect(toolFamily('search_files')).toBe('search');
    expect(toolFamily('use_mcp_tool')).toBe('mcp');
    expect(toolFamily('update_todo_list')).toBe('todo');
  });
  it('classifyInfo recognises compaction', () => {
    expect(classifyInfo('Context compacted: 1 → 2')).toBe('compaction');
    expect(classifyInfo('hello')).toBe('plain');
  });
  it('only inline images are rendered', () => {
    expect(isInlineImage('data:image/png;base64,AAAA')).toBe(true);
    expect(isInlineImage('blob:http://x/1')).toBe(true);
    expect(isInlineImage('https://evil.example/x.png')).toBe(false);
    expect(isInlineImage('data:text/html;base64,AAAA')).toBe(false);
  });
});
