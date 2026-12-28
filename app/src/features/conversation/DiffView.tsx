import type { DiffLine } from '@pcd/protocol';
import { clsx } from 'clsx';
import { memo, useMemo } from 'react';
import { Virtuoso } from 'react-virtuoso';
import { strings } from './strings';

export interface NumberedDiffLine {
  kind: 'add' | 'del' | 'ctx' | 'hunk';
  text: string;
  oldLine?: number;
  newLine?: number;
}

const HUNK = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/;

/** Adds old/new line numbers to the core's DiffLine[] using its "@@ -a,n +b,m @@" headers. */
export function numberDiff(lines: DiffLine[]): NumberedDiffLine[] {
  let oldLine = 1;
  let newLine = 1;
  return lines.map((line) => {
    if (line.type === '@') {
      const match = HUNK.exec(line.text);
      if (match) {
        oldLine = Number(match[1]);
        newLine = Number(match[2]);
      }
      return { kind: 'hunk', text: line.text };
    }
    if (line.type === '+') return { kind: 'add', text: line.text, newLine: newLine++ };
    if (line.type === '-') return { kind: 'del', text: line.text, oldLine: oldLine++ };
    return { kind: 'ctx', text: line.text, oldLine: oldLine++, newLine: newLine++ };
  });
}

/** Parses a git unified diff (worktree card) into the same shape, keeping file headers as hunks. */
export function parseUnifiedDiff(diff: string): NumberedDiffLine[] {
  const out: NumberedDiffLine[] = [];
  let oldLine = 1;
  let newLine = 1;
  let inHunk = false;
  for (const raw of diff.replace(/\r\n/g, '\n').split('\n')) {
    if (raw.startsWith('diff --git ')) {
      inHunk = false;
      out.push({ kind: 'hunk', text: raw.replace(/^diff --git a\/(.+?) b\/.*$/, '$1') });
      continue;
    }
    const match = HUNK.exec(raw);
    if (match) {
      inHunk = true;
      oldLine = Number(match[1]);
      newLine = Number(match[2]);
      out.push({ kind: 'hunk', text: raw });
      continue;
    }
    if (!inHunk) continue; // index / --- / +++ / mode lines
    if (raw.startsWith('+')) out.push({ kind: 'add', text: raw.slice(1), newLine: newLine++ });
    else if (raw.startsWith('-')) out.push({ kind: 'del', text: raw.slice(1), oldLine: oldLine++ });
    else if (raw.startsWith('\\')) continue;
    else if (raw !== '' || out.length > 0) out.push({ kind: 'ctx', text: raw.slice(1), oldLine: oldLine++, newLine: newLine++ });
  }
  while (out.length > 0 && out[out.length - 1]!.kind === 'ctx' && out[out.length - 1]!.text === '') out.pop();
  return out;
}

/** Above this many lines the diff is virtualized inside a fixed-height viewport. */
export const VIRTUALIZE_AFTER = 400;
const ROW_HEIGHT = 20;

function Row({ line }: { line: NumberedDiffLine }) {
  if (line.kind === 'hunk') {
    return (
      <div data-testid="diff-line" data-kind="hunk" className="pc-diff-row pc-diff-hunk">
        <span className="pc-diff-num" aria-hidden />
        <span className="pc-diff-num" aria-hidden />
        <span className="pc-diff-sign" aria-hidden />
        <span className="pc-diff-text">{line.text}</span>
      </div>
    );
  }
  const sign = line.kind === 'add' ? '+' : line.kind === 'del' ? '−' : ' ';
  return (
    <div
      data-testid="diff-line"
      data-kind={line.kind}
      className={clsx('pc-diff-row', line.kind === 'add' && 'pc-diff-add', line.kind === 'del' && 'pc-diff-del')}
    >
      <span className="pc-diff-num">{line.oldLine ?? ''}</span>
      <span className="pc-diff-num">{line.newLine ?? ''}</span>
      <span className="pc-diff-sign" aria-hidden>
        {sign}
      </span>
      <span className="pc-diff-text">{line.text || ' '}</span>
    </div>
  );
}

export interface DiffViewProps {
  lines?: DiffLine[];
  numbered?: NumberedDiffLine[];
  /** Max height of the scroll viewport (px). */
  maxHeight?: number;
  label?: string;
}

/** Unified diff with line numbers; long diffs are virtualized. */
export const DiffView = memo(function DiffView({ lines, numbered, maxHeight = 420, label }: DiffViewProps) {
  const t = strings.useT();
  const rows = useMemo(() => numbered ?? numberDiff(lines ?? []), [lines, numbered]);
  const added = rows.filter((row) => row.kind === 'add').length;
  const removed = rows.filter((row) => row.kind === 'del').length;
  const aria = label ?? t('diffLabel', { added, removed });
  if (rows.length === 0) return <div className="px-3 py-2 text-[12.5px] text-muted">{t('diffEmpty')}</div>;
  if (rows.length > VIRTUALIZE_AFTER) {
    return (
      <div
        data-testid="diff-view"
        data-virtualized="true"
        role="group"
        aria-label={aria}
        className="pc-diff"
        style={{ height: Math.min(maxHeight, rows.length * ROW_HEIGHT) }}
      >
        <Virtuoso
          data={rows}
          fixedItemHeight={ROW_HEIGHT}
          initialItemCount={Math.min(rows.length, Math.ceil(maxHeight / ROW_HEIGHT))}
          itemContent={(_, line) => <Row line={line} />}
          style={{ height: '100%' }}
        />
      </div>
    );
  }
  return (
    <div data-testid="diff-view" role="group" aria-label={aria} className="pc-diff overflow-auto" style={{ maxHeight }}>
      <div className="min-w-max">
        {rows.map((line, index) => (
          <Row key={index} line={line} />
        ))}
      </div>
    </div>
  );
});
