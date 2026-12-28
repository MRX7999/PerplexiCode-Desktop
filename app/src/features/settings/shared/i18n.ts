import type { UiLanguage } from '@pcd/protocol';

export type StringDict = Record<string, string>;

export interface LocalizedStrings {
  en: StringDict;
  ru: StringDict;
}

export type TranslateFn = (key: string, vars?: Record<string, string | number>) => string;

export function createTranslator(dict: LocalizedStrings, lang: UiLanguage): TranslateFn {
  const table = lang === 'ru' ? dict.ru : dict.en;
  const fallback = dict.en;
  return (key: string, vars?: Record<string, string | number>): string => {
    let text = table[key] ?? fallback[key] ?? key;
    if (vars) {
      for (const [k, v] of Object.entries(vars)) {
        text = text.replaceAll(`{${k}}`, String(v));
      }
    }
    return text;
  };
}

/** Formats an ISO cooldown timestamp into a localized human-readable string (never raw ISO). */
export function formatCooldown(iso: string, lang: UiLanguage, t: TranslateFn, now: number = Date.now()): string {
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return t('accounts.cooldownUntil', { time: iso });
  const date = new Date(parsed);
  const locale = lang === 'ru' ? 'ru-RU' : 'en-US';
  const clockTime = new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);

  const diffMs = parsed - now;
  if (diffMs > 0) {
    const minutes = Math.max(1, Math.round(diffMs / 60_000));
    if (minutes < 120) {
      return t('accounts.cooldownForUntil', { minutes, time: clockTime });
    }
  }
  return t('accounts.cooldownUntil', { time: clockTime });
}

/** Formats an ISO timestamp or epoch ms using the active UI language rather than the browser default locale. */
export function formatLocalizedDateTime(value: string | number, lang: UiLanguage): string {
  const parsed = typeof value === 'number' ? value : Date.parse(value);
  if (!Number.isFinite(parsed)) return String(value);
  const locale = lang === 'ru' ? 'ru-RU' : 'en-US';
  return new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeStyle: 'short' }).format(new Date(parsed));
}

/** Translates standard Perplexity quota lines into Russian when lang === 'ru'. */
export function localizeQuotaLine(line: string, lang: UiLanguage): string {
  if (lang !== 'ru') return line;
  let out = line;
  out = out
    .replace(/^Pro searches:/i, 'Pro-поиски:')
    .replace(/^Deep Research:/i, 'Глубокий поиск:')
    .replace(/^Research:/i, 'Исследования:')
    .replace(/^Labs:/i, 'Лаборатория:')
    .replace(/^File uploads:/i, 'Загрузки файлов:');
  out = out
    .replace(/\bunlimited\b/i, 'безлимит')
    .replace(/\b(\d+)\s+left today\b/i, 'осталось $1 сегодня')
    .replace(/\b(\d+)\s+left this month\b/i, 'осталось $1 в этом месяце')
    .replace(/\b(\d+)\s+left this week\b/i, 'осталось $1 на этой неделе')
    .replace(/\b(\d+)\s+left\b/i, 'осталось $1')
    .replace(/\b(\d+)\s+remaining\b/i, 'осталось $1');
  return out;
}
