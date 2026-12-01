/**
 * The page, as data. Names are the semantic layer's own (views Kits, Customers and Areas);
 * nothing here is a field key or a number.
 *
 * Grain, from the layer's descriptions:
 * - Kits is one row per testing kit ordered (46,000 kits, Jan 2025 to Sep 2026). Customers is one
 *   row per person and Areas one row per local authority area; Kits joins many-to-one to both.
 * - Return Rate is returned kits over ordered kits. Rejection Rate is rejected samples over returned
 *   samples. Positivity Rate is reactive results over valid results. Clinic Referral Rate is
 *   reactive results where a clinic appointment was offered. All four are fractions (0.73 is 73%).
 * - Kits Per 1000 People divides kits by the population of the area(s) in scope, so it only means
 *   something broken down by an area attribute (region, deprivation, urban or rural, area).
 * - The data is synthetic: nothing here describes a real person, lab or area.
 */

export type ValueFormat = 'count' | 'rate' | 'days' | 'per1000';

export interface MeasureChoice {
  /** The layer's name for a stored measure. */
  readonly name: string;
  /** What the page calls it. */
  readonly label: string;
  /** The unit for subtitles. */
  readonly unit: string;
  readonly format: ValueFormat;
  /** Only for a raw column: how to aggregate it. */
  readonly aggregation?: 'AVG';
}

const measure = (name: string, label: string, unit: string, format: ValueFormat): MeasureChoice => ({ name, label, unit, format });

export const KITS = measure('Kits Ordered', 'Kits ordered', 'testing kits', 'count');
export const RETURN = measure('Return Rate', 'Return rate', 'of kits posted back', 'rate');
export const REJECTION = measure('Rejection Rate', 'Rejection rate', 'of returned samples', 'rate');
export const POSITIVITY = measure('Positivity Rate', 'Positivity', 'of valid results reactive', 'rate');
export const DAYS_TO_RETURN = measure('Avg Days To Return', 'Days to return', 'average, dispatch to return', 'days');
export const TURNAROUND = measure('Avg Turnaround Days', 'Lab turnaround', 'average days to result', 'days');
export const REJECTED = measure('Samples Rejected', 'Samples rejected', 'unusable samples', 'count');
export const COVERAGE = measure('Kits Per 1000 People', 'Kits per 1,000 people', 'kits per 1,000 residents', 'per1000');
export const REFERRAL = measure('Clinic Referral Rate', 'Clinic referral', 'of reactive results offered a clinic', 'rate');
export const CLINICS: MeasureChoice = { ...measure('Clinics Per 100K', 'Clinics per 100k', 'clinics per 100,000 residents', 'per1000'), aggregation: 'AVG' };

/** The six headline measures: KPI cards, and the metric switcher for every card that follows one. */
export const MEASURES: readonly MeasureChoice[] = [KITS, RETURN, REJECTION, POSITIVITY, DAYS_TO_RETURN, TURNAROUND];

/** The Areas table: one row per area, side by side. */
export const AREA_MEASURES: readonly MeasureChoice[] = [KITS, COVERAGE, RETURN, REJECTION, POSITIVITY, REFERRAL];

/** Every measure the page can ask for, so a boot-time check can name a missing one. */
export const ALL_MEASURES: readonly MeasureChoice[] = [...new Set([...MEASURES, ...AREA_MEASURES, REJECTED, CLINICS])];

export const AREA = 'Area Name';
export const MONTH = 'Order Month';

export type TabId = 'overview' | 'quality' | 'access' | 'people';

export interface CardConfig {
  readonly id: string;
  readonly tab: TabId;
  readonly kind: 'bar' | 'line';
  /** The breakdown, as the layer names it. */
  readonly dimension: string;
  /** How the title names the breakdown. */
  readonly label: string;
  readonly horizontal?: boolean;
  /** Top N by the card's measure; absent means every value. */
  readonly top?: number;
  /** A card that does not follow the pressed KPI: it always shows this measure (the first one). */
  readonly fixed?: readonly MeasureChoice[];
  /** The title of a fixed card, which says its own measure. */
  readonly title?: string;
  /** The order of a card that reads in a fixed order. */
  readonly order?: 'measure-asc' | 'dimension-asc';
  /** One colour for every bar: the values are an ordered scale, not a set of categories. */
  readonly single?: boolean;
  /** The card that also offers its numbers as a table. */
  readonly switchable?: boolean;
  /** One sentence under the title of a fixed card. */
  readonly note?: string;
  /** Spans two thirds of the board: a trend reads better wide. */
  readonly wide?: boolean;
}

/** Six, so every ranked bar can have its own colour from the six-colour category palette. */
export const TOP_N = 6;

export const TABS: readonly { id: TabId; label: string }[] = [
  { id: 'overview', label: 'Who orders and why' },
  { id: 'quality', label: 'Returns and quality' },
  { id: 'access', label: 'Local access' },
  { id: 'people', label: 'Who is served' },
];

export const CARDS: readonly CardConfig[] = [
  // Who orders and why: a trend, then breakdowns that follow the pressed KPI.
  {
    id: 'trend',
    tab: 'overview',
    kind: 'line',
    dimension: MONTH,
    label: 'month',
    fixed: [KITS],
    title: 'Kits ordered each month',
    note: 'volume grows through 2025 and 2026, with a winter peak',
    order: 'dimension-asc',
    wide: true,
  },
  { id: 'reason', tab: 'overview', kind: 'bar', dimension: 'Reason', label: 'reason for testing', horizontal: true, top: TOP_N },
  { id: 'channel', tab: 'overview', kind: 'bar', dimension: 'Channel', label: 'channel' },
  { id: 'test-type', tab: 'overview', kind: 'bar', dimension: 'Test Type', label: 'test type', horizontal: true, top: TOP_N },

  // Returns and quality: each card names its own measure, so the story reads the same whatever is pressed.
  {
    id: 'reject-trend',
    tab: 'quality',
    kind: 'line',
    dimension: MONTH,
    label: 'month',
    fixed: [REJECTION],
    title: 'Rejection rate each month',
    note: 'share of returned samples the lab could not use',
    order: 'dimension-asc',
    wide: true,
  },
  {
    id: 'reject-reason',
    tab: 'quality',
    kind: 'bar',
    dimension: 'Rejection Reason',
    label: 'rejection reason',
    horizontal: true,
    top: 4,
    fixed: [REJECTED],
    title: 'Why samples are rejected',
    note: 'unusable samples by reason',
  },
  {
    id: 'return-channel',
    tab: 'quality',
    kind: 'bar',
    dimension: 'Channel',
    label: 'channel',
    fixed: [RETURN],
    title: 'Return rate by channel',
    note: 'share of kits posted back',
    single: true,
  },
  {
    id: 'reject-lab',
    tab: 'quality',
    kind: 'bar',
    dimension: 'Lab',
    label: 'lab',
    fixed: [REJECTION],
    title: 'Rejection rate by lab',
    note: 'share of returned samples rejected',
    single: true,
  },
  {
    id: 'return-region',
    tab: 'quality',
    kind: 'bar',
    dimension: 'Region',
    label: 'region',
    horizontal: true,
    fixed: [RETURN],
    title: 'Return rate by region',
    note: 'where kits are not coming back',
    order: 'measure-asc',
    single: true,
  },
  {
    id: 'return-age',
    tab: 'quality',
    kind: 'bar',
    dimension: 'Age Band',
    label: 'age band',
    fixed: [RETURN],
    title: 'Return rate by age band',
    note: 'the youngest customers are the least likely to post a kit back',
    order: 'dimension-asc',
    single: true,
  },
  {
    id: 'return-deprivation',
    tab: 'quality',
    kind: 'bar',
    dimension: 'Deprivation Decile',
    label: 'deprivation decile',
    fixed: [RETURN],
    title: 'Return rate by deprivation decile',
    note: '1 is the most deprived tenth of areas, 10 the least',
    order: 'dimension-asc',
    single: true,
  },
  {
    id: 'positivity-reason',
    tab: 'quality',
    kind: 'bar',
    dimension: 'Reason',
    label: 'reason',
    horizontal: true,
    top: TOP_N,
    fixed: [POSITIVITY],
    title: 'Positivity by reason for testing',
    note: 'share of valid results that were reactive',
  },

  // Local access: breakdowns by where people live.
  {
    id: 'coverage-region',
    tab: 'access',
    kind: 'bar',
    dimension: 'Region',
    label: 'region',
    horizontal: true,
    fixed: [COVERAGE],
    title: 'Kits per 1,000 people by region',
    note: 'how many residents order a kit',
    order: 'measure-asc',
    single: true,
  },
  {
    id: 'coverage-deprivation',
    tab: 'access',
    kind: 'bar',
    dimension: 'Deprivation Decile',
    label: 'deprivation decile',
    fixed: [COVERAGE],
    title: 'Kits per 1,000 by deprivation decile',
    note: '1 is the most deprived tenth of areas, 10 the least',
    order: 'dimension-asc',
    single: true,
  },
  {
    id: 'positivity-deprivation',
    tab: 'access',
    kind: 'bar',
    dimension: 'Deprivation Decile',
    label: 'deprivation decile',
    fixed: [POSITIVITY],
    title: 'Positivity by deprivation decile',
    note: 'share of valid results that were reactive',
    order: 'dimension-asc',
    single: true,
  },
  {
    id: 'referral-region',
    tab: 'access',
    kind: 'bar',
    dimension: 'Region',
    label: 'region',
    horizontal: true,
    fixed: [REFERRAL],
    title: 'Clinic referral by region',
    note: 'reactive results offered a clinic appointment',
    order: 'measure-asc',
    single: true,
  },

  // Who is served: the people behind the orders. Follow the pressed KPI.
  { id: 'age', tab: 'people', kind: 'bar', dimension: 'Age Band', label: 'age band', order: 'dimension-asc', single: true },
  { id: 'gender', tab: 'people', kind: 'bar', dimension: 'Gender', label: 'gender', horizontal: true, top: TOP_N },
  { id: 'sexuality', tab: 'people', kind: 'bar', dimension: 'Sexuality', label: 'sexuality', horizontal: true, top: TOP_N },
  { id: 'ethnicity', tab: 'people', kind: 'bar', dimension: 'Ethnicity', label: 'ethnicity', horizontal: true, top: TOP_N },
  { id: 'urban-rural', tab: 'people', kind: 'bar', dimension: 'Urban Rural', label: 'urban or rural area' },
];

export const SOURCE = 'Source: Sexual Health Testing, synthetic data';
