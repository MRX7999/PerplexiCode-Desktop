import { useMemo } from 'react';
import { artifactsStrings } from './strings';

interface CsvPreviewProps {
  content: string;
  delimiter?: ',' | '\t';
}

/** RFC-4180 tolerant CSV/TSV parser. */
function parseDelimited(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  for (let i = 0; i < normalized.length; i += 1) {
    const ch = normalized[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (normalized[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"' && cell.length === 0) {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows.filter((r) => !(r.length === 1 && r[0] === ''));
}

export function CsvPreview({ content, delimiter }: CsvPreviewProps) {
  const t = artifactsStrings.useT();

  const { headers, body } = useMemo(() => {
    const sep = delimiter ?? (content.split('\n')[0]?.includes('\t') && !content.split('\n')[0]?.includes(',') ? '\t' : ',');
    const all = parseDelimited(content, sep);
    if (all.length === 0) return { headers: [] as string[], body: [] as string[][] };
    return { headers: all[0]!, body: all.slice(1) };
  }, [content, delimiter]);

  if (headers.length === 0) {
    return <div className="p-4 text-center text-xs text-muted">{t('csvEmpty')}</div>;
  }

  return (
    <div className="flex h-full flex-col overflow-hidden bg-card">
      <div className="flex-1 overflow-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead className="sticky top-0 z-10 bg-header">
            <tr>
              <th className="w-10 border-b border-r border-matte px-2 py-1.5 text-right font-mono text-[10px] text-muted">#</th>
              {headers.map((h, idx) => (
                <th key={idx} className="whitespace-nowrap border-b border-r border-matte px-3 py-1.5 font-medium text-primary last:border-r-0">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {body.map((row, rIdx) => (
              <tr key={rIdx} className="hover:bg-hover">
                <td className="border-b border-r border-matte px-2 py-1 text-right font-mono text-[10px] text-muted">{rIdx + 1}</td>
                {headers.map((_, cIdx) => (
                  <td
                    key={cIdx}
                    className="max-w-[260px] truncate border-b border-r border-matte px-3 py-1 font-mono text-[11px] text-primary last:border-r-0"
                    title={row[cIdx] ?? ''}
                  >
                    {row[cIdx] ?? ''}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="border-t border-matte bg-header px-3 py-1 text-[11px] text-muted">{t('csvRowsCount', { count: body.length })}</div>
    </div>
  );
}
