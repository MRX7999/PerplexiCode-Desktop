import { create } from 'zustand';

/**
 * Small channel to put text into a mounted Composer from elsewhere (conversation "edit message",
 * workbench "mention file", palette). The Composer of `sessionId` (or the only/first composer when
 * sessionId is absent) consumes the request when `tick` changes.
 */
export interface ComposerRequest {
  tick: number;
  sessionId?: string;
  text: string;
  /** insert = add at the caret (mentions); replace = set the whole draft (edit and resend). */
  mode: 'insert' | 'replace';
}

interface BridgeState {
  request: ComposerRequest | null;
  push(request: Omit<ComposerRequest, 'tick'>): void;
}

export const useComposerBridge = create<BridgeState>((set, get) => ({
  request: null,
  push: (request) => set({ request: { ...request, tick: (get().request?.tick ?? 0) + 1 } }),
}));

/** Inserts text (for example "@src/app.ts ") at the caret of the session's composer. */
export function insertIntoComposer(text: string, sessionId?: string): void {
  useComposerBridge.getState().push({ text, sessionId, mode: 'insert' });
}

/** Replaces the composer draft (used by "edit and resend"). */
export function replaceComposerText(text: string, sessionId?: string): void {
  useComposerBridge.getState().push({ text, sessionId, mode: 'replace' });
}
