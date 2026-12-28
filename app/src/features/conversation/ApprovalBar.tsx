import type { AskKind, UiMessage } from '@pcd/protocol';
import { Check, ChevronDown, MessageSquareX, Play, RotateCw, X } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Kbd, matchesShortcut, usePlatform } from '@/components/ui/kbd';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from '@/components/ui/overlay';
import { useSessionStatus } from '@/stores/sessions';
import { respondToAsk, type RememberScope } from './actions';
import { useScope } from './context';
import { strings } from './strings';

type Key = Parameters<ReturnType<typeof strings.useT>>[0];

interface KindConfig {
  primary: Key;
  /** Label of the "no" button; null = no secondary action. */
  secondary: Key | null;
  /** Response of the secondary button. */
  feedbackLabel?: Key;
  /** 'no' = deny with feedback (approvals); 'message' = guidance that continues the task. */
  feedbackResponse?: 'no' | 'message';
  remember?: boolean;
}

export function kindConfig(kind: AskKind, message: UiMessage): KindConfig {
  switch (kind) {
    case 'tool':
      return {
        primary: message.tool?.diff ? 'askSave' : 'askApprove',
        secondary: 'askDeny',
        feedbackLabel: 'askDenyFeedback',
        feedbackResponse: 'no',
        remember: true,
      };
    case 'command':
      return { primary: 'askRun', secondary: 'askDeny', feedbackLabel: 'askDenyFeedback', feedbackResponse: 'no', remember: true };
    case 'mode_switch':
      return { primary: 'askSwitchMode', secondary: 'askDeny', feedbackLabel: 'askDenyFeedback', feedbackResponse: 'no' };
    case 'new_task':
      return { primary: 'askStartSubtask', secondary: 'askDeny', feedbackLabel: 'askDenyFeedback', feedbackResponse: 'no' };
    case 'request_limit':
      return { primary: 'askContinue', secondary: 'askStop', feedbackLabel: 'askGuide', feedbackResponse: 'message' };
    case 'mistake_limit':
      return { primary: 'askProceed', secondary: 'askStop', feedbackLabel: 'askGuide', feedbackResponse: 'message' };
    case 'api_failed':
      return { primary: 'askRetry', secondary: 'askStop' };
    case 'resume_task':
      return { primary: 'askResume', secondary: null };
    case 'completion_result':
      return { primary: 'askAccept', secondary: null, feedbackLabel: 'askFeedback', feedbackResponse: 'message' };
    case 'followup':
      return { primary: 'askAnswer', secondary: null };
  }
}

function primaryIcon(kind: AskKind) {
  if (kind === 'command') return <Play size={14} />;
  if (kind === 'api_failed') return <RotateCw size={14} />;
  return <Check size={14} />;
}

function isTextField(element: Element | null): boolean {
  if (!element) return false;
  const tag = element.tagName;
  return tag === 'TEXTAREA' || tag === 'INPUT' || (element as HTMLElement).isContentEditable;
}

/**
 * Inline approval bar under the asking message. Keyboard: Enter approves and Esc denies while the
 * focus is not in a text field; ⌘/Ctrl+Enter approves from anywhere except a non-empty text field.
 */
export function ApprovalBar({ message }: { message: UiMessage }) {
  const t = strings.useT();
  const { sessionId } = useScope();
  const platform = usePlatform();
  const status = useSessionStatus(sessionId);
  const kind = message.ask!.kind;
  const config = kindConfig(kind, message);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string>();
  const primaryRef = useRef<HTMLButtonElement>(null);
  const feedbackRef = useRef<HTMLTextAreaElement>(null);
  // The current ask of the task gets the keyboard; others (parallel subtasks) only buttons.
  const isCurrent = !status?.askId || status.askId === message.id;

  const act = async (response: 'yes' | 'no' | 'message', options: { text?: string; remember?: RememberScope } = {}) => {
    if (busy) return;
    setBusy(true);
    const ok = await respondToAsk(sessionId, message, response, options);
    if (!ok) setBusy(false);
  };

  useEffect(() => {
    if (!isCurrent) return;
    // Take focus only when nobody else has it (do not steal it from the composer).
    if (document.activeElement === document.body || document.activeElement === null) primaryRef.current?.focus({ preventScroll: true });
  }, [isCurrent]);

  useEffect(() => {
    if (!isCurrent || feedback !== undefined) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return;
      const active = document.activeElement;
      const inText = isTextField(active);
      if (matchesShortcut(event, 'mod+enter', platform)) {
        if (inText && (active as HTMLTextAreaElement).value?.trim()) return;
        event.preventDefault();
        void act('yes');
      } else if (event.key === 'Enter' && !event.shiftKey && !event.altKey && !event.metaKey && !event.ctrlKey) {
        if (inText || (active && active.tagName === 'BUTTON' && active !== primaryRef.current)) return;
        if (active && active.closest('[role="menu"]')) return;
        event.preventDefault();
        void act('yes');
      } else if (event.key === 'Escape' && config.secondary && !inText) {
        if (active && active.closest('[role="menu"],[role="dialog"]')) return;
        event.preventDefault();
        void act('no');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  useEffect(() => {
    if (feedback !== undefined) feedbackRef.current?.focus();
  }, [feedback !== undefined]); // eslint-disable-line react-hooks/exhaustive-deps

  const submitFeedback = () => {
    const text = feedback?.trim();
    if (!text) return;
    void act(config.feedbackResponse ?? 'no', { text });
  };

  const onFeedbackKey = (event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey || !event.shiftKey)) {
      event.preventDefault();
      submitFeedback();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setFeedback(undefined);
    }
  };

  if (feedback !== undefined) {
    return (
      <div data-testid="approval-bar" className="flex flex-col gap-2">
        <label className="text-[12px] font-medium text-secondary" htmlFor={`fb-${message.id}`}>
          {t(config.feedbackLabel ?? 'askDenyFeedback')}
        </label>
        <textarea
          id={`fb-${message.id}`}
          ref={feedbackRef}
          data-testid="approval-feedback"
          rows={2}
          value={feedback}
          onChange={(event) => setFeedback(event.target.value)}
          onKeyDown={onFeedbackKey}
          placeholder={t(config.feedbackResponse === 'message' ? 'askGuidePlaceholder' : 'askFeedbackPlaceholder')}
          className="w-full resize-none rounded-chip border border-glass-border-subtle bg-card px-2.5 py-1.5 text-[13px] text-primary outline-none placeholder:text-muted focus:border-[var(--pc-focus)]"
        />
        <div className="flex justify-end gap-2">
          <Button size="sm" variant="ghost" onClick={() => setFeedback(undefined)}>
            {t('cancel')}
          </Button>
          <Button
            size="sm"
            variant={config.feedbackResponse === 'message' ? 'secondary' : 'danger'}
            loading={busy}
            disabled={!feedback.trim()}
            onClick={submitFeedback}
            data-testid="approval-feedback-send"
          >
            {t(config.feedbackResponse === 'message' ? 'askSendGuidance' : 'askDenyAndSend')}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div data-testid="approval-bar" role="group" aria-label={t('askGroupLabel')} className="flex flex-wrap items-center gap-2">
      <div className="flex items-center">
        <Button
          ref={primaryRef}
          variant="primary"
          size="sm"
          icon={primaryIcon(kind)}
          loading={busy}
          onClick={() => void act('yes')}
          data-testid="approve-primary"
          className={config.remember ? 'rounded-r-none' : undefined}
        >
          {t(config.primary)}
        </Button>
        {config.remember && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                disabled={busy}
                aria-label={t('askRememberMenu')}
                data-testid="approve-remember"
                className="pc-opal inline-flex h-7 items-center rounded-r-chip border-l border-[color-mix(in_srgb,var(--pc-text-on-accent)_18%,transparent)] px-1.5 disabled:opacity-45"
              >
                <ChevronDown size={14} />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuLabel>{t('askRememberTitle')}</DropdownMenuLabel>
              {(['session', 'project', 'user'] as const).map((scope) => (
                <DropdownMenuItem key={scope} onSelect={() => void act('yes', { remember: scope })}>
                  <span data-testid={`remember-${scope}`} className="flex flex-col">
                    <span>{t(scope === 'session' ? 'rememberSession' : scope === 'project' ? 'rememberProject' : 'rememberAlways')}</span>
                    <span className="text-[11.5px] text-muted">
                      {t(scope === 'session' ? 'rememberSessionHint' : scope === 'project' ? 'rememberProjectHint' : 'rememberAlwaysHint')}
                    </span>
                  </span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      {config.secondary && (
        <Button size="sm" variant="secondary" icon={<X size={14} />} disabled={busy} onClick={() => void act('no')} data-testid="approve-deny">
          {t(config.secondary)}
        </Button>
      )}
      {config.feedbackLabel && (
        <Button
          size="sm"
          variant="ghost"
          icon={<MessageSquareX size={14} />}
          disabled={busy}
          onClick={() => setFeedback('')}
          data-testid="approve-deny-feedback"
        >
          {t(config.feedbackLabel)}
        </Button>
      )}
      {isCurrent && (
        <span className="ml-auto hidden items-center gap-1.5 text-[11.5px] text-muted sm:flex">
          <Kbd keys="enter" /> {t(config.primary)}
          {config.secondary && (
            <>
              <span className="mx-1" aria-hidden>
                ·
              </span>
              <Kbd keys="esc" /> {t(config.secondary)}
            </>
          )}
        </span>
      )}
    </div>
  );
}
