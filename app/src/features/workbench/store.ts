import type { DiffLine } from '@pcd/protocol';
import { create } from 'zustand';
import type { ArtifactKind } from '@/features/artifacts/extract';
import { insertIntoComposer } from '@/features/composer/bridge';
import { useUi } from '@/stores/ui';

export type WorkbenchTab = 'files' | 'editor' | 'changes' | 'terminal' | 'context';
export type DiffViewMode = 'unified' | 'split';
export type ArtifactViewMode = 'preview' | 'code';

export interface EditorTab {
  path: string;
  root?: string;
  content: string;
  savedContent: string;
  loading: boolean;
  binary: boolean;
  truncated: boolean;
  tooLarge?: boolean;
  size: number;
  error?: string;
  dirty: boolean;
  externalChanged?: boolean;
  /** True for virtual read-only tabs opened from non-file artifacts. */
  virtual?: boolean;
}

export interface AdHocDiff {
  path?: string;
  diff: DiffLine[] | string;
  title?: string;
}

export interface OpenArtifactInput {
  id?: string;
  title: string;
  language?: string;
  content: string;
  kind?: 'code' | 'markdown' | 'html' | 'mermaid' | 'svg' | 'json' | 'csv';
}

export interface AdHocArtifact {
  id: string;
  title: string;
  language: string;
  content: string;
  kind: ArtifactKind | 'code';
  ts: number;
}

interface WorkbenchState {
  activeTab: WorkbenchTab;
  tabs: EditorTab[];
  activeFilePath: string | null;
  pendingLine: { path: string; line: number; tick: number } | null;

  selectedDiffPath: string | null;
  adHocDiff: AdHocDiff | null;
  diffViewMode: DiffViewMode;

  selectedArtifactId: string | null;
  selectedArtifactVersion: number | null;
  artifactViewMode: ArtifactViewMode;
  adHocArtifacts: AdHocArtifact[];

  /** Paths currently being modified by the agent (editor becomes read-only). */
  agentEditingPaths: Record<string, boolean>;

  /** Optional handler registered by Composer for `@path` insertion. */
  mentionHandler: ((text: string, sessionId?: string) => void) | null;

  setActiveTab(tab: WorkbenchTab): void;
  openFile(path: string, opts?: { root?: string; line?: number; virtualContent?: string }): void;
  closeFile(path: string): void;
  setActiveFile(path: string): void;
  updateTabContent(path: string, content: string): void;
  setTabState(path: string, patch: Partial<EditorTab>): void;
  markTabSaved(path: string, content: string): void;
  clearPendingLine(): void;

  setDiffViewMode(mode: DiffViewMode): void;
  openDiff(arg?: string | { path?: string; diff?: DiffLine[] | string; title?: string }): void;
  clearAdHocDiff(): void;

  setArtifactViewMode(mode: ArtifactViewMode): void;
  selectArtifact(id: string | null, version?: number | null): void;
  openArtifact(arg: string | OpenArtifactInput): void;

  openTerminal(): void;
  setAgentEditing(path: string, editing: boolean): void;
  registerMentionHandler(fn: ((text: string, sessionId?: string) => void) | null): void;
  mentionFile(path: string, sessionId?: string): void;
}

function normalizePath(p: string): string {
  return p.replace(/\\/g, '/').replace(/^\.\//, '');
}

let adHocSeq = 0;

export const useWorkbenchStore = create<WorkbenchState>((set, get) => ({
  activeTab: 'files',
  tabs: [],
  activeFilePath: null,
  pendingLine: null,

  selectedDiffPath: null,
  adHocDiff: null,
  diffViewMode: 'unified',

  selectedArtifactId: null,
  selectedArtifactVersion: null,
  artifactViewMode: 'preview',
  adHocArtifacts: [],

  agentEditingPaths: {},
  mentionHandler: null,

  setActiveTab(tab) {
    set({ activeTab: tab });
  },

  openFile(rawPath, opts) {
    const path = normalizePath(rawPath);
    const { tabs } = get();
    const existing = tabs.find((t) => t.path === path);
    const nextTabs = existing
      ? tabs.map((t) => (t.path === path && opts?.root && !t.root ? { ...t, root: opts.root } : t))
      : [
          ...tabs,
          {
            path,
            root: opts?.root,
            content: opts?.virtualContent ?? '',
            savedContent: opts?.virtualContent ?? '',
            loading: opts?.virtualContent === undefined,
            binary: false,
            truncated: false,
            size: opts?.virtualContent?.length ?? 0,
            dirty: false,
            virtual: opts?.virtualContent !== undefined,
          },
        ];

    set({
      activeTab: 'editor',
      tabs: nextTabs,
      activeFilePath: path,
      pendingLine: opts?.line !== undefined ? { path, line: opts.line, tick: (get().pendingLine?.tick ?? 0) + 1 } : get().pendingLine,
    });
    useUi.getState().setRightPanel(true, 'workbench');
  },

  closeFile(rawPath) {
    const path = normalizePath(rawPath);
    const { tabs, activeFilePath } = get();
    const idx = tabs.findIndex((t) => t.path === path);
    if (idx === -1) return;
    const nextTabs = tabs.filter((t) => t.path !== path);
    let nextActive = activeFilePath;
    if (activeFilePath === path) {
      nextActive = nextTabs[Math.min(idx, nextTabs.length - 1)]?.path ?? null;
    }
    set({ tabs: nextTabs, activeFilePath: nextActive });
  },

  setActiveFile(rawPath) {
    set({ activeFilePath: normalizePath(rawPath), activeTab: 'editor' });
  },

  updateTabContent(rawPath, content) {
    const path = normalizePath(rawPath);
    set({
      tabs: get().tabs.map((t) => (t.path === path ? { ...t, content, dirty: content !== t.savedContent } : t)),
    });
  },

  setTabState(rawPath, patch) {
    const path = normalizePath(rawPath);
    set({
      tabs: get().tabs.map((t) => (t.path === path ? { ...t, ...patch } : t)),
    });
  },

  markTabSaved(rawPath, content) {
    const path = normalizePath(rawPath);
    set({
      tabs: get().tabs.map((t) => (t.path === path ? { ...t, content, savedContent: content, dirty: false, externalChanged: false } : t)),
    });
  },

  clearPendingLine() {
    set({ pendingLine: null });
  },

  setDiffViewMode(mode) {
    set({ diffViewMode: mode });
  },

  openDiff(arg) {
    if (typeof arg === 'string') {
      set({
        activeTab: 'changes',
        selectedDiffPath: normalizePath(arg),
        adHocDiff: null,
      });
    } else if (arg) {
      const path = arg.path ? normalizePath(arg.path) : null;
      set({
        activeTab: 'changes',
        selectedDiffPath: path,
        adHocDiff: arg.diff !== undefined ? { path: path ?? undefined, diff: arg.diff, title: arg.title } : null,
      });
    } else {
      set({ activeTab: 'changes' });
    }
    useUi.getState().setRightPanel(true, 'workbench');
  },

  clearAdHocDiff() {
    set({ adHocDiff: null });
  },

  setArtifactViewMode(mode) {
    set({ artifactViewMode: mode });
  },

  selectArtifact(id, version = null) {
    set({ selectedArtifactId: id, selectedArtifactVersion: version });
  },

  openArtifact(arg) {
    if (typeof arg === 'string') {
      set({ selectedArtifactId: arg, selectedArtifactVersion: null });
    } else {
      const id = arg.id ?? `adhoc:${++adHocSeq}:${arg.title.toLowerCase().replace(/\s+/g, '-')}`;
      const existing = get().adHocArtifacts.find((a) => a.id === id);
      const entry: AdHocArtifact = {
        id,
        title: arg.title,
        language: arg.language ?? arg.kind ?? 'text',
        content: arg.content,
        kind: arg.kind ?? 'code',
        ts: Date.now(),
      };
      const adHocArtifacts = existing ? get().adHocArtifacts.map((a) => (a.id === id ? entry : a)) : [...get().adHocArtifacts, entry];
      set({
        adHocArtifacts,
        selectedArtifactId: id,
        selectedArtifactVersion: null,
        artifactViewMode: entry.kind === 'code' ? 'code' : 'preview',
      });
    }
    useUi.getState().setRightPanel(true, 'artifacts');
  },

  openTerminal() {
    set({ activeTab: 'terminal' });
    useUi.getState().setRightPanel(true, 'workbench');
  },

  setAgentEditing(rawPath, editing) {
    const path = normalizePath(rawPath);
    const next = { ...get().agentEditingPaths };
    if (editing) next[path] = true;
    else delete next[path];
    set({ agentEditingPaths: next });
  },

  registerMentionHandler(fn) {
    set({ mentionHandler: fn });
  },

  mentionFile(rawPath, sessionId) {
    const mentionText = `@${normalizePath(rawPath)} `;
    const handler = get().mentionHandler;
    if (handler) {
      handler(mentionText, sessionId);
      return;
    }
    insertIntoComposer(mentionText, sessionId);
    useUi.getState().focusComposer();
  },
}));

/** Convenience imperative actions for cross-feature callers (conversation, composer, shell). */
export const workbenchActions = {
  openFile: (path: string, opts?: { root?: string; line?: number }) => useWorkbenchStore.getState().openFile(path, opts),
  openDiff: (arg?: string | { path?: string; diff?: DiffLine[] | string; title?: string }) => useWorkbenchStore.getState().openDiff(arg),
  openArtifact: (arg: string | OpenArtifactInput) => useWorkbenchStore.getState().openArtifact(arg),
  openTerminal: () => useWorkbenchStore.getState().openTerminal(),
  mentionFile: (path: string, sessionId?: string) => useWorkbenchStore.getState().mentionFile(path, sessionId),
};
