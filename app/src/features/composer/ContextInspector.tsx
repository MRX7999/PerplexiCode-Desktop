import type { ContextItem, ContextReport } from '@pcd/protocol';
import { clsx } from 'clsx';
import { ChevronRight, Shrink } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Badge, Button, Checkbox, Dialog, Notice, Skeleton, Tooltip } from '@/components/ui';
import { ContextLegend, ContextUsageBar, ContextUsageRing } from '@/features/context/ContextVisuals';
import { compactNumber } from '@/features/conversation/format';
import { rpc } from '@/lib/rpc';
import { toast } from '@/stores/toasts';
import { strings } from './strings';

/** Ring meter of the context window; click opens the inspector. */
export function ContextMeter({ used, max, onOpen }: { used: number; max: number; onOpen(): void }) {
  const t = strings.useT();
  const ratio = max > 0 ? Math.min(1, used / max) : 0;
  const color = ratio > 0.9 ? 'var(--pc-danger)' : ratio > 0.7 ? 'var(--pc-warning)' : 'var(--pc-accent)';
  const r = 7;
  const c = 2 * Math.PI * r;
  const label = t('contextMeter', { used: compactNumber(used), max: compactNumber(max), pct: Math.round(ratio * 100) });
  return (
    <Tooltip content={label}>
      <button
        type="button"
        onClick={onOpen}
        aria-label={label}
        data-testid="context-meter"
        className="inline-flex h-7 items-center gap-1 rounded-pill px-1.5 text-[11.5px] tabular-nums text-muted hover:bg-pill hover:text-primary"
      >
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" focusable="false">
          <circle cx="9" cy="9" r={r} fill="none" stroke="var(--pc-glass-pill-active)" strokeWidth="2.2" />
          <circle
            cx="9"
            cy="9"
            r={r}
            fill="none"
            stroke={color}
            strokeWidth="2.2"
            strokeDasharray={`${c * ratio} ${c}`}
            strokeLinecap="round"
            transform="rotate(-90 9 9)"
          />
        </svg>
        <span>{Math.round(ratio * 100)}%</span>
      </button>
    </Tooltip>
  );
}

const STATUS_TONE: Record<ContextItem['status'], 'neutral' | 'info' | 'warning' | 'danger'> = {
  included: 'neutral',
  compacted: 'info',
  omitted: 'warning',
  excluded: 'danger',
};

function ItemRow({ item, busy, onToggle }: { item: ContextItem; busy: boolean; onToggle(excluded: boolean): void }) {
  const t = strings.useT();
  const [open, setOpen] = useState(false);
  return (
    <li className="border-b border-matte last:border-b-0">
      <div className="flex items-center gap-2 px-3 py-1.5">
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-2 text-left">
          <ChevronRight size={12} className={clsx('shrink-0 text-muted transition-transform', open && 'rotate-90')} />
          <span className="min-w-0 flex-1 truncate text-[12.5px] text-primary">{item.label}</span>
        </button>
        <Badge tone="neutral">{t(`ctxKind_${item.kind}`)}</Badge>
        <Badge tone={STATUS_TONE[item.status]}>{t(`ctxStatus_${item.status}`)}</Badge>
        <span className="w-14 shrink-0 text-right font-mono text-[11.5px] text-secondary">{compactNumber(item.chars)}</span>
        {item.removable ? (
          <Checkbox
            aria-label={t('ctxInclude', { label: item.label })}
            checked={!item.excluded}
            disabled={busy}
            onCheckedChange={(checked) => onToggle(!checked)}
          />
        ) : (
          <span className="w-4" />
        )}
      </div>
      {open && (
        <div className="flex flex-col gap-1 px-3 pb-2 pl-8 text-[12px] text-secondary">
          {item.reason && <div>{item.reason}</div>}
          {item.compactionDetail && <div>{item.compactionDetail}</div>}
          {item.originalChars !== item.chars && <div>{t('ctxOriginal', { n: compactNumber(item.originalChars) })}</div>}
          {item.preview && (
            <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-words rounded-chip bg-code px-2 py-1.5 font-mono text-[11.5px] text-primary">
              {item.preview}
            </pre>
          )}
        </div>
      )}
    </li>
  );
}

export function ContextInspector({ sessionId, open, onOpenChange }: { sessionId: string; open: boolean; onOpenChange(open: boolean): void }) {
  const t = strings.useT();
  const [report, setReport] = useState<ContextReport>();
  const [error, setError] = useState<unknown>();
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError(undefined);
    try {
      setReport(await rpc.call('context.inspect', { sessionId }));
    } catch (err) {
      setError(err);
    }
  }, [sessionId]);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  const toggle = async (item: ContextItem, excluded: boolean) => {
    setBusy(true);
    try {
      setReport(await rpc.call('context.setExcluded', { sessionId, itemId: item.id, excluded }));
    } catch (err) {
      toast.error(err, t('ctxUpdateFailed'));
    } finally {
      setBusy(false);
    }
  };

  const compact = async () => {
    setBusy(true);
    try {
      const result = await rpc.call('sessions.compact', { sessionId });
      toast.success(t('compactDone', { before: compactNumber(result.before), after: compactNumber(result.after) }));
      await load();
    } catch (err) {
      toast.error(err, t('compactFailed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('contextTitle')}
      description={t('contextDescription')}
      size="lg"
      footer={
        <>
          <Button
            variant="secondary"
            icon={<Shrink size={14} />}
            loading={busy}
            disabled={!report}
            onClick={() => void compact()}
            data-testid="context-compact"
          >
            {t('compactNow')}
          </Button>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            {t('close')}
          </Button>
        </>
      }
    >
      {error !== undefined && (
        <Notice tone="danger" title={t('contextFailed')}>
          {error instanceof Error ? error.message : String(error)}
        </Notice>
      )}
      {!report && error === undefined && (
        <div className="flex flex-col gap-2">
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
      )}
      {report && (
        <div className="flex flex-col gap-3" data-testid="context-inspector">
          <section className="rounded-card border border-matte bg-elevated p-4" aria-label={t('contextUsageSummary')}>
            <div className="flex items-center gap-4">
              <ContextUsageRing report={report} label={t('contextUsed', { used: compactNumber(report.usedChars), max: compactNumber(report.maxChars) })} />
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">{t('contextUsageSummary')}</div>
                <div className="mt-0.5 text-[20px] font-semibold leading-tight text-primary">
                  {t('contextUsed', { used: compactNumber(report.usedChars), max: compactNumber(report.maxChars) })}
                </div>
                <div className="mt-1 text-[12px] text-secondary">
                  {t('autoCompactAt')}: {compactNumber(report.autoCompactThresholdChars)}
                </div>
              </div>
            </div>
            <div className="mt-4">
              <ContextUsageBar report={report} label={t('contextTitle')} thresholdLabel={t('autoCompactAt')} />
            </div>
            <ContextLegend report={report} kindLabel={(kind) => t(`ctxKind_${kind}`)} formatChars={compactNumber} className="mt-3" />
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-matte pt-3 text-[11.5px] text-secondary">
              {report.compactedCharsSaved > 0 && <span>{t('compactedSaved', { n: compactNumber(report.compactedCharsSaved) })}</span>}
              {report.setup && <span>{t('setupSize', { n: compactNumber(report.setup.chars), m: report.setup.messages })}</span>}
              {report.excludedCount > 0 && <span>{t('excludedCount', { n: report.excludedCount })}</span>}
            </div>
          </section>
          <section className="overflow-hidden rounded-card border border-matte bg-card" aria-label={t('contextItems')}>
            <div className="flex items-center justify-between border-b border-matte bg-header px-3 py-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-secondary">{t('contextItems')}</span>
              <span className="font-mono text-[11px] text-muted">{report.items.length}</span>
            </div>
            <ul className="max-h-[42vh] overflow-auto" aria-label={t('contextItems')}>
              {report.items.map((item) => (
                <ItemRow key={item.id} item={item} busy={busy} onToggle={(excluded) => void toggle(item, excluded)} />
              ))}
              {report.items.length === 0 && <li className="px-3 py-3 text-center text-[12.5px] text-muted">{t('contextEmpty')}</li>}
            </ul>
          </section>
        </div>
      )}
    </Dialog>
  );
}
