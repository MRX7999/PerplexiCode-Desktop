import type { SessionSnapshot } from '@pcd/protocol';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { ArtifactsPanel } from '@/features/artifacts';
import { CoworkPanel } from '@/features/cowork';
import { useSessions } from '@/stores/sessions';
import { useUi } from '@/stores/ui';
import { parseAnsi, stripAnsi } from './ansi';
import { useWorkbenchStore, workbenchActions } from './store';
import { WorkbenchPanel } from './WorkbenchPanel';

function makeSnapshot(): SessionSnapshot {
  return {
    summary: {
      id: 'sess-1',
      kind: 'code',
      title: 'Test Session',
      cwd: '/tmp/test-workspace',
      mode: 'code',
      selection: { baseModelId: 'sonar', thinking: false },
      permissionMode: 'default',
      fullAuto: false,
      worktree: false,
      state: 'completed',
      pinned: false,
      archived: false,
      createdAt: 1000,
      updatedAt: 2000,
      requestCount: 2,
      live: true,
    },
    messages: [
      {
        id: 'm1',
        ts: 1100,
        type: 'command',
        command: {
          command: 'npm test',
          cwd: '/tmp/test-workspace',
          output: '\x1b[32mPASS\x1b[0m all tests',
          exitCode: 0,
          running: false,
        },
        meta: { durationMs: 420 },
      },
      {
        id: 'm2',
        ts: 1200,
        type: 'text',
        text: '```html title="Report Card"\n<h1>Report</h1>\n```',
      },
      {
        id: 'm3',
        ts: 1300,
        type: 'completion',
        text: 'All tasks finished cleanly.',
      },
    ],
    subtaskMessages: {},
    subtasks: [{ taskId: 'sub-1', title: 'Audit styles', mode: 'review', state: 'completed' }],
    todos: [
      { text: 'Parse unified diffs', status: 'completed' },
      { text: 'Verify themes', status: 'in_progress' },
    ],
    status: { state: 'completed', requestCount: 2 },
    checkpoints: [{ seq: 1, path: 'src/app.ts', ts: 1150, created: false }],
  };
}

describe('ansi parser', () => {
  it('parses colors and resets without raw escape codes', () => {
    const segs = parseAnsi('\x1b[1;32mOK\x1b[0m plain');
    expect(segs).toEqual([
      { text: 'OK', color: 'var(--pc-success)', bgColor: undefined, bold: true, dim: undefined, underline: undefined },
      { text: ' plain', color: undefined, bgColor: undefined, bold: undefined, dim: undefined, underline: undefined },
    ]);
    expect(stripAnsi('\x1b[31mERR\x1b[0m')).toBe('ERR');
  });
});

describe('Workbench, Artifacts, and Cowork panels', () => {
  beforeEach(() => {
    useSessions.getState().receiveSnapshot(makeSnapshot());
    useWorkbenchStore.setState({
      activeTab: 'terminal',
      tabs: [],
      activeFilePath: null,
      selectedArtifactId: null,
      selectedArtifactVersion: null,
      artifactViewMode: 'preview',
      adHocArtifacts: [],
    });
  });

  it('renders TerminalTab command log with ANSI output and exit code', () => {
    render(<WorkbenchPanel sessionId="sess-1" />);
    expect(screen.getByTestId('workbench-panel')).toBeInTheDocument();
    expect(screen.getByText('npm test')).toBeInTheDocument();
    expect(screen.getByText('PASS')).toBeInTheDocument();
    expect(screen.getByText('Exit 0')).toBeInTheDocument();
  });

  it('renders ArtifactsPanel with strictly sandboxed HTML iframe', () => {
    render(<ArtifactsPanel sessionId="sess-1" />);
    expect(screen.getByTestId('artifacts-panel')).toBeInTheDocument();
    const iframe = screen.getByTestId('artifact-sandbox-frame');
    expect(iframe.getAttribute('sandbox')).toBe('allow-scripts');
    expect(iframe.getAttribute('sandbox')).not.toContain('allow-same-origin');
    expect(iframe.getAttribute('srcdoc')).toContain("default-src 'none'");
  });

  it('renders CoworkPanel with todos progress, subtasks, working folder, files, and result', () => {
    render(<CoworkPanel sessionId="sess-1" />);
    expect(screen.getByTestId('cowork-panel')).toBeInTheDocument();
    expect(screen.getByText('/tmp/test-workspace')).toBeInTheDocument();
    expect(screen.getByText('1 / 2 completed')).toBeInTheDocument();
    expect(screen.getByText('Audit styles')).toBeInTheDocument();
    expect(screen.getByText('src/app.ts')).toBeInTheDocument();
    expect(screen.getByText('All tasks finished cleanly.')).toBeInTheDocument();
  });

  it('wires cross-feature workbenchActions to store and right panel state', () => {
    workbenchActions.openFile('src/app.ts', { line: 42 });
    expect(useWorkbenchStore.getState().activeTab).toBe('editor');
    expect(useWorkbenchStore.getState().activeFilePath).toBe('src/app.ts');
    expect(useWorkbenchStore.getState().pendingLine?.line).toBe(42);
    expect(useUi.getState().rightPanelOpen).toBe(true);

    workbenchActions.openArtifact({ title: 'Quick Note', kind: 'markdown', content: '# Hi' });
    expect(useWorkbenchStore.getState().adHocArtifacts).toHaveLength(1);
    expect(useUi.getState().rightPanelView[useUi.getState().tab]).toBe('artifacts');
  });
});
