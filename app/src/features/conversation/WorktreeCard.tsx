import type { WorktreeChangedFile, WorktreeResultCard } from '@pcd/protocol';
import { clsx } from 'clsx';
import { AlertTriangle, Check, ChevronRight, GitBranch, GitMerge, Trash2 } from 'lucide-react';
import { memo, useMemo, useState } from 'react';
import { Badge, Button, ConfirmDialog } from '@/components/ui';
import { rpc } from '@/lib/rpc';
import { useSessions } from '@/stores/sessions';
import { toast } from '@/stores/toasts';
import { VerifyBadge } from './Cards';
import { DiffView, parseUnifiedDiff } from './DiffView';
import { strings } from './strings';

const FILE_TONE: Record<WorktreeChangedFile['status'], string> = {
  added: 'text-success',
  modified: 'text-info',
  deleted: 'text-danger',
  renamed: 'text-warning',
};

/** Diff of one file out of the whole unified diff (by its "diff --git a/<path>" header). */
export function fileDiff(unified: string, path: string): string {
  const chunks = unified.split(/^(?=diff --git )/m);
  return chunks.find((chunk) => chunk.startsWith('diff --git') && (chunk.includes(` b/${path}\n`) || chunk.includes(` a/${path} `))) ?? '';
}

export const WorktreeCard = memo(function WorktreeCard({ sessionId, card }: { sessionId: string; card: WorktreeResultCard }) {
  const t = strings.useT();
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState<'apply' | 'discard' | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const lines = useMemo(
    () => (selected === null ? [] : parseUnifiedDiff(selected === '*' ? card.unifiedDiff : fileDiff(card.unifiedDiff, selected))),
    [selected, card.unifiedDiff],
  );
  const actionable = card.state === 'pending' || card.state === 'conflict';

  const run = async (action: 'apply' | 'discard') => {
    setBusy(action);
    try {
      const status = await rpc.call('sessions.worktree', { sessionId, action });
      useSessions.getState().reduce('session.status', { sessionId, status });
      if (status.worktreeCard?.state === 'conflict') toast.warning(t('worktreeConflictToast'));
      else toast.success(t(action === 'apply' ? 'worktreeApplied' : 'worktreeDiscarded'));
    } catch (error) {
      toast.error(error, t('worktreeFailed'));
      throw error;
    } finally {
      setBusy(null);
    }
  };

  return (
    <section
      data-testid="worktree-card"
      data-state={card.state}
      aria-label={t('worktreeTitle')}
      className="overflow-hidden rounded-card border border-matte bg-card"
    >
      <header className="flex flex-wrap items-center gap-2 border-b border-matte bg-header px-3 py-2">
        <GitBranch size={14} className="text-secondary" />
        <span className="text-[13px] font-medium text-primary">{t('worktreeTitle')}</span>
        <code className="truncate font-mono text-[11.5px] text-muted">{card.worktreeName}</code>
        <span className="font-mono text-[11.5px]">
          <span className="text-[var(--pc-diff-add-fg)]">+{card.totalAdditions}</span>{' '}
          <span className="text-[var(--pc-diff-del-fg)]">−{card.totalDeletions}</span>
        </span>
        <span className="flex-1" />
        <VerifyBadge status={card.verify.status} detail={card.verify.detail} />
        {card.state === 'applied' && (
          <Badge tone="success" icon={<Check size={11} />}>
            {t('worktreeStateApplied')}
          </Badge>
        )}
        {card.state === 'discarded' && <Badge tone="neutral">{t('worktreeStateDiscarded')}</Badge>}
        {card.state === 'conflict' && (
          <Badge tone="danger" icon={<AlertTriangle size={11} />}>
            {t('worktreeStateConflict')}
          </Badge>
        )}
      </header>
      <div className="px-3 py-1 text-[12px] text-muted">
        {t('worktreeSummary', { n: card.changedFiles.length, base: card.baseCommit.slice(0, 8) })}
        {card.verify.detail ? ` · ${card.verify.detail}` : ''}
      </div>
      {card.statusMessage && <div className="px-3 pb-1 text-[12.5px] text-secondary">{card.statusMessage}</div>}
      {card.state === 'conflict' && card.conflictFiles.length > 0 && (
        <div role="alert" className="mx-3 mb-2 rounded-chip bg-danger-soft px-2.5 py-1.5 text-[12.5px] text-primary">
          <div className="font-medium">{t('worktreeConflictFiles')}</div>
          <ul className="mt-0.5 font-mono text-[11.5px]">
            {card.conflictFiles.map((file) => (
              <li key={file}>{file}</li>
            ))}
          </ul>
        </div>
      )}
      <ul className="flex flex-col py-1" aria-label={t('worktreeFiles')}>
        {card.changedFiles.map((file) => (
          <li key={file.path}>
            <button
              type="button"
              aria-expanded={selected === file.path}
              onClick={() => setSelected(selected === file.path ? null : file.path)}
              className={clsx('flex w-full items-center gap-2 px-3 py-1 text-left text-[12.5px] hover:bg-hover', selected === file.path && 'bg-hover')}
            >
              <ChevronRight size={12} className={clsx('shrink-0 text-muted transition-transform', selected === file.path && 'rotate-90')} />
              <span
                className={clsx('w-4 shrink-0 font-mono text-[11px] font-semibold uppercase', FILE_TONE[file.status])}
                title={t(`fileStatus_${file.status}`)}
              >
                {file.status.charAt(0)}
              </span>
              <span className="min-w-0 flex-1 truncate font-mono text-primary">{file.path}</span>
              <span className="shrink-0 font-mono text-[11.5px]">
                <span className="text-[var(--pc-diff-add-fg)]">+{file.additions}</span> <span className="text-[var(--pc-diff-del-fg)]">−{file.deletions}</span>
              </span>
            </button>
            {selected === file.path && (
              <div className="border-y border-matte">
                <DiffView numbered={lines} label={file.path} />
              </div>
            )}
          </li>
        ))}
      </ul>
      {card.unifiedDiff && (
        <div className="px-3 pb-1">
          <Button size="sm" variant="ghost" onClick={() => setSelected(selected === '*' ? null : '*')} aria-expanded={selected === '*'}>
            {selected === '*' ? t('worktreeHideDiff') : t('worktreeShowDiff')}
          </Button>
        </div>
      )}
      {selected === '*' && (
        <div className="border-y border-matte">
          <DiffView numbered={lines} label={t('worktreeTitle')} />
        </div>
      )}
      {actionable && (
        <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-matte px-3 py-2">
          <Button
            size="sm"
            variant="secondary"
            icon={<Trash2 size={13} />}
            disabled={busy !== null}
            onClick={() => setConfirmDiscard(true)}
            data-testid="worktree-discard"
          >
            {t('worktreeDiscard')}
          </Button>
          <Button
            size="sm"
            variant="primary"
            icon={<GitMerge size={13} />}
            loading={busy === 'apply'}
            disabled={busy !== null}
            onClick={() => void run('apply').catch(() => undefined)}
            data-testid="worktree-apply"
          >
            {card.state === 'conflict' ? t('worktreeRetryApply') : t('worktreeApply')}
          </Button>
        </footer>
      )}
      <ConfirmDialog
        open={confirmDiscard}
        onOpenChange={setConfirmDiscard}
        title={t('worktreeDiscardTitle')}
        description={t('worktreeDiscardDescription')}
        confirmLabel={t('worktreeDiscard')}
        destructive
        onConfirm={() => run('discard')}
      />
    </section>
  );
});
