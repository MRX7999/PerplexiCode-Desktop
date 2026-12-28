/**
 * Safe ANSI SGR escape-sequence parser for read-only command output.
 * Produces structured spans (no HTML injection / no dangerouslySetInnerHTML).
 */

export interface AnsiSegment {
  text: string;
  color?: string;
  bgColor?: string;
  bold?: boolean;
  dim?: boolean;
  underline?: boolean;
}

const FG_COLORS: Record<number, string> = {
  30: 'var(--pc-text-muted)',
  31: 'var(--pc-danger)',
  32: 'var(--pc-success)',
  33: 'var(--pc-warning)',
  34: 'var(--pc-tok-fn)',
  35: 'var(--pc-tok-keyword)',
  36: 'var(--pc-info)',
  37: 'var(--pc-text-primary)',
  90: 'var(--pc-text-muted)',
  91: 'var(--pc-danger)',
  92: 'var(--pc-success)',
  93: 'var(--pc-warning)',
  94: 'var(--pc-tok-fn)',
  95: 'var(--pc-tok-keyword)',
  96: 'var(--pc-info)',
  97: 'var(--pc-text-primary)',
};

const BG_COLORS: Record<number, string> = {
  41: 'var(--pc-danger-soft)',
  42: 'var(--pc-success-soft)',
  43: 'var(--pc-warning-soft)',
  44: 'var(--pc-accent-soft)',
  101: 'var(--pc-danger-soft)',
  102: 'var(--pc-success-soft)',
  103: 'var(--pc-warning-soft)',
  104: 'var(--pc-accent-soft)',
};

// Matches CSI SGR sequences (\x1b[...m) and strips other CSI/OSC control sequences cleanly
const ANSI_RE = /\x1b(?:\[([0-9;]*)([A-Za-z])|\][^\x07\x1b]*(?:\x07|\x1b\\))/g;

export function parseAnsi(input: string): AnsiSegment[] {
  if (!input) return [];

  const segments: AnsiSegment[] = [];
  let color: string | undefined;
  let bgColor: string | undefined;
  let bold = false;
  let dim = false;
  let underline = false;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  ANSI_RE.lastIndex = 0;

  while ((match = ANSI_RE.exec(input)) !== null) {
    if (match.index > lastIndex) {
      segments.push({
        text: input.slice(lastIndex, match.index),
        color,
        bgColor,
        bold: bold || undefined,
        dim: dim || undefined,
        underline: underline || undefined,
      });
    }
    lastIndex = ANSI_RE.lastIndex;

    const paramsRaw = match[1];
    const cmd = match[2];
    if (cmd !== 'm' || paramsRaw === undefined) continue;

    const codes = paramsRaw === '' ? [0] : paramsRaw.split(';').map((n) => Number.parseInt(n, 10));
    for (const code of codes) {
      if (Number.isNaN(code) || code === 0) {
        color = undefined;
        bgColor = undefined;
        bold = false;
        dim = false;
        underline = false;
      } else if (code === 1) {
        bold = true;
      } else if (code === 2) {
        dim = true;
      } else if (code === 4) {
        underline = true;
      } else if (code === 22) {
        bold = false;
        dim = false;
      } else if (code === 24) {
        underline = false;
      } else if (code === 39) {
        color = undefined;
      } else if (code === 49) {
        bgColor = undefined;
      } else if (FG_COLORS[code]) {
        color = FG_COLORS[code];
      } else if (BG_COLORS[code]) {
        bgColor = BG_COLORS[code];
      }
    }
  }

  if (lastIndex < input.length) {
    segments.push({
      text: input.slice(lastIndex),
      color,
      bgColor,
      bold: bold || undefined,
      dim: dim || undefined,
      underline: underline || undefined,
    });
  }

  return segments;
}

/** Strips ANSI sequences for plain-text copy/filter. */
export function stripAnsi(input: string): string {
  return input.replace(ANSI_RE, '');
}
