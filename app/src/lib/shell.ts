import type { Update } from '@tauri-apps/plugin-updater';
import { isTauri, RpcCallError } from './rpc';

export { isTauri };
export type MenuAction = 'new-chat' | 'settings' | 'search' | 'toggle-sidebar' | 'command-palette';
export type SidecarStatus = 'starting' | 'ready' | 'down';

async function command<T>(name: string, fallback: T, args?: Record<string, unknown>): Promise<T> {
  if (!isTauri()) return fallback;
  try {
    return await (await import('@tauri-apps/api/core')).invoke<T>(name, args);
  } catch (error) {
    if (error === 'keychain_unavailable') throw new RpcCallError(error, 'System keychain unavailable');
    throw error;
  }
}

function subscribe<T>(name: string, cb: (value: T) => void): () => void {
  if (!isTauri()) return () => {};
  let disposed = false;
  const ready = import('@tauri-apps/api/event').then(({ listen }) =>
    listen<T>('pcd://' + name, ({ payload }) => {
      if (!disposed) cb(payload);
    }),
  );
  if (name === 'deep-link') {
    void ready.then(async () => {
      if (!disposed) await command('flush_deep_links', undefined);
    });
  }
  return () => {
    disposed = true;
    void ready.then((off) => off());
  };
}

export const onMenu = (cb: (action: MenuAction) => void) => subscribe('menu', cb);
export const onOpenSession = (cb: (sessionId: string) => void) => subscribe('open-session', cb);
export const onDeepLink = (cb: (url: string) => void) => subscribe('deep-link', cb);
export const onSidecar = (cb: (status: SidecarStatus) => void) => subscribe('sidecar', cb);

export const loginStart = () => command<{ ok: boolean }>('login_start', { ok: false });
export const pickFolder = () => command<string | null>('pick_folder', null);
export const revealInFolder = (path: string) => command('reveal_in_folder', undefined, { path });
export const setQuickEntryShortcut = (shortcut: string) => command('set_quick_entry_shortcut', undefined, { shortcut });
export const setCloseToTray = (enabled: boolean) => command('set_close_to_tray', undefined, { enabled });
export const showMain = (sessionId?: string) => command('show_main', undefined, { sessionId });
export const showQuickEntry = () => command('show_quick_entry', undefined);
export const hideQuickEntry = () => command('hide_quick_entry', undefined);
export const setMenuLanguage = (language: 'en' | 'ru') => command('set_menu_language', undefined, { language });
export const updaterEnabled = () => command('updater_enabled', false);

export async function setRemoteToken(token: string, endpoint: string): Promise<void> {
  if (!isTauri()) throw new Error('Remote credentials require the desktop app');
  await command('set_remote_token', undefined, { token, endpoint });
}

export async function openExternal(url: string): Promise<void> {
  if (!['http:', 'https:', 'mailto:'].includes(new URL(url).protocol)) throw new Error('Unsupported URL');
  if (isTauri()) return command('open_external', undefined, { url });
  window.open(url, '_blank', 'noopener,noreferrer');
}

export async function saveFile(filename: string, content: string): Promise<boolean> {
  if (isTauri()) return command('save_file', false, { filename, content });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([content], { type: 'application/octet-stream' }));
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  return true;
}

export async function isLaunchAtLogin(): Promise<boolean> {
  return isTauri() && (await import('@tauri-apps/plugin-autostart')).isEnabled();
}

export async function setLaunchAtLogin(enabled: boolean): Promise<void> {
  if (!isTauri()) return;
  const plugin = await import('@tauri-apps/plugin-autostart');
  if (enabled !== (await plugin.isEnabled())) await (enabled ? plugin.enable() : plugin.disable());
}

export async function checkForUpdate(): Promise<Update | null> {
  return (await updaterEnabled()) ? (await import('@tauri-apps/plugin-updater')).check() : null;
}

export async function restartApp(): Promise<void> {
  if (isTauri()) await (await import('@tauri-apps/plugin-process')).relaunch();
}
