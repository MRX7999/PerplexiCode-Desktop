import type { UiMessage } from '@pcd/protocol';
import { clsx } from 'clsx';
import { AlertTriangle, ChevronRight, Copy, SquareTerminal } from 'lucide-react';
import { memo, useLayoutEffect, useMemo, useRef, type CSSProperties, type ReactNode } from 'react';
import { Badge, IconButton, Spinner } from '@/components/ui';
import { copyText } from '@/lib/markdown-view';
import { toast } from '@/stores/toasts';
import { parseAnsi, type AnsiSegment } from './ansi';
import { strings } from './strings';
import { cardStatus, StatusChip } from './ToolCard';
import { useExpanded } from './uiState';

/** Output longer than this is shown from its tail (the core already truncates in the middle). */
const MAX_OUTPUT = 60_000;

function segmentStyle(segment: AnsiSegment): CSSProperties | undefined {
  const s = segment.style;
  if (!s.fg && !s.bg && !s.bold && !s.dim && !s.italic && !s.underline && !s.inverse) return undefined;
  const fg = s.inverse ? (s.bg ?? 'var(--pc-matte-code)') : s.fg;
  const bg = s.inverse ? (s.fg ?? 'var(--pc-text-primary)') : s.bg;
  return {
    color: fg,
    backgroundColor: bg,
    fontWeight: s.bold ? 600 : undefined,
    opacity: s.dim ? 0.7 : undefined,
    fontStyle: s.italic ? 'italic' : undefined,
    textDecoration: s.underline ? 'underline' : undefined,
  };
}

export function AnsiOutput({ text, follow }: { text: string; follow: boolean }) {
  const t = strings.useT();
  const ref = useRef<HTMLPreElement>(null);
  const clipped = text.length > MAX_OUTPUT;
  const segments = useMemo(() => parseAnsi(clipped ? text.slice(-MAX_OUTPUT) : text), [text, clipped]);
  const pinned = useRef(true);

  useLayoutEffect(() => {
    const el = ref.current;
    if (el && follow && pinned.current) el.scrollTop = el.scrollHeight;
  }, [segments, follow]);

  return (
    <pre
      ref={ref}
      data-testid="command-output"
      // Scrollable output must be reachable by keyboard (WCAG 2.1.1, axe scrollable-region-focusable).
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
      tabIndex={0}
      aria-label={t('commandOutput')}
      onScroll={(event) => {
        const el = event.currentTarget;
        pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
      }}
      className="max-h-[340px] overflow-auto whitespace-pre-wrap break-words bg-code px-3 py-2 font-mono text-[12px] leading-[1.55] text-primary"
    >
      {clipped && (
        <span className="text-muted">
          {t('outputClipped')}
          {'\n'}
        </span>
      )}
      {segments.map((segment, i) => (
        <span key={i} style={segmentStyle(segment)}>
          {segment.text}
        </span>
      ))}
    </pre>
  );
}

export const CommandCard = memo(function CommandCard({ message, children }: { message: UiMessage; children?: ReactNode }) {
  const t = strings.useT();
  const command = message.command ?? { command: message.text ?? '' };
  const status = cardStatus(message);
  const running = Boolean(command.running) || status === 'running';
  const exitCode = command.exitCode;
  const failed = !running && exitCode !== undefined && exitCode !== null && exitCode !== 0;
  const output = command.output ?? '';
  const [open, toggle] = useExpanded(message.id, running || failed || status === 'pending');
  const copyCommand = async () => {
    if (await copyText(command.command)) toast.success(t('copied'));
  };

  return (
    <section
      data-testid="command-card"
      data-status={running ? 'running' : status}
      className={clsx(
        'overflow-hidden rounded-card border bg-card',
        status === 'pending'
          ? 'border-[color-mix(in_srgb,var(--pc-warning)_45%,transparent)]'
          : failed || status === 'error'
            ? 'border-[color-mix(in_srgb,var(--pc-danger)_35%,transparent)]'
            : 'border-matte',
      )}
      aria-label={t('commandLabel')}
    >
      <div className="flex items-start gap-2 px-2.5 py-1.5">
        <button
          type="button"
          onClick={output ? toggle : undefined}
          disabled={!output}
          aria-expanded={output ? open : undefined}
          aria-label={output ? (open ? t('hideOutput') : t('showOutput')) : undefined}
          className="mt-[5px] shrink-0 rounded-chip text-muted disabled:opacity-40"
        >
          <ChevronRight size={13} className={clsx('transition-transform', open && output && 'rotate-90')} />
        </button>
        <SquareTerminal size={14} className="mt-[5px] shrink-0 text-secondary" />
        <div className="min-w-0 flex-1 py-[3px]">
          <code data-testid="command-text" className="block whitespace-pre-wrap break-all font-mono text-[12.5px] text-primary">
            <span className="select-none text-muted">$ </span>
            {command.command}
          </code>
          {command.cwd && <div className="mt-0.5 truncate font-mono text-[11px] text-muted">{command.cwd}</div>}
        </div>
        <div className="flex shrink-0 items-center gap-1.5 pt-0.5">
          {running && (
            <Badge tone="info" icon={<Spinner size={11} label={t('statusRunning')} />}>
              {t('statusRunning')}
            </Badge>
          )}
          {!running && command.unconfirmed && (
            <Badge tone="warning" icon={<AlertTriangle size={11} />}>
              {t('outcomeUnconfirmed')}
            </Badge>
          )}
          {!running && exitCode !== undefined && (
            <Badge tone={exitCode === 0 ? 'success' : 'danger'}>{exitCode === null ? t('exitKilled') : t('exitCode', { code: exitCode })}</Badge>
          )}
          {!running && <StatusChip status={status} autoApproved={message.ask?.autoApproved} />}
          <IconButton size="xs" label={t('copyCommand')} icon={<Copy size={12} />} onClick={() => void copyCommand()} />
        </div>
      </div>
      {open && output && (
        <div className="border-t border-matte">
          <AnsiOutput text={output} follow={running} />
        </div>
      )}
      {children && <div className="border-t border-matte px-3 py-2">{children}</div>}
    </section>
  );
});
