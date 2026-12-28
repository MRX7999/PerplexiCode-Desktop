import type { UiMessage } from '@pcd/protocol';
import { Check, Copy, Loader2, Search, Terminal, Trash2, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { listMessages, useSessionView } from '@/stores/sessions';
import { parseAnsi, stripAnsi } from './ansi';
import { workbenchStrings } from './strings';

interface TerminalTabProps {
  sessionId: string;
}

function formatDuration(ms?: number): string | null {
  if (ms === undefined || !Number.isFinite(ms)) return null;
  if (ms < 1000) return `${Math.round(ms)}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

export function TerminalTab({ sessionId }: TerminalTabProps) {
  const t = workbenchStrings.useT();
  const view = useSessionView(sessionId);

  const [filter, setFilter] = useState('');
  const [clearedAt, setClearedAt] = useState(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const commands = useMemo<UiMessage[]>(() => {
    if (!view) return [];
    const all: UiMessage[] = [];
    for (const msg of listMessages(view.messages)) {
      if (msg.type === 'command' && msg.command) all.push(msg);
    }
    for (const sub of Object.values(view.subtaskMessages)) {
      for (const msg of listMessages(sub)) {
        if (msg.type === 'command' && msg.command) all.push(msg);
      }
    }
    all.sort((a, b) => a.ts - b.ts);
    return all.filter((m) => m.ts >= clearedAt);
  }, [view, clearedAt]);

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return commands;
    return commands.filter((m) => {
      const cmd = m.command?.command.toLowerCase() ?? '';
      const cwd = m.command?.cwd?.toLowerCase() ?? '';
      const out = stripAnsi(m.command?.output ?? '').toLowerCase();
      return cmd.includes(q) || cwd.includes(q) || out.includes(q);
    });
  }, [commands, filter]);

  const copyText = (key: string, value: string) => {
    void navigator.clipboard?.writeText(value).then(() => {
      setCopiedId(key);
      window.setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 1400);
    });
  };

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Toolbar */}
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
            placeholder={t('terminalFilter')}
            aria-label={t('terminalFilter')}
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
          onClick={() => setClearedAt(Date.now() + 1)}
          disabled={commands.length === 0}
          title={t('clearView')}
          aria-label={t('clearView')}
          className="rounded-control p-1.5 text-secondary transition-colors hover:bg-hover hover:text-primary disabled:opacity-40"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Command log */}
      <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5">
        {filtered.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center p-6 text-center text-secondary">
            <Terminal className="mb-2 h-8 w-8 text-muted" aria-hidden="true" />
            <p className="text-sm font-medium text-primary">{t('noCommands')}</p>
            <p className="mt-1 max-w-[260px] text-xs text-muted">{t('noCommandsHint')}</p>
          </div>
        ) : (
          filtered.map((msg) => {
            const cmd = msg.command!;
            const isRunning = Boolean(cmd.running);
            const exitCode = cmd.exitCode;
            const duration = formatDuration(msg.meta?.durationMs);
            const output = cmd.output ?? '';
            const segments = parseAnsi(output);

            return (
              <div key={msg.id} className="overflow-hidden rounded-card border border-matte bg-card">
                {/* Header */}
                <div className="flex items-start justify-between gap-2 border-b border-matte bg-header px-3 py-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 font-mono text-xs text-primary">
                      <span className="select-none text-accent">$</span>
                      <span className="break-all font-medium">{cmd.command}</span>
                    </div>
                    {cmd.cwd && <div className="mt-0.5 truncate font-mono text-[11px] text-muted">{cmd.cwd}</div>}
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {duration && <span className="font-mono text-[11px] text-muted">{duration}</span>}
                    {isRunning ? (
                      <span className="inline-flex items-center gap-1 rounded-pill bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent">
                        <Loader2 className="h-3 w-3 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                        {t('running')}
                      </span>
                    ) : cmd.unconfirmed ? (
                      <span className="rounded-pill bg-warning-soft px-2 py-0.5 text-[11px] font-medium text-warning">{t('unconfirmed')}</span>
                    ) : exitCode !== undefined && exitCode !== null ? (
                      <span
                        className={`rounded-pill px-2 py-0.5 font-mono text-[11px] font-medium ${
                          exitCode === 0 ? 'bg-success-soft text-success' : 'bg-danger-soft text-danger'
                        }`}
                      >
                        {t('exitCode', { code: exitCode })}
                      </span>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => copyText(`cmd:${msg.id}`, cmd.command)}
                      title={t('copyCommand')}
                      aria-label={t('copyCommand')}
                      className="rounded p-1 text-secondary hover:bg-pill-hover hover:text-primary"
                    >
                      {copiedId === `cmd:${msg.id}` ? <Check className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>

                {/* Output */}
                <div className="relative bg-code px-3 py-2">
                  {output ? (
                    <>
                      <button
                        type="button"
                        onClick={() => copyText(`out:${msg.id}`, stripAnsi(output))}
                        title={t('copyOutput')}
                        aria-label={t('copyOutput')}
                        className="absolute right-2 top-2 rounded bg-header/90 p-1 text-secondary hover:text-primary"
                      >
                        {copiedId === `out:${msg.id}` ? <Check className="h-3 w-3 text-success" /> : <Copy className="h-3 w-3" />}
                      </button>
                      <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words pr-6 font-mono text-[12px] leading-relaxed text-primary">
                        {segments.map((seg, i) => (
                          <span
                            key={i}
                            style={{
                              color: seg.color,
                              backgroundColor: seg.bgColor,
                              fontWeight: seg.bold ? 600 : undefined,
                              opacity: seg.dim ? 0.65 : undefined,
                              textDecoration: seg.underline ? 'underline' : undefined,
                            }}
                          >
                            {seg.text}
                          </span>
                        ))}
                      </pre>
                    </>
                  ) : (
                    <span className="font-mono text-[11px] text-muted">{t('noOutput')}</span>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
