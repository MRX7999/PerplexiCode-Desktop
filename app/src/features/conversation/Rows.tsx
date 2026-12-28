import type { UiMessage } from '@pcd/protocol';
import { clsx } from 'clsx';
import {
  AlertTriangle,
  Brain,
  Check,
  ChevronRight,
  Clock,
  Copy,
  FileText,
  History,
  Info,
  Layers,
  Pencil,
  RefreshCw,
  RotateCcw,
  Shrink,
  Split,
  Undo2,
  Zap,
} from 'lucide-react';
import { memo, useEffect, useRef, useState } from 'react';
import { Badge, Button, ConfirmDialog, IconButton, Spinner, Tooltip } from '@/components/ui';
import { replaceComposerText } from '@/features/composer/bridge';
import { workbenchActions } from '@/features/workbench/store';
import { openExternal } from '@/lib/shell';
import { safeExternalUrl } from '@/lib/markdown';
import { copyText, MarkdownView, type CodeBlockInfo } from '@/lib/markdown-view';
import { useSessions } from '@/stores/sessions';
import { toast } from '@/stores/toasts';
import { resumeTask, sendText } from './actions';
import { useListFacts, useScope } from './context';
import { compactNumber, formatDuration } from './format';
import { useOpenAiProvider } from '@/features/composer/pickers';
import { routeText } from './coreText';
import { strings } from './strings';
import { useExpanded } from './uiState';

const ARTIFACT_KINDS: Record<string, 'markdown' | 'html' | 'mermaid' | 'svg' | 'json' | 'csv'> = {
  markdown: 'markdown',
  md: 'markdown',
  html: 'html',
  xml: 'html',
  mermaid: 'mermaid',
  svg: 'svg',
  json: 'json',
  csv: 'csv',
};

/** Only inline image data is rendered; a remote URL in a stored snapshot must not auto-load. */
export function isInlineImage(src: string): boolean {
  return /^data:image\/(png|jpe?g|gif|webp|bmp|avif);/i.test(src) || src.startsWith('blob:');
}

export function openCodeAsArtifact(block: CodeBlockInfo, title: string): void {
  const language = block.language || undefined;
  const kind = (language && ARTIFACT_KINDS[language.toLowerCase()]) || 'code';
  workbenchActions.openArtifact({ title, language, content: block.code, kind });
}

async function copyWithToast(text: string): Promise<void> {
  const t = strings.t;
  if (await copyText(text)) toast.success(t('copied'));
  else toast.error(new Error(t('copyFailed')), t('copyFailed'));
}

/** Small hover toolbar under user and assistant messages. */
function ActionBar({ children, visible }: { children: React.ReactNode; visible?: boolean }) {
  return (
    <div
      className={clsx(
        'flex items-center gap-0.5 transition-opacity duration-[var(--pc-duration)]',
        visible ? 'opacity-100' : 'opacity-0 group-hover/row:opacity-100 group-focus-within/row:opacity-100',
      )}
    >
      {children}
    </div>
  );
}

export const UserBubble = memo(function UserBubble({ message }: { message: UiMessage }) {
  const t = strings.useT();
  const { sessionId, nested } = useScope();
  const facts = useListFacts();
  const text = message.text ?? '';
  const isLast = !nested && facts.lastUserId === message.id;
  return (
    <div className="group/row flex flex-col items-end gap-1">
      {message.images && message.images.length > 0 && (
        <div className="flex flex-wrap justify-end gap-1.5">
          {message.images.filter(isInlineImage).map((src, i) => (
            <img key={i} src={src} alt={t('attachedImage', { n: i + 1 })} className="h-20 max-w-[160px] rounded-control border border-matte object-cover" />
          ))}
        </div>
      )}
      {text && (
        <div className="max-w-[85%] whitespace-pre-wrap break-words rounded-card rounded-br-chip border border-matte bg-card px-3.5 py-2 text-[14px] leading-relaxed text-primary">
          {text}
        </div>
      )}
      <ActionBar>
        <IconButton size="xs" label={t('copy')} icon={<Copy size={13} />} onClick={() => void copyWithToast(text)} />
        {isLast && !facts.busy && (
          <IconButton
            size="xs"
            label={t('editResend')}
            icon={<Pencil size={13} />}
            onClick={() => replaceComposerText(text, sessionId)}
            data-testid="msg-edit"
          />
        )}
      </ActionBar>
    </div>
  );
});

export const AssistantText = memo(function AssistantText({ message }: { message: UiMessage }) {
  const t = strings.useT();
  const { sessionId, nested } = useScope();
  const facts = useListFacts();
  const text = message.text ?? '';
  const ref = useRef<HTMLDivElement>(null);
  const isLast = !nested && facts.lastTextId === message.id;
  const canRegenerate = isLast && !facts.busy && Boolean(facts.lastUserId);
  const regenerate = () => {
    const user = facts.lastUserId ? useSessions.getState().views[sessionId]?.messages.byId[facts.lastUserId] : undefined;
    if (user?.text) void sendText(sessionId, user.text);
  };
  return (
    <div className="group/row flex flex-col gap-1">
      <div ref={ref}>
        <MarkdownView
          text={text}
          streaming={message.partial}
          citations={message.meta?.citations}
          onOpenArtifact={(block) => openCodeAsArtifact(block, block.language ? t('artifactTitleLang', { lang: block.language }) : t('artifactTitle'))}
        />
      </div>
      {message.meta?.citations && message.meta.citations.length > 0 && !message.partial && <Sources urls={message.meta.citations} />}
      {!message.partial && text && (
        <ActionBar visible={isLast}>
          <IconButton size="xs" label={t('copy')} icon={<Copy size={13} />} onClick={() => void copyWithToast(ref.current?.innerText.trim() || text)} />
          <IconButton size="xs" label={t('copyMarkdown')} icon={<FileText size={13} />} onClick={() => void copyWithToast(text)} />
          {canRegenerate && <IconButton size="xs" label={t('regenerate')} icon={<RefreshCw size={13} />} onClick={regenerate} data-testid="msg-regenerate" />}
        </ActionBar>
      )}
    </div>
  );
});

function Sources({ urls }: { urls: string[] }) {
  const t = strings.useT();
  return (
    <details className="group/src text-[12px] text-secondary">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1 rounded-chip px-1 py-0.5 hover:text-primary">
        <ChevronRight size={12} className="transition-transform group-open/src:rotate-90" />
        {t('sources', { n: urls.length })}
      </summary>
      <ol className="mt-1 flex flex-col gap-0.5 pl-5">
        {urls.map((raw, i) => {
          const url = safeExternalUrl(raw);
          return (
            <li key={i} className="truncate">
              <span className="mr-1.5 text-muted">{i + 1}.</span>
              {url ? (
                <a
                  href={url}
                  rel="noopener noreferrer"
                  data-external="true"
                  className="text-link hover:underline"
                  onClick={(event) => {
                    event.preventDefault();
                    void openExternal(url);
                  }}
                >
                  {url}
                </a>
              ) : (
                <span>{raw}</span>
              )}
            </li>
          );
        })}
      </ol>
    </details>
  );
}

/** Durations of reasoning blocks observed live (kept across row remounts). */
const reasoningDurations = new Map<string, number>();

export const Reasoning = memo(function Reasoning({ message }: { message: UiMessage }) {
  const t = strings.useT();
  const streaming = Boolean(message.partial);
  const [open, toggle] = useExpanded(message.id, false);
  const [now, setNow] = useState(() => Date.now());
  const startedRef = useRef<number>(Date.now());

  useEffect(() => {
    if (!streaming) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [streaming]);

  useEffect(() => {
    if (!streaming && !reasoningDurations.has(message.id) && Date.now() - startedRef.current > 200) {
      reasoningDurations.set(message.id, Date.now() - Math.max(message.ts, startedRef.current - 60_000));
    }
  }, [streaming, message.id, message.ts]);

  const elapsed = streaming ? now - message.ts : reasoningDurations.get(message.id);
  const label = streaming
    ? t('thinking', { time: formatDuration(Math.max(0, elapsed ?? 0)) })
    : elapsed !== undefined
      ? t('thoughtFor', { time: formatDuration(elapsed) })
      : t('thought');
  const text = message.text ?? '';
  return (
    <div className="flex flex-col">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="inline-flex w-fit items-center gap-1.5 rounded-chip px-1 py-0.5 text-[12.5px] text-secondary hover:bg-pill hover:text-primary"
      >
        <Brain size={13} className={clsx(streaming && 'pc-pulse text-accent')} />
        <span>{label}</span>
        <ChevronRight size={12} className={clsx('transition-transform', open && 'rotate-90')} />
      </button>
      {open && text && (
        <div className="ml-2 mt-1 max-h-[360px] overflow-auto border-l-2 border-glass-border-subtle pl-3 text-[13px] text-secondary">
          <MarkdownView text={text} streaming={streaming} />
        </div>
      )}
    </div>
  );
});

export const ApiReq = memo(function ApiReq({ message }: { message: UiMessage }) {
  const t = strings.useT();
  const meta = message.meta ?? {};
  const failed = message.status === 'error';
  const running = Boolean(message.partial) && !failed;
  const route = routeText(meta.routeLine, useOpenAiProvider(), t);
  const parts: string[] = [];
  if (meta.account) parts.push(meta.account);
  if (meta.promptChars !== undefined) parts.push(t('promptChars', { n: compactNumber(meta.promptChars) }));
  if (meta.durationMs !== undefined) parts.push(formatDuration(meta.durationMs));
  if (meta.followUp) parts.push(t('followUpReq'));
  const details = [
    meta.setupChars !== undefined ? t('setupChars', { n: compactNumber(meta.setupChars), m: meta.setupMessages ?? 0 }) : '',
    meta.routedRole ? t('routedRole', { role: meta.routedRole }) : '',
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <div className={clsx('flex min-w-0 flex-col gap-0.5 text-[12px]', failed ? 'text-danger' : 'text-muted')} title={details || undefined}>
      <div className="flex min-w-0 items-center gap-1.5">
        {running ? <Spinner size={12} label={t('requestRunning')} /> : failed ? <AlertTriangle size={12} /> : <Zap size={12} />}
        <span className="truncate font-medium text-secondary">{message.text || meta.model || t('request')}</span>
        {parts.length > 0 && <span className="truncate">· {parts.join(' · ')}</span>}
        {failed && <span>· {t('requestFailed')}</span>}
      </div>
      {route && (
        <div className="flex min-w-0 items-center gap-1 pl-[18px]" title={route}>
          <Split size={11} className="shrink-0" />
          <span className="truncate">{route}</span>
        </div>
      )}
    </div>
  );
});

export type InfoKind = 'compaction' | 'rotation' | 'queued' | 'review' | 'plain';

export function classifyInfo(text: string): InfoKind {
  if (/^Context auto-compacted|^Context compacted|compacted the conversation/i.test(text)) return 'compaction';
  if (/^Perplexity thread holds|Continuing in a new thread|new Perplexity thread/i.test(text)) return 'rotation';
  if (/^Message queued/i.test(text)) return 'queued';
  if (/^Cross-model review/i.test(text)) return 'review';
  return 'plain';
}

export const InfoRow = memo(function InfoRow({ message }: { message: UiMessage }) {
  const t = strings.useT();
  const text = message.text ?? '';
  const kind = classifyInfo(text);
  if (kind === 'compaction' || kind === 'rotation') {
    const Icon = kind === 'compaction' ? Shrink : Layers;
    return (
      <div className="flex items-center gap-3 py-1 text-[12px] text-muted" data-info-kind={kind}>
        <span className="h-px flex-1 bg-[var(--pc-glass-border-subtle)]" aria-hidden />
        <span className="flex max-w-[80%] items-center gap-1.5">
          <Icon size={13} className="shrink-0" />
          <span className="font-medium text-secondary">{t(kind === 'compaction' ? 'compacted' : 'threadRotated')}</span>
          <Tooltip content={text}>
            <span className="truncate">{text}</span>
          </Tooltip>
        </span>
        <span className="h-px flex-1 bg-[var(--pc-glass-border-subtle)]" aria-hidden />
      </div>
    );
  }
  if (kind === 'queued') {
    return (
      <div className="flex items-center gap-1.5 text-[12px] text-muted" data-info-kind={kind}>
        <Clock size={12} /> {t('queuedNotice')}
      </div>
    );
  }
  return (
    <div className="flex items-start gap-2 rounded-control bg-pill px-3 py-2 text-[13px] text-secondary" data-info-kind={kind}>
      <Info size={14} className="mt-0.5 shrink-0 text-info" />
      <div className="min-w-0 flex-1 whitespace-pre-wrap break-words">{text}</div>
    </div>
  );
});

export const ErrorRow = memo(function ErrorRow({ message }: { message: UiMessage }) {
  const t = strings.useT();
  const { sessionId, nested } = useScope();
  const facts = useListFacts();
  const canRetry = !nested && !message.ask && facts.lastId === message.id && (facts.state === 'error' || facts.state === 'aborted' || facts.state === 'idle');
  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-control border border-[color-mix(in_srgb,var(--pc-danger)_28%,transparent)] bg-danger-soft px-3 py-2 text-[13px] text-primary"
    >
      <AlertTriangle size={14} className="mt-0.5 shrink-0 text-danger" />
      <div className="min-w-0 flex-1 whitespace-pre-wrap break-words">{message.text || t('unknownError')}</div>
      {canRetry && (
        <Button size="sm" variant="secondary" icon={<RotateCcw size={13} />} onClick={() => void resumeTask(sessionId)} data-testid="error-retry">
          {t('retry')}
        </Button>
      )}
    </div>
  );
});

export const CheckpointRow = memo(function CheckpointRow({ message }: { message: UiMessage }) {
  const t = strings.useT();
  const { sessionId, nested } = useScope();
  const facts = useListFacts();
  const [confirm, setConfirm] = useState(false);
  const seq = message.checkpoint?.seq;
  const restored = message.checkpoint?.restored;
  return (
    <div className="group/row flex items-center gap-2 text-[12px] text-muted">
      <History size={13} className="shrink-0" />
      <span className="shrink-0">{t('checkpoint', { n: seq ?? '?' })}</span>
      {message.text && <span className="min-w-0 truncate font-mono text-[11.5px]">{message.text}</span>}
      {restored && (
        <Badge tone="success" icon={<Check size={11} />}>
          {t('restored')}
        </Badge>
      )}
      <span className="h-px min-w-6 flex-1 bg-[var(--pc-glass-border-subtle)]" aria-hidden />
      {!nested && seq !== undefined && (
        <Button
          size="sm"
          variant="ghost"
          icon={<Undo2 size={13} />}
          disabled={facts.busy}
          onClick={() => setConfirm(true)}
          data-testid="checkpoint-restore"
          className="opacity-70 group-hover/row:opacity-100"
        >
          {t('restoreHere')}
        </Button>
      )}
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={t('restoreTitle')}
        description={t('restoreDescription')}
        confirmLabel={t('restoreConfirm')}
        destructive
        onConfirm={async () => {
          try {
            await useSessions.getState().rewind(sessionId, seq!);
            toast.success(t('restoreDone'));
          } catch (error) {
            toast.error(error, t('restoreFailed'));
            throw error;
          }
        }}
      />
    </div>
  );
});
