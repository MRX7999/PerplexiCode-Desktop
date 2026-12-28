import { describe, expect, it } from 'vitest';
import { format, formatRelative, registeredNamespaces } from './index';
import '../features/shell/strings';
import '../features/shell/startStrings';
import '../features/sidebar/strings';
import '../features/onboarding/strings';

describe('format', () => {
  it('substitutes variables and keeps unknown placeholders', () => {
    expect(format('Hi {name}', { name: 'Ann' }, 'en')).toBe('Hi Ann');
    expect(format('Hi {who}', { name: 'Ann' }, 'en')).toBe('Hi {who}');
  });

  it('applies English plurals with exact forms', () => {
    const msg = '{n, plural, =0 {no files} one {# file} other {# files}}';
    expect(format(msg, { n: 0 }, 'en')).toBe('no files');
    expect(format(msg, { n: 1 }, 'en')).toBe('1 file');
    expect(format(msg, { n: 5 }, 'en')).toBe('5 files');
  });

  it('applies Russian one/few/many plurals', () => {
    const msg = '{n, plural, one {# файл} few {# файла} many {# файлов} other {# файла}}';
    expect(format(msg, { n: 1 }, 'ru')).toBe('1 файл');
    expect(format(msg, { n: 3 }, 'ru')).toBe('3 файла');
    expect(format(msg, { n: 11 }, 'ru')).toBe('11 файлов');
    expect(format(msg, { n: 21 }, 'ru')).toBe('21 файл');
  });

  it('formats relative times', () => {
    const now = Date.UTC(2026, 0, 10, 12);
    expect(formatRelative(now - 5 * 60_000, now, 'en')).toMatch(/5/);
  });
});

describe('string tables', () => {
  it('every shell-owned namespace has non-empty EN and RU strings with matching placeholders', () => {
    const vars = (s: string) => [...s.matchAll(/\{(\w+)[},]/g)].map((m) => m[1]).sort();
    for (const [name, table] of registeredNamespaces()) {
      for (const key of Object.keys(table.tables.en)) {
        const en = table.tables.en[key]!;
        const ru = table.tables.ru[key];
        expect(ru, `${name}.${key}`).toBeTruthy();
        expect(vars(ru!), `${name}.${key}`).toEqual(vars(en));
      }
    }
  });
});
