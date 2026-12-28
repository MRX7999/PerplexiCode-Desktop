import type { VerificationStatus } from '@pcd/protocol';
import { create } from 'zustand';
import { rpc } from '@/lib/rpc';

/**
 * Live facts from the structured core events (session.event) that UiMessages do not carry:
 * the verification result attached to the completion card.
 */
interface Verification {
  status: VerificationStatus;
  detail: string;
  ts: number;
}

interface ActivityState {
  verification: Record<string, Verification>;
}

export const useActivity = create<ActivityState>(() => ({ verification: {} }));

let unsubscribe: (() => void) | null = null;

/** Subscribes once for the whole app (idempotent). */
export function startActivity(): void {
  if (unsubscribe) return;
  unsubscribe = rpc.on('session.event', ({ sessionId, event }) => {
    if (event.type === 'verification') {
      useActivity.setState((s) => ({ verification: { ...s.verification, [sessionId]: { status: event.status, detail: event.detail, ts: event.ts } } }));
    }
  });
}

export function useVerification(sessionId: string): Verification | undefined {
  return useActivity((s) => s.verification[sessionId]);
}
