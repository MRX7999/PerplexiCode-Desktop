import { ChevronDown, ChevronRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { artifactsStrings } from './strings';

interface JsonPreviewProps {
  content: string;
}

function JsonNode({ label, value, depth }: { label?: string; value: unknown; depth: number }) {
  const [open, setOpen] = useState(depth < 2);

  if (value === null) {
    return (
      <div className="flex items-baseline gap-1 py-0.5 font-mono text-[12px]">
        {label !== undefined && <span className="text-secondary">{label}:</span>}
        <span style={{ color: 'var(--pc-tok-number)' }}>null</span>
      </div>
    );
  }

  if (typeof value === 'boolean' || typeof value === 'number') {
    return (
      <div className="flex items-baseline gap-1 py-0.5 font-mono text-[12px]">
        {label !== undefined && <span className="text-secondary">{label}:</span>}
        <span style={{ color: 'var(--pc-tok-number)' }}>{String(value)}</span>
      </div>
    );
  }

  if (typeof value === 'string') {
    return (
      <div className="flex items-baseline gap-1 py-0.5 font-mono text-[12px]">
        {label !== undefined && <span className="shrink-0 text-secondary">{label}:</span>}
        <span className="break-all" style={{ color: 'var(--pc-tok-string)' }}>
          "{value}"
        </span>
      </div>
    );
  }

  const isArray = Array.isArray(value);
  const entries = isArray ? value.map((v, i) => [String(i), v] as const) : Object.entries(value as Record<string, unknown>);
  const brackets = isArray ? ['[', ']'] : ['{', '}'];

  return (
    <div className="py-0.5 font-mono text-[12px]">
      <button type="button" onClick={() => setOpen((o) => !o)} className="inline-flex items-center gap-1 rounded px-0.5 text-left hover:bg-hover">
        {open ? <ChevronDown className="h-3 w-3 text-muted" /> : <ChevronRight className="h-3 w-3 text-muted" />}
        {label !== undefined && <span className="text-secondary">{label}:</span>}
        <span className="text-muted">
          {brackets[0]}
          {!open ? ` ${entries.length} ${brackets[1]}` : ''}
        </span>
      </button>
      {open && (
        <div className="ml-4 border-l border-matte pl-2.5">
          {entries.map(([k, v]) => (
            <JsonNode key={k} label={k} value={v} depth={depth + 1} />
          ))}
          <div className="text-muted">{brackets[1]}</div>
        </div>
      )}
    </div>
  );
}

export function JsonPreview({ content }: JsonPreviewProps) {
  const t = artifactsStrings.useT();

  const parsed = useMemo(() => {
    try {
      return { ok: true as const, value: JSON.parse(content) as unknown };
    } catch {
      return { ok: false as const };
    }
  }, [content]);

  if (!parsed.ok) {
    return (
      <div className="h-full overflow-auto bg-code p-3">
        <div className="mb-2 rounded-chip bg-warning-soft px-2.5 py-1 text-xs text-warning">{t('jsonParseError')}</div>
        <pre className="whitespace-pre-wrap break-words font-mono text-xs text-primary">{content}</pre>
      </div>
    );
  }

  return (
    <div className="h-full overflow-auto bg-code p-3">
      <JsonNode value={parsed.value} depth={0} />
    </div>
  );
}
