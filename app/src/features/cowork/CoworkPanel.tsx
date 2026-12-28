import type { TaskState, TimedCoreEvent, VerificationStatus } from '@pcd/protocol';
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Circle,
  Clock,
  ExternalLink,
  Eye,
  FileCode2,
  Folder,
  FolderInput,
  GitBranch,
  Layers,
  Loader2,
  ShieldAlert,
  Sparkles,
  Terminal,
  Wrench,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { kindFromExtension } from '@/features/artifacts/extract';
import { useWorkbenchStore } from '@/features/workbench/store';
import { formatRelative } from '@/i18n';
import { rpc } from '@/lib/rpc';
import { pickFolder, revealInFolder } from '@/lib/shell';
import { listMessages, useSessions, useSessionSummary, useSessionView } from '@/stores/sessions';
import { toast } from '@/stores/toasts';
import { useUi } from '@/stores/ui';
import { coworkStrings } from './strings';

export interface CoworkPanelProps {
  sessionId?: string;
}

interface ProducedFile {
  path: string;
  created: boolean;
  added?: number;
  removed?: number;
  ts: number;
  previewable: boolean;
}

const WRITE_TOOLS = new Set(['write_to_file', 'apply_diff', 'edit_file', 'create_file', 'replace_in_file', 'insert_content']);

function normalizePath(p: string): string {
  return p.replace(/\\/g, '/').replace(/^\.\//, '').trim();
}

function stateBadgeStyle(state: TaskState): string {
  switch (state) {
    case 'running':
      return 'bg-accent-soft text-accent';
    case 'waiting':
      return 'bg-warning-soft text-warning';
    case 'completed':
      return 'bg-success-soft text-success';
    case 'error':
    case 'aborted':
      return 'bg-danger-soft text-danger';
    default:
      return 'bg-pill text-secondary';
  }
}

function verifyBadgeStyle(status: VerificationStatus): string {
  switch (status) {
    case 'verified':
      return 'bg-success-soft text-success';
    case 'needs_review':
      return 'bg-warning-soft text-warning';
    case 'failed':
    case 'blocked':
      return 'bg-danger-soft text-danger';
    default:
      return 'bg-pill text-secondary';
  }
}

export function CoworkPanel({ sessionId }: CoworkPanelProps) {
  const t = coworkStrings.useT();
  const summary = useSessionSummary(sessionId);
  const view = useSessionView(sessionId);
  const createSession = useSessions((s) => s.create);
  const openSession = useUi((s) => s.openSession);
  const openFile = useWorkbenchStore((s) => s.openFile);
  const openArtifact = useWorkbenchStore((s) => s.openArtifact);

  const [events, setEvents] = useState<TimedCoreEvent[]>([]);
  const [worktreeBusy, setWorktreeBusy] = useState<'apply' | 'discard' | null>(null);

  // Reset timeline when switching sessions, then subscribe to live session.event frames
  useEffect(() => {
    setEvents([]);
    if (!sessionId) return;
    return rpc.on('session.event', (payload) => {
      if (payload.sessionId !== sessionId) return;
      setEvents((prev) => [...prev.slice(-99), payload.event]);
    });
  }, [sessionId]);

  const todos = view?.todos ?? [];
  const subtasks = view?.subtasks ?? [];
  const completedTodos = todos.filter((item) => item.status === 'completed').length;
  const progressPct = todos.length > 0 ? Math.round((completedTodos / todos.length) * 100) : 0;

  // Produced / changed files derived from checkpoints, tool messages, and live file_edit events
  const producedFiles = useMemo<ProducedFile[]>(() => {
    const map = new Map<string, ProducedFile>();

    if (view) {
      for (const cp of view.checkpoints) {
        const p = normalizePath(cp.path);
        map.set(p, {
          path: p,
          created: cp.created,
          ts: cp.ts,
          previewable: kindFromExtension(p) !== null,
        });
      }
      const allMsgs = [...listMessages(view.messages), ...Object.values(view.subtaskMessages).flatMap((l) => listMessages(l))];
      for (const msg of allMsgs) {
        if (msg.type === 'tool' && msg.tool?.path && WRITE_TOOLS.has(msg.tool.name.toLowerCase())) {
          const p = normalizePath(msg.tool.path);
          const prev = map.get(p);
          map.set(p, {
            path: p,
            created: Boolean(msg.tool.isNewFile || prev?.created),
            added: msg.tool.added ?? prev?.added,
            removed: msg.tool.removed ?? prev?.removed,
            ts: Math.max(msg.ts, prev?.ts ?? 0),
            previewable: kindFromExtension(p) !== null,
          });
        }
      }
    }

    for (const ev of events) {
      if (ev.type === 'file_edit') {
        const p = normalizePath(ev.path);
        const prev = map.get(p);
        map.set(p, {
          path: p,
          created: ev.created || Boolean(prev?.created),
          added: ev.added,
          removed: ev.removed,
          ts: ev.ts,
          previewable: kindFromExtension(p) !== null,
        });
      }
    }

    return [...map.values()].sort((a, b) => b.ts - a.ts);
  }, [view, events]);

  // Latest completion message and verification event for the Result card
  const latestCompletion = useMemo(() => {
    if (!view) return null;
    const msgs = listMessages(view.messages);
    for (let i = msgs.length - 1; i >= 0; i -= 1) {
      if (msgs[i]?.type === 'completion' && msgs[i]?.text) return msgs[i]!;
    }
    return null;
  }, [view]);

  const latestVerification = useMemo(() => {
    for (let i = events.length - 1; i >= 0; i -= 1) {
      const ev = events[i];
      if (ev?.type === 'verification') return ev;
    }
    return null;
  }, [events]);

  const handleChangeFolder = async () => {
    try {
      const folder = await pickFolder();
      if (!folder) return;
      const snapshot = await createSession({ kind: 'cowork', cwd: folder });
      openSession('cowork', snapshot.summary.id);
      toast.success(t('folderCreated'), folder);
    } catch (err) {
      toast.error(err, t('folderCreateFailed'));
    }
  };

  const handleWorktreeAction = async (action: 'apply' | 'discard') => {
    if (!sessionId) return;
    setWorktreeBusy(action);
    try {
      const nextStatus = await rpc.call('sessions.worktree', { sessionId, action });
      useSessions.getState().reduce('session.status', { sessionId, status: nextStatus });
      toast.success(action === 'apply' ? t('worktreeApplied') : t('worktreeDiscarded'));
    } catch (err) {
      toast.error(err, t('worktreeActionFailed'));
    } finally {
      setWorktreeBusy(null);
    }
  };

  const stateLabel = (state: TaskState): string => {
    switch (state) {
      case 'running':
        return t('stateRunning');
      case 'waiting':
        return t('stateWaiting');
      case 'completed':
        return t('stateCompleted');
      case 'aborted':
        return t('stateAborted');
      case 'error':
        return t('stateError');
      default:
        return t('stateIdle');
    }
  };

  const verifyLabel = (status: VerificationStatus): string => {
    switch (status) {
      case 'verified':
        return t('verifyVerified');
      case 'needs_review':
        return t('verifyNeedsReview');
      case 'failed':
        return t('verifyFailed');
      case 'blocked':
        return t('verifyBlocked');
      default:
        return t('verifyNoChanges');
    }
  };

  const renderTimelineLabel = (ev: TimedCoreEvent): { icon: typeof Activity; text: string; tone: string } | null => {
    switch (ev.type) {
      case 'request_start':
        return { icon: Sparkles, text: t('eventRequest', { model: ev.model }), tone: 'text-accent' };
      case 'tool_start':
        return { icon: Wrench, text: t('eventTool', { tool: ev.tool }), tone: 'text-info' };
      case 'command_start':
        return { icon: Terminal, text: t('eventCommand', { command: ev.command }), tone: 'text-secondary' };
      case 'file_edit':
        return {
          icon: FileCode2,
          text: ev.created
            ? t('eventFileCreate', { path: ev.path, added: ev.added })
            : t('eventFileEdit', { path: ev.path, added: ev.added, removed: ev.removed }),
          tone: 'text-success',
        };
      case 'verification':
        return {
          icon: CheckCircle2,
          text: t('eventVerification', { status: verifyLabel(ev.status) }),
          tone: ev.status === 'verified' ? 'text-success' : 'text-warning',
        };
      case 'completion':
        return { icon: CheckCircle2, text: t('eventCompletion'), tone: 'text-success' };
      case 'denied':
        return {
          icon: ShieldAlert,
          text: t('eventDenied', { tool: ev.tool, reason: ev.reason }),
          tone: 'text-danger',
        };
      case 'banner':
        return { icon: AlertCircle, text: t('eventBanner', { label: ev.label }), tone: 'text-warning' };
      default:
        return null;
    }
  };

  const worktreeCard = view?.status.worktreeCard;

  return (
    <section
      data-testid="cowork-panel"
      aria-label={t('panelTitle')}
      className="flex h-full w-full flex-col overflow-hidden border-l border-matte bg-canvas-elevated"
    >
      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {/* 1. Working folder card */}
        <div className="rounded-card border border-matte bg-card p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-medium text-primary">
              <Folder className="h-3.5 w-3.5 text-accent" />
              <span>{t('folderHeading')}</span>
            </div>
            <div className="flex items-center gap-1">
              {summary?.cwd && (
                <button
                  type="button"
                  onClick={() => void revealInFolder(summary.cwd)}
                  title={t('revealFolder')}
                  className="inline-flex items-center gap-1 rounded-chip border border-matte bg-pill px-2 py-0.5 text-[11px] text-secondary hover:bg-pill-hover hover:text-primary"
                >
                  <ExternalLink className="h-3 w-3" />
                  {t('revealFolder')}
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleChangeFolder()}
                className="inline-flex items-center gap-1 rounded-chip border border-matte bg-pill px-2 py-0.5 text-[11px] text-primary hover:bg-pill-hover"
              >
                <FolderInput className="h-3 w-3" />
                {t('changeFolder')}
              </button>
            </div>
          </div>
          <p className="truncate rounded-chip bg-code px-2.5 py-1.5 font-mono text-[11px] text-secondary" title={summary?.cwd || ''}>
            {summary?.cwd || t('noFolder')}
          </p>
        </div>

        {/* 2. Plan & Progress (Todos) */}
        <div className="rounded-card border border-matte bg-card p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-primary">{t('progressHeading')}</span>
            {todos.length > 0 && (
              <span className="font-mono text-[11px] text-secondary">{t('progressCount', { done: completedTodos, total: todos.length })}</span>
            )}
          </div>
          {todos.length > 0 && (
            <div
              className="mb-2.5 h-1.5 w-full overflow-hidden rounded-pill bg-code"
              role="progressbar"
              aria-label={t('progressHeading')}
              aria-valuenow={progressPct}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div className="h-full rounded-pill bg-accent transition-all duration-200 motion-reduce:transition-none" style={{ width: `${progressPct}%` }} />
            </div>
          )}
          {todos.length === 0 ? (
            <p className="text-xs text-muted">{t('noTodosHint')}</p>
          ) : (
            <ul className="space-y-1.5">
              {todos.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2 text-xs">
                  {item.status === 'completed' ? (
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success" />
                  ) : item.status === 'in_progress' ? (
                    <Loader2 className="mt-0.5 h-3.5 w-3.5 shrink-0 animate-spin motion-reduce:animate-none text-accent" aria-hidden="true" />
                  ) : (
                    <Circle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted" />
                  )}
                  <span className={item.status === 'completed' ? 'text-secondary line-through' : 'text-primary'}>{item.text}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* 3. Subtasks */}
        {subtasks.length > 0 && (
          <div className="rounded-card border border-matte bg-card p-3">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-primary">
              <Layers className="h-3.5 w-3.5 text-accent" />
              <span>{t('subtasksHeading')}</span>
              <span className="ml-auto rounded-pill bg-pill px-1.5 font-mono text-[10px] text-secondary">{subtasks.length}</span>
            </div>
            <ul className="space-y-1.5">
              {subtasks.map((sub) => (
                <li key={sub.taskId} className="flex items-center justify-between gap-2 rounded-control border border-matte bg-code px-2.5 py-1.5 text-xs">
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium text-primary">{sub.title}</div>
                    <div className="mt-0.5 font-mono text-[10px] text-muted">{sub.mode}</div>
                  </div>
                  <span className={`shrink-0 rounded-pill px-2 py-0.5 text-[10px] font-medium ${stateBadgeStyle(sub.state)}`}>{stateLabel(sub.state)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* 4. Produced & changed files */}
        <div className="rounded-card border border-matte bg-card p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-primary">{t('filesHeading')}</span>
            {producedFiles.length > 0 && <span className="rounded-pill bg-pill px-1.5 font-mono text-[10px] text-secondary">{producedFiles.length}</span>}
          </div>
          {producedFiles.length === 0 ? (
            <p className="text-xs text-muted">{t('noFiles')}</p>
          ) : (
            <ul className="space-y-1">
              {producedFiles.map((file) => (
                <li key={file.path} className="flex items-center justify-between gap-2 rounded-chip px-2 py-1 text-xs hover:bg-hover">
                  <div className="min-w-0 flex-1">
                    <span className="block truncate font-mono text-[11px] text-primary" title={file.path}>
                      {file.path}
                    </span>
                    {(file.added !== undefined || file.removed !== undefined) && (
                      <span className="font-mono text-[10px]">
                        {file.added ? <span style={{ color: 'var(--pc-diff-add-fg)' }}>+{file.added} </span> : null}
                        {file.removed ? <span style={{ color: 'var(--pc-diff-del-fg)' }}>-{file.removed}</span> : null}
                      </span>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {file.previewable && (
                      <button
                        type="button"
                        onClick={() => openArtifact(`file:${file.path.toLowerCase()}`)}
                        className="inline-flex items-center gap-1 rounded-chip bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent hover:opacity-90"
                      >
                        <Eye className="h-3 w-3" />
                        {t('openArtifact')}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openFile(file.path, { root: summary?.cwd })}
                      className="inline-flex items-center gap-1 rounded-chip border border-matte bg-pill px-2 py-0.5 text-[11px] text-secondary hover:bg-pill-hover hover:text-primary"
                    >
                      <FileCode2 className="h-3 w-3" />
                      {t('openInEditor')}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* 5. Final Result Card (Worktree result card or latest completion) */}
        {worktreeCard ? (
          <div className="rounded-card border border-matte bg-card p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-medium text-primary">
                <GitBranch className="h-3.5 w-3.5 text-accent" />
                <span>{worktreeCard.worktreeName}</span>
              </div>
              <span className={`rounded-pill px-2 py-0.5 text-[10px] font-medium ${verifyBadgeStyle(worktreeCard.verify.status)}`}>
                {verifyLabel(worktreeCard.verify.status)}
              </span>
            </div>
            <div className="mb-2 flex items-center gap-2 font-mono text-[11px]">
              <span style={{ color: 'var(--pc-diff-add-fg)' }}>+{worktreeCard.totalAdditions}</span>
              <span style={{ color: 'var(--pc-diff-del-fg)' }}>-{worktreeCard.totalDeletions}</span>
              <span className="text-muted">({t('worktreeFilesCount', { count: worktreeCard.changedFiles.length })})</span>
            </div>
            {worktreeCard.statusMessage && <p className="mb-2 text-xs text-secondary">{worktreeCard.statusMessage}</p>}
            {worktreeCard.state === 'pending' && (
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={worktreeBusy !== null}
                  onClick={() => void handleWorktreeAction('apply')}
                  className="pc-opal rounded-control px-3 py-1 text-xs font-medium disabled:opacity-50"
                >
                  {t('worktreeApply')}
                </button>
                <button
                  type="button"
                  disabled={worktreeBusy !== null}
                  onClick={() => void handleWorktreeAction('discard')}
                  className="rounded-control border border-matte bg-pill px-3 py-1 text-xs text-secondary hover:bg-pill-hover hover:text-primary disabled:opacity-50"
                >
                  {t('worktreeDiscard')}
                </button>
              </div>
            )}
          </div>
        ) : latestCompletion ? (
          <div className="rounded-card border border-matte bg-card p-3">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-medium text-primary">
                <CheckCircle2 className="h-3.5 w-3.5 text-success" />
                <span>{t('resultHeading')}</span>
              </div>
              {latestVerification && (
                <span className={`rounded-pill px-2 py-0.5 text-[10px] font-medium ${verifyBadgeStyle(latestVerification.status)}`}>
                  {verifyLabel(latestVerification.status)}
                </span>
              )}
            </div>
            <p className="line-clamp-6 whitespace-pre-wrap text-xs text-secondary">{latestCompletion.text}</p>
          </div>
        ) : null}

        {/* 6. Activity Timeline */}
        <div className="rounded-card border border-matte bg-card p-3">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-primary">
            <Activity className="h-3.5 w-3.5 text-accent" />
            <span>{t('timelineHeading')}</span>
          </div>
          {events.length === 0 ? (
            <p className="text-xs text-muted">{t('noEvents')}</p>
          ) : (
            <ul className="max-h-64 space-y-1.5 overflow-y-auto">
              {[...events].reverse().map((ev) => {
                const item = renderTimelineLabel(ev);
                if (!item) return null;
                const Icon = item.icon;
                return (
                  <li key={`${ev.seq}-${ev.ts}`} className="flex items-start gap-2 text-xs">
                    <Icon className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${item.tone}`} />
                    <span className="min-w-0 flex-1 break-words text-primary">{item.text}</span>
                    <span className="inline-flex shrink-0 items-center gap-0.5 text-[10px] text-muted">
                      <Clock className="h-2.5 w-2.5" />
                      {formatRelative(ev.ts)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
