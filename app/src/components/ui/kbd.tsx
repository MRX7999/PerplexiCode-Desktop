import { clsx } from 'clsx';
import { useApp } from '@/stores/app';

export type Platform = 'darwin' | 'win32' | 'linux';

/** Platform from the sidecar's AppInfo, falling back to the browser before bootstrap. */
export function detectPlatform(info?: { platform: Platform }): Platform {
  if (info) return info.platform;
  const ua = typeof navigator !== 'undefined' ? `${navigator.platform} ${navigator.userAgent}` : '';
  if (/Mac|iPhone|iPad/i.test(ua)) return 'darwin';
  if (/Win/i.test(ua)) return 'win32';
  return 'linux';
}

export function usePlatform(): Platform {
  const info = useApp((s) => s.info);
  return detectPlatform(info);
}

export function isMacPlatform(): boolean {
  return detectPlatform(useApp.getState().info) === 'darwin';
}

const MAC: Record<string, string> = {
  mod: '⌘',
  cmd: '⌘',
  ctrl: '⌃',
  alt: '⌥',
  option: '⌥',
  shift: '⇧',
  enter: '↩',
  backspace: '⌫',
  escape: 'Esc',
  esc: 'Esc',
  tab: '⇥',
  up: '↑',
  down: '↓',
  left: '←',
  right: '→',
  arrowup: '↑',
  arrowdown: '↓',
  arrowleft: '←',
  arrowright: '→',
  space: 'Space',
};
const OTHER: Record<string, string> = {
  mod: 'Ctrl',
  cmd: 'Ctrl',
  ctrl: 'Ctrl',
  alt: 'Alt',
  option: 'Alt',
  shift: 'Shift',
  enter: 'Enter',
  backspace: 'Backspace',
  escape: 'Esc',
  esc: 'Esc',
  tab: 'Tab',
  up: '↑',
  down: '↓',
  left: '←',
  right: '→',
  arrowup: '↑',
  arrowdown: '↓',
  arrowleft: '←',
  arrowright: '→',
  space: 'Space',
};

/** "mod+shift+k" → ["⌘","⇧","K"] on macOS, ["Ctrl","Shift","K"] elsewhere. */
export function shortcutKeys(shortcut: string, platform: Platform): string[] {
  const map = platform === 'darwin' ? MAC : OTHER;
  return shortcut.split('+').map((part) => {
    const key = part.trim().toLowerCase();
    return map[key] ?? (key.length === 1 ? key.toUpperCase() : part.trim().charAt(0).toUpperCase() + part.trim().slice(1));
  });
}

export function formatShortcut(shortcut: string, platform: Platform): string {
  return shortcutKeys(shortcut, platform).join(platform === 'darwin' ? '' : '+');
}

/** Keyboard shortcut chip. `keys` uses "mod" for ⌘ / Ctrl: <Kbd keys="mod+k" />. */
export function Kbd({ keys, className }: { keys: string; className?: string }) {
  const platform = usePlatform();
  const parts = shortcutKeys(keys, platform);
  return (
    <kbd
      className={clsx('inline-flex shrink-0 items-center gap-0.5 font-sans text-[11px] font-medium text-secondary', className)}
      aria-label={formatShortcut(keys, platform)}
    >
      {parts.map((part, i) => (
        <span
          key={i}
          className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-[5px] border border-glass-border-subtle bg-pill px-1 leading-none"
        >
          {part}
        </span>
      ))}
    </kbd>
  );
}

/** true when the event matches "mod+shift+k" style shortcuts on the current platform. */
export function matchesShortcut(event: KeyboardEvent, shortcut: string, platform: Platform): boolean {
  const parts = shortcut.toLowerCase().split('+');
  const key = parts[parts.length - 1];
  const want = new Set(parts.slice(0, -1));
  const mod = platform === 'darwin' ? event.metaKey : event.ctrlKey;
  if (want.has('mod') !== mod) return false;
  if (want.has('shift') !== event.shiftKey) return false;
  if (want.has('alt') !== event.altKey) return false;
  if (platform === 'darwin' && want.has('ctrl') !== event.ctrlKey) return false;
  const pressed = event.key.toLowerCase();
  if (key === pressed) return true;
  // Layout-independent match for letters and digits (Russian keyboard layout, Shift+digit).
  if (/^[a-z]$/.test(key)) return event.code === `Key${key.toUpperCase()}`;
  if (/^[0-9]$/.test(key)) return event.code === `Digit${key}`;
  if (key === ',') return event.code === 'Comma';
  if (key === '\\') return event.code === 'Backslash';
  return false;
}
