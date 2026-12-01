/**
 * The page, as data. Names are the semantic layer's own: "UK River Levels and Flood Warnings"
 * (<your layer id>), built by tools/layer.mjs over
 * YOUR_DATABASE.FLOOD_MONITORING. Nothing here is a field key or a number from the data.
 */

/** Stored dimensions. */
export const DIM = {
  station: 'Station',
  stationId: 'Station ID',
  river: 'River',
  catchment: 'Catchment',
  day: 'Reading Day',
  band: 'Level Band',
  bandOrder: 'Level Band Order',
  trend: 'Day over Day Trend',
  trendOrder: 'Day over Day Trend Order',
  severity: 'Warning Severity',
} as const;

/** Stored measures. */
export const MEAS = {
  reporting: 'Stations Reporting',
  meanLevel: 'Avg Daily Mean Level',
  medianDod: 'Median Day over Day Change',
  avgDod: 'Avg Day over Day Change',
  medianDodPct: 'Median Day over Day Change Pct',
  withPair: 'Stations With Day Pair',
  rising: 'Stations Rising Over 10 cm',
  falling: 'Stations Falling Over 10 cm',
  shareRising: 'Share Rising',
  shareFalling: 'Share Falling',
  aboveHigh: 'Stations Above Typical High',
  belowLow: 'Stations Below Typical Low',
  withRange: 'Stations With Typical Range',
  levelVsPrev: 'Mean Level vs Previous Day',
  levelVsPrevPct: 'Mean Level vs Previous Day %',
  reportingVsPrev: 'Stations Reporting vs Previous Day',
  hourly: 'Avg Hourly Level',
  warningsListed: 'Warnings Listed',
  warningsInForce: 'Warnings in Force',
  floodAreas: 'Flood Areas',
  stations: 'Stations',
} as const;

/** Data colours, used only to encode values (the preview's). */
export const COLOURS = {
  red: '#c7361f',
  amber: '#e07a1f',
  blue: '#1d70b8',
  blue2: '#7fb0dc',
  deep: '#24507e',
  green: '#2e7d4f',
  grey: '#a3aab1',
  steady: '#8c9aa6',
  navy: '#0b2540',
  accent: '#0f6e74',
};

/** The layer's Level Band labels, in band order, with their colours. */
export const BANDS: readonly (readonly [string, string])[] = [
  ['Below typical low', COLOURS.deep],
  ['Lower range', COLOURS.blue2],
  ['Mid range', COLOURS.green],
  ['Upper range', COLOURS.amber],
  ['Above typical high', COLOURS.red],
  ['No typical range', COLOURS.grey],
];

/** The layer's Day over Day Trend labels, in order, with their colours. */
export const TRENDS: readonly (readonly [string, string])[] = [
  ['Falling > 10 cm', COLOURS.blue],
  ['Steady (within 10 cm)', COLOURS.steady],
  ['Rising 10-50 cm', COLOURS.amber],
  ['Rising > 50 cm', COLOURS.red],
  ['No data for day pair', COLOURS.grey],
];

export const SOURCE = 'Environment Agency flood-monitoring API (beta), snapshot of 7 complete UTC days';
