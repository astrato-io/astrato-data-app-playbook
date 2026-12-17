import type { Ctx } from '../ctx';
import { card, el, num } from '../ui';

const STATUS = [
  { key: 'Used', label: 'Fields in use', tone: '' },
  { key: 'Never used', label: 'Never used in 90 days', tone: 'is-bad' },
];

export const renderFields = (ctx: Ctx, host: HTMLElement): void => {
  const stats = el('div', 'stats stats-wide');
  const cells = STATUS.map((s) => {
    const cell = el('div', `stat ${s.tone}`);
    const v = el('b', undefined, '…');
    cell.append(el('span', undefined, s.label), v);
    stats.append(cell);
    return { s, v };
  });
  host.append(stats);

  const grid = el('div', 'grid');
  host.append(grid);
  ctx.charts.place(card(grid, 'Most-used fields', 'Dimensions, measures and filter fields the queries named', 'half'), () => ({
    type: 'bar', dims: ['Field Usage|Field'], measures: ['Field Uses'], filters: ctx.f('Field Usage'), horizontal: true, topN: 15, colour: 'contrast',
  }));
  ctx.charts.place(card(grid, 'Uses by layer and role', 'From tel_query_field, joined on field_name_normalised', 'half'), () => ({
    type: 'bar', dims: ['Field Usage|Semantic Layer', 'Field Usage|Field Role'], measures: ['Field Uses'], filters: ctx.f('Field Usage'), stacked: true, horizontal: true,
  }));
  ctx.charts.place(card(grid, 'Fields nobody used', 'Candidates to hide or retire from the layer', 'half'), () => ({
    type: 'table',
    dims: ['Layer Fields|Semantic Layer', 'Layer Fields|Field', 'Layer Fields|Field Role'],
    measures: ['Layer Fields'],
    labels: ['Semantic layer', 'Field', 'Role', 'Count'],
    filters: ctx.f('Layer Fields', [{ col: 'Usage Status', values: ['Never used'] }]),
    sortBy: 'dimension',
    rows: 20,
  }));
  ctx.charts.place(card(grid, 'Coverage by semantic layer', 'BigQuery labels carry dimensions and filters, not measures', 'half'), () => ({
    type: 'bar', dims: ['Layer Fields|Semantic Layer', 'Layer Fields|Usage Status'], measures: ['Layer Fields'], filters: ctx.f('Layer Fields'), stacked: true,
    palette: { Used: 'green', 'Never used': 'accent', 'Not reported': 'grey' },
  }));

  const paint = async () => {
    const rows = await ctx.q(['Layer Fields|Usage Status'], ['Layer Fields'], ctx.f('Layer Fields')).catch(() => []);
    for (const c of cells) c.v.textContent = num(Number(rows.find((r) => r['Layer Fields|Usage Status'] === c.s.key)?.['Layer Fields'] ?? 0));
  };
  ctx.onRefresh(paint);
  void paint();

  ctx.setExport('layer-fields', async () => {
    const rows = await ctx.q(['Layer Fields|Semantic Layer', 'Layer Fields|Platform', 'Layer Fields|Field', 'Layer Fields|Field Role', 'Layer Fields|Usage Status'], ['Field Uses (90 days)'], ctx.f('Layer Fields'));
    return {
      columns: ['Semantic Layer', 'Platform', 'Field', 'Role', 'Status', 'Uses (90 days)'],
      rows: rows.map((r) => [r['Layer Fields|Semantic Layer'], r['Layer Fields|Platform'], r['Layer Fields|Field'], r['Layer Fields|Field Role'], r['Layer Fields|Usage Status'], r['Field Uses (90 days)']]),
    };
  });
};
