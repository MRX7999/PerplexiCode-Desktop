import type { SessionSnapshot } from '@pcd/protocol';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as shell from '@/lib/shell';
import { useCatalog } from '@/stores/catalog';
import { useSessions } from '@/stores/sessions';
import { useUi } from '@/stores/ui';
import { QuickEntry } from './QuickEntry';

describe('QuickEntry', () => {
  beforeEach(() => {
    useCatalog.getState().receive({
      models: [
        {
          id: 'turbo',
          label: 'Best',
          category: 'Featured',
          description: '',
          requiredPlan: 'free',
          supportsThinking: false,
          provider: 'PERPLEXITY',
          available: true,
        },
        {
          id: 'claude55sonnet',
          label: 'Claude Sonnet 5.5',
          category: 'Featured',
          description: '',
          requiredPlan: 'pro',
          supportsThinking: true,
          provider: 'ANTHROPIC',
          available: true,
        },
      ],
      modes: [
        { slug: 'ask', name: 'Ask', icon: 'ask', description: '', whenToUse: '', kinds: ['chat', 'code'] },
        { slug: 'orchestrator', name: 'Orchestrator', icon: 'orchestrator', description: '', whenToUse: '', kinds: ['cowork'] },
        { slug: 'code', name: 'Code', icon: 'code', description: '', whenToUse: '', kinds: ['code'] },
      ],
      defaultModelId: 'turbo',
    });
    useUi.setState({ tab: 'chat', activeSession: {}, folder: {} });
  });

  it('renders tab selector, model picker, mode badge, and switches tab mode', () => {
    render(<QuickEntry />);
    expect(screen.getByTestId('quick-entry')).toBeInTheDocument();
    expect(screen.getByTestId('quick-mode-badge')).toHaveTextContent('Ask');

    fireEvent.click(screen.getByTestId('quick-tab-cowork'));
    expect(screen.getByTestId('quick-mode-badge')).toHaveTextContent('Orchestrator');
  });

  it('creates a session and sends the prompt on Enter', async () => {
    const fakeSnapshot: SessionSnapshot = {
      summary: {
        id: 'sess-quick-1',
        kind: 'code',
        title: 'Fix tests',
        cwd: '/tmp/repo',
        createdAt: 1,
        updatedAt: 1,
        state: 'running',
        mode: 'code',
        selection: { baseModelId: 'claude55sonnet', thinking: false },
        permissionMode: 'default',
        fullAuto: false,
        worktree: false,
        pinned: false,
        archived: false,
        requestCount: 1,
        live: true,
      },
      messages: [],
      subtaskMessages: {},
      subtasks: [],
      todos: [],
      status: { state: 'running', requestCount: 1 },
      checkpoints: [],
    };

    const createSpy = vi.spyOn(useSessions.getState(), 'create').mockResolvedValue(fakeSnapshot);
    const sendSpy = vi.spyOn(useSessions.getState(), 'send').mockResolvedValue({ queued: false });

    try {
      render(<QuickEntry />);
      fireEvent.click(screen.getByTestId('quick-tab-code'));
      fireEvent.change(screen.getByTestId('quick-model-select'), { target: { value: 'claude55sonnet' } });
      const input = screen.getByTestId('quick-entry-input');
      fireEvent.change(input, { target: { value: 'Fix unit tests' } });
      fireEvent.keyDown(input, { key: 'Enter' });

      await waitFor(() => expect(createSpy).toHaveBeenCalledTimes(1));
      expect(createSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: 'code',
          selection: expect.objectContaining({ baseModelId: 'claude55sonnet' }),
        }),
      );
      await waitFor(() => expect(sendSpy).toHaveBeenCalledWith({ sessionId: 'sess-quick-1', text: 'Fix unit tests' }));
      expect(useUi.getState().activeSession.code).toBe('sess-quick-1');
    } finally {
      createSpy.mockRestore();
      sendSpy.mockRestore();
    }
  });

  it('calls hideQuickEntry on Escape', () => {
    const hideSpy = vi.spyOn(shell, 'hideQuickEntry').mockResolvedValue(undefined);
    try {
      render(<QuickEntry />);
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(hideSpy).toHaveBeenCalledTimes(1);
    } finally {
      hideSpy.mockRestore();
    }
  });
});
