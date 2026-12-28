import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Layers, RefreshCw, Sparkles } from 'lucide-react';
import type { ContextItem, ContextReport } from '@pcd/protocol';
import { rpc } from '@/lib/rpc';
import { useSessionSummary } from '@/stores/sessions';
import { toast } from '@/stores/toasts';
import { workbenchStrings } from './strings';

interface ContextTabProps {
  sessionId?: string;
}

const KIND_ORDER: ContextItem['kind'][] = ['system', 'rules', 'mcp', 'repo_map', 'compacted', 'message', 'tool_result'];

function formatChars(count: number): string {
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1)}M`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(1)}k`;
  return String(count);
}

export function ContextTab({ sessionId }: ContextTabProps) {
  const t = workbenchStrings.useT();
  const sessionStatus = useSessionSummary(sessionId)?.status;

  const [report, setReport] = useState<ContextReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [noTask, setNoTask] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [togglingIds, setTogglingIds] = useState<Record<string, boolean>>({});
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});

  const loadReport = useCallback(async () => {
    if (!sessionId) {
      setReport(null);
      setNoTask(true);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await rpc.call('context.inspect', { sessionId });
      setReport(res);
      setNoTask(false);
    } catch (err) {
      const code = (err as { code?: string } | null)?.code;
      if (code === 'not_found') {
        setReport(null);
        setNoTask(true);
        setError(null);
      } else {
        setError(err instanceof Error ? err.message : t('contextLoadError'));
      }
    } finally {
      setLoading(false);
    }
  }, [sessionId, t]);

  useEffect(() => {
    void loadReport();
  }, [loadReport, sessionStatus]);

  const handleToggleExcluded = useCallback(
    async (item: ContextItem) => {
      if (!sessionId || !item.removable) return;
      setTogglingIds((prev) => ({ ...prev, [item.id]: true }));
      try {
        const next = await rpc.call('context.setExcluded', {
          sessionId,
          itemId: item.id,
          excluded: !item.excluded,
        });
        setReport(next);
      } catch (err) {
        toast.error(err, t('contextToggleFailed'));
      } finally {
        setTogglingIds((prev) => {
          const copy = { ...prev };
          delete copy[item.id];
          return copy;
        });
      }
    },
    [sessionId, t],
  );

  const groupedItems = useMemo(() => {
    if (!report) return [];
    const byKind = new Map<ContextItem['kind'], ContextItem[]>();
    for (const item of report.items) {
      const list = byKind.get(item.kind) ?? [];
      list.push(item);
      byKind.set(item.kind, list);
    }
    return KIND_ORDER.filter((kind) => (byKind.get(kind)?.length ?? 0) > 0).map((kind) => {
      const items = byKind.get(kind)!;
      const totalChars = items.reduce((sum, item) => sum + (item.excluded ? 0 : item.chars), 0);
      return { kind, items, totalChars };
    });
  }, [report]);

  const kindLabel = (kind: ContextItem['kind']): string => {
    switch (kind) {
      case 'system':
        return t('contextKindSystem');
      case 'rules':
        return t('contextKindRules');
      case 'mcp':
        return t('contextKindMcp');
      case 'repo_map':
        return t('contextKindRepoMap');
      case 'compacted':
        return t('contextKindCompacted');
      case 'message':
        return t('contextKindMessage');
      case 'tool_result':
        return t('contextKindToolResult');
    }
  };

  const statusLabel = (status: ContextItem['status']): string => {
    switch (status) {
      case 'included':
        return t('contextStatusIncluded');
      case 'compacted':
        return t('contextStatusCompacted');
      case 'omitted':
        return t('contextStatusOmitted');
      case 'excluded':
        return t('contextStatusExcluded');
    }
  };

  const statusClass = (status: ContextItem['status']): string => {
    switch (status) {
      case 'included':
        return 'bg-success-soft text-success';
      case 'compacted':
        return 'bg-accent-soft text-accent';
      case 'omitted':
        return 'bg-warning-soft text-warning';
      case 'excluded':
        return 'bg-pill text-muted';
    }
  };

  if (noTask && !loading && !report) {
    return (
      <div className="flex h-full flex-col items-center justify-center p-6 text-center" data-testid="context-empty">
        <Layers className="mb-2 h-8 w-8 text-muted" aria-hidden="true" />
        <p className="text-sm font-medium text-primary">{t('contextNoTaskTitle')}</p>
        <p className="mt-1 max-w-[260px] text-xs text-secondary">{t('contextNoTaskHint')}</p>
      </div>
    );
  }

  const usagePct = report ? Math.min(100, Math.max(0, Math.round(report.usageRatio * 100))) : 0;
  const thresholdPct = report && report.maxChars > 0 ? Math.min(100, Math.max(0, (report.autoCompactThresholdChars / report.maxChars) * 100)) : 0;
  const barColor = usagePct >= 90 ? 'bg-danger' : usagePct >= 75 ? 'bg-warning' : 'bg-accent';

  return (
    <div className="flex h-full flex-col overflow-hidden" data-testid="context-tab">
      <div className="flex items-center justify-between border-b border-matte bg-header px-3 py-2">
        <span className="text-xs font-medium text-primary">{t('contextUsage')}</span>
        <button
          type="button"
          onClick={() => void loadReport()}
          aria-label={t('refresh')}
          title={t('refresh')}
          className="rounded-chip p-1 text-secondary hover:bg-hover hover:text-primary"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin motion-reduce:animate-none' : ''}`} />
        </button>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto p-3">
        {error && (
          <div role="alert" className="rounded-control border border-matte bg-danger-soft px-3 py-2 text-xs text-danger">
            {error}
          </div>
        )}

        {report && (
          <>
            {/* Usage bar card */}
            <section className="rounded-card border border-matte bg-elevated p-3" aria-label={t('contextUsage')}>
              <div className="mb-1.5 flex items-baseline justify-between gap-2">
                <span className="font-mono text-xs font-medium text-primary">
                  {t('contextChars', {
                    used: formatChars(report.usedChars),
                    max: formatChars(report.maxChars),
                  })}
                </span>
                <span className="font-mono text-xs font-semibold text-secondary">{usagePct}%</span>
              </div>

              <div
                className="relative h-2 w-full overflow-visible rounded-full bg-pill"
                role="progressbar"
                aria-label={t('contextUsage')}
                aria-valuenow={usagePct}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div className={`h-full rounded-full transition-all motion-reduce:transition-none ${barColor}`} style={{ width: `${usagePct}%` }} />
                {thresholdPct > 0 && thresholdPct < 100 && (
                  <div
                    className="pointer-events-none absolute -top-0.5 bottom-[-2px] w-0.5 bg-warning"
                    style={{ left: `${thresholdPct}%` }}
                    title={t('contextAutoCompact', { threshold: formatChars(report.autoCompactThresholdChars) })}
                    data-testid="context-threshold-marker"
                  />
                )}
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-secondary">
                {report.autoCompactThresholdChars > 0 && <span>{t('contextAutoCompact', { threshold: formatChars(report.autoCompactThresholdChars) })}</span>}
                {report.compactedCharsSaved > 0 && (
                  <span className="inline-flex items-center gap-1 text-accent">
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                    {t('contextSaved', { chars: formatChars(report.compactedCharsSaved) })}
                  </span>
                )}
                {report.excludedCount > 0 && <span className="text-muted">{t('contextExcludedCount', { count: report.excludedCount })}</span>}
                {report.setup && (
                  <span className="text-muted">
                    {t('contextSetupLayer', {
                      messages: report.setup.messages,
                      chars: formatChars(report.setup.chars),
                    })}
                  </span>
                )}
              </div>
            </section>

            {/* Grouped items */}
            {groupedItems.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted">{t('contextEmptyItems')}</p>
            ) : (
              groupedItems.map((group) => (
                <section key={group.kind} className="overflow-hidden rounded-card border border-matte bg-elevated" aria-label={kindLabel(group.kind)}>
                  <div className="flex items-center justify-between border-b border-matte bg-header px-3 py-1.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-secondary">
                      {kindLabel(group.kind)} ({group.items.length})
                    </span>
                    <span className="font-mono text-[11px] text-muted">{formatChars(group.totalChars)}</span>
                  </div>

                  <ul className="divide-y divide-matte">
                    {group.items.map((item) => {
                      const isExpanded = Boolean(expandedIds[item.id]);
                      const isBusy = Boolean(togglingIds[item.id]);
                      const hasDetails = Boolean(item.preview || item.reason || item.compactionDetail);
                      return (
                        <li key={item.id} className={`px-3 py-2 text-xs ${item.excluded ? 'opacity-60' : ''}`} data-testid={`context-item-${item.id}`}>
                          <div className="flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => hasDetails && setExpandedIds((prev) => ({ ...prev, [item.id]: !prev[item.id] }))}
                              aria-expanded={hasDetails ? isExpanded : undefined}
                              className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                            >
                              {hasDetails ? (
                                isExpanded ? (
                                  <ChevronDown className="h-3 w-3 shrink-0 text-muted" aria-hidden="true" />
                                ) : (
                                  <ChevronRight className="h-3 w-3 shrink-0 text-muted" aria-hidden="true" />
                                )
                              ) : (
                                <span className="w-3 shrink-0" aria-hidden="true" />
                              )}
                              <span className="truncate font-medium text-primary">{item.label}</span>
                            </button>

                            <div className="flex shrink-0 items-center gap-1.5">
                              <span className={`rounded-chip px-1.5 py-0.5 text-[10px] font-medium ${statusClass(item.status)}`}>
                                {statusLabel(item.status)}
                              </span>
                              <span className="font-mono text-[11px] text-secondary">{formatChars(item.chars)}</span>
                              {item.removable && (
                                <button
                                  type="button"
                                  role="switch"
                                  aria-checked={!item.excluded}
                                  aria-label={item.excluded ? t('contextIncludeAria', { label: item.label }) : t('contextExcludeAria', { label: item.label })}
                                  disabled={isBusy}
                                  onClick={() => void handleToggleExcluded(item)}
                                  className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full border border-matte transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent ${
                                    item.excluded ? 'bg-pill' : 'bg-accent'
                                  } ${isBusy ? 'opacity-50' : ''}`}
                                  data-testid={`context-switch-${item.id}`}
                                >
                                  <span
                                    className={`inline-block h-3 w-3 rounded-full bg-white transition-transform motion-reduce:transition-none ${
                                      item.excluded ? 'translate-x-0.5' : 'translate-x-3.5'
                                    }`}
                                  />
                                </button>
                              )}
                            </div>
                          </div>

                          {isExpanded && hasDetails && (
                            <div className="mt-1.5 space-y-1 pl-4 text-[11px] text-secondary">
                              {item.reason && <p>{item.reason}</p>}
                              {item.compactionDetail && <p className="text-accent">{item.compactionDetail}</p>}
                              {item.preview && (
                                <pre className="max-h-28 overflow-auto whitespace-pre-wrap rounded-control border border-matte bg-code p-2 font-mono text-[11px] text-primary">
                                  {item.preview}
                                </pre>
                              )}
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))
            )}
          </>
        )}
      </div>
    </div>
  );
}
