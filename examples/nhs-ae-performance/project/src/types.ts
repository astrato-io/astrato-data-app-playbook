/** The shape of `config.ts`. */

/**
 * KPI formats. `percent1` is for a ratio (0.124 → 12.4%); `percentNumber` for a value the layer
 * already stores as a percentage (99.13 → 99.1%); `usdMillions` for money stored in millions;
 * `plain` for years and codes.
 */
export type ValueFormat = 'currency0' | 'usdMillions' | 'integer' | 'decimal1' | 'plain' | 'percent1' | 'percentNumber';

export interface MeasureChoice {
  /** A stored measure or calculation, or a raw numeric column (then `aggregation` is required). */
  readonly name: string;
  /** Shown on buttons and titles. Defaults to `name`. */
  readonly label?: string;
  readonly aggregation?: 'SUM' | 'AVG' | 'MIN' | 'MAX' | 'COUNT';
  readonly format: ValueFormat;
  /** Stored date dimension the KPI sparkline is drawn over. Defaults to 'Order Month'. */
  readonly trend?: string;
}

export interface ChartConfig {
  readonly id: string;
  readonly type: 'bar' | 'line' | 'table';
  /** The dimension the object opens on. */
  readonly dimension: string;
  /** For a date dimension: the grains offered as buttons, first one is the default. */
  readonly grains?: readonly ('year' | 'quarter' | 'month')[];
  /** Horizontal bars take long labels (product names) without truncating them. */
  readonly horizontal?: boolean;
  /** Rows the object asks the engine for, ranked by the active measure. */
  readonly topN?: number;
  /** Where it sits on the board; see `.card--*` in styles.css. */
  readonly size: 'hero' | 'side' | 'half' | 'wide';
  /** Table columns beyond the dimension. Charts plot the active metric. */
  readonly measures?: readonly string[];
  /** Table only: extra columns drawn as in-cell sparklines of the measure over `sparkAxis`. */
  readonly sparklines?: readonly MeasureChoice[];
  /** A raw date column of a view, the x axis of every sparkline column. */
  readonly sparkAxis?: { readonly view: string; readonly field: string };
}

export interface ExplorerConfig {
  readonly title: string;
  readonly subtitle: string;
  readonly accent: { readonly light: string; readonly dark: string };
  /** A name from `measures`, or a measure of its own when a KPI is not in the switcher. */
  readonly kpis: readonly (string | MeasureChoice)[];
  /** The metric switcher, in order. Every chart plots the active one. */
  readonly measures: readonly MeasureChoice[];
  /**
   * Paths a reader usually drills along. The drill menu offers the next level first; every other
   * drillable dimension is still one click away underneath.
   */
  readonly hierarchies: readonly (readonly string[])[];
  /** Every dimension the pickers and the drill menu may offer, in the order they are listed. */
  readonly drillable: readonly string[];
  readonly charts: readonly ChartConfig[];
}
