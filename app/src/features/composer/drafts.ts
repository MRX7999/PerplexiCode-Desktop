/**
 * Draft persistence per session (localStorage) and the recall history of sent prompts.
 * Drafts of the start screen are keyed by session kind ("new:code").
 */
const DRAFT_PREFIX = 'pcd.draft.';
const HISTORY_KEY = 'pcd.composer.history';
const HISTORY_MAX = 50;

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function draftKey(sessionId: string | undefined, kind: string): string {
  return sessionId ?? `new:${kind}`;
}

export function loadDraft(key: string): string {
  return storage()?.getItem(DRAFT_PREFIX + key) ?? '';
}

export function saveDraft(key: string, text: string): void {
  const store = storage();
  if (!store) return;
  try {
    if (text.trim()) store.setItem(DRAFT_PREFIX + key, text);
    else store.removeItem(DRAFT_PREFIX + key);
  } catch {
    // Quota exceeded: drafts are best effort.
  }
}

export function loadHistory(): string[] {
  try {
    const raw = storage()?.getItem(HISTORY_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

/** Adds a sent prompt to the front of the history (deduplicated). */
export function pushHistory(text: string): void {
  const value = text.trim();
  if (!value) return;
  const next = [value, ...loadHistory().filter((item) => item !== value)].slice(0, HISTORY_MAX);
  try {
    storage()?.setItem(HISTORY_KEY, JSON.stringify(next));
  } catch {
    // best effort
  }
}
