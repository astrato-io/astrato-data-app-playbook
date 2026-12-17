import type { Catalog } from './catalog';
import type { Charts } from './charts';
import type { Filter, Query } from './query';
import type { Table } from './xlsx';

export interface State {
  month: string;
  platform: string;
  assetType: string;
  role: string;
}

export type FilterName = keyof State;

/** The layer's views. Each is one flat table; the four platform views are the model's extensions. */
export type View = 'Queries' | 'Sessions' | 'Field Usage' | 'Layer Fields' | 'Snowflake' | 'BigQuery' | 'ClickHouse' | 'Postgres';

/** Which filter-bar menus a view can answer, and the column each one filters. */
export const VIEW_FILTERS: Record<View, Partial<Record<FilterName, string>>> = {
  Queries: { month: 'Month Label', platform: 'Platform', assetType: 'Asset Type', role: 'Role' },
  Sessions: { month: 'Month Label', platform: 'Platform', assetType: 'Asset Type', role: 'Role' },
  'Field Usage': { month: 'Month Label', platform: 'Platform', assetType: 'Asset Type', role: 'Role' },
  'Layer Fields': { platform: 'Platform' },
  Snowflake: { month: 'Month Label', assetType: 'Asset Type', role: 'Role' },
  BigQuery: { month: 'Month Label', assetType: 'Asset Type', role: 'Role' },
  ClickHouse: { month: 'Month Label', assetType: 'Asset Type', role: 'Role' },
  Postgres: { month: 'Month Label', assetType: 'Asset Type', role: 'Role' },
};

export interface Ctx {
  readonly q: Query;
  readonly charts: Charts;
  readonly catalog: Catalog;
  readonly state: State;
  /** Months in the data, `YYYY-MM`, oldest first. */
  readonly months: readonly string[];
  /** Days in the data, `YYYY-MM-DD`, oldest first. */
  readonly days: readonly string[];
  /** The filter bar as filters on one view, plus any extra filters; `skip` leaves menus out. */
  f(view: View, extra?: readonly { col: string; values: readonly string[] }[], skip?: readonly FilterName[]): Filter[];
  /** Days inside the month filter. */
  daysInScope(): string[];
  /** What the Excel button downloads on this page. */
  setExport(name: string, make: () => Promise<Table>): void;
  /** Run after a filter change: update text in place; charts follow on their own. */
  onRefresh(fn: () => void | Promise<void>): void;
  go(route: string): void;
}
