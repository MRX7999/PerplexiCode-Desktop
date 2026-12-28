import type { DeepPartial, DesktopSettings } from '@pcd/protocol';
import { create } from 'zustand';
import { setLanguage } from '@/i18n';
import { rpc } from '@/lib/rpc';
import { deepMerge } from './util';

interface SettingsState {
  settings: DesktopSettings | null;
  /** Number of updates in flight; the server's answer of the last one wins. */
  pending: number;
  /** Replaces the settings (bootstrap, settings.changed). */
  receive(settings: DesktopSettings): void;
  /** Optimistic update: applied at once, rolled back when the sidecar rejects it. Throws the rpc error. */
  update(patch: DeepPartial<DesktopSettings>): Promise<DesktopSettings>;
}

function applySideEffects(settings: DesktopSettings): void {
  setLanguage(settings.ui.language);
}

export const useSettings = create<SettingsState>((set, get) => ({
  settings: null,
  pending: 0,
  receive(settings) {
    applySideEffects(settings);
    set({ settings });
  },
  async update(patch) {
    const before = get().settings;
    if (before) {
      const optimistic = deepMerge<DesktopSettings>(before, patch);
      applySideEffects(optimistic);
      set({ settings: optimistic });
    }
    set((s) => ({ pending: s.pending + 1 }));
    try {
      const saved = await rpc.call('settings.update', { patch });
      if (get().pending === 1) get().receive(saved);
      return saved;
    } catch (error) {
      if (before && get().pending === 1) get().receive(before);
      throw error;
    } finally {
      set((s) => ({ pending: s.pending - 1 }));
    }
  },
}));

/** Non-null settings for components rendered after bootstrap. */
export function useSettingsValue<T>(select: (settings: DesktopSettings) => T): T | undefined {
  return useSettings((s) => (s.settings ? select(s.settings) : undefined));
}
