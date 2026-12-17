import type { Ctx } from '../ctx';
import { ASSET_TYPE } from '../palette';
import { card, el } from '../ui';

const OBJECT_MEASURES = ['Avg Duration (s)', 'Queries', 'Slow Query Share', 'Error Rate', 'Est Cost USD', 'Total Duration (h)'];

export const renderAssets = (ctx: Ctx, host: HTMLElement): void => {
  const grid = el('div', 'grid');
  host.append(grid);
  ctx.charts.place(card(grid, 'Queries by week and asset type', 'Four new workbooks and two Data Apps launched from September; their use is still climbing', 'lg'), () => ({
    type: 'bar', dims: ['Queries|Week', 'Queries|Asset Type'], measures: ['Queries'], filters: ctx.f('Queries'), stacked: true, sortBy: 'dimension', palette: ASSET_TYPE,
  }));
  ctx.charts.place(card(grid, 'Weekly users by asset type', undefined, 'sm'), () => ({
    type: 'line', dims: ['Queries|Week', 'Queries|Asset Type'], measures: ['Active Users'], filters: ctx.f('Queries', [], ['assetType']), palette: ASSET_TYPE,
  }));

  ctx.charts.place(card(grid, 'Slowest objects', 'Asset / sheet / object, slowest average first', 'wide'), () => ({
    type: 'table',
    dims: ['Queries|Object Path', 'Queries|Asset Type'],
    measures: OBJECT_MEASURES.slice(0, 5),
    labels: ['Object', 'Type', 'Avg s', 'Queries', 'Slow share', 'Error rate', 'Est. cost'],
    filters: ctx.f('Queries', [{ col: 'Query Type', values: ['Query'] }]),
    rows: 15,
  }));
  ctx.charts.place(card(grid, 'Most expensive objects', 'Estimated USD over the period', 'half'), () => ({
    type: 'bar', dims: ['Queries|Object Path'], measures: ['Est Cost USD'], filters: ctx.f('Queries'), horizontal: true, topN: 8, colour: 'amber',
  }));
  ctx.charts.place(card(grid, 'Scheduled and manual reports', 'Rows where reportRunId is present', 'half'), () => ({
    type: 'table',
    dims: ['Queries|Report', 'Queries|Delivery Method', 'Queries|Asset'],
    measures: ['Queries', 'Avg Duration (s)', 'Est Cost USD'],
    labels: ['Report', 'Delivery', 'Source asset', 'Queries', 'Avg s', 'Est. cost'],
    filters: ctx.f('Queries', [{ col: 'Asset Type', values: ['Report'] }], ['assetType']),
    rows: 8,
  }));

  // Data Apps send no sheet or object IDs: they send the App, the visualization type and, sometimes, a Business Question.
  const appOnly = { col: 'Asset Type', values: ['Data App'] };
  ctx.charts.place(card(grid, 'Data App queries by visualization', 'objectType: the native chart type, or Custom for requests the App makes itself', 'half'), () => ({
    type: 'bar', dims: ['Queries|Visualization'], measures: ['Queries'], filters: ctx.f('Queries', [appOnly], ['assetType']), horizontal: true, colour: 'blue',
  }));
  ctx.charts.place(card(grid, 'Data App queries by Business Question', 'businessQuestionName; None is a query the App built itself', 'half'), () => ({
    type: 'table',
    dims: ['Queries|Business Question', 'Queries|Asset'],
    measures: ['Queries', 'Avg Duration (s)', 'Error Rate'],
    labels: ['Business Question', 'Data App', 'Queries', 'Avg s', 'Error rate'],
    filters: ctx.f('Queries', [appOnly], ['assetType']),
    rows: 8,
  }));
  ctx.charts.place(card(grid, 'Data actions', 'dataAction and actionStatement; one run is a few statements sharing a correlationId', 'wide'), () => ({
    type: 'table',
    dims: ['Queries|Data Action', 'Queries|Asset', 'Queries|Role'],
    measures: ['Queries', 'Avg Duration (s)', 'Error Rate'],
    labels: ['Data action', 'Data App', 'Role', 'Statements', 'Avg s', 'Error rate'],
    filters: ctx.f('Queries', [{ col: 'Query Type', values: ['Data action'] }], ['assetType']),
    rows: 8,
  }));

  ctx.setExport('objects', async () => {
    const rows = await ctx.q(['Queries|Asset', 'Queries|Asset Type', 'Queries|Sheet', 'Queries|Object', 'Queries|Visualization', 'Queries|Business Question', 'Queries|Platform'], OBJECT_MEASURES, ctx.f('Queries'));
    rows.sort((a, b) => Number(b['Avg Duration (s)']) - Number(a['Avg Duration (s)']));
    return {
      columns: ['Asset', 'Asset Type', 'Sheet', 'Object', 'Visualization', 'Business Question', 'Platform', ...OBJECT_MEASURES],
      rows: rows.map((r) => [r['Queries|Asset'], r['Queries|Asset Type'], r['Queries|Sheet'], r['Queries|Object'], r['Queries|Visualization'], r['Queries|Business Question'], r['Queries|Platform'], ...OBJECT_MEASURES.map((m) => r[m])]),
    };
  });
};
