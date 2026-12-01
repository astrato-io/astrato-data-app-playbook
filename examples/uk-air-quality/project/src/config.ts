/**
 * The page, as data. Every name is the semantic layer's own (layer "UK Air Quality (AURN)",
 * <your layer id>, over YOUR_DATABASE.AIR_QUALITY.SITES and DAILY).
 *
 * Grain: one row per AURN site per day, 2019-01-01 to 2025-12-31. Every "mean" is a mean across
 * site-days in scope, not population weighted. Blanks are days without a valid reading.
 */

export type MetricKey = 'daqi' | 'no2' | 'pm25' | 'pm10' | 'o3';

export interface Metric {
  readonly key: MetricKey;
  /** The hero select label. */
  readonly label: string;
  /** Short name in prose. */
  readonly short: string;
  /** Stored measures. */
  readonly mean: string;
  readonly yoy: string;
  /** Month-on-month comparison, used where a year-on-year one is impossible (2019, the first year). */
  readonly mom: string;
  /** WHO 2021 annual guideline (ug/m3) used for the site colour bands; none for DAQI and ozone. */
  readonly who?: number;
  /** Stored bucketed dimension: daily values banded against the WHO 24h guideline. */
  readonly bandDimension: string;
  /** Conditional measures: site-days above the WHO short-term guideline, and their share. */
  readonly above?: string;
  readonly aboveShare?: string;
  readonly aboveLabel?: string;
  /** Raw daily field for the site-detail chart. */
  readonly unit: string;
}

export const METRICS: readonly Metric[] = [
  { key: 'daqi', label: 'Typical DAQI index', short: 'DAQI', mean: 'Mean DAQI', yoy: 'DAQI Mean YoY %', mom: 'DAQI Mean MoM %', bandDimension: 'DAQI Band', unit: 'index 1–10' },
  { key: 'no2', label: 'NO₂ annual mean', short: 'NO₂', mean: 'NO2 Mean', yoy: 'NO2 Mean YoY %', mom: 'NO2 Mean MoM %', who: 10, bandDimension: 'NO2 Band vs WHO', above: 'NO2 Days Above WHO 24h', aboveShare: 'NO2 Share of Days Above WHO 24h', aboveLabel: 'WHO 24h guideline (25 µg/m³)', unit: 'µg/m³' },
  { key: 'pm25', label: 'PM2.5 annual mean', short: 'PM2.5', mean: 'PM2.5 Mean', yoy: 'PM2.5 Mean YoY %', mom: 'PM2.5 Mean MoM %', who: 5, bandDimension: 'PM2.5 Band vs WHO', above: 'PM2.5 Days Above WHO 24h', aboveShare: 'PM2.5 Share of Days Above WHO 24h', aboveLabel: 'WHO 24h guideline (15 µg/m³)', unit: 'µg/m³' },
  { key: 'pm10', label: 'PM10 annual mean', short: 'PM10', mean: 'PM10 Mean', yoy: 'PM10 Mean YoY %', mom: 'PM10 Mean MoM %', who: 15, bandDimension: 'PM10 Band vs WHO', above: 'PM10 Days Above WHO 24h', aboveShare: 'PM10 Share of Days Above WHO 24h', aboveLabel: 'WHO 24h guideline (45 µg/m³)', unit: 'µg/m³' },
  { key: 'o3', label: 'Ozone annual mean', short: 'O₃', mean: 'O3 Mean', yoy: 'O3 Mean YoY %', mom: 'O3 Mean MoM %', bandDimension: 'O3 Band vs WHO', above: 'O3 Days Above WHO 8h', aboveLabel: 'WHO 8h guideline (100 µg/m³)', unit: 'µg/m³' },
];

export const YEARS = [2019, 2020, 2021, 2022, 2023, 2024, 2025] as const;
export const DEFAULT_YEAR = 2025;

/** Raw fields, by view, for filters and the map. */
export const F = {
  siteCode: ['Sites', 'Site Code'],
  siteName: ['Sites', 'Site Name'],
  region: ['Sites', 'Region'],
  siteType: ['Sites', 'Environment Type'],
  lat: ['Sites', 'Latitude'],
  lon: ['Sites', 'Longitude'],
  year: ['Daily Readings', 'Year'],
  month: ['Daily Readings', 'Month'],
} as const;

/** Stored items used directly. */
export const ITEMS = {
  yearAxis: 'Reading Year Axis',
  monthAxis: 'Reading Month Axis',
  sites: 'Monitoring Sites',
  siteDays: 'Site-Days',
  meanDaqi: 'Mean DAQI',
  shareModerate: 'Share of Days Moderate or Worse',
  daysHigh: 'Days at DAQI High or Worse',
  daysHighYoy: 'Days at DAQI High or Worse YoY %',
} as const;

/** DAQI 1-10 colours and the WHO-multiple ramp, as in the preview. */
export const DAQI = ['', '#a8d5a2', '#6fb768', '#3f8f3c', '#f2d16b', '#e8a93a', '#d9822b', '#d9665b', '#b8372c', '#8e2a24', '#7b4a9e'];
export const RAMP = ['#3f8f3c', '#a9c46a', '#e8a93a', '#d9665b', '#8e2a24'];
export const NO_DATA = '#b7b2a8';

export const SOURCE =
  'Contains public sector information licensed under the Open Government Licence v3.0. Source: Defra UK-AIR.';
