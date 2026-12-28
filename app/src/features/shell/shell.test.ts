import { describe, expect, it } from 'vitest';
import { formatRoute, parseDeepLink, parseRoute } from './routes';
import { fitLayout } from './Shell';
import { matchesShortcut } from '@/components/ui';

describe('routes', () => {
  it('round-trips workspace and page routes', () => {
    expect(parseRoute('#/code/s%201')).toEqual({ tab: 'code', sessionId: 's 1', page: { name: 'workspace' } });
    expect(formatRoute('code', 's 1', { name: 'workspace' })).toBe('#/code/s%201');
    expect(parseRoute('#/settings/models')).toEqual({ page: { name: 'settings', section: 'models' } });
    expect(parseRoute('#/nowhere')).toBeUndefined();
    expect(parseRoute('')).toBeUndefined();
  });

  it('parses deep links without auto-sending prompts', () => {
    expect(parseDeepLink('perplexicode://new?tab=code&prompt=fix%20it')).toEqual({ kind: 'new', tab: 'code', prompt: 'fix it' });
    expect(parseDeepLink('perplexicode://new?tab=bogus')).toEqual({ kind: 'new', tab: 'chat', prompt: undefined });
    expect(parseDeepLink('perplexicode://session/abc')).toEqual({ kind: 'session', sessionId: 'abc' });
    expect(parseDeepLink('perplexicode://library')).toEqual({ kind: 'page', route: { page: { name: 'library', section: undefined } } });
    expect(parseDeepLink('https://example.com')).toBeUndefined();
    expect(parseDeepLink('not a url')).toBeUndefined();
  });
});

describe('fitLayout', () => {
  it('keeps both side panes on wide windows', () => {
    expect(fitLayout(1600, 280, 420)).toEqual({ sidebar: 280, panel: 420 });
  });
  it('drops the sidebar before the right panel on narrow windows', () => {
    const fit = fitLayout(1024, 280, 460);
    expect(fit.sidebar).toBeNull();
    expect(fit.panel).not.toBeNull();
  });
  it('never leaves the main column below its minimum', () => {
    for (const width of [800, 1024, 1280, 1440]) {
      const fit = fitLayout(width, 300, 520);
      expect(width - 28 - (fit.sidebar ?? 0) - (fit.panel ?? 0)).toBeGreaterThanOrEqual(420);
    }
  });
});

describe('matchesShortcut', () => {
  const ev = (init: KeyboardEventInit) => new KeyboardEvent('keydown', init);
  it('maps mod to Cmd on macOS and Ctrl elsewhere', () => {
    expect(matchesShortcut(ev({ key: 'k', metaKey: true }), 'mod+k', 'darwin')).toBe(true);
    expect(matchesShortcut(ev({ key: 'k', ctrlKey: true }), 'mod+k', 'darwin')).toBe(false);
    expect(matchesShortcut(ev({ key: 'k', ctrlKey: true }), 'mod+k', 'win32')).toBe(true);
  });
  it('matches by physical key on other layouts', () => {
    expect(matchesShortcut(ev({ key: 'л', code: 'KeyK', ctrlKey: true }), 'mod+k', 'linux')).toBe(true);
    expect(matchesShortcut(ev({ key: 'K', code: 'KeyK', ctrlKey: true, shiftKey: true }), 'mod+k', 'linux')).toBe(false);
  });
});
