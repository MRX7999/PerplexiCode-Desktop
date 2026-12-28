import type { SessionKind, ThemePreference } from '@pcd/protocol';
import { create } from 'zustand';

/**
 * Layout and navigation state of the window. Persisted to localStorage (layout only, never data).
 *
 * Navigation model:
 *  - `tab` is the workspace (Chat / Cowork / Code); each tab remembers its active session
 *    (`activeSession[tab]`, undefined = the new-session start screen of that tab).
 *  - `page` overlays a full-page view over the workspace: settings / connectors / library.
 *  - `rightPanel` is the side panel of the workspace: workbench (code), cowork (progress), artifacts.
 */

export type Tab = SessionKind;
export type Page =
  { name: 'workspace' } | { name: 'settings'; section?: string } | { name: 'connectors' } | { name: 'library'; section?: string } | { name: 'onboarding' };
export type RightPanelView = 'workbench' | 'artifacts' | 'cowork';

interface Persisted {
  tab: Tab;
  activeSession: Partial<Record<Tab, string>>;
  sidebarCollapsed: boolean;
  sidebarWidth: number;
  rightPanelOpen: boolean;
  rightPanelWidth: number;
  rightPanelView: Partial<Record<Tab, RightPanelView>>;
  /** Working folder chosen on the start screen of cowork / code (remembered per tab). */
  folder: Partial<Record<Tab, { cwd: string; projectId?: string }>>;
}

export interface Draft {
  tab: Tab;
  text: string;
  mode?: string;
  /** Start the new session in an isolated git worktree. */
  worktree?: boolean;
  tick: number;
}

interface UiState extends Persisted {
  page: Page;
  paletteOpen: boolean;
  /** Resolved theme applied to <html data-theme>. */
  theme: 'dark' | 'light';
  /** Incremented to ask the composer of the active view to take focus. */
  focusComposerTick: number;
  /** Pending text for the composer of a new session (scenario cards, deep links). */
  draft?: Draft;
  /** Project selected in the sidebar: filters the history and is used by new sessions. */
  projectFilter?: string;

  setTab(tab: Tab): void;
  openSession(tab: Tab, sessionId: string | undefined): void;
  /** Shows the start screen of a tab (the "New chat / task / session" button). */
  newSession(tab?: Tab): void;
  setPage(page: Page): void;
  openSettings(section?: string): void;
  openLibrary(section?: string): void;
  openConnectors(): void;
  closePage(): void;
  setPaletteOpen(open: boolean): void;
  toggleSidebar(): void;
  setSidebarWidth(width: number): void;
  setRightPanel(open: boolean, view?: RightPanelView): void;
  toggleRightPanel(view?: RightPanelView): void;
  setRightPanelWidth(width: number): void;
  applyTheme(preference: ThemePreference): void;
  focusComposer(): void;
  setDraft(tab: Tab, text: string, options?: { mode?: string; worktree?: boolean }): void;
  /** Composer of a new session: returns and clears the pending draft of its tab. */
  takeDraft(tab: Tab): Omit<Draft, 'tab' | 'tick'> | undefined;
  setFolder(tab: Tab, folder: { cwd: string; projectId?: string } | undefined): void;
  setProjectFilter(projectId: string | undefined): void;
}

const STORAGE_KEY = 'pcd.ui.v1';

export const SIDEBAR_MIN = 220;
export const SIDEBAR_MAX = 420;
export const RIGHT_MIN = 320;
export const RIGHT_MAX = 900;

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, Math.round(n)));

const defaults: Persisted = {
  tab: 'chat',
  activeSession: {},
  sidebarCollapsed: false,
  sidebarWidth: 272,
  rightPanelOpen: true,
  rightPanelWidth: 460,
  rightPanelView: {},
  folder: {},
};

function load(): Persisted {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<Persisted>;
    return {
      ...defaults,
      ...parsed,
      tab: parsed.tab === 'cowork' || parsed.tab === 'code' || parsed.tab === 'chat' ? parsed.tab : 'chat',
      sidebarWidth: clamp(parsed.sidebarWidth ?? defaults.sidebarWidth, SIDEBAR_MIN, SIDEBAR_MAX),
      rightPanelWidth: clamp(parsed.rightPanelWidth ?? defaults.rightPanelWidth, RIGHT_MIN, RIGHT_MAX),
    };
  } catch {
    return defaults;
  }
}

function systemTheme(): 'dark' | 'light' {
  if (typeof matchMedia === 'undefined') return 'dark';
  return matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

let themePreference: ThemePreference = 'system';
let draftTick = 0;

export const useUi = create<UiState>((set, get) => ({
  ...load(),
  page: { name: 'workspace' },
  paletteOpen: false,
  theme: 'dark',
  focusComposerTick: 0,

  setTab: (tab) => set({ tab, page: { name: 'workspace' } }),
  openSession: (tab, sessionId) => set({ tab, page: { name: 'workspace' }, activeSession: { ...get().activeSession, [tab]: sessionId } }),
  newSession(tab = get().tab) {
    set({ tab, page: { name: 'workspace' }, activeSession: { ...get().activeSession, [tab]: undefined }, focusComposerTick: get().focusComposerTick + 1 });
  },
  setPage: (page) => set({ page }),
  openSettings: (section) => set({ page: { name: 'settings', section } }),
  openLibrary: (section) => set({ page: { name: 'library', section } }),
  openConnectors: () => set({ page: { name: 'connectors' } }),
  closePage: () => set({ page: { name: 'workspace' } }),
  setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
  toggleSidebar: () => set({ sidebarCollapsed: !get().sidebarCollapsed }),
  setSidebarWidth: (width) => set({ sidebarWidth: clamp(width, SIDEBAR_MIN, SIDEBAR_MAX) }),
  setRightPanel(open, view) {
    set({ rightPanelOpen: open, rightPanelView: view ? { ...get().rightPanelView, [get().tab]: view } : get().rightPanelView });
  },
  toggleRightPanel(view) {
    const { rightPanelOpen, rightPanelView, tab } = get();
    if (view && rightPanelOpen && rightPanelView[tab] !== view) {
      set({ rightPanelView: { ...rightPanelView, [tab]: view } });
      return;
    }
    get().setRightPanel(!rightPanelOpen, view);
  },
  setRightPanelWidth: (width) => set({ rightPanelWidth: clamp(width, RIGHT_MIN, RIGHT_MAX) }),
  applyTheme(preference) {
    themePreference = preference;
    const theme = preference === 'system' ? systemTheme() : preference;
    if (typeof document !== 'undefined') document.documentElement.dataset.theme = theme;
    set({ theme });
  },
  focusComposer: () => set({ focusComposerTick: get().focusComposerTick + 1 }),
  setDraft(tab, text, options) {
    draftTick += 1;
    set({ draft: { tab, text, mode: options?.mode, worktree: options?.worktree, tick: draftTick } });
  },
  takeDraft(tab) {
    const draft = get().draft;
    if (!draft || draft.tab !== tab) return undefined;
    set({ draft: undefined });
    return { text: draft.text, mode: draft.mode, worktree: draft.worktree };
  },
  setFolder: (tab, folder) => set({ folder: { ...get().folder, [tab]: folder } }),
  setProjectFilter: (projectFilter) => set({ projectFilter }),
}));

/** The default right panel of a tab. */
export function rightPanelFor(tab: Tab, chosen: RightPanelView | undefined): RightPanelView {
  if (chosen) return chosen;
  return tab === 'code' ? 'workbench' : tab === 'cowork' ? 'cowork' : 'artifacts';
}

if (typeof window !== 'undefined') {
  useUi.subscribe((state, previous) => {
    const keys: (keyof Persisted)[] = [
      'tab',
      'activeSession',
      'sidebarCollapsed',
      'sidebarWidth',
      'rightPanelOpen',
      'rightPanelWidth',
      'rightPanelView',
      'folder',
    ];
    if (keys.every((key) => state[key] === previous[key])) return;
    const persisted = Object.fromEntries(keys.map((key) => [key, state[key]]));
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(persisted));
    } catch {
      /* storage full or disabled: layout simply is not remembered */
    }
  });
  if (typeof matchMedia !== 'undefined') {
    matchMedia('(prefers-color-scheme: light)').addEventListener?.('change', () => {
      if (themePreference === 'system') useUi.getState().applyTheme('system');
    });
  }
}
