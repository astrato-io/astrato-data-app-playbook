import type { Ctx } from '../ctx';
import { kpiRow } from '../kpi';
import { ASSET_TYPE, COLLECTION } from '../palette';
import { card, compact, el, pct, secs, usd } from '../ui';

const CORE = ['Queries', 'Active Users', 'Avg Duration (s)', 'Error Rate', 'Cache Hit Rate', 'Est Cost USD', 'GB Scanned'];

export const renderPulse = (ctx: Ctx, host: HTMLElement): void => {
  kpiRow(ctx, host, [
    { label: 'Queries', measure: 'Queries', view: 'Queries', format: compact, better: 'none' },
    { label: 'Active users', measure: 'Active Users', view: 'Queries', format: compact, better: 'up', colour: 'contrast' },
    { label: 'Avg duration', measure: 'Avg Duration (s)', view: 'Queries', format: secs, better: 'down', colour: 'blue' },
    { label: 'Error rate', measure: 'Error Rate', view: 'Queries', format: (v) => pct(v, 2), better: 'down' },
    { label: 'Cache hit rate', measure: 'Cache Hit Rate', view: 'Queries', format: pct, better: 'up', colour: 'green', hint: 'Snowflake, BigQuery and ClickHouse report it; Postgres snapshots do not.' },
    { label: 'Est. warehouse cost', measure: 'Est Cost USD', view: 'Queries', format: usd, better: 'down', colour: 'amber', hint: 'Native cost driver × the rate in dim_platform_rate.' },
  ]);

  const grid = el('div', 'grid');
  host.append(grid);
  ctx.charts.place(card(grid, 'Queries per day, by asset type', 'Workbook and Data App queries, and scheduled report runs, on this connection', 'lg'), () => ({
    type: 'bar', dims: ['Queries|Day', 'Queries|Asset Type'], measures: ['Queries'], filters: ctx.f('Queries'), stacked: true, sortBy: 'dimension', palette: ASSET_TYPE,
  }));
  ctx.charts.place(card(grid, 'Share of queries by collection', undefined, 'sm'), () => ({
    type: 'pie', dims: ['Queries|Collection'], measures: ['Queries'], filters: ctx.f('Queries'), palette: COLLECTION,
  }));
  ctx.charts.place(card(grid, 'When people query', 'UTC hour by weekday', 'md'), () => ({
    type: 'heatMap', dims: ['Queries|Hour', 'Queries|Weekday'], measures: ['Queries'], filters: ctx.f('Queries'),
  }));
  ctx.charts.place(card(grid, 'Query duration bands', 'Executions per band (snapshot rows count their calls)', 'md'), () => ({
    type: 'bar', dims: ['Queries|Duration Band'], measures: ['Queries'], filters: ctx.f('Queries'), sortBy: 'dimension', colour: 'contrast',
  }));
  ctx.charts.place(card(grid, 'Busiest assets', undefined, 'wide'), () => ({
    type: 'table',
    dims: ['Queries|Asset', 'Queries|Asset Type', 'Queries|Collection'],
    measures: ['Queries', 'Active Users', 'Avg Duration (s)', 'Error Rate', 'Est Cost USD'],
    labels: ['Asset', 'Type', 'Collection', 'Queries', 'Users', 'Avg s', 'Error rate', 'Est. cost'],
    filters: ctx.f('Queries'),
    rows: 12,
  }));

  ctx.setExport('daily-by-asset-type', async () => {
    const rows = await ctx.q(['Queries|Day', 'Queries|Asset Type'], CORE, ctx.f('Queries'));
    rows.sort((a, b) => String(a['Queries|Day']).localeCompare(String(b['Queries|Day'])));
    return { columns: ['Day', 'Asset Type', ...CORE], rows: rows.map((r) => [r['Queries|Day'], r['Queries|Asset Type'], ...CORE.map((m) => r[m])]) };
  });
};
