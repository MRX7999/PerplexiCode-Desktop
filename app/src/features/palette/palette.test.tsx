import type { Project, SessionSummary } from '@pcd/protocol';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { useProjects } from '@/stores/projects';
import { useSessions } from '@/stores/sessions';
import { useUi } from '@/stores/ui';
import { CommandPalette } from './CommandPalette';

if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}
if (typeof Element !== 'undefined' && !Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = () => {};
}

function makeSummary(overrides: Partial<SessionSummary> & Pick<SessionSummary, 'id' | 'kind' | 'title'>): SessionSummary {
  return {
    cwd: '/tmp/scratch',
    mode: 'ask',
    selection: { baseModelId: 'turbo', thinking: false },
    permissionMode: 'default',
    fullAuto: false,
    worktree: false,
    state: 'idle',
    pinned: false,
    archived: false,
    createdAt: 1000,
    updatedAt: 1500,
    requestCount: 1,
    live: false,
    ...overrides,
  };
}

const SESSIONS: SessionSummary[] = [
  makeSummary({ id: 's-chat-old', kind: 'chat', title: 'Older chat thread', createdAt: 1000, updatedAt: 1500 }),
  makeSummary({ id: 's-chat-new', kind: 'chat', title: 'Latest architecture Q&A', createdAt: 2000, updatedAt: 5000 }),
  makeSummary({
    id: 's-code-1',
    kind: 'code',
    title: 'Refactor diff parser',
    cwd: '/tmp/repo',
    mode: 'code',
    selection: { baseModelId: 'claude55sonnet', thinking: false },
    createdAt: 3000,
    updatedAt: 4000,
  }),
];

const PROJECTS: Project[] = [
  {
    id: 'proj-1',
    name: 'PerplexiCode',
    path: '/tmp/perplexicode',
    instructions: '',
    pinned: false,
    trusted: true,
    createdAt: 1000,
    updatedAt: 2000,
  },
];

describe('CommandPalette', () => {
  beforeEach(() => {
    useSessions.getState().receiveList(SESSIONS);
    useProjects.getState().receive(PROJECTS);
    useUi.setState({
      paletteOpen: true,
      tab: 'chat',
      page: { name: 'workspace' },
      activeSession: {},
      sidebarCollapsed: false,
      rightPanelOpen: true,
      theme: 'dark',
    });
  });

  it('renders sessions grouped by tab (recent first), projects, actions, and settings', () => {
    render(<CommandPalette />);
    expect(screen.getByTestId('command-palette')).toBeInTheDocument();
    expect(screen.getByText('Chat sessions')).toBeInTheDocument();
    expect(screen.getByText('Code sessions')).toBeInTheDocument();
    expect(screen.getByText('Projects')).toBeInTheDocument();
    expect(screen.getByText('Actions')).toBeInTheDocument();
    expect(screen.getByText('Settings')).toBeInTheDocument();

    const newer = screen.getByText('Latest architecture Q&A');
    const older = screen.getByText('Older chat thread');
    expect(newer.compareDocumentPosition(older) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('filters results and opens selected session', () => {
    render(<CommandPalette />);
    const input = screen.getByTestId('palette-input');
    fireEvent.change(input, { target: { value: 'diff parser' } });
    const item = screen.getByText('Refactor diff parser');
    fireEvent.click(item);

    expect(useUi.getState().paletteOpen).toBe(false);
    expect(useUi.getState().tab).toBe('code');
    expect(useUi.getState().activeSession.code).toBe('s-code-1');
  });

  it('executes actions such as opening settings sections and toggling sidebar', () => {
    render(<CommandPalette />);
    fireEvent.click(screen.getByText('Settings: Accounts'));
    expect(useUi.getState().page).toEqual({ name: 'settings', section: 'accounts' });
    expect(useUi.getState().paletteOpen).toBe(false);

    act(() => {
      useUi.getState().setPaletteOpen(true);
    });
    fireEvent.click(screen.getByText('Toggle sidebar'));
    expect(useUi.getState().sidebarCollapsed).toBe(true);
  });
});
