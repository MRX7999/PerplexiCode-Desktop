import { FileCode2, FolderTree, GitCompareArrows, Terminal } from 'lucide-react';
import { useEffect, type KeyboardEvent } from 'react';
import { rpc } from '@/lib/rpc';
import { useSessionSummary } from '@/stores/sessions';
import { useUi } from '@/stores/ui';
import { ChangesTab } from './ChangesTab';
import { EditorTab } from './EditorTab';
import { FilesTab } from './FilesTab';
import { useWorkbenchStore, type WorkbenchTab } from './store';
import { workbenchStrings } from './strings';
import { TerminalTab } from './TerminalTab';

export interface WorkbenchPanelProps {
  sessionId?: string;
}

const WRITE_TOOLS = new Set(['write_to_file', 'apply_diff', 'edit_file', 'create_file', 'replace_in_file', 'insert_content']);

const TAB_ORDER: WorkbenchTab[] = ['files', 'editor', 'changes', 'terminal'];

export function WorkbenchPanel({ sessionId }: WorkbenchPanelProps) {
  const t = workbenchStrings.useT();
  const summary = useSessionSummary(sessionId);
  const activeTab = useWorkbenchStore((s) => s.activeTab);
  const setActiveTab = useWorkbenchStore((s) => s.setActiveTab);
  const openTabsCount = useWorkbenchStore((s) => s.tabs.length);
  const dirtyCount = useWorkbenchStore((s) => s.tabs.filter((tab) => tab.dirty).length);
  const setAgentEditing = useWorkbenchStore((s) => s.setAgentEditing);
  const setRightPanelWidth = useUi((s) => s.setRightPanelWidth);

  // Track which file the agent is currently editing so EditorTab switches to read-only
  useEffect(() => {
    if (!sessionId) return;
    let activeWritePath: string | null = null;
    return rpc.on('session.event', (payload) => {
      if (payload.sessionId !== sessionId) return;
      const ev = payload.event;
      if (ev.type === 'tool_start' && WRITE_TOOLS.has(ev.tool.toLowerCase())) {
        const p = ev.params.path || ev.params.file_path;
        if (p) {
          activeWritePath = p;
          setAgentEditing(p, true);
        }
      } else if (ev.type === 'tool_end' && activeWritePath) {
        setAgentEditing(activeWritePath, false);
        activeWritePath = null;
      } else if (ev.type === 'file_edit') {
        setAgentEditing(ev.path, false);
        if (activeWritePath === ev.path) activeWritePath = null;
      }
    });
  }, [sessionId, setAgentEditing]);

  const handleTabKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const idx = TAB_ORDER.indexOf(activeTab);
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      setActiveTab(TAB_ORDER[(idx + 1) % TAB_ORDER.length]!);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      setActiveTab(TAB_ORDER[(idx - 1 + TAB_ORDER.length) % TAB_ORDER.length]!);
    }
  };

  const startResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = useUi.getState().rightPanelWidth;
    const onMove = (ev: PointerEvent) => {
      setRightPanelWidth(startWidth + (startX - ev.clientX));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const tabMeta: Array<{ id: WorkbenchTab; label: string; icon: typeof FolderTree; badge?: number }> = [
    { id: 'files', label: t('tabFiles'), icon: FolderTree },
    { id: 'editor', label: t('tabEditor'), icon: FileCode2, badge: dirtyCount || openTabsCount || undefined },
    { id: 'changes', label: t('tabChanges'), icon: GitCompareArrows },
    { id: 'terminal', label: t('tabTerminal'), icon: Terminal },
  ];

  const cwd = summary?.cwd;

  return (
    <section
      data-testid="workbench-panel"
      aria-label={t('panelTitle')}
      className="relative flex h-full w-full flex-col overflow-hidden border-l border-matte bg-canvas-elevated"
    >
      {/* Left-edge resize handle */}
      <div
        role="separator"
        aria-orientation="vertical"
        onPointerDown={startResize}
        className="absolute inset-y-0 left-0 z-10 w-1 cursor-col-resize bg-transparent transition-colors hover:bg-accent/50"
      />

      {/* Top tab bar */}
      <div
        role="tablist"
        aria-label={t('panelTitle')}
        onKeyDown={handleTabKeyDown}
        className="flex shrink-0 items-center gap-1 border-b border-matte bg-header px-2 py-1.5"
      >
        {tabMeta.map(({ id, label, icon: Icon, badge }) => {
          const selected = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              data-testid={`workbench-tab-${id}`}
              aria-selected={selected}
              onClick={() => setActiveTab(id)}
              className={`inline-flex items-center gap-1.5 rounded-chip px-2.5 py-1 text-xs font-medium transition-colors ${
                selected ? 'bg-card text-primary shadow-xs border border-matte' : 'text-secondary hover:bg-hover hover:text-primary'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{label}</span>
              {badge !== undefined && badge > 0 && <span className="rounded-pill bg-accent-soft px-1.5 text-[10px] font-mono text-accent">{badge}</span>}
            </button>
          );
        })}
      </div>

      {/* Active tab content */}
      <div role="tabpanel" className="min-h-0 flex-1 overflow-hidden">
        {!sessionId ? (
          <div className="flex h-full items-center justify-center p-6 text-center text-xs text-muted">{t('noWorkspace')}</div>
        ) : activeTab === 'files' ? (
          <FilesTab sessionId={sessionId} cwd={cwd} />
        ) : activeTab === 'editor' ? (
          <EditorTab sessionId={sessionId} cwd={cwd} />
        ) : activeTab === 'changes' ? (
          <ChangesTab sessionId={sessionId} cwd={cwd} />
        ) : (
          <TerminalTab sessionId={sessionId} />
        )}
      </div>
    </section>
  );
}
