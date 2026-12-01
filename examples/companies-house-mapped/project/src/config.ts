/**
 * The page, as names from the semantic layer "Companies by Town (Companies House)"
 * (<your layer id>), built over YOUR_DATABASE.COMPANIES_HOUSE.COMPANIES.
 * Nothing here is a field key: fields.ts resolves every name against the live metadata at boot.
 */

export const TOWN = 'Town';
export const SECTOR = 'Sector';
export const AGE_BAND = 'Age Band';
export const AGE_BUCKET = 'Age Bucket (5-year)';
export const STATUS = 'Status Group';
export const POSTCODE = 'Postcode';
export const COMPANY = 'Company';
export const INCORPORATED = 'Incorporation Date';

/** The town the page opens on, as the register spells it. */
export const DEFAULT_TOWN = 'MANCHESTER';

/** The snapshot the layer's time axes are anchored to. */
export const SNAPSHOT = '1 Oct 2026';
export const LATEST_YEAR = 2025;

export type Format = 'int' | 'years' | 'pct' | 'change';

export interface Kpi {
  readonly measure: string;
  readonly label: string;
  readonly format: Format;
  /** The condition, printed under a conditional measure. */
  readonly rule?: string;
  /** A period-comparison measure shown under the value, with its own plain label. */
  readonly change?: { readonly measure: string; readonly label: string };
}

export const HEADLINE: readonly Kpi[] = [
  { measure: 'Companies', label: 'companies in sample', format: 'int' },
  { measure: 'Median Age (Years)', label: 'median age (survivors only)', format: 'years' },
  {
    measure: 'Incorporations (Latest Year)',
    label: `incorporated in ${LATEST_YEAR} (sample)`,
    format: 'int',
    change: { measure: 'Incorporations YoY %', label: `YoY, ${LATEST_YEAR} vs ${LATEST_YEAR - 1}` },
  },
  { measure: 'Aged 20+ Share', label: 'aged 20+ years', format: 'pct' },
];

export const CONDITIONAL: readonly Kpi[] = [
  { measure: 'Established Share', label: 'established companies', format: 'pct', rule: 'IF status = Active AND age ≥ 5 yrs' },
  {
    measure: 'Incorporated Last 12 Months',
    label: 'incorporated in the last 12 months',
    format: 'int',
    rule: 'IF age < 1 yr',
    change: { measure: 'Incorporations 12M vs Prior 12M %', label: 'not YoY: 12 months to Sep 2026 vs the 12 before' },
  },
  { measure: 'Active 5+ Years', label: 'active for 5+ years', format: 'int', rule: 'IF status = Active AND age ≥ 5 yrs' },
  { measure: 'Young Company Distress Rate', label: 'young-company distress', format: 'pct', rule: 'IF age < 3 yrs: share not Active' },
];

export const MAP_MEASURES = ['Companies', 'Median Age (Years)', 'Avg Latitude', 'Avg Longitude'] as const;

/** Filter options, fixed by the data and the layer's mappings (checked against the layer 2026-10-06). */
export const TOWNS = ['BIRMINGHAM', 'BRIGHTON', 'BRISTOL', 'CAMBRIDGE', 'LEEDS', 'LEICESTER', 'LIVERPOOL', 'LONDON', 'MANCHESTER', 'NEWCASTLE UPON TYNE', 'NOTTINGHAM', 'SHEFFIELD'];
export const SECTORS = ['Admin & support', 'Agriculture & mining', 'Arts, leisure & other', 'Construction', 'Education', 'Finance & insurance', 'Health & social care', 'Hospitality', 'Manufacturing', 'Professional services', 'Public admin', 'Real estate', 'Retail & wholesale', 'Tech & media', 'Transport & storage', 'Unclassified', 'Utilities & waste'];
export const AGE_BANDS = ['00-01 yrs', '01-03 yrs', '03-05 yrs', '05-10 yrs', '10-20 yrs', '20+ yrs'];
