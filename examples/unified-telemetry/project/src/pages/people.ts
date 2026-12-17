import type { Ctx } from '../ctx';
import { kpiRow } from '../kpi';
import { ROLE } from '../palette';
import { card, compact, el, num } from '../ui';

const USER_MEASURES = ['Queries', 'Assets Used', 'Avg Duration (s)', 'Error Rate'];

export const renderPeople = (ctx: Ctx, host: HTMLElement): void => {
  kpiRow(ctx, host, [
    { label: 'Sessions', measure: 'Sessions', view: 'Sessions', format: compact, better: 'up', hint: 'A gap of more than 5 minutes on one asset starts a new session.' },
    { label: 'People in sessions', measure: 'Session Users', view: 'Sessions', format: compact, better: 'up', colour: 'contrast' },
    { label: 'Average session', measure: 'Avg Session (min)', view: 'Sessions', format: (v) => `${num(v, 1)} min`, better: 'none', colour: 'blue' },
  ]);
  host.append(el('p', 'footnote', 'Sessions are built from per-execution rows only, so Postgres statement snapshots and scheduled report runs add queries but no sessions.'));

  const grid = el('div', 'grid');
  host.append(grid);
  ctx.charts.place(card(grid, 'Sessions by week and group', undefined, 'lg'), () => ({
    type: 'bar', dims: ['Sessions|Week', 'Sessions|User Group'], measures: ['Sessions'], filters: ctx.f('Sessions'), stacked: true, sortBy: 'dimension',
  }));
  ctx.charts.place(card(grid, 'Queries by role', 'roleType from the query metadata', 'sm'), () => ({
    type: 'pie', dims: ['Queries|Role'], measures: ['Queries'], filters: ctx.f('Queries'), palette: ROLE,
  }));
  ctx.charts.place(card(grid, 'Average session length by group', 'Minutes', 'half'), () => ({
    type: 'bar', dims: ['Sessions|User Group'], measures: ['Avg Session (min)'], filters: ctx.f('Sessions'), horizontal: true, colour: 'blue',
  }));
  ctx.charts.place(card(grid, 'Draft and validation activity', 'Editors and admins working on unpublished versions', 'half'), () => ({
    type: 'bar', dims: ['Queries|User Group', 'Queries|Query Type'], measures: ['Queries'], stacked: true, horizontal: true,
    filters: ctx.f('Queries', [{ col: 'Asset State', values: ['Draft'] }]),
  }));
  ctx.charts.place(card(grid, 'Most active people', undefined, 'wide'), () => ({
    type: 'table',
    dims: ['Queries|User', 'Queries|User Group', 'Queries|Role'],
    measures: USER_MEASURES,
    labels: ['Person', 'Group', 'Role', 'Queries', 'Assets', 'Avg s', 'Error rate'],
    filters: ctx.f('Queries', [{ col: 'Asset Type', values: ['Workbook', 'Data App'] }]),
    rows: 15,
  }));

  ctx.setExport('people', async () => {
    const rows = await ctx.q(['Queries|User', 'Queries|User Group', 'Queries|Role'], USER_MEASURES, ctx.f('Queries'));
    rows.sort((a, b) => Number(b['Queries']) - Number(a['Queries']));
    return { columns: ['Person', 'Group', 'Role', ...USER_MEASURES], rows: rows.map((r) => [r['Queries|User'], r['Queries|User Group'], r['Queries|Role'], ...USER_MEASURES.map((m) => r[m])]) };
  });
};
