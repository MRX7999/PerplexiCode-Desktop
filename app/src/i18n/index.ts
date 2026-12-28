/**
 * Tiny typed i18n for PerplexiCode Desktop (EN + RU).
 *
 * Each feature keeps its strings in its own `strings.ts`:
 *
 *   import { defineStrings } from '@/i18n';
 *   export const strings = defineStrings('composer', {
 *     en: { send: 'Send', files: '{count, plural, one {# file} other {# files}}', hello: 'Hello, {name}' },
 *     ru: { send: 'Отправить', files: '{count, plural, one {# файл} few {# файла} many {# файлов} other {# файла}}', hello: 'Привет, {name}' },
 *   });
 *
 * and uses it in components:   const t = strings.useT();   t('files', { count: 3 })
 * or outside React:            strings.t('send')
 *
 * The RU table must have exactly the keys of EN (checked by TypeScript). The active language follows
 * settings.ui.language (the settings store calls setLanguage), the default is the browser language.
 *
 * Message syntax: `{name}` interpolation, `{n, plural, zero {...} one {...} few {...} many {...} other {...}}`
 * plurals (Intl.PluralRules categories, `#` = the formatted number, `=0 {...}` exact matches).
 */
import { useSyncExternalStore } from 'react';

export type Language = 'en' | 'ru';
export const LANGUAGES: readonly Language[] = ['en', 'ru'];

export type Vars = Record<string, string | number>;

type Listener = () => void;

function detectLanguage(): Language {
  if (typeof navigator === 'undefined') return 'en';
  return navigator.language?.toLowerCase().startsWith('ru') ? 'ru' : 'en';
}

let current: Language = detectLanguage();
const listeners = new Set<Listener>();

export function getLanguage(): Language {
  return current;
}

export function setLanguage(language: Language): void {
  if (language === current || !LANGUAGES.includes(language)) return;
  current = language;
  if (typeof document !== 'undefined') document.documentElement.lang = language;
  for (const listener of listeners) listener();
}

function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useLanguage(): Language {
  return useSyncExternalStore(subscribe, getLanguage, getLanguage);
}

const pluralRules = new Map<Language, Intl.PluralRules>();
const numberFormats = new Map<Language, Intl.NumberFormat>();

function plural(language: Language, n: number): Intl.LDMLPluralRule {
  let rules = pluralRules.get(language);
  if (!rules) pluralRules.set(language, (rules = new Intl.PluralRules(language)));
  return rules.select(n);
}

export function formatNumber(n: number, language: Language = current): string {
  let format = numberFormats.get(language);
  if (!format) numberFormats.set(language, (format = new Intl.NumberFormat(language)));
  return format.format(n);
}

/** Finds the index of the brace that closes the one at `open`. */
function matchBrace(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length; i += 1) {
    if (text[i] === '{') depth += 1;
    else if (text[i] === '}') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function formatPlural(body: string, n: number, language: Language): string {
  const forms = new Map<string, string>();
  let i = 0;
  while (i < body.length) {
    const open = body.indexOf('{', i);
    if (open < 0) break;
    const key = body.slice(i, open).trim();
    const close = matchBrace(body, open);
    if (close < 0) break;
    forms.set(key, body.slice(open + 1, close));
    i = close + 1;
  }
  const chosen = forms.get(`=${n}`) ?? forms.get(plural(language, n)) ?? forms.get('other') ?? '';
  return chosen.replace(/#/g, formatNumber(n, language));
}

/** Formats one message. Exported for tests and for strings that come from data. */
export function format(message: string, vars: Vars | undefined, language: Language = current): string {
  if (!vars || !message.includes('{')) return message;
  let out = '';
  let i = 0;
  while (i < message.length) {
    const open = message.indexOf('{', i);
    if (open < 0) {
      out += message.slice(i);
      break;
    }
    out += message.slice(i, open);
    const close = matchBrace(message, open);
    if (close < 0) {
      out += message.slice(open);
      break;
    }
    const inner = message.slice(open + 1, close);
    const pluralMatch = /^\s*(\w+)\s*,\s*plural\s*,([\s\S]*)$/.exec(inner);
    if (pluralMatch) {
      const value = Number(vars[pluralMatch[1]]);
      out += formatPlural(pluralMatch[2], Number.isFinite(value) ? value : 0, language);
    } else {
      const value = vars[inner.trim()];
      out += value === undefined ? `{${inner}}` : typeof value === 'number' ? formatNumber(value, language) : value;
    }
    i = close + 1;
  }
  return out;
}

export type Translator<K extends string> = (key: K, vars?: Vars) => string;

export interface StringTable<K extends string> {
  readonly namespace: string;
  /** Translates with the current language (outside React, or inside event handlers). */
  t: Translator<K>;
  /** React hook: re-renders on language change. */
  useT(): Translator<K>;
  readonly tables: Record<Language, Record<K, string>>;
}

const namespaces = new Map<string, StringTable<string>>();

/** Registers the strings of a feature. `ru` must have exactly the keys of `en`. */
export function defineStrings<const E extends Record<string, string>>(
  namespace: string,
  tables: { en: E; ru: { [K in keyof E]: string } },
): StringTable<Extract<keyof E, string>> {
  type K = Extract<keyof E, string>;
  const all = tables as unknown as Record<Language, Record<K, string>>;
  const translate =
    (language: Language): Translator<K> =>
    (key, vars) =>
      format(all[language][key] ?? all.en[key] ?? key, vars, language);
  const cache = new Map<Language, Translator<K>>();
  const forLanguage = (language: Language): Translator<K> => {
    let fn = cache.get(language);
    if (!fn) cache.set(language, (fn = translate(language)));
    return fn;
  };
  const table: StringTable<K> = {
    namespace,
    tables: all,
    t: (key, vars) => forLanguage(current)(key, vars),
    useT() {
      const language = useLanguage();
      return forLanguage(language);
    },
  };
  namespaces.set(namespace, table as unknown as StringTable<string>);
  return table;
}

/** Registered namespaces (used by the i18n completeness test). */
export function registeredNamespaces(): ReadonlyMap<string, StringTable<string>> {
  return namespaces;
}

/** Relative date label used by lists ("5 min ago"). */
export function formatRelative(ts: number, now: number = Date.now(), language: Language = current): string {
  const rtf = new Intl.RelativeTimeFormat(language, { numeric: 'auto' });
  const diff = Math.round((ts - now) / 1000);
  const abs = Math.abs(diff);
  if (abs < 60) return rtf.format(0, 'second');
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
  if (abs < 86400 * 7) return rtf.format(Math.round(diff / 86400), 'day');
  return new Intl.DateTimeFormat(language, { day: 'numeric', month: 'short', year: now - ts > 86400 * 365 * 1000 ? 'numeric' : undefined }).format(ts);
}
