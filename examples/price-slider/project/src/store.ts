/** App state: UI selection, guardrails, and the mocked approval workflow with its undo stack. None of this is business data. */

import { safeGet, safeSet } from './ui';

export type Status = 'Proposed' | 'Approved' | 'Declined' | 'Live' | 'Reverted';
export interface TrailStep {
  readonly at: string;
  readonly who: string;
  readonly what: string;
}
export interface Proposal {
  id: string;
  product: string;
  from: number;
  to: number;
  changePct: number;
  profitDelta8: number;
  marginPct: number;
  stockout: number;
  exception: boolean;
  status: Status;
  trail: TrailStep[];
  changeId?: string;
}

export interface State {
  product: string;
  idx: Record<string, number>;
  proposals: Proposal[];
  live: Record<string, number>;
  guard: { minMargin: number; maxChange: number };
  role: 'Analyst' | 'Approver';
}

const KEY = 'price-slider-v1';
type Snapshot = Pick<State, 'idx' | 'proposals' | 'live'> & { product: string; label: string };

export const createStore = () => {
  const state: State = { product: '', idx: {}, proposals: [], live: {}, guard: { minMargin: 25, maxChange: 15 }, role: 'Analyst' };
  try {
    const saved = JSON.parse(safeGet(KEY) ?? 'null') as Partial<State> | null;
    if (saved?.proposals) state.proposals = saved.proposals;
    if (saved?.live) state.live = saved.live;
    if (saved?.guard) state.guard = saved.guard;
  } catch {
    // ignore a corrupt save
  }
  const undo: Snapshot[] = [];
  const listeners = new Set<() => void>();
  const persist = () => safeSet(KEY, JSON.stringify({ proposals: state.proposals, live: state.live, guard: state.guard }));
  const emit = () => {
    persist();
    listeners.forEach((l) => l());
  };
  return {
    state,
    onChange: (fn: () => void) => listeners.add(fn),
    /** Take a snapshot before a change so Undo can put it back. */
    checkpoint(label: string) {
      undo.push({ label, product: state.product, idx: { ...state.idx }, proposals: JSON.parse(JSON.stringify(state.proposals)), live: { ...state.live } });
      if (undo.length > 40) undo.shift();
    },
    canUndo: () => undo.length > 0,
    undoLabel: () => undo[undo.length - 1]?.label ?? '',
    undo(): string | null {
      const s = undo.pop();
      if (!s) return null;
      state.idx = s.idx;
      state.proposals = s.proposals;
      state.live = s.live;
      state.product = s.product;
      emit();
      return s.label;
    },
    emit,
  };
};
export type Store = ReturnType<typeof createStore>;

export const stamp = (): string => new Date().toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
