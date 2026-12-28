import { formatNumber, getLanguage } from '@/i18n';

/** 950 → "950", 12_345 → "12.3k", 2_400_000 → "2.4M" (locale decimal separator). */
export function compactNumber(n: number): string {
  const language = getLanguage();
  if (Math.abs(n) < 1000) return formatNumber(Math.round(n), language);
  return new Intl.NumberFormat(language, { notation: 'compact', maximumFractionDigits: 1 }).format(n);
}

/** 850 → "0.9s", 12_400 → "12s", 95_000 → "1m 35s". Units are language neutral enough (s/m). */
export function formatDuration(ms: number): string {
  const ru = getLanguage() === 'ru';
  const s = ms / 1000;
  if (s < 10) return `${s.toFixed(1).replace('.', ru ? ',' : '.')}${ru ? ' с' : 's'}`;
  if (s < 60) return `${Math.round(s)}${ru ? ' с' : 's'}`;
  const m = Math.floor(s / 60);
  const rest = Math.round(s - m * 60);
  return ru ? `${m} мин ${rest} с` : `${m}m ${rest}s`;
}

/** Last path segment ("src/app.ts" → "app.ts"). */
export function baseName(path: string): string {
  const parts = path.replace(/\\/g, '/').split('/').filter(Boolean);
  return parts[parts.length - 1] ?? path;
}
