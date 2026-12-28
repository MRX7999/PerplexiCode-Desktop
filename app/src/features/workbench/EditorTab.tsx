import { AlertTriangle, ArrowDownToLine, ExternalLink, FileCode2, Lock, RefreshCw, Save, Search, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Compartment, createEditorExtensions, EditorState, EditorView, loadLanguageExtensionForPath, openSearchPanel, scrollToLine } from '@/lib/codemirror';
import { rpc } from '@/lib/rpc';
import { revealInFolder } from '@/lib/shell';
import { toast } from '@/stores/toasts';
import { useWorkbenchStore } from './store';
import { workbenchStrings } from './strings';

interface EditorTabProps {
  sessionId: string;
  cwd?: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function isMac(): boolean {
  return typeof navigator !== 'undefined' && /mac/i.test(navigator.platform || navigator.userAgent);
}

function joinPath(root: string, rel: string): string {
  const sep = root.includes('\\') ? '\\' : '/';
  return `${root.replace(/[\\/]+$/, '')}${sep}${rel.replace(/^[\\/]+/, '').replace(/\//g, sep)}`;
}

export function EditorTab({ sessionId, cwd }: EditorTabProps) {
  const t = workbenchStrings.useT();
  const tabs = useWorkbenchStore((s) => s.tabs);
  const activeFilePath = useWorkbenchStore((s) => s.activeFilePath);
  const pendingLine = useWorkbenchStore((s) => s.pendingLine);
  const agentEditingPaths = useWorkbenchStore((s) => s.agentEditingPaths);
  const setActiveFile = useWorkbenchStore((s) => s.setActiveFile);
  const closeFile = useWorkbenchStore((s) => s.closeFile);
  const updateTabContent = useWorkbenchStore((s) => s.updateTabContent);
  const setTabState = useWorkbenchStore((s) => s.setTabState);
  const markTabSaved = useWorkbenchStore((s) => s.markTabSaved);
  const clearPendingLine = useWorkbenchStore((s) => s.clearPendingLine);

  const activeTab = useMemo(() => tabs.find((tab) => tab.path === activeFilePath) ?? null, [tabs, activeFilePath]);

  const [saving, setSaving] = useState(false);
  const [goToLineOpen, setGoToLineOpen] = useState(false);
  const [lineInput, setLineInput] = useState('');

  const editorHostRef = useRef<HTMLDivElement>(null);
  const lineInputRef = useRef<HTMLInputElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const readOnlyCompRef = useRef(new Compartment());
  const languageCompRef = useRef(new Compartment());
  const activePathRef = useRef<string | null>(null);
  const suppressChangeRef = useRef(false);

  useEffect(() => {
    if (goToLineOpen) {
      lineInputRef.current?.focus();
    }
  }, [goToLineOpen]);

  const effectiveRoot = activeTab?.root || cwd;
  const isAgentEditing = Boolean(activeTab && agentEditingPaths[activeTab.path]);
  const isReadOnly = Boolean(!activeTab || activeTab.virtual || activeTab.truncated || activeTab.binary || activeTab.tooLarge || isAgentEditing);

  const inFlightRef = useRef<Set<string>>(new Set());

  const loadFile = useCallback(
    async (path: string, root: string) => {
      if (inFlightRef.current.has(path)) return;
      inFlightRef.current.add(path);
      try {
        const res = await rpc.call('fs.read', { root, path });
        setTabState(path, {
          loading: false,
          content: res.content,
          savedContent: res.content,
          binary: res.binary,
          truncated: res.truncated,
          tooLarge: false,
          size: res.size,
          dirty: false,
          externalChanged: false,
          error: undefined,
        });
      } catch (err) {
        const code = (err as { code?: string } | null)?.code;
        if (code === 'too_large') {
          setTabState(path, {
            loading: false,
            tooLarge: true,
            error: undefined,
          });
        } else {
          setTabState(path, {
            loading: false,
            tooLarge: false,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      } finally {
        inFlightRef.current.delete(path);
      }
    },
    [setTabState],
  );

  // Load active tab when marked loading
  const pendingLoadPath = activeTab && !activeTab.virtual && activeTab.loading ? activeTab.path : null;
  useEffect(() => {
    if (!pendingLoadPath || !effectiveRoot) return;
    void loadFile(pendingLoadPath, effectiveRoot);
  }, [pendingLoadPath, effectiveRoot, loadFile]);

  // Reload open files when agent finishes a file_edit event
  useEffect(() => {
    return rpc.on('session.event', (payload) => {
      if (payload.sessionId !== sessionId) return;
      if (payload.event.type !== 'file_edit') return;
      const editedPath = payload.event.path.replace(/\\/g, '/').replace(/^\.\//, '');
      const currentTab = useWorkbenchStore.getState().tabs.find((tab) => tab.path === editedPath);
      if (!currentTab || currentTab.virtual) return;
      const root = currentTab.root || cwd;
      if (!root) return;
      if (currentTab.dirty) {
        setTabState(editedPath, { externalChanged: true });
      } else {
        void loadFile(editedPath, root);
      }
    });
  }, [sessionId, cwd, loadFile, setTabState]);

  const handleSave = useCallback(async () => {
    const state = useWorkbenchStore.getState();
    const tab = state.tabs.find((item) => item.path === state.activeFilePath);
    if (!tab || tab.virtual || tab.binary || tab.truncated) return;
    if (state.agentEditingPaths[tab.path]) return;
    const root = tab.root || cwd;
    if (!root) return;

    setSaving(true);
    try {
      await rpc.call('fs.write', { root, path: tab.path, content: tab.content });
      markTabSaved(tab.path, tab.content);
      toast.success(t('saved'), tab.path);
    } catch (err) {
      toast.error(err, t('saveFailed'));
    } finally {
      setSaving(false);
    }
  }, [cwd, markTabSaved, t]);

  const handleSaveRef = useRef(handleSave);
  handleSaveRef.current = handleSave;

  // Mount / rebuild CodeMirror EditorView when switching active file or finishing load
  useEffect(() => {
    const host = editorHostRef.current;
    if (!host || !activeTab || activeTab.loading || activeTab.binary || activeTab.tooLarge || activeTab.error) {
      viewRef.current?.destroy();
      viewRef.current = null;
      activePathRef.current = null;
      return;
    }

    const readOnlyComp = readOnlyCompRef.current;
    const languageComp = languageCompRef.current;
    const state = EditorState.create({
      doc: activeTab.content,
      extensions: createEditorExtensions({
        readOnly: isReadOnly,
        readOnlyCompartment: readOnlyComp,
        languageCompartment: languageComp,
        onChange: (next) => {
          if (suppressChangeRef.current) return;
          updateTabContent(activeTab.path, next);
        },
        onSave: () => {
          void handleSaveRef.current();
        },
        onGoToLine: () => {
          setGoToLineOpen(true);
        },
      }),
    });

    const view = new EditorView({ state, parent: host });
    viewRef.current = view;
    activePathRef.current = activeTab.path;

    let cancelled = false;
    void loadLanguageExtensionForPath(activeTab.path).then((langExt) => {
      if (cancelled || viewRef.current !== view) return;
      view.dispatch({ effects: languageComp.reconfigure(langExt) });
    });

    return () => {
      cancelled = true;
      view.destroy();
      viewRef.current = null;
      activePathRef.current = null;
    };
    // Rebuild only when switching files or transitioning out of loading/binary/error
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab?.path, activeTab?.loading, activeTab?.binary, activeTab?.error]);

  // Keep read-only compartment synced dynamically without destroying editor
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: readOnlyCompRef.current.reconfigure(EditorState.readOnly.of(isReadOnly)),
    });
  }, [isReadOnly]);

  // Sync external reload content into the live CodeMirror document
  const activeTabPath = activeTab?.path;
  const activeTabContent = activeTab?.content;
  useEffect(() => {
    const view = viewRef.current;
    if (!view || !activeTabPath || activeTabContent === undefined || activePathRef.current !== activeTabPath) return;
    const currentDoc = view.state.doc.toString();
    if (currentDoc !== activeTabContent) {
      suppressChangeRef.current = true;
      view.dispatch({
        changes: { from: 0, to: currentDoc.length, insert: activeTabContent },
      });
      suppressChangeRef.current = false;
    }
  }, [activeTabPath, activeTabContent]);

  // Handle pending go-to-line requests
  useEffect(() => {
    const view = viewRef.current;
    if (!view || !pendingLine || !activeTab || pendingLine.path !== activeTab.path) return;
    scrollToLine(view, pendingLine.line);
    clearPendingLine();
  }, [pendingLine, activeTab, clearPendingLine]);

  const submitGoToLine = () => {
    const view = viewRef.current;
    const lineNum = Number.parseInt(lineInput.trim(), 10);
    if (view && Number.isFinite(lineNum) && lineNum > 0) {
      scrollToLine(view, lineNum);
    }
    setGoToLineOpen(false);
    setLineInput('');
  };

  if (tabs.length === 0 || !activeTab) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-6 text-center text-secondary">
        <FileCode2 className="mb-2 h-8 w-8 text-muted" aria-hidden="true" />
        <p className="text-sm font-medium text-primary">{t('noOpenFiles')}</p>
        <p className="mt-1 max-w-[260px] text-xs text-muted">{t('noOpenFilesHint')}</p>
      </div>
    );
  }

  const saveShortcut = isMac() ? '⌘S' : 'Ctrl+S';

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Open file tabs */}
      <div role="tablist" aria-label={t('openFilesAria')} className="flex items-center gap-0.5 overflow-x-auto border-b border-matte bg-header px-1.5 py-1">
        {tabs.map((tab) => {
          const name = tab.path.split('/').pop() ?? tab.path;
          const isActive = tab.path === activeTab.path;
          return (
            <div
              key={tab.path}
              title={tab.path}
              className={`group flex max-w-[180px] shrink-0 items-center gap-0.5 rounded-chip pr-1 text-xs transition-colors ${
                isActive ? 'bg-card text-primary shadow-xs border border-matte' : 'text-secondary hover:bg-hover hover:text-primary'
              }`}
            >
              <button
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveFile(tab.path)}
                className="flex min-w-0 flex-1 items-center gap-1.5 px-2 py-1 text-left"
              >
                {tab.dirty && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" aria-label={t('unsavedChangesAria')} />}
                <span className="truncate font-mono text-[11px]">{name}</span>
              </button>
              <button
                type="button"
                aria-label={t('closeTab')}
                onClick={() => closeFile(tab.path)}
                className="rounded p-0.5 text-muted opacity-70 hover:bg-pill-hover hover:text-primary hover:opacity-100"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          );
        })}
      </div>

      {/* File path + action bar */}
      <div className="flex items-center justify-between gap-2 border-b border-matte px-2.5 py-1.5 text-xs">
        <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-secondary" title={activeTab.path}>
          {activeTab.path}
        </span>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => {
              if (viewRef.current) openSearchPanel(viewRef.current);
            }}
            disabled={activeTab.binary || activeTab.loading}
            title={t('search')}
            aria-label={t('search')}
            className="rounded-chip p-1 text-secondary hover:bg-hover hover:text-primary disabled:opacity-40"
          >
            <Search className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setGoToLineOpen((v) => !v)}
            disabled={activeTab.binary || activeTab.loading}
            title={t('goToLine')}
            aria-label={t('goToLine')}
            className="rounded-chip p-1 text-secondary hover:bg-hover hover:text-primary disabled:opacity-40"
          >
            <ArrowDownToLine className="h-3.5 w-3.5" />
          </button>
          {!activeTab.virtual && (
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={!activeTab.dirty || isReadOnly || saving}
              title={`${t('save')} (${saveShortcut})`}
              className="inline-flex items-center gap-1 rounded-chip border border-matte bg-pill px-2 py-0.5 text-[11px] font-medium text-primary hover:bg-pill-hover disabled:opacity-40"
            >
              <Save className="h-3 w-3" />
              <span>{t('save')}</span>
              <span className="text-muted">{saveShortcut}</span>
            </button>
          )}
        </div>
      </div>

      {/* Go to line inline bar */}
      {goToLineOpen && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitGoToLine();
          }}
          className="flex items-center gap-1.5 border-b border-matte bg-header px-2.5 py-1.5 text-xs"
        >
          <input
            ref={lineInputRef}
            type="number"
            min={1}
            value={lineInput}
            onChange={(e) => setLineInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                setGoToLineOpen(false);
                viewRef.current?.focus();
              }
            }}
            placeholder={t('goToLinePlaceholder')}
            aria-label={t('goToLine')}
            className="w-32 rounded-chip border border-matte bg-code px-2 py-0.5 text-xs text-primary focus:border-focus focus:outline-none"
          />
          <button type="submit" className="rounded-chip bg-accent-soft px-2 py-0.5 text-xs font-medium text-accent hover:bg-pill-hover">
            {t('go')}
          </button>
          <button
            type="button"
            aria-label={t('closeTab')}
            onClick={() => {
              setGoToLineOpen(false);
              viewRef.current?.focus();
            }}
            className="ml-auto rounded p-0.5 text-muted hover:text-primary"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </form>
      )}

      {/* Status banners */}
      {isAgentEditing && (
        <div className="flex items-center gap-2 border-b border-matte bg-warning-soft px-3 py-1.5 text-xs text-warning">
          <Lock className="h-3.5 w-3.5 shrink-0" />
          <span>{t('agentEditingBanner')}</span>
        </div>
      )}
      {activeTab.externalChanged && (
        <div className="flex items-center justify-between gap-2 border-b border-matte bg-accent-soft px-3 py-1.5 text-xs text-primary">
          <span className="truncate">{t('externalChangedBanner')}</span>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => {
                if (effectiveRoot) void loadFile(activeTab.path, effectiveRoot);
              }}
              className="inline-flex items-center gap-1 rounded-chip bg-card px-2 py-0.5 text-[11px] font-medium text-primary hover:bg-hover"
            >
              <RefreshCw className="h-3 w-3" />
              {t('reloadFile')}
            </button>
            <button
              type="button"
              onClick={() => setTabState(activeTab.path, { externalChanged: false })}
              className="rounded-chip px-2 py-0.5 text-[11px] text-secondary hover:bg-hover hover:text-primary"
            >
              {t('keepLocal')}
            </button>
          </div>
        </div>
      )}
      {activeTab.truncated && !activeTab.binary && (
        <div className="flex items-center gap-2 border-b border-matte bg-warning-soft px-3 py-1.5 text-xs text-warning">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>{t('truncatedBanner', { size: formatBytes(activeTab.size) })}</span>
        </div>
      )}
      {activeTab.virtual && (
        <div className="flex items-center gap-2 border-b border-matte bg-header px-3 py-1 text-[11px] text-secondary">
          <Lock className="h-3 w-3 shrink-0" />
          <span>{t('virtualBanner')}</span>
        </div>
      )}

      {/* Editor body */}
      <div className="relative flex-1 overflow-hidden bg-code">
        {activeTab.loading ? (
          <div className="flex h-full items-center justify-center text-xs text-muted">{t('loadingFile')}</div>
        ) : activeTab.error ? (
          <div className="p-4">
            <div className="rounded-control border border-matte bg-danger-soft p-3 text-xs text-danger">{activeTab.error}</div>
          </div>
        ) : activeTab.tooLarge ? (
          <div className="flex h-full flex-col items-center justify-center p-6 text-center">
            <AlertTriangle className="mb-2 h-8 w-8 text-warning" />
            <p className="text-sm font-medium text-primary">{t('tooLargeTitle')}</p>
            <p className="mt-1 max-w-[260px] text-xs text-secondary">{t('tooLargeHint')}</p>
            {effectiveRoot && (
              <button
                type="button"
                onClick={() => void revealInFolder(joinPath(effectiveRoot, activeTab.path))}
                className="mt-3 inline-flex items-center gap-1.5 rounded-control border border-matte bg-pill px-3 py-1.5 text-xs text-primary hover:bg-pill-hover"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                {t('revealInFinder')}
              </button>
            )}
          </div>
        ) : activeTab.binary ? (
          <div className="flex h-full flex-col items-center justify-center p-6 text-center">
            <AlertTriangle className="mb-2 h-8 w-8 text-warning" />
            <p className="text-sm font-medium text-primary">{t('binaryFileTitle')}</p>
            <p className="mt-1 max-w-[260px] text-xs text-secondary">{t('binaryFileHint', { size: formatBytes(activeTab.size) })}</p>
            {effectiveRoot && (
              <button
                type="button"
                onClick={() => void revealInFolder(joinPath(effectiveRoot, activeTab.path))}
                className="mt-3 inline-flex items-center gap-1.5 rounded-control border border-matte bg-pill px-3 py-1.5 text-xs text-primary hover:bg-pill-hover"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                {t('revealInFinder')}
              </button>
            )}
          </div>
        ) : (
          <div ref={editorHostRef} className="h-full w-full overflow-hidden" />
        )}
      </div>
    </div>
  );
}
