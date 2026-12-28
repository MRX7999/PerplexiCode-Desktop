import * as shell from '../../../lib/shell';

export type UpdateInfo = NonNullable<Awaited<ReturnType<typeof shell.checkForUpdate>>>;

export function isTauriEnv(): boolean {
  return shell.isTauri();
}

export async function shellLoginStart(): Promise<{ ok: boolean; unsupported?: boolean }> {
  if (!shell.isTauri()) return { ok: false, unsupported: true };
  return shell.loginStart();
}

export async function shellSetQuickEntryShortcut(
  shortcut: string,
): Promise<{ ok: boolean; unsupported?: boolean; error?: string }> {
  if (!shell.isTauri()) return { ok: false, unsupported: true };
  try {
    await shell.setQuickEntryShortcut(shortcut);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function shellSetCloseToTray(enabled: boolean): Promise<void> {
  if (shell.isTauri()) await shell.setCloseToTray(enabled);
}

export async function shellSetLaunchAtLogin(enabled: boolean): Promise<void> {
  if (shell.isTauri()) await shell.setLaunchAtLogin(enabled);
}

export async function shellSetMenuLanguage(language: 'en' | 'ru'): Promise<void> {
  if (shell.isTauri()) await shell.setMenuLanguage(language);
}

export async function shellOpenExternal(url: string): Promise<void> {
  await shell.openExternal(url);
}

export async function shellRevealInFolder(path: string): Promise<{ ok: boolean; unsupported?: boolean }> {
  if (!shell.isTauri()) return { ok: false, unsupported: true };
  await shell.revealInFolder(path);
  return { ok: true };
}

export async function shellSaveFile(filename: string, content: string): Promise<boolean> {
  return shell.saveFile(filename, content);
}

export async function shellSetRemoteToken(
  token: string,
  endpoint: string,
): Promise<{ ok: boolean; unsupported?: boolean; error?: string }> {
  if (!shell.isTauri()) return { ok: false, unsupported: true };
  try {
    await shell.setRemoteToken(token, endpoint);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function shellCheckForUpdate(): Promise<{ supported: boolean; update: UpdateInfo | null; error?: string }> {
  if (!shell.isTauri()) return { supported: false, update: null };
  try {
    const enabled = await shell.updaterEnabled();
    if (!enabled) return { supported: false, update: null };
    const update = await shell.checkForUpdate();
    return { supported: true, update };
  } catch (err) {
    return { supported: true, update: null, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function shellRestartApp(): Promise<void> {
  if (shell.isTauri()) await shell.restartApp();
}
