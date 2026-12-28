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
