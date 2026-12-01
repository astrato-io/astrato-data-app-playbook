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
  /** The unit an IBCS title names ("Avg price in $"). Defaults from `format`. */
  readonly unit?: string;
}

export interface ChartConfig {
  /** Unique across every tab: it is the object's id in the visualization runtime. */
  readonly id: string;
  /**
   * `split` is drawn by the app, not mounted: a share-of-listings list for a yes/no or few-valued
   * column, whose values read through `valueLabels` (the packages cannot relabel a value).
   */
  readonly type: 'bar' | 'line' | 'table' | 'split';
  /** The dimension the object opens on. */
  readonly dimension: string;
  /** For a date dimension: the grains offered as buttons, first one is the default. */
  readonly grains?: readonly ('year' | 'quarter' | 'month')[];
  /**
   * Horizontal bars take long labels (product names) without truncating them. With more rows than
   * the card fits, the card scrolls rather than squeezing the bars.
   */
  readonly horizontal?: boolean;
  /** Rows the object asks the engine for, ranked by the active measure. */
  readonly topN?: number;
  /** Where it sits on the board; see `.card--*` in styles.css. */
  readonly size: 'hero' | 'side' | 'half' | 'wide' | 'third';
  /** Table columns beyond the dimension. Charts plot the active metric. */
  readonly measures?: readonly string[];
  /** Pins a chart to one measure: the metric switcher leaves it alone. */
  readonly measure?: MeasureChoice;
}

export interface TabConfig {
  readonly id: string;
  readonly label: string;
  /** A key of `ICONS` in tabs.ts. */
  readonly icon: string;
  /** `map` shows the listings map (see `map` below); `report` the self-service report builder. */
  readonly kind?: 'board' | 'map' | 'report';
  /**
   * `ibcs` draws the board's charts in the app, in IBCS notation (ibcs.ts), instead of mounting
   * the package's charts. `split` charts are drawn by the app either way.
   */
  readonly notation?: 'ibcs';
  readonly charts: readonly ChartConfig[];
}

/** A metric the map colours listings by. `field` is a column read per listing, or `reviews`. */
export interface MapMetric {
  readonly id: string;
  readonly label: string;
  readonly format: ValueFormat;
  /** Higher is better (ratings): the ramp runs the other way round. */
  readonly higherIsBetter?: boolean;
}

export interface MapConfig {
  readonly id: string;
  readonly latitude: string;
  readonly longitude: string;
  readonly name: string;
  readonly roomType: string;
  readonly neighbourhood: string;
  readonly price: string;
  readonly rating: string;
  readonly nightsFree: string;
  /** Counted per listing for the `reviews` metric. */
  readonly reviews: MeasureChoice;
  readonly metrics: readonly MapMetric[];
}

export interface AmenityChoice {
  readonly label: string;
  /** Amenity names in the source that count as this one ("Wireless Internet" or "Internet"). */
  readonly match: readonly string[];
  /** A key of `AMENITY_ICONS` in filters.ts. */
  readonly icon: string;
}

/** The Filters panel. Every field is a column; its selections apply together on "Show". */
export interface FiltersConfig {
  readonly roomType: string;
  readonly rooms: readonly { readonly label: string; readonly field: string }[];
  readonly amenities: {
    /** A listing's id, which the panel selects on: "has all of these" is worked out here. */
    readonly idField: string;
    /** The listing's amenities as one `{a,"b c",d}` string. */
    readonly listField: string;
    readonly choices: readonly AmenityChoice[];
  };
  readonly booking: readonly { readonly label: string; readonly description: string; readonly field: string; readonly value: string }[];
  /** What "Show N …" counts. */
  readonly countBy: MeasureChoice;
  readonly noun: string;
}

/** A range filter drawn as a histogram with two handles, like Airbnb's rheostat. */
export interface RangeFilterConfig {
  readonly title: string;
  readonly subtitle: string;
  /** A numeric column; the histogram counts `countBy` rows at each of its values. */
  readonly field: string;
  readonly countBy: MeasureChoice;
  /** Values above this percentile collapse into the last bar, shown as `max+`. */
  readonly clipPercentile: number;
  readonly bins: number;
}

export interface ExplorerConfig {
  readonly title: string;
  readonly subtitle: string;
  /** What every number describes: the first line of an IBCS title ("Boston Airbnb"). */
  readonly entity: string;
  readonly accent: string;
  /** A name from `measures`, or a measure of its own when a KPI is not in the switcher. */
  readonly kpis: readonly (string | MeasureChoice)[];
  /** The metric switcher, in order. Every chart without a pinned measure plots the active one. */
  readonly measures: readonly MeasureChoice[];
  /**
   * Paths a reader usually drills along. The drill menu offers the next level first; every other
   * drillable dimension is still one click away underneath.
   */
  readonly hierarchies: readonly (readonly string[])[];
  /** Every dimension the pickers and the drill menu may offer, in the order they are listed. */
  readonly drillable: readonly string[];
  /** How a raw value reads on screen, per column: `{ t: 'Yes', f: 'No' }`. */
  readonly valueLabels: Readonly<Record<string, Readonly<Record<string, string>>>>;
  readonly rangeFilter?: RangeFilterConfig;
  readonly filters?: FiltersConfig;
  readonly map?: MapConfig;
  readonly tabs: readonly TabConfig[];
}
