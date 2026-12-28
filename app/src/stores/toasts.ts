import { create } from 'zustand';
import { errorMessage } from './util';

export interface Toast {
  id: number;
  kind: 'info' | 'success' | 'warning' | 'error';
  title: string;
  description?: string;
  action?: { label: string; run: () => void };
  /** ms; 0 = sticky until dismissed. */
  duration: number;
}

interface ToastState {
  toasts: Toast[];
  push(toast: Omit<Toast, 'id' | 'duration'> & { duration?: number }): number;
  dismiss(id: number): void;
}

let seq = 0;

export const useToasts = create<ToastState>((set, get) => ({
  toasts: [],
  push(input) {
    seq += 1;
    const toast: Toast = { duration: input.kind === 'error' ? 8000 : 4500, ...input, id: seq };
    set({ toasts: [...get().toasts.slice(-4), toast] });
    return toast.id;
  },
  dismiss: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) }),
}));

/** Shorthands: toast.success('Saved'), toast.error(error, 'Could not save'). */
export const toast = {
  info: (title: string, description?: string) => useToasts.getState().push({ kind: 'info', title, description }),
  success: (title: string, description?: string) => useToasts.getState().push({ kind: 'success', title, description }),
  warning: (title: string, description?: string) => useToasts.getState().push({ kind: 'warning', title, description }),
  /** `title` is the action that failed; the error message becomes the description. */
  error: (error: unknown, title: string) => useToasts.getState().push({ kind: 'error', title, description: errorMessage(error) }),
  push: (input: Parameters<ToastState['push']>[0]) => useToasts.getState().push(input),
  dismiss: (id: number) => useToasts.getState().dismiss(id),
};
