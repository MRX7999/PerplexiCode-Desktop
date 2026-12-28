import type { SubtaskSummary, UiMessage, VerificationStatus } from '@pcd/protocol';
import { clsx } from 'clsx';
import { CheckCircle2, ChevronRight, CircleHelp, Copy, Play, SendHorizontal, Sparkles } from 'lucide-react';
import { memo, useState, type FormEvent } from 'react';
import { Badge, Button, IconButton, StatusDot, Tooltip, type BadgeTone } from '@/components/ui';
import { copyText, MarkdownView } from '@/lib/markdown-view';
import { useMessageIds, useSessionStatus, useSessionView } from '@/stores/sessions';
import { toast } from '@/stores/toasts';
import { isPendingAsk, respondToAsk, sendText } from './actions';
import { useVerification } from './activity';
import { ConversationScopeProvider, useScope } from './context';
import { MessageRow } from './MessageRow';
import { toolTitle } from './coreText';
import { strings } from './strings';
import { useExpanded } from './uiState';

const VERIFY_TONE: Record<VerificationStatus, BadgeTone> = {
  verified: 'success',
  needs_review: 'warning',
  failed: 'danger',
  blocked: 'danger',
  no_changes: 'neutral',
};

export function VerifyBadge({ status, detail }: { status: VerificationStatus; detail?: string }) {
  const t = strings.useT();
  const label = t(`verify_${status}`);
  const badge = (
    <span data-testid="verify-badge" data-verify={status} className="inline-flex">
      <Badge tone={VERIFY_TONE[status]}>{label}</Badge>
    </span>
  );
  return detail ? <Tooltip content={detail}>{badge}</Tooltip> : badge;
}

export const CompletionCard = memo(function CompletionCard({ message }: { message: UiMessage }) {
  const t = strings.useT();
  const { sessionId, nested } = useScope();
  const live = useVerification(sessionId);
  const status = useSessionStatus(sessionId);
  const verify = nested
    ? undefined
    : (live ?? (status?.worktreeCard ? { status: status.worktreeCard.verify.status, detail: status.worktreeCard.verify.detail } : undefined));
  const command = message.command?.command;
  return (
    <section
      data-testid="completion-card"
      aria-label={t('completionTitle')}
      className="overflow-hidden rounded-card border border-[color-mix(in_srgb,var(--pc-success)_35%,transparent)] bg-card"
    >
      <header className="flex items-center gap-2 border-b border-matte bg-[color-mix(in_srgb,var(--pc-success)_8%,transparent)] px-3 py-2">
        <CheckCircle2 size={15} className="text-success" />
        <span className="flex-1 text-[13px] font-medium text-primary">{nested ? t('subtaskResult') : t('completionTitle')}</span>
        {verify && <VerifyBadge status={verify.status} detail={verify.detail} />}
      </header>
      <div className="px-3.5 py-2.5">
        <MarkdownView text={message.text ?? ''} streaming={message.partial} />
      </div>
      {command && (
        <div className="flex items-center gap-2 border-t border-matte px-3 py-2">
          <code className="min-w-0 flex-1 truncate font-mono text-[12px] text-secondary" title={command}>
            {command}
          </code>
          <IconButton
            size="xs"
            label={t('copyCommand')}
            icon={<Copy size={12} />}
            onClick={() => void copyText(command).then((ok) => ok && toast.success(t('copied')))}
          />
          {!nested && (
            <Button
              size="sm"
              variant="secondary"
              icon={<Play size={13} />}
              onClick={() => void sendText(sessionId, t('runCommandText', { command }))}
              data-testid="completion-run"
            >
              {t('runCommand')}
            </Button>
          )}
        </div>
      )}
    </section>
  );
});

export const FollowupCard = memo(function FollowupCard({ message }: { message: UiMessage }) {
  const t = strings.useT();
  const { sessionId } = useScope();
  const pending = isPendingAsk(message);
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const reply = async (text: string) => {
    if (!text.trim() || busy) return;
    setBusy(true);
    const ok = await respondToAsk(sessionId, message, 'message', { text });
    setBusy(false);
    if (ok) setAnswer('');
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void reply(answer);
  };
  return (
    <section data-testid="followup-card" aria-label={t('followupTitle')} className="flex flex-col gap-2">
      <div className="flex items-start gap-2">
        <CircleHelp size={15} className="mt-[3px] shrink-0 text-accent" />
        <div className="min-w-0 flex-1">
          <MarkdownView text={message.text ?? ''} streaming={message.partial} />
        </div>
      </div>
      {pending && (message.suggestions?.length ?? 0) > 0 && (
        <div className="flex flex-wrap gap-1.5 pl-6" role="group" aria-label={t('suggestions')}>
          {message.suggestions!.map((suggestion, i) => (
            <button
              key={i}
              type="button"
              disabled={busy}
              data-testid="followup-suggestion"
              onClick={() => void reply(suggestion.text)}
              className="max-w-full rounded-pill border border-glass-border bg-pill px-3 py-1 text-left text-[12.5px] text-primary transition-colors hover:bg-pill-hover disabled:opacity-45"
            >
              <span className="break-words">{suggestion.text}</span>
              {suggestion.mode && <span className="ml-1.5 text-[11px] text-muted">→ {suggestion.mode}</span>}
            </button>
          ))}
        </div>
      )}
      {pending && (
        <form onSubmit={submit} className="flex items-center gap-2 pl-6">
          <input
            value={answer}
            onChange={(event) => setAnswer(event.target.value)}
            placeholder={t('followupPlaceholder')}
            aria-label={t('followupAnswer')}
            data-testid="followup-answer"
            className="h-8 min-w-0 flex-1 rounded-control border border-glass-border-subtle bg-card px-2.5 text-[13px] text-primary outline-none placeholder:text-muted focus:border-[var(--pc-focus)]"
          />
          <IconButton type="submit" size="md" variant="secondary" label={t('send')} icon={<SendHorizontal size={14} />} disabled={!answer.trim() || busy} />
        </form>
      )}
    </section>
  );
});

const STATE_TONE: Record<string, BadgeTone> = {
  running: 'info',
  waiting: 'warning',
  completed: 'success',
  error: 'danger',
  aborted: 'neutral',
  idle: 'neutral',
};

function SubtaskMessages({ taskId }: { taskId: string }) {
  const t = strings.useT();
  const scope = useScope();
  const ids = useMessageIds(scope.sessionId, taskId);
  if (ids.length === 0) return <div className="px-3 py-2 text-[12.5px] text-muted">{t('subtaskEmpty')}</div>;
  return (
    <ConversationScopeProvider value={{ ...scope, taskId, nested: true }}>
      <div className="flex flex-col gap-3 px-3 py-3" role="log" aria-label={t('subtaskMessages')}>
        {ids.map((id) => (
          <MessageRow key={id} id={id} />
        ))}
      </div>
    </ConversationScopeProvider>
  );
}

/** Finds the subtask a card spawned: subtaskId from the sidecar, else the n-th subtask of the same mode. */
export function resolveSubtask(message: UiMessage, subtasks: SubtaskSummary[], cardIndex: number): SubtaskSummary | undefined {
  if (message.subtaskId) return subtasks.find((s) => s.taskId === message.subtaskId);
  return subtasks[cardIndex];
}

export const SubtaskCard = memo(function SubtaskCard({ message }: { message: UiMessage }) {
  const t = strings.useT();
  const { sessionId, taskId } = useScope();
  const view = useSessionView(sessionId);
  const list = taskId ? view?.subtaskMessages[taskId] : view?.messages;
  const cardIndex = list ? list.ids.filter((id) => list.byId[id]?.type === 'subtask').indexOf(message.id) : -1;
  const subtask = view ? resolveSubtask(message, view.subtasks, cardIndex) : undefined;
  const state =
    subtask?.state ?? (message.status === 'running' ? 'running' : message.status === 'error' ? 'error' : message.status === 'done' ? 'completed' : undefined);
  const [open, toggle] = useExpanded(message.id, false);
  const title = message.tool ? toolTitle(message.tool, t) : (subtask?.mode ?? t('subtask'));
  return (
    <section data-testid="subtask-card" aria-label={t('subtask')} className="overflow-hidden rounded-card border border-matte bg-card">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        disabled={!subtask}
        className="flex w-full items-start gap-2 px-3 py-2 text-left hover:bg-hover disabled:cursor-default disabled:hover:bg-transparent"
      >
        <ChevronRight size={13} className={clsx('mt-[3px] shrink-0 text-muted transition-transform', open && 'rotate-90', !subtask && 'opacity-40')} />
        <Sparkles size={14} className="mt-[2px] shrink-0 text-accent" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-[13px] font-medium text-primary">{t('subtaskIn', { mode: title })}</span>
            {state && (
              <Badge tone={STATE_TONE[state] ?? 'neutral'} icon={state === 'running' ? <StatusDot tone="info" pulse /> : undefined}>
                {t(`state_${state}` as 'state_running')}
              </Badge>
            )}
          </div>
          <p className={clsx('mt-0.5 whitespace-pre-wrap break-words text-[12.5px] text-secondary', !open && 'line-clamp-2')}>{message.text}</p>
        </div>
      </button>
      {open && subtask && (
        <div className="border-t border-matte bg-canvas-elevated">
          <SubtaskMessages taskId={subtask.taskId} />
        </div>
      )}
    </section>
  );
});
