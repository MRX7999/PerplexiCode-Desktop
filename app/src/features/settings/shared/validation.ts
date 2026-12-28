/**
 * Pure validation helpers for Settings, Permissions, Shortcuts, and Endpoints.
 */

export interface ValidationResult {
  valid: boolean;
  errorKey?: string;
}

const VALID_MODIFIERS = new Set(['CommandOrControl', 'CmdOrCtrl', 'Command', 'Cmd', 'Control', 'Ctrl', 'Alt', 'Option', 'Shift', 'Super', 'Meta']);

const VALID_KEY_PATTERN =
  /^([A-Z0-9]|F[1-9]|F1[0-9]|F2[0-4]|Space|Tab|Enter|Backspace|Delete|Escape|Up|Down|Left|Right|Home|End|PageUp|PageDown|Plus|Minus|Period|Comma|Slash|Backslash|BracketLeft|BracketRight|Semicolon|Quote|Backquote)$/;

/**
 * Validates a Tauri global accelerator string. Empty string is valid (disables shortcut).
 */
export function validateShortcut(shortcut: string): ValidationResult {
  const trimmed = shortcut.trim();
  if (trimmed === '') return { valid: true };

  const parts = trimmed
    .split('+')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length < 2) {
    return { valid: false, errorKey: 'validation.shortcutNeedModifier' };
  }

  const key = parts[parts.length - 1];
  const modifiers = parts.slice(0, -1);

  for (const mod of modifiers) {
    if (!VALID_MODIFIERS.has(mod)) {
      return { valid: false, errorKey: 'validation.shortcutInvalidModifier' };
    }
  }

  if (new Set(modifiers).size !== modifiers.length) {
    return { valid: false, errorKey: 'validation.shortcutDuplicateModifier' };
  }

  if (!VALID_KEY_PATTERN.test(key)) {
    return { valid: false, errorKey: 'validation.shortcutInvalidKey' };
  }

  return { valid: true };
}

/**
 * Converts a KeyboardEvent into a canonical Tauri accelerator string, or null if only modifiers were pressed.
 */
export function keyboardEventToAccelerator(event: KeyboardEvent): string | null {
  const ignored = new Set(['Meta', 'Control', 'Alt', 'Shift', 'CapsLock', 'NumLock', 'ScrollLock']);
  if (ignored.has(event.key)) return null;

  const mods: string[] = [];
  if (event.metaKey || event.ctrlKey) mods.push('CommandOrControl');
  if (event.altKey) mods.push('Alt');
  if (event.shiftKey) mods.push('Shift');

  if (mods.length === 0) return null;

  let key = '';
  if (event.code.startsWith('Key') && event.code.length === 4) {
    key = event.code.slice(3).toUpperCase();
  } else if (event.code.startsWith('Digit') && event.code.length === 6) {
    key = event.code.slice(5);
  } else if (/^F([1-9]|1[0-9]|2[0-4])$/.test(event.key)) {
    key = event.key;
  } else if (event.code === 'Space' || event.key === ' ') {
    key = 'Space';
  } else if (event.key === 'ArrowUp') {
    key = 'Up';
  } else if (event.key === 'ArrowDown') {
    key = 'Down';
  } else if (event.key === 'ArrowLeft') {
    key = 'Left';
  } else if (event.key === 'ArrowRight') {
    key = 'Right';
  } else if (['Tab', 'Enter', 'Backspace', 'Delete', 'Home', 'End', 'PageUp', 'PageDown'].includes(event.key)) {
    key = event.key;
  } else if (event.code === 'Period') {
    key = 'Period';
  } else if (event.code === 'Comma') {
    key = 'Comma';
  } else if (event.code === 'Slash') {
    key = 'Slash';
  } else if (event.code === 'Backslash') {
    key = 'Backslash';
  } else if (event.code === 'Minus') {
    key = 'Minus';
  } else if (event.code === 'Equal') {
    key = 'Plus';
  } else if (
    event.code === 'BracketLeft' ||
    event.code === 'BracketRight' ||
    event.code === 'Semicolon' ||
    event.code === 'Quote' ||
    event.code === 'Backquote'
  ) {
    key = event.code;
  } else {
    return null;
  }

  return `${mods.join('+')}+${key}`;
}

/**
 * Formats an accelerator for display according to platform (⌘ on macOS, Ctrl elsewhere).
 */
export function formatShortcutForPlatform(shortcut: string, platform?: 'darwin' | 'win32' | 'linux'): string {
  if (!shortcut) return '';
  const isMac = platform ? platform === 'darwin' : typeof navigator !== 'undefined' && /Mac/i.test(navigator.platform);
  return shortcut
    .split('+')
    .map((part) => {
      if (part === 'CommandOrControl' || part === 'CmdOrCtrl') return isMac ? '⌘' : 'Ctrl';
      if (part === 'Command' || part === 'Cmd') return isMac ? '⌘' : 'Meta';
      if (part === 'Control' || part === 'Ctrl') return isMac ? '⌃' : 'Ctrl';
      if (part === 'Alt' || part === 'Option') return isMac ? '⌥' : 'Alt';
      if (part === 'Shift') return isMac ? '⇧' : 'Shift';
      return part;
    })
    .join(isMac ? '' : '+');
}

// Validates a Claude-Code-style permission rule.
// Supported forms:
//  - Bare tool name: Read, Write, Edit, Bash, WebFetch, Glob, Grep, mcp__server__tool, mcp__server__*
//  - Tool with pattern specifier: Bash(npm test:*), Read(**/.env), Edit(src/**), WebFetch(domain:docs.example.com)
export function validatePermissionRule(raw: string): ValidationResult {
  const rule = raw.trim();
  if (!rule) {
    return { valid: false, errorKey: 'validation.ruleEmpty' };
  }
  if (/[\r\n]/.test(rule)) {
    return { valid: false, errorKey: 'validation.ruleMultiline' };
  }

  const openIdx = rule.indexOf('(');
  const closeIdx = rule.lastIndexOf(')');

  if (openIdx === -1 && closeIdx === -1) {
    // Bare tool name or MCP pattern
    if (!/^[A-Za-z][A-Za-z0-9_*:-]*$/.test(rule)) {
      return { valid: false, errorKey: 'validation.ruleInvalidTool' };
    }
    return { valid: true };
  }

  if (openIdx <= 0 || closeIdx !== rule.length - 1 || closeIdx <= openIdx + 1) {
    return { valid: false, errorKey: 'validation.ruleUnbalancedParens' };
  }

  // Check balanced parentheses inside the specifier
  let depth = 0;
  for (let i = openIdx; i < rule.length; i += 1) {
    if (rule[i] === '(') depth += 1;
    else if (rule[i] === ')') depth -= 1;
    if (depth < 0) return { valid: false, errorKey: 'validation.ruleUnbalancedParens' };
  }
  if (depth !== 0) {
    return { valid: false, errorKey: 'validation.ruleUnbalancedParens' };
  }

  const toolName = rule.slice(0, openIdx).trim();
  const arg = rule.slice(openIdx + 1, closeIdx).trim();

  if (!/^[A-Za-z][A-Za-z0-9_*-]*$/.test(toolName)) {
    return { valid: false, errorKey: 'validation.ruleInvalidTool' };
  }
  if (!arg) {
    return { valid: false, errorKey: 'validation.ruleEmptySpecifier' };
  }

  return { valid: true };
}

export function validateCommandPrefix(raw: string): ValidationResult {
  const trimmed = raw.trim();
  if (!trimmed) return { valid: false, errorKey: 'validation.prefixEmpty' };
  if (/[\r\n]/.test(trimmed)) return { valid: false, errorKey: 'validation.prefixMultiline' };
  return { valid: true };
}

export function validateHttpUrl(raw: string): ValidationResult {
  const trimmed = raw.trim();
  if (!trimmed) return { valid: false, errorKey: 'validation.urlRequired' };
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { valid: false, errorKey: 'validation.urlHttpOnly' };
    }
    return { valid: true };
  } catch {
    return { valid: false, errorKey: 'validation.urlInvalid' };
  }
}

export function validateRemoteEndpoint(raw: string): ValidationResult {
  const trimmed = raw.trim();
  if (!trimmed) return { valid: false, errorKey: 'validation.endpointRequired' };
  if (trimmed.startsWith('unix://')) {
    const socketPath = trimmed.slice('unix://'.length);
    if (!socketPath.startsWith('/') || socketPath.trim().length <= 1) {
      return { valid: false, errorKey: 'validation.endpointInvalid' };
    }
    return { valid: true };
  }
  if (trimmed.startsWith('/')) {
    if (trimmed.trim().length <= 1) {
      return { valid: false, errorKey: 'validation.endpointInvalid' };
    }
    return { valid: true };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'wss:') {
      return { valid: false, errorKey: 'validation.endpointScheme' };
    }
    return { valid: true };
  } catch {
    return { valid: false, errorKey: 'validation.endpointInvalid' };
  }
}

export function validateSlug(raw: string): ValidationResult {
  const trimmed = raw.trim();
  if (!trimmed) return { valid: false, errorKey: 'validation.slugEmpty' };
  if (!/^[a-z0-9][a-z0-9-_]{0,63}$/i.test(trimmed)) {
    return { valid: false, errorKey: 'validation.slugInvalid' };
  }
  return { valid: true };
}
