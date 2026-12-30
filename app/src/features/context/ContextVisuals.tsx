import type { ContextItem, ContextReport } from '@pcd/protocol';
import { clsx } from 'clsx';

export const CONTEXT_KIND_ORDER: ContextItem['kind'][] = ['system', 'rules', 'mcp', 'repo_map', 'compacted', 'message', 'tool_result'];

const KIND_COLOR: Record<ContextItem['kind'], string> = {
  system: 'bg-accent',
  rules: 'bg-info',
  mcp: 'bg-warning',
  repo_map: 'bg-success',
  compacted: 'bg-secondary',
  message: 'bg-link',
  tool_result: 'bg-primary',
};

export interface ContextSegment {
  kind: ContextItem['kind'];
  chars: number;
  count: number;
  /** Share of the whole context window. */
  ratio: number;
  /** Share of the used context. */
  usedRatio: number;
}

/** Included items grouped into the same categories the model sees, for the usage breakdown. */
export function contextSegments(report: ContextReport): ContextSegment[] {
  const byKind = new Map<ContextItem['kind'], { chars: number; count: number }>();
  for (const item of report.items) {
    if (item.excluded || item.chars <= 0) continue;
    const entry = byKind.get(item.kind) ?? { chars: 0, count: 0 };
    entry.chars += item.chars;
    entry.count += 1;
    byKind.set(item.kind, entry);
  }
  const used = Math.max(1, report.usedChars);
  const max = Math.max(1, report.maxChars);
  return CONTEXT_KIND_ORDER.filter((kind) => (byKind.get(kind)?.chars ?? 0) > 0).map((kind) => {
    const entry = byKind.get(kind)!;
    return {
      kind,
      chars: entry.chars,
      count: entry.count,
      ratio: Math.min(1, entry.chars / max),
      usedRatio: entry.chars / used,
    };
  });
}

/** Ring with the percentage inside, used by the inspector summary card. */
export function ContextUsageRing({ report, label }: { report: ContextReport; label: string }) {
  const ratio = report.maxChars > 0 ? Math.min(1, report.usedChars / report.maxChars) : 0;
  const color = ratio > 0.9 ? 'var(--pc-danger)' : ratio > 0.7 ? 'var(--pc-warning)' : 'var(--pc-accent)';
  const r = 25;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative h-[68px] w-[68px] shrink-0" role="img" aria-label={label}>
      <svg width="68" height="68" viewBox="0 0 68 68" aria-hidden="true" focusable="false">
        <circle cx="34" cy="34" r={r} fill="none" stroke="var(--pc-glass-pill-active)" strokeWidth="6" />
        <circle
          cx="34"
          cy="34"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={`${c * ratio} ${c}`}
          transform="rotate(-90 34 34)"
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-[15px] font-semibold tabular-nums text-primary">{Math.round(ratio * 100)}%</span>
    </div>
  );
}

/** Stacked window usage: one segment per context kind, plus the auto-compaction threshold. */
export function ContextUsageBar({
  report,
  label,
  thresholdLabel,
  markerTestId,
}: {
  report: ContextReport;
  label: string;
  thresholdLabel: string;
  markerTestId?: string;
}) {
  const segments = contextSegments(report);
  const threshold = report.maxChars > 0 ? Math.min(1, report.autoCompactThresholdChars / report.maxChars) : 0;
  return (
    <div
      className="relative h-2.5 w-full rounded-full bg-pill"
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={report.maxChars}
      aria-valuenow={report.usedChars}
    >
      <div className="absolute inset-0 flex overflow-hidden rounded-full">
        {segments.map((segment, index) => (
          <div key={segment.kind} className={clsx(KIND_COLOR[segment.kind], index === 0 && 'rounded-l-full')} style={{ width: `${segment.ratio * 100}%` }} />
        ))}
      </div>
      {threshold > 0 && threshold < 1 && (
        <div
          className="pointer-events-none absolute -top-1 bottom-[-4px] w-0.5 rounded-full bg-warning shadow-[0_0_0_1px_var(--pc-matte-card)]"
          style={{ left: `${threshold * 100}%` }}
          title={thresholdLabel}
          data-testid={markerTestId}
        />
      )}
    </div>
  );
}

/** Compact legend with character count and share of used context for every non-empty kind. */
export function ContextLegend({
  report,
  kindLabel,
  formatChars,
  className,
}: {
  report: ContextReport;
  kindLabel(kind: ContextItem['kind']): string;
  formatChars(chars: number): string;
  className?: string;
}) {
  const segments = contextSegments(report);
  if (segments.length === 0) return null;
  return (
    <ul className={clsx('grid grid-cols-2 gap-x-4 gap-y-1.5', className)}>
      {segments.map((segment) => (
        <li key={segment.kind} className="flex min-w-0 items-center gap-1.5 text-[11px]">
          <span className={clsx('h-2 w-2 shrink-0 rounded-full', KIND_COLOR[segment.kind])} aria-hidden="true" />
          <span className="min-w-0 flex-1 truncate text-secondary" title={kindLabel(segment.kind)}>
            {kindLabel(segment.kind)}
          </span>
          <span className="shrink-0 font-mono text-[10.5px] text-muted">{formatChars(segment.chars)}</span>
          <span className="w-8 shrink-0 text-right font-mono text-[10.5px] tabular-nums text-secondary">
            {segment.usedRatio > 0 && Math.round(segment.usedRatio * 100) === 0 ? '<1%' : `${Math.round(segment.usedRatio * 100)}%`}
          </span>
        </li>
      ))}
    </ul>
  );
}
