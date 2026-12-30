import type { FsEntry } from '@pcd/protocol';
import {
  AtSign,
  ChevronDown,
  ChevronRight,
  Database,
  ExternalLink,
  File,
  FileCode,
  FileJson,
  FileText,
  Folder,
  FolderOpen,
  Globe,
  Image as ImageIcon,
  RefreshCw,
  Search,
  Terminal,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from '@/components/ui';
import { rpc } from '@/lib/rpc';
import { revealInFolder } from '@/lib/shell';
import { toast } from '@/stores/toasts';
import { useWorkbenchStore } from './store';
import { workbenchStrings } from './strings';

interface FilesTabProps {
  sessionId: string;
  cwd?: string;
}

interface FlatNode {
  entry: FsEntry;
  depth: number;
  parentPath: string;
}

function joinWorkspacePath(root: string, rel: string): string {
  const sep = root.includes('\\') ? '\\' : '/';
  const cleanRoot = root.replace(/[\\/]+$/, '');
  const cleanRel = rel.replace(/^[\\/]+/, '').replace(/\//g, sep);
  return cleanRel ? `${cleanRoot}${sep}${cleanRel}` : cleanRoot;
}

function FileTypeIcon({ entry, expanded }: { entry: FsEntry; expanded: boolean }) {
  if (entry.kind === 'dir') {
    return expanded ? (
      <FolderOpen className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
    ) : (
      <Folder className="h-3.5 w-3.5 shrink-0 text-secondary" aria-hidden="true" />
    );
  }
  const lower = entry.name.toLowerCase();
  const ext = lower.includes('.') ? lower.slice(lower.lastIndexOf('.') + 1) : '';
  switch (ext) {
    case 'ts':
    case 'tsx':
    case 'js':
    case 'jsx':
    case 'mjs':
    case 'cjs':
    case 'rs':
    case 'py':
    case 'go':
    case 'java':
    case 'c':
    case 'cpp':
    case 'h':
    case 'hpp':
    case 'php':
      return <FileCode className="h-3.5 w-3.5 shrink-0 text-info" aria-hidden="true" />;
    case 'json':
    case 'yaml':
    case 'yml':
    case 'toml':
      return <FileJson className="h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />;
    case 'html':
    case 'htm':
    case 'css':
    case 'scss':
    case 'xml':
      return <Globe className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />;
    case 'png':
    case 'jpg':
    case 'jpeg':
    case 'gif':
    case 'webp':
    case 'svg':
    case 'ico':
      return <ImageIcon className="h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />;
    case 'sql':
    case 'db':
    case 'sqlite':
      return <Database className="h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />;
    case 'sh':
    case 'bash':
    case 'zsh':
    case 'ps1':
      return <Terminal className="h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />;
    case 'md':
    case 'markdown':
    case 'txt':
    case 'csv':
      return <FileText className="h-3.5 w-3.5 shrink-0 text-secondary" aria-hidden="true" />;
    default:
      return <File className="h-3.5 w-3.5 shrink-0 text-muted" aria-hidden="true" />;
  }
}

function sortEntries(entries: FsEntry[]): FsEntry[] {
  return [...entries].sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'dir' ? -1 : 1;
    return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
  });
}

export function FilesTab({ sessionId, cwd }: FilesTabProps) {
  const t = workbenchStrings.useT();
  const openFile = useWorkbenchStore((s) => s.openFile);
  const mentionFile = useWorkbenchStore((s) => s.mentionFile);
  const activeFilePath = useWorkbenchStore((s) => s.activeFilePath);

  const [childrenByDir, setChildrenByDir] = useState<Record<string, FsEntry[]>>({});
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [loadingDirs, setLoadingDirs] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState('');
  const [searchResults, setSearchResults] = useState<string[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState(0);

  const listRef = useRef<HTMLDivElement>(null);

  const loadDir = useCallback(
    async (dirPath: string) => {
      if (!cwd) return;
      setLoadingDirs((prev) => ({ ...prev, [dirPath]: true }));
      setError(null);
      try {
        const res = await rpc.call('fs.list', { root: cwd, path: dirPath || undefined, depth: 1 });
        setChildrenByDir((prev) => ({ ...prev, [dirPath]: sortEntries(res.entries) }));
      } catch (err) {
        if (dirPath === '') {
          setError(err instanceof Error ? err.message : t('filesLoadError'));
        } else {
          toast.error(err, t('filesLoadError'));
        }
      } finally {
        setLoadingDirs((prev) => {
          const next = { ...prev };
          delete next[dirPath];
          return next;
        });
      }
    },
    [cwd, t],
  );

  // Reset and load root when cwd changes
  useEffect(() => {
    setChildrenByDir({});
    setExpanded({});
    setFilter('');
    setSearchResults(null);
    setFocusedIndex(0);
    if (cwd) {
      void loadDir('');
    }
  }, [cwd, loadDir]);

  // Refresh root + expanded folders when agent edits or creates files
  useEffect(() => {
    if (!cwd) return;
    return rpc.on('session.event', (payload) => {
      if (payload.sessionId !== sessionId) return;
      if (payload.event.type === 'file_edit' && payload.event.created) {
        void loadDir('');
      }
    });
  }, [cwd, sessionId, loadDir]);

  // Debounced workspace search when filter is active
  useEffect(() => {
    const q = filter.trim();
    if (!q || !cwd) {
      setSearchResults(null);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(() => {
      void rpc
        .call('fs.search', { root: cwd, query: q, limit: 80 })
        .then((res) => {
          if (!cancelled) setSearchResults(res.paths);
        })
        .catch(() => {
          if (!cancelled) {
            // Fallback to filtering already-loaded entries
            const lower = q.toLowerCase();
            const matches = Object.values(childrenByDir)
              .flat()
              .filter((e) => e.kind === 'file' && e.path.toLowerCase().includes(lower))
              .map((e) => e.path);
            setSearchResults(matches);
          }
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 150);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [filter, cwd, childrenByDir]);

  const toggleDir = useCallback(
    (dirPath: string) => {
      setExpanded((prev) => {
        const nextOpen = !prev[dirPath];
        if (nextOpen && !childrenByDir[dirPath]) {
          void loadDir(dirPath);
        }
        return { ...prev, [dirPath]: nextOpen };
      });
    },
    [childrenByDir, loadDir],
  );

  const flatNodes = useMemo<FlatNode[]>(() => {
    const result: FlatNode[] = [];
    const walk = (dirPath: string, depth: number) => {
      const items = childrenByDir[dirPath];
      if (!items) return;
      for (const entry of items) {
        result.push({ entry, depth, parentPath: dirPath });
        if (entry.kind === 'dir' && expanded[entry.path]) {
          walk(entry.path, depth + 1);
        }
      }
    };
    walk('', 0);
    return result;
  }, [childrenByDir, expanded]);

  const handleRefresh = useCallback(() => {
    if (!cwd) return;
    void loadDir('');
    for (const [dir, isOpen] of Object.entries(expanded)) {
      if (isOpen) void loadDir(dir);
    }
  }, [cwd, expanded, loadDir]);

  const handleReveal = useCallback(
    (relPath: string) => {
      if (!cwd) return;
      void revealInFolder(joinWorkspacePath(cwd, relPath));
    },
    [cwd],
  );

  const handleTreeKeyDown = useCallback(
    (e: KeyboardEvent<HTMLDivElement>) => {
      if (flatNodes.length === 0) return;
      const current = flatNodes[focusedIndex];
      if (!current) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setFocusedIndex((idx) => Math.min(flatNodes.length - 1, idx + 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setFocusedIndex((idx) => Math.max(0, idx - 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (current.entry.kind === 'dir') {
          if (!expanded[current.entry.path]) {
            toggleDir(current.entry.path);
          } else if (focusedIndex + 1 < flatNodes.length) {
            setFocusedIndex(focusedIndex + 1);
          }
        }
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (current.entry.kind === 'dir' && expanded[current.entry.path]) {
          toggleDir(current.entry.path);
        } else if (current.parentPath) {
          const parentIdx = flatNodes.findIndex((n) => n.entry.path === current.parentPath);
          if (parentIdx !== -1) setFocusedIndex(parentIdx);
        }
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (current.entry.kind === 'dir') {
          toggleDir(current.entry.path);
        } else {
          openFile(current.entry.path, { root: cwd });
        }
      }
    },
    [flatNodes, focusedIndex, expanded, toggleDir, openFile, cwd],
  );

  if (!cwd) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-6 text-center text-secondary">
        <Folder className="mb-2 h-8 w-8 text-muted" aria-hidden="true" />
        <p className="text-sm">{t('noWorkspace')}</p>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Toolbar: filter + refresh */}
      <div className="flex items-center gap-1.5 border-b border-matte px-2.5 py-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" aria-hidden="true" />
          <input
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && filter) {
                e.preventDefault();
                setFilter('');
              }
            }}
            placeholder={t('filterFiles')}
            aria-label={t('filterFiles')}
            className="w-full rounded-control border border-matte bg-code py-1 pl-7 pr-6 text-xs text-primary placeholder:text-muted focus:border-focus focus:outline-none"
          />
          {filter && (
            <button
              type="button"
              onClick={() => setFilter('')}
              aria-label={t('clearFilter')}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted hover:text-primary"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={handleRefresh}
          title={t('refresh')}
          aria-label={t('refresh')}
          className="rounded-control p-1.5 text-secondary transition-colors hover:bg-hover hover:text-primary"
        >
          <RefreshCw className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => handleReveal('')}
          title={t('revealWorkspaceInFinder')}
          aria-label={t('revealWorkspaceInFinder')}
          data-testid="files-reveal-workspace"
          className="rounded-control p-1.5 text-secondary transition-colors hover:bg-hover hover:text-primary"
        >
          <ExternalLink className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Tree or search results */}
      <div className="flex-1 overflow-y-auto px-1.5 py-1.5">
        {error ? (
          <div className="rounded-control border border-matte bg-danger-soft p-3 text-xs text-danger">{error}</div>
        ) : filter.trim() ? (
          searching ? (
            <div className="px-2 py-4 text-center text-xs text-muted">{t('loadingFiles')}</div>
          ) : !searchResults || searchResults.length === 0 ? (
            <div className="px-2 py-4 text-center text-xs text-muted">{t('noFilterMatches', { query: filter.trim() })}</div>
          ) : (
            <ul className="space-y-0.5" role="list">
              {searchResults.map((filePath) => {
                const name = filePath.split('/').pop() ?? filePath;
                const entry: FsEntry = { name, path: filePath, kind: 'file' };
                const isActive = activeFilePath === filePath;
                return (
                  <li
                    key={filePath}
                    className={`group flex items-center gap-1.5 rounded-chip px-2 py-1 text-xs transition-colors ${
                      isActive ? 'bg-accent-soft text-primary' : 'text-primary hover:bg-hover'
                    }`}
                  >
                    <button type="button" onClick={() => openFile(filePath, { root: cwd })} className="flex min-w-0 flex-1 items-center gap-1.5 text-left">
                      <FileTypeIcon entry={entry} expanded={false} />
                      <span className="truncate font-mono text-[12px]">{filePath}</span>
                    </button>
                    <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                      <button
                        type="button"
                        onClick={() => mentionFile(filePath, sessionId)}
                        title={t('mentionInPrompt')}
                        aria-label={t('mentionInPrompt')}
                        className="rounded p-1 text-secondary hover:bg-pill-hover hover:text-primary"
                      >
                        <AtSign className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleReveal(filePath)}
                        title={t('revealInFinder')}
                        aria-label={t('revealInFinder')}
                        className="rounded p-1 text-secondary hover:bg-pill-hover hover:text-primary"
                      >
                        <ExternalLink className="h-3 w-3" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )
        ) : loadingDirs[''] && flatNodes.length === 0 ? (
          <div className="px-2 py-4 text-center text-xs text-muted">{t('loadingFiles')}</div>
        ) : flatNodes.length === 0 ? (
          <div className="px-2 py-4 text-center text-xs text-muted">{t('noFiles')}</div>
        ) : (
          <div
            ref={listRef}
            role="tree"
            aria-label={t('tabFiles')}
            tabIndex={0}
            onKeyDown={handleTreeKeyDown}
            className="space-y-0.5 outline-none focus-visible:ring-1 focus-visible:ring-accent"
          >
            {flatNodes.map((node, index) => {
              const { entry, depth } = node;
              const isDir = entry.kind === 'dir';
              const isOpen = Boolean(expanded[entry.path]);
              const isFocused = index === focusedIndex;
              const isActive = !isDir && activeFilePath === entry.path;

              return (
                <ContextMenu key={entry.path}>
                  <ContextMenuTrigger asChild>
                    <div
                      role="treeitem"
                      aria-expanded={isDir ? isOpen : undefined}
                      aria-selected={isActive || isFocused}
                      style={{ paddingLeft: `${depth * 14 + 6}px` }}
                      className={`group flex items-center gap-1 rounded-chip pr-1.5 py-0.5 text-xs transition-colors ${
                        isActive ? 'bg-accent-soft text-primary' : isFocused ? 'bg-hover text-primary' : 'text-primary hover:bg-hover'
                      } ${entry.ignored ? 'opacity-50' : ''}`}
                    >
                      <button
                        type="button"
                        tabIndex={-1}
                        onClick={() => {
                          setFocusedIndex(index);
                          if (isDir) toggleDir(entry.path);
                          else openFile(entry.path, { root: cwd });
                        }}
                        className="flex min-w-0 flex-1 items-center gap-1 py-0.5 text-left"
                      >
                        <span className="flex h-3.5 w-3.5 shrink-0 items-center justify-center text-muted">
                          {isDir ? isOpen ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" /> : null}
                        </span>
                        <FileTypeIcon entry={entry} expanded={isOpen} />
                        <span className="min-w-0 flex-1 truncate">{entry.name}</span>
                        {loadingDirs[entry.path] && <span className="text-[10px] text-muted">…</span>}
                      </button>
                      <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                        <button
                          type="button"
                          onClick={() => mentionFile(entry.path, sessionId)}
                          title={t('mentionInPrompt')}
                          aria-label={t('mentionInPrompt')}
                          className="rounded p-1 text-secondary hover:bg-pill-hover hover:text-primary"
                        >
                          <AtSign className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReveal(entry.path)}
                          title={t('revealInFinder')}
                          aria-label={t('revealInFinder')}
                          className="rounded p-1 text-secondary hover:bg-pill-hover hover:text-primary"
                        >
                          <ExternalLink className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  </ContextMenuTrigger>
                  <ContextMenuContent>
                    <ContextMenuItem icon={<ExternalLink size={14} />} onSelect={() => handleReveal(entry.path)}>
                      {t('revealInFinder')}
                    </ContextMenuItem>
                    <ContextMenuItem icon={<AtSign size={14} />} onSelect={() => mentionFile(entry.path, sessionId)}>
                      {t('mentionInPrompt')}
                    </ContextMenuItem>
                  </ContextMenuContent>
                </ContextMenu>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
