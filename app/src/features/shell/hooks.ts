import type { TaskState } from '@pcd/protocol';
import { useEffect } from 'react';
import { detectPlatform, matchesShortcut } from '@/components/ui';
import { useLanguage } from '@/i18n';
import { onDeepLink, onMenu, onOpenSession, setMenuLanguage } from '@/lib/shell';
import { needsAttention, toast, useApp, useSessions, useUi, type Tab } from '@/stores';
import { formatRoute, parseDeepLink, parseRoute, type Route } from './routes';
import { shellStrings } from './strings';

const TABS: Tab[] = ['chat', 'cowork', 'code'];

/** Opens a session in its own tab (the summary decides the tab). */
export function openSessionById(sessionId: string): void {
  const summary = useSessions.getState().summaries[sessionId];
  if (!summary) {
    toast.warning(shellStrings.t('sessionMissing'));
    return;
  }
  useUi.getState().openSession(summary.kind, sessionId);
}

function applyRoute(route: Route): void {
  const ui = useUi.getState();
  if (route.tab) {
    if (route.sessionId) ui.openSession(route.tab, route.sessionId);
    else ui.setTab(route.tab);
  }
  if (route.page.name !== 'workspace') ui.setPage(route.page);
}

/** Two-way sync between the ui store and location.hash (replaceState, no history spam). */
export function useHashRoute(): void {
  useEffect(() => {
    const initial = parseRoute(window.location.hash);
    if (initial) applyRoute(initial);
    const write = () => {
      const { tab, activeSession, page } = useUi.getState();
      const next = formatRoute(tab, activeSession[tab], page);
      if (window.location.hash !== next) window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}${next}`);
    };
    write();
    const unsubscribe = useUi.subscribe((state, prev) => {
      if (state.tab !== prev.tab || state.page !== prev.page || state.activeSession !== prev.activeSession) write();
    });
    const onHash = () => {
      const route = parseRoute(window.location.hash);
      if (route) applyRoute(route);
    };
    window.addEventListener('hashchange', onHash);
    return () => {
      unsubscribe();
      window.removeEventListener('hashchange', onHash);
    };
  }, []);
}

function isEditable(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');
}

/**
 * Global shortcuts (mod = ⌘ on macOS, Ctrl elsewhere):
 *   mod+N new session · mod+B sidebar · mod+\ side panel · mod+, settings · mod+K palette
 *   mod+1/2/3 tabs · mod+L focus composer · Esc closes a page (when no overlay is open)
 */
export function useGlobalShortcuts(): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return;
      const ui = useUi.getState();
      const platform = detectPlatform(useApp.getState().info);
      const is = (shortcut: string) => matchesShortcut(event, shortcut, platform);
      const run = (fn: () => void) => {
        event.preventDefault();
        fn();
      };
      if (is('mod+k')) return run(() => ui.setPaletteOpen(!ui.paletteOpen));
      if (is('mod+n')) return run(() => ui.newSession());
      if (is('mod+b')) return run(() => ui.toggleSidebar());
      if (is('mod+\\')) return run(() => ui.toggleRightPanel());
      if (is('mod+,')) return run(() => (ui.page.name === 'settings' ? ui.closePage() : ui.openSettings()));
      if (is('mod+l')) return run(() => {
        if (ui.page.name !== 'workspace') ui.closePage();
        ui.focusComposer();
      });
      for (let i = 0; i < TABS.length; i += 1) {
        if (is(`mod+${i + 1}`)) return run(() => ui.setTab(TABS[i]!));
      }
      if (event.key === 'Escape' && ui.page.name !== 'workspace' && ui.page.name !== 'onboarding' && !ui.paletteOpen && !isEditable(event.target)) {
        // Radix overlays stop Escape themselves; only a bare page reaches this.
        if (!document.querySelector('[role="dialog"][data-state="open"], [role="menu"][data-state="open"]')) run(() => ui.closePage());
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

/** Native menu, deep links, notification clicks, and the native menu language. */
export function useNativeEvents(): void {
  const language = useLanguage();
  useEffect(() => {
    void setMenuLanguage(language).catch(() => undefined);
  }, [language]);

  useEffect(() => {
    const offMenu = onMenu((action) => {
      const ui = useUi.getState();
      switch (action) {
        case 'new-chat':
          return ui.newSession('chat');
        case 'settings':
          return ui.openSettings();
        case 'search':
        case 'command-palette':
          return ui.setPaletteOpen(true);
        case 'toggle-sidebar':
          return ui.toggleSidebar();
      }
    });
    const offSession = onOpenSession((id) => openSessionById(id));
    const offLink = onDeepLink((raw) => handleDeepLink(raw));
    return () => {
      offMenu();
      offSession();
      offLink();
    };
  }, []);
}

export function handleDeepLink(raw: string): void {
  const link = parseDeepLink(raw);
  const ui = useUi.getState();
  if (!link) {
    toast.warning(shellStrings.t('deepLinkUnknown', { url: raw.slice(0, 120) }));
    return;
  }
  switch (link.kind) {
    case 'new':
      ui.newSession(link.tab);
      if (link.prompt) {
        // Never auto-send: the prompt lands in the composer for review.
        ui.setDraft(link.tab, link.prompt);
        toast.info(shellStrings.t('deepLinkDraft'));
      }
      return;
    case 'session':
      return openSessionById(link.sessionId);
    case 'settings':
      return ui.openSettings(link.section);
    case 'page':
      return applyRoute(link.route);
  }
}

const FINISHED: TaskState[] = ['completed', 'idle', 'error'];

/** In-app notice when a background session finishes, fails, or starts waiting for the user. */
export function useSessionNotifications(): void {
  useEffect(
    () =>
      useSessions.subscribe((state, prev) => {
        if (state.summaries === prev.summaries) return;
        const ui = useUi.getState();
        for (const summary of Object.values(state.summaries)) {
          const before = prev.summaries[summary.id];
          if (!before || before === summary) continue;
          const visible = ui.page.name === 'workspace' && ui.tab === summary.kind && ui.activeSession[summary.kind] === summary.id && !document.hidden;
          if (visible) continue;
          const title = summary.title || shellStrings.t('untitled');
          const action = { label: shellStrings.t('view'), run: () => openSessionById(summary.id) };
          if (needsAttention(summary) && !needsAttention(before)) {
            toast.push({ kind: 'warning', title: shellStrings.t('sessionNeedsApproval', { title }), action, duration: 0 });
          } else if (before.state === 'running' && FINISHED.includes(summary.state)) {
            toast.push({ kind: summary.state === 'error' ? 'error' : 'success', title: shellStrings.t(summary.state === 'error' ? 'sessionFailed' : 'sessionFinished', { title }), action });
          }
        }
      }),
    [],
  );
}
