/**
 * Minimal ANSI SGR parser for command output: colours (16, 256 and truecolor), bold, dim, italic,
 * underline, inverse. Other escape sequences (cursor movement, OSC titles, ...) are dropped.
 * Carriage returns overwrite the current line like a terminal does for progress bars.
 */

export interface AnsiStyle {
  fg?: string;
  bg?: string;
  bold?: boolean;
  dim?: boolean;
  italic?: boolean;
  underline?: boolean;
  inverse?: boolean;
}

export interface AnsiSegment {
  text: string;
  style: AnsiStyle;
}

/** The 16 base colours map to CSS variables defined in conversation.css (theme aware). */
const BASE = Array.from({ length: 16 }, (_, i) => `var(--pc-ansi-${i})`);

function color256(n: number): string {
  if (n < 16) return BASE[n]!;
  if (n >= 232) {
    const level = 8 + (n - 232) * 10;
    return `rgb(${level}, ${level}, ${level})`;
  }
  const index = n - 16;
  const steps = [0, 95, 135, 175, 215, 255];
  return `rgb(${steps[Math.floor(index / 36) % 6]}, ${steps[Math.floor(index / 6) % 6]}, ${steps[index % 6]})`;
}

function applyCodes(style: AnsiStyle, codes: number[]): AnsiStyle {
  const next: AnsiStyle = { ...style };
  for (let i = 0; i < codes.length; i += 1) {
    const code = codes[i]!;
    if (code === 0) {
      for (const key of Object.keys(next) as Array<keyof AnsiStyle>) delete next[key];
    } else if (code === 1) next.bold = true;
    else if (code === 2) next.dim = true;
    else if (code === 3) next.italic = true;
    else if (code === 4) next.underline = true;
    else if (code === 7) next.inverse = true;
    else if (code === 22) {
      delete next.bold;
      delete next.dim;
    } else if (code === 23) delete next.italic;
    else if (code === 24) delete next.underline;
    else if (code === 27) delete next.inverse;
    else if (code >= 30 && code <= 37) next.fg = BASE[code - 30];
    else if (code >= 90 && code <= 97) next.fg = BASE[code - 90 + 8];
    else if (code === 39) delete next.fg;
    else if (code >= 40 && code <= 47) next.bg = BASE[code - 40];
    else if (code >= 100 && code <= 107) next.bg = BASE[code - 100 + 8];
    else if (code === 49) delete next.bg;
    else if (code === 38 || code === 48) {
      const key = code === 38 ? 'fg' : 'bg';
      if (codes[i + 1] === 5 && codes[i + 2] !== undefined) {
        next[key] = color256(codes[i + 2]!);
        i += 2;
      } else if (codes[i + 1] === 2 && codes[i + 4] !== undefined) {
        next[key] = `rgb(${codes[i + 2]}, ${codes[i + 3]}, ${codes[i + 4]})`;
        i += 4;
      }
    }
  }
  return next;
}

/** Applies carriage returns: "50%\r100%" → "100%" (per line, \r\n is a plain newline). */
export function applyCarriageReturns(text: string): string {
  if (!text.includes('\r')) return text;
  return text
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => {
      if (!line.includes('\r')) return line;
      const parts = line.split('\r');
      let out = '';
      for (const part of parts) out = part + out.slice(part.length);
      return out;
    })
    .join('\n');
}

const ESCAPE = /\u001b\[([0-9;?]*)([A-Za-z])|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)|\u001b[()][0-9A-Za-z]|\u001b[=>78DEHMc]/g;

export function parseAnsi(input: string): AnsiSegment[] {
  const text = applyCarriageReturns(input);
  const segments: AnsiSegment[] = [];
  let style: AnsiStyle = {};
  let last = 0;
  const push = (chunk: string) => {
    if (!chunk) return;
    const previous = segments[segments.length - 1];
    if (previous && previous.style === style) previous.text += chunk;
    else segments.push({ text: chunk, style });
  };
  for (const match of text.matchAll(ESCAPE)) {
    push(text.slice(last, match.index));
    last = match.index + match[0].length;
    if (match[2] === 'm') {
      const codes = (match[1] || '0')
        .split(';')
        .filter((part) => part !== '' && !part.startsWith('?'))
        .map(Number);
      style = applyCodes(style, codes.length ? codes : [0]);
    }
  }
  push(text.slice(last));
  return segments;
}

/** Output without escape sequences (for copy). */
export function stripAnsi(input: string): string {
  return applyCarriageReturns(input).replace(ESCAPE, '');
}
