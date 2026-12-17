/** One colour per value, the same on every page. Names resolve per theme (theme.ts). */

export const PLATFORM: Readonly<Record<string, string>> = {
  Snowflake: 'blue',
  BigQuery: 'violet',
  ClickHouse: 'amber',
  Postgres: 'green',
};

export const ASSET_TYPE: Readonly<Record<string, string>> = {
  Workbook: 'accent',
  Report: 'grey',
  'Data App': 'blue',
};

export const COLLECTION: Readonly<Record<string, string>> = {
  Finance: 'accent',
  Executive: 'contrast',
  Marketing: 'violet',
  Operations: 'amber',
  'Customer Success': 'green',
};

export const ROLE: Readonly<Record<string, string>> = {
  Administrator: 'accent',
  Editor: 'orange',
  Viewer: 'contrast',
};
