import type { Page, Tab } from '@/stores';

/**
 * Hash routes of the main window (used by deep links, docs screenshots and QA):
 *   #/chat | #/cowork | #/code [/<sessionId>]
 *   #/settings[/<section>]  #/connectors  #/library[/<section>]  #/onboarding
 * '#/quick' is the separate Quick Entry window and is handled by App.
 */
export interface Route {
  tab?: Tab;
  sessionId?: string;
  page: Page;
}

const TABS: readonly Tab[] = ['chat', 'cowork', 'code'];

export function isTab(value: string | undefined): value is Tab {
  return value !== undefined && (TABS as readonly string[]).includes(value);
}

export function parseRoute(hash: string): Route | undefined {
  const parts = hash
    .replace(/^#\/?/, '')
    .split('/')
    .filter(Boolean)
    .map((part) => decodeURIComponent(part));
  const [head, arg] = parts;
  if (!head) return undefined;
  if (isTab(head)) return { tab: head, sessionId: arg, page: { name: 'workspace' } };
  if (head === 'settings') return { page: { name: 'settings', section: arg } };
  if (head === 'library') return { page: { name: 'library', section: arg } };
  if (head === 'connectors') return { page: { name: 'connectors' } };
  if (head === 'onboarding') return { page: { name: 'onboarding' } };
  return undefined;
}

export function formatRoute(tab: Tab, sessionId: string | undefined, page: Page): string {
  const enc = encodeURIComponent;
  switch (page.name) {
    case 'settings':
      return page.section ? `#/settings/${enc(page.section)}` : '#/settings';
    case 'library':
      return page.section ? `#/library/${enc(page.section)}` : '#/library';
    case 'connectors':
      return '#/connectors';
    case 'onboarding':
      return '#/onboarding';
    case 'workspace':
      return sessionId ? `#/${tab}/${enc(sessionId)}` : `#/${tab}`;
  }
}

export type DeepLink =
  | { kind: 'new'; tab: Tab; prompt?: string }
  | { kind: 'session'; sessionId: string }
  | { kind: 'settings'; section?: string }
  | { kind: 'page'; route: Route };

/**
 * perplexicode://new?tab=code&prompt=…   (prompt goes into the composer, never auto-sent)
 * perplexicode://session/<id>
 * perplexicode://settings[/<section>]
 * perplexicode://connectors | library[/<section>] | onboarding | chat | cowork | code
 */
export function parseDeepLink(raw: string): DeepLink | undefined {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return undefined;
  }
  if (url.protocol !== 'perplexicode:') return undefined;
  // perplexicode://session/abc → host "session", pathname "/abc"; also accept perplexicode:session/abc.
  const segments = [url.hostname, ...url.pathname.split('/')].filter(Boolean).map((s) => decodeURIComponent(s));
  const [head, arg] = segments;
  if (head === 'new') {
    const tab = url.searchParams.get('tab') ?? 'chat';
    const prompt = url.searchParams.get('prompt') ?? undefined;
    return { kind: 'new', tab: isTab(tab) ? tab : 'chat', prompt: prompt?.slice(0, 20000) };
  }
  if (head === 'session' && arg) return { kind: 'session', sessionId: arg };
  if (head === 'settings') return { kind: 'settings', section: arg };
  const route = parseRoute(`#/${segments.map(encodeURIComponent).join('/')}`);
  return route ? { kind: 'page', route } : undefined;
}
