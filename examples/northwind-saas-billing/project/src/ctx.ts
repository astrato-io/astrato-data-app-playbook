import type { Charts } from './charts';
import type { Data } from './data';
import type { Table } from './xlsx';

export interface State {
  month: string;
  segment: string;
  plan: string;
  region: string;
  channel: string;
}

export type FilterName = Exclude<keyof State, 'month'>;

/** Every governed number the page needs per month, for the current filters. */
export type Series = ReadonlyMap<string, Readonly<Record<string, number>>>;

export interface ChartFilter {
  readonly field: string;
  readonly values: readonly string[];
}

export interface Ctx {
  readonly data: Data;
  readonly charts: Charts;
  readonly state: State;
  /** Every month in the data, oldest first, as `YYYY-MM`. */
  readonly months: readonly string[];
  /** Filters for a chart or query: the menus, plus the selected month when asked. `skip` leaves a menu out. */
  f(options?: { month?: boolean; settled?: boolean; skip?: readonly FilterName[] }): ChartFilter[];
  /** The field key of a raw column or stored dimension, for filters. */
  key(name: string): string;
  series(): Promise<Series>;
  previousMonth(): string | undefined;
  setExport(name: string, table: Table): void;
  /** Run when a filter changes, instead of redrawing the page: update text and data in place. */
  onRefresh(fn: () => void | Promise<void>): void;
}
