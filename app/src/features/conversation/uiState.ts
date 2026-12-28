import { create } from 'zustand';

/**
 * View state of conversation rows that must survive virtualization (rows unmount when they scroll
 * out of view): which cards the user expanded or collapsed. Keyed by message id (ids are unique).
 */
interface RowState {
  /** true = expanded, false = collapsed by the user, absent = the card's default. */
  open: Record<string, boolean>;
  setOpen(id: string, open: boolean): void;
}

export const useRowState = create<RowState>((set, get) => ({
  open: {},
  setOpen: (id, open) => set({ open: { ...get().open, [id]: open } }),
}));

/** [open, toggle] for a card whose default depends on its state (pending cards start open, ...). */
export function useExpanded(id: string, defaultOpen: boolean): [boolean, () => void] {
  const chosen = useRowState((s) => s.open[id]);
  const open = chosen ?? defaultOpen;
  return [open, () => useRowState.getState().setOpen(id, !open)];
}
