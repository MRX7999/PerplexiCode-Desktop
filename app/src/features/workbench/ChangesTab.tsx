import type { DiffLine, GitFileChange, GitStatus } from '@pcd/protocol';
import { ArrowLeft, Columns2, GitBranch, History, RefreshCw, RotateCcw, Rows2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { formatRelative } from '@/i18n';
import { rpc } from '@/lib/rpc';
import { buildSideBySideRows, parseUnifiedDiff, type UnifiedDiffFile } from '@/lib/unified-diff';
import { useSessions, useSessionView } from '@/stores/sessions';
import { toast } from '@/stores/toasts';
import { useWorkbenchStore } from './store';
import { workbenchStrings } from './strings';

interface ChangesTabProps {
  sessionId: string;
  cwd?: string;
}

function statusBadge(status: GitFileChange['status']): { letter: string; cls: string } {
  switch (status) {
    case 'added':
      return { letter: 'A', cls: 'bg-success-soft text-success' };
    case 'deleted':
      return { letter: 'D', cls: 'bg-danger-soft text-danger' };
    case 'renamed':
      return { letter: 'R', cls: 'bg-accent-soft text-accent' };
    case 'untracked':
      return { letter: '?', cls: 'bg-pill text-secondary' };
    case 'conflicted':
      return { letter: '!', cls: 'bg-danger-soft text-danger' };
    default:
      return { letter: 'M', cls: 'bg-warning-soft text-warning' };
  }
}

function diffLinesToUnified(lines: DiffLine[], path: string): string {
  const out = [`diff --git a/${path} b/${path}`, `--- a/${path}`, `+++ b/${path}`];
  let hasHunk = false;
  for (const line of lines) {
    if (line.type === '@') {
      hasHunk = true;
      out.push(line.text.startsWith('@@') ? line.text : `@@ -1,1 +1,1 @@ ${line.text}`);
    } else {
      if (!hasHunk) {
        hasHunk = true;
        out.push('@@ -1,1 +1,1 @@');
      }
      out.push(`${line.type}${line.text}`);
    }
  }
  return out.join('\n');
}

function DiffViewer({ files, mode }: { files: UnifiedDiffFile[]; mode: 'unified' | 'split' }) {
  const t = workbenchStrings.useT();

  if (files.length === 0) {
    return <div className="p-4 text-center text-xs text-muted">{t('noDiffHunks')}</div>;
  }

  return (
    <div className="space-y-3 p-2">
      {files.map((file, fIdx) => (
        <div key={`${file.displayPath}-${fIdx}`} className="overflow-hidden rounded-card border border-matte bg-code">
          {/* File diff header */}
          <div className="flex items-center justify-between gap-2 border-b border-matte bg-header px-3 py-1.5 text-xs">
            <span className="truncate font-mono text-[11px] font-medium text-primary">{file.displayPath}</span>
            <div className="flex shrink-0 items-center gap-2 font-mono text-[11px]">
              {file.additions > 0 && <span style={{ color: 'var(--pc-diff-add-fg)' }}>+{file.additions}</span>}
              {file.deletions > 0 && <span style={{ color: 'var(--pc-diff-del-fg)' }}>-{file.deletions}</span>}
            </div>
          </div>

          {file.status === 'renamed' && file.oldPath && (
            <div className="border-b border-matte px-3 py-1 text-[11px] text-secondary">
              {t('renamedFile', { oldPath: file.oldPath, similarity: file.similarity ?? 100 })}
            </div>
          )}

          {file.isBinary ? (
            <div className="px-3 py-3 text-xs text-muted">{t('binaryDiff')}</div>
          ) : file.hunks.length === 0 ? (
            <div className="px-3 py-3 text-xs text-muted">{t('noDiffHunks')}</div>
          ) : (
            <div className="overflow-x-auto font-mono text-[12px] leading-5">
              {file.hunks.map((hunk, hIdx) => (
                <div key={hIdx}>
                  <div className="border-y border-matte bg-header/70 px-3 py-0.5 text-[11px]" style={{ color: 'var(--pc-diff-hunk-fg)' }}>
                    {hunk.header}
                  </div>
                  {mode === 'unified' ? (
                    <table className="w-full border-collapse">
                      <tbody>
                        {hunk.lines.map((line, lIdx) => {
                          if (line.kind === 'meta') {
                            return (
                              <tr key={lIdx} className="text-[11px] text-muted">
                                <td className="w-10 select-none px-1.5 text-right" />
                                <td className="w-10 select-none px-1.5 text-right" />
                                <td className="px-2 py-0.5">{line.text}</td>
                              </tr>
                            );
                          }
                          const bg = line.kind === 'add' ? 'var(--pc-diff-add-bg)' : line.kind === 'del' ? 'var(--pc-diff-del-bg)' : undefined;
                          const fg = line.kind === 'add' ? 'var(--pc-diff-add-fg)' : line.kind === 'del' ? 'var(--pc-diff-del-fg)' : 'var(--pc-text-primary)';
                          const prefix = line.kind === 'add' ? '+' : line.kind === 'del' ? '-' : ' ';
                          return (
                            <tr key={lIdx} style={{ backgroundColor: bg }}>
                              <td className="w-10 select-none border-r border-matte px-1.5 text-right text-[11px] text-muted">{line.oldLine ?? ''}</td>
                              <td className="w-10 select-none border-r border-matte px-1.5 text-right text-[11px] text-muted">{line.newLine ?? ''}</td>
                              <td className="whitespace-pre px-2" style={{ color: fg }}>
                                <span className="mr-1.5 select-none opacity-70">{prefix}</span>
                                {line.text}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  ) : (
                    <table className="w-full table-fixed border-collapse">
                      <tbody>
                        {buildSideBySideRows(hunk).map((row, rIdx) => (
                          <tr key={rIdx}>
                            <td className="w-9 select-none border-r border-matte px-1 text-right text-[11px] text-muted">{row.left.lineNumber ?? ''}</td>
                            <td
                              className="w-1/2 whitespace-pre border-r border-matte px-2"
                              style={{
                                backgroundColor: row.left.kind === 'del' ? 'var(--pc-diff-del-bg)' : undefined,
                                color: row.left.kind === 'del' ? 'var(--pc-diff-del-fg)' : 'var(--pc-text-primary)',
                              }}
                            >
                              {row.left.text}
                            </td>
                            <td className="w-9 select-none border-r border-matte px-1 text-right text-[11px] text-muted">{row.right.lineNumber ?? ''}</td>
                            <td
                              className="w-1/2 whitespace-pre px-2"
                              style={{
                                backgroundColor: row.right.kind === 'add' ? 'var(--pc-diff-add-bg)' : undefined,
                                color: row.right.kind === 'add' ? 'var(--pc-diff-add-fg)' : 'var(--pc-text-primary)',
                              }}
                            >
                              {row.right.text}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

export function ChangesTab({ sessionId, cwd }: ChangesTabProps) {
  const t = workbenchStrings.useT();
  const view = useSessionView(sessionId);
  const rewind = useSessions((s) => s.rewind);

  const selectedDiffPath = useWorkbenchStore((s) => s.selectedDiffPath);
  const adHocDiff = useWorkbenchStore((s) => s.adHocDiff);
  const diffViewMode = useWorkbenchStore((s) => s.diffViewMode);
  const setDiffViewMode = useWorkbenchStore((s) => s.setDiffViewMode);
  const openDiff = useWorkbenchStore((s) => s.openDiff);
  const clearAdHocDiff = useWorkbenchStore((s) => s.clearAdHocDiff);

  const [status, setStatus] = useState<GitStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [selectedStaged, setSelectedStaged] = useState(false);
  const [diffText, setDiffText] = useState('');
  const [loadingDiff, setLoadingDiff] = useState(false);
  const [confirmSeq, setConfirmSeq] = useState<number | null>(null);
  const [rewindingSeq, setRewindingSeq] = useState<number | null>(null);

  const refreshStatus = useCallback(async () => {
    if (!cwd) return;
    setLoadingStatus(true);
    try {
      const next = await rpc.call('git.status', { root: cwd });
      setStatus(next);
    } catch {
      setStatus({ isRepo: false, changes: [] });
    } finally {
      setLoadingStatus(false);
    }
  }, [cwd]);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  // Auto-refresh git status on file_edit or rewind events
  useEffect(() => {
    if (!cwd) return;
    return rpc.on('session.event', (payload) => {
      if (payload.sessionId !== sessionId) return;
      if (payload.event.type === 'file_edit' || payload.event.type === 'rewind') {
        void refreshStatus();
      }
    });
  }, [cwd, sessionId, refreshStatus]);

  // Load diff for selected git file
  useEffect(() => {
    if (!cwd || !selectedDiffPath || adHocDiff) {
      setDiffText('');
      return;
    }
    let cancelled = false;
    setLoadingDiff(true);
    void rpc
      .call('git.diff', { root: cwd, path: selectedDiffPath, staged: selectedStaged })
      .then((res) => {
        if (!cancelled) setDiffText(res.unifiedDiff);
      })
      .catch(() => {
        if (!cancelled) setDiffText('');
      })
      .finally(() => {
        if (!cancelled) setLoadingDiff(false);
      });
    return () => {
      cancelled = true;
    };
  }, [cwd, selectedDiffPath, selectedStaged, adHocDiff]);

  const parsedFiles = useMemo(() => {
    if (adHocDiff) {
      const raw = typeof adHocDiff.diff === 'string' ? adHocDiff.diff : diffLinesToUnified(adHocDiff.diff, adHocDiff.path || adHocDiff.title || 'diff');
      return parseUnifiedDiff(raw);
    }
    return parseUnifiedDiff(diffText);
  }, [adHocDiff, diffText]);

  const handleRestore = async (seq: number) => {
    setRewindingSeq(seq);
    try {
      await rewind(sessionId, seq);
      toast.success(t('restoreSuccess', { seq }));
      setConfirmSeq(null);
      void refreshStatus();
    } catch (err) {
      toast.error(err, t('restoreFailed'));
    } finally {
      setRewindingSeq(null);
    }
  };

  const checkpoints = view?.checkpoints ?? [];

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Header bar: branch + unified/split toggle + refresh */}
      <div className="flex items-center justify-between gap-2 border-b border-matte px-2.5 py-1.5 text-xs">
        <div className="flex min-w-0 items-center gap-1.5">
          {adHocDiff ? (
            <button
              type="button"
              onClick={clearAdHocDiff}
              className="inline-flex items-center gap-1 rounded-chip px-1.5 py-0.5 text-xs text-secondary hover:bg-hover hover:text-primary"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>{t('backToGitStatus')}</span>
            </button>
          ) : status?.isRepo ? (
            <>
              <GitBranch className="h-3.5 w-3.5 shrink-0 text-accent" />
              <span className="truncate font-mono text-[12px] font-medium text-primary">{status.branch || 'HEAD'}</span>
              {Boolean(status.ahead) && <span className="rounded-pill bg-success-soft px-1.5 py-0.5 font-mono text-[10px] text-success">↑{status.ahead}</span>}
              {Boolean(status.behind) && (
                <span className="rounded-pill bg-warning-soft px-1.5 py-0.5 font-mono text-[10px] text-warning">↓{status.behind}</span>
              )}
            </>
          ) : (
            <span className="text-muted">{t('notAGitRepo')}</span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <div className="inline-flex rounded-chip border border-matte bg-code p-0.5">
            <button
              type="button"
              onClick={() => setDiffViewMode('unified')}
              title={t('unifiedView')}
              aria-pressed={diffViewMode === 'unified'}
              className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] ${
                diffViewMode === 'unified' ? 'bg-card text-primary shadow-xs' : 'text-secondary hover:text-primary'
              }`}
            >
              <Rows2 className="h-3 w-3" />
              {t('unifiedView')}
            </button>
            <button
              type="button"
              onClick={() => setDiffViewMode('split')}
              title={t('splitView')}
              aria-pressed={diffViewMode === 'split'}
              className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] ${
                diffViewMode === 'split' ? 'bg-card text-primary shadow-xs' : 'text-secondary hover:text-primary'
              }`}
            >
              <Columns2 className="h-3 w-3" />
              {t('splitView')}
            </button>
          </div>
          {!adHocDiff && (
            <button
              type="button"
              onClick={() => void refreshStatus()}
              disabled={loadingStatus}
              title={t('refresh')}
              aria-label={t('refresh')}
              className="rounded-chip p-1 text-secondary hover:bg-hover hover:text-primary"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingStatus ? 'animate-spin motion-reduce:animate-none' : ''}`} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Main scrollable body */}
      <div className="flex-1 overflow-y-auto">
        {adHocDiff ? (
          <DiffViewer files={parsedFiles} mode={diffViewMode} />
        ) : (
          <>
            {/* Git changed files list */}
            {status?.isRepo ? (
              status.changes.length === 0 ? (
                <div className="border-b border-matte px-4 py-6 text-center">
                  <p className="text-xs font-medium text-primary">{t('workingTreeClean')}</p>
                  <p className="mt-0.5 text-[11px] text-muted">{t('workingTreeCleanHint')}</p>
                </div>
              ) : (
                <div className="border-b border-matte">
                  <div className="px-3 py-1.5 text-[11px] font-medium uppercase tracking-wide text-muted">
                    {t('changedFiles', { count: status.changes.length })}
                  </div>
                  <ul className="max-h-52 overflow-y-auto px-1.5 pb-1.5 space-y-0.5">
                    {status.changes.map((change) => {
                      const badge = statusBadge(change.status);
                      const isSelected = selectedDiffPath === change.path && selectedStaged === change.staged;
                      return (
                        <li key={`${change.staged ? 's' : 'u'}:${change.path}`}>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedStaged(change.staged);
                              openDiff(change.path);
                            }}
                            className={`flex w-full items-center gap-2 rounded-chip px-2 py-1 text-left text-xs transition-colors ${
                              isSelected ? 'bg-accent-soft text-primary' : 'text-primary hover:bg-hover'
                            }`}
                          >
                            <span
                              className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded font-mono text-[10px] font-semibold ${badge.cls}`}
                            >
                              {badge.letter}
                            </span>
                            <span className="min-w-0 flex-1 truncate font-mono text-[11px]">{change.path}</span>
                            {change.staged && <span className="rounded bg-pill px-1 text-[10px] text-secondary">{t('staged')}</span>}
                            <span className="flex shrink-0 items-center gap-1 font-mono text-[11px]">
                              {change.additions ? <span style={{ color: 'var(--pc-diff-add-fg)' }}>+{change.additions}</span> : null}
                              {change.deletions ? <span style={{ color: 'var(--pc-diff-del-fg)' }}>-{change.deletions}</span> : null}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )
            ) : (
              <div className="border-b border-matte px-4 py-5 text-center">
                <p className="text-xs font-medium text-primary">{t('notAGitRepo')}</p>
                <p className="mt-0.5 text-[11px] text-muted">{t('notAGitRepoHint')}</p>
              </div>
            )}

            {/* Selected file diff */}
            {selectedDiffPath && (
              <div className="border-b border-matte">
                {loadingDiff ? <div className="p-4 text-center text-xs text-muted">…</div> : <DiffViewer files={parsedFiles} mode={diffViewMode} />}
              </div>
            )}

            {/* Session checkpoints */}
            <div className="p-2.5">
              <div className="mb-1.5 flex items-center gap-1.5 px-1 text-[11px] font-medium uppercase tracking-wide text-muted">
                <History className="h-3.5 w-3.5" />
                <span>{t('checkpointsHeading')}</span>
              </div>
              {checkpoints.length === 0 ? (
                <p className="px-1 text-xs text-muted">{t('noCheckpoints')}</p>
              ) : (
                <ul className="space-y-1">
                  {[...checkpoints].reverse().map((cp) => (
                    <li key={cp.seq} className="rounded-control border border-matte bg-card px-2.5 py-2 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-[11px] font-semibold text-accent">#{cp.seq}</span>
                            <span className="truncate font-mono text-[11px] text-primary">{cp.path}</span>
                            {cp.created && <span className="rounded bg-success-soft px-1 text-[10px] text-success">{t('createdBadge')}</span>}
                          </div>
                          <div className="mt-0.5 text-[11px] text-muted">{formatRelative(cp.ts)}</div>
                        </div>
                        {confirmSeq === cp.seq ? (
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              disabled={rewindingSeq === cp.seq}
                              onClick={() => void handleRestore(cp.seq)}
                              className="rounded-chip bg-danger-soft px-2 py-0.5 text-[11px] font-medium text-danger hover:opacity-90"
                            >
                              {t('restore')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmSeq(null)}
                              className="rounded-chip px-1.5 py-0.5 text-[11px] text-secondary hover:bg-hover"
                            >
                              ✕
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmSeq(cp.seq)}
                            className="inline-flex shrink-0 items-center gap-1 rounded-chip border border-matte bg-pill px-2 py-0.5 text-[11px] text-primary hover:bg-pill-hover"
                          >
                            <RotateCcw className="h-3 w-3" />
                            {t('restore')}
                          </button>
                        )}
                      </div>
                      {confirmSeq === cp.seq && <p className="mt-1.5 text-[11px] text-warning">{t('restoreConfirm', { seq: cp.seq })}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
