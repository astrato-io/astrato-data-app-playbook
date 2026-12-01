/**
 * UI state for the board. The semantic layer holds every business number; this file only decides WHICH route
 * versions make up the plan being looked at (a route key per driver) and keeps the mocked approval trail and undo.
 */

export const DRIVER_IDS = Array.from({ length: 12 }, (_, i) => `D${String(i + 1).padStart(2, '0')}`);

export interface Scenario {
  surge: boolean;
  sick: string | null;
}
export const scenarioId = (s: Scenario): string => `S${s.surge ? 1 : 0}-${s.sick ?? 'NONE'}`;

/** One reassignment. `from` is the job's baseline driver, `to` where it goes. */
export interface Move {
  readonly job: string;
  readonly label: string;
  readonly from: string;
  readonly to: string;
}

export const routeKey = (scn: string, driver: string, rem: readonly string[], add?: string): string => `${scn}|${driver}|${rem.length ? [...rem].sort().join('+') : '-'}|${add ?? '-'}`;

/**
 * The route key of every driver under a set of moves. The route-version library holds, per driver, every day in which
 * the van hands over up to three jobs, or hands over one and takes on one, or takes on one (a route-freeze rule that keeps
 * every plan an exact sum of per-driver routes). Null when the moves break that rule.
 */
export const keysFor = (scn: string, moves: readonly Move[]): string[] | null => {
  const keys: string[] = [];
  for (const d of DRIVER_IDS) {
    const rem = moves.filter((m) => m.from === d && m.to !== d).map((m) => m.job);
    const add = moves.filter((m) => m.to === d && m.from !== d).map((m) => m.job);
    if (add.length > 1 || rem.length > 3 || (rem.length >= 2 && add.length > 0)) return null;
    keys.push(routeKey(scn, d, rem, add[0]));
  }
  return keys;
};

/** Apply a move to a plan: re-moving a job replaces its earlier move; sending it home removes the move. */
export const withMove = (moves: readonly Move[], move: Move): Move[] => {
  const rest = moves.filter((m) => m.job !== move.job);
  return move.to === move.from ? rest : [...rest, move];
};

export type TrailStatus = 'proposed' | 'approved' | 'declined' | 'system';
export interface TrailEntry {
  readonly id: number;
  readonly at: number;
  status: TrailStatus;
  readonly title: string;
  readonly detail: string;
  readonly move?: Move;
}

export interface Snapshot {
  readonly scenario: Scenario;
  readonly moves: Move[];
  readonly trail: TrailEntry[];
}

export const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

export const fmtMin = (m: number): string => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(Math.round(m % 60)).padStart(2, '0')}`;
