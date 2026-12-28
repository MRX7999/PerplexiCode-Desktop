import { FolderOpen, GitBranch, GitFork, Pencil } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Badge, Button, EmptyState, FeatureBoundary, Input, Spinner, StatusDot, Tooltip } from '@/components/ui';
import { revealInFolder, isTauri } from '@/lib/shell';
import { folderName, needsAttention, toast, useProjects, useSessions, useSessionSummary, useUi, type Tab } from '@/stores';
import { errorCode } from '@/stores/util';
import { Composer, ConversationView } from './slots';
import { StartScreen } from './StartScreen';
import { shellStrings } from './strings';

function SessionTitle({ sessionId, title }: { sessionId: string; title: string }) {
  const t = shellStrings.useT();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(title);
  const configure = useSessions((s) => s.configure);
  const commit = () => {
    setEditing(false);
    const next = value.trim();
    if (!next || next === title) return;
    configure({ sessionId, title: next }).catch((error: unknown) => toast.error(error, t('renameFailed')));
  };
  if (editing) {
    return (
      <Input
        autoFocus
        value={value}
        aria-label={t('renameSession')}
        onChange={(e) => setValue(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
          if (e.key === 'Escape') {
            e.stopPropagation();
            setEditing(false);
            setValue(title);
          }
        }}
        className="pc-no-drag h-7 max-w-[420px] text-[13.5px]"
        data-testid="session-title-input"
      />
    );
  }
  return (
    <button
      type="button"
      className="pc-no-drag group flex min-w-0 items-center gap-1.5 rounded-chip px-1.5 py-0.5 text-left hover:bg-pill"
      onClick={() => {
        setValue(title);
        setEditing(true);
      }}
      aria-label={`${title || t('untitled')}, ${t('renameSession')}`}
      title={t('renameSession')}
      data-testid="session-title"
    >
      <span className="truncate text-[13.5px] font-medium text-primary">{title || t('untitled')}</span>
      <Pencil size={12} className="shrink-0 text-muted opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
    </button>
  );
}

function SessionHeader({ sessionId }: { sessionId: string }) {
  const t = shellStrings.useT();
  const summary = useSessionSummary(sessionId);
  const project = useProjects((s) => s.projects.find((p) => p.id === summary?.projectId));
  if (!summary) return null;
  const running = summary.state === 'running';
  const waiting = needsAttention(summary);
  const showFolder = summary.kind !== 'chat';
  return (
    <div className="@container flex h-11 shrink-0 items-center gap-2 border-b border-matte px-4" data-testid="session-header">
      <SessionTitle key={summary.title} sessionId={sessionId} title={summary.title} />
      {running && (
        <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[12px] text-secondary">
          <Spinner size={12} label={t('running')} />
          <span className="hidden @[620px]:inline">{t('running')}</span>
        </span>
      )}
      {waiting && (
        <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-[12px] text-warning">
          <StatusDot tone="warning" pulse label={t('waiting')} />
          <span className="hidden @[620px]:inline">{t('waiting')}</span>
        </span>
      )}
      <div className="ml-auto flex min-w-0 shrink items-center gap-1.5">
        {project && (!showFolder || project.path !== summary.cwd) && (
          <span className="hidden @[720px]:inline-flex">
            <Badge tone="accent">{project.name}</Badge>
          </span>
        )}
        {showFolder && (
          <Tooltip content={summary.cwd}>
            <button
              type="button"
              className="hidden h-6 min-w-0 items-center gap-1 rounded-pill @[480px]:inline-flex border border-glass-border-subtle bg-pill px-2 text-[12px] text-secondary hover:bg-pill-hover hover:text-primary disabled:hover:bg-pill"
              aria-label={`${t('folder')}: ${summary.cwd}`}
              disabled={!isTauri()}
              onClick={() => void revealInFolder(summary.cwd).catch(() => undefined)}
            >
              <FolderOpen size={12} />
              <span className="max-w-[160px] truncate">{folderName(summary.cwd)}</span>
            </button>
          </Tooltip>
        )}
        {showFolder && summary.branch && (
          <span
            className="hidden h-6 min-w-0 items-center gap-1 rounded-pill border @[640px]:inline-flex border-glass-border-subtle bg-pill px-2 text-[12px] text-secondary"
            aria-label={`${t('branch')}: ${summary.branch}`}
          >
            <GitBranch size={12} />
            <span className="max-w-[140px] truncate font-mono text-[11.5px]">{summary.branch}</span>
          </span>
        )}
        {summary.worktree && (
          <span className="hidden @[560px]:inline-flex">
            <Badge icon={<GitFork size={11} />}>{t('worktree')}</Badge>
          </span>
        )}
      </div>
    </div>
  );
}

function SessionPane({ tab, sessionId }: { tab: Tab; sessionId: string }) {
  const t = shellStrings.useT();
  const summary = useSessionSummary(sessionId);
  const loaded = useSessions((s) => sessionId in s.views);
  const open = useSessions((s) => s.open);
  const newSession = useUi((s) => s.newSession);
  const [failure, setFailure] = useState<{ missing: boolean; message: string } | null>(null);
  const attempt = useRef(0);

  useEffect(() => {
    if (!summary || loaded) return;
    const current = ++attempt.current;
    setFailure(null);
    open(sessionId).catch((error: unknown) => {
      if (current !== attempt.current) return;
      setFailure({ missing: errorCode(error) === 'not_found', message: error instanceof Error ? error.message : String(error) });
    });
    // Only the session id matters; summary updates must not re-open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, Boolean(summary), loaded]);

  if (!summary || failure) {
    return (
      <div className="flex flex-1 items-center justify-center">
        <EmptyState
          title={!summary || failure?.missing ? t('sessionMissing') : t('sessionLoadFailed')}
          description={summary ? failure?.message : undefined}
          action={
            <Button variant="secondary" onClick={() => newSession(tab)}>
              {tab === 'chat' ? t('newChat') : tab === 'cowork' ? t('newTask') : t('newSession')}
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="session-pane" data-session-id={sessionId}>
      <SessionHeader sessionId={sessionId} />
      <div className="relative flex min-h-0 flex-1 flex-col">
        {loaded ? (
          <FeatureBoundary name="conversation">
            <ConversationView sessionId={sessionId} />
          </FeatureBoundary>
        ) : (
          <div className="flex flex-1 items-center justify-center gap-2 text-[13px] text-secondary">
            <Spinner size={14} />
            {t('sessionOpening')}
          </div>
        )}
      </div>
      <div className="shrink-0 px-4 pb-4 pt-2">
        <div className="mx-auto w-full max-w-[var(--pc-content-max)]">
          <FeatureBoundary name="composer">
            <Composer key={sessionId} sessionId={sessionId} kind={summary.kind} cwd={summary.cwd} projectId={summary.projectId} variant="docked" />
          </FeatureBoundary>
        </div>
      </div>
    </div>
  );
}

/** Main column of a tab: the open session, or the start screen. */
export function Workspace({ tab }: { tab: Tab }) {
  const sessionId = useUi((s) => s.activeSession[tab]);
  if (!sessionId) return <StartScreen tab={tab} />;
  return <SessionPane key={sessionId} tab={tab} sessionId={sessionId} />;
}
