import type { Ctx } from '../app';
import type { ChartSpec } from '../charts';
import { n } from '../data';
import { el, fmt } from '../ui';
import { chartCard, kpiRow, stagger, versus, type Kpi } from './shared';

const RAISERS = { Role: 'Puppy raiser' } as const;

export const renderPeople = async (ctx: Ctx, host: HTMLElement): Promise<void> => {
  const cur = ctx.scope();
  const ly = ctx.scope({ months: 'ly' });
  const end = ctx.scope({ months: 'end' });
  const endLy = ctx.scope({ months: 'endLy' });
  const all = ctx.scope({ months: 'all' });
  const raisersEnd = ctx.scope({ months: 'end', extra: RAISERS });
  const raisersEndLy = ctx.scope({ months: 'endLy', extra: RAISERS });
  const raisersCur = ctx.scope({ extra: RAISERS });

  const [vol, volL, volEnd, volEndL, raisers, raisersL, svc, svcL, byRole, raisersRegion, byService] = await Promise.all([
    ctx.data.run('Volunteers', [], ['Volunteer Hours', 'Volunteer Leaving Rate (%)', 'Volunteer Starters', 'Volunteer Leavers'], cur),
    ctx.data.run('Volunteers', [], ['Volunteer Hours', 'Volunteer Leaving Rate (%)'], ly),
    ctx.data.run('Volunteers', [], ['Active Volunteers'], end),
    ctx.data.run('Volunteers', [], ['Active Volunteers'], endLy),
    ctx.data.run('Volunteers', [], ['Active Volunteers'], raisersEnd),
    ctx.data.run('Volunteers', [], ['Active Volunteers'], raisersEndLy),
    ctx.data.run('Services', [], ['People Supported', 'People Waiting for Service'], end),
    ctx.data.run('Services', [], ['People Supported', 'People Waiting for Service'], endLy),
    ctx.data.run('Volunteers', ['Role'], ['Active Volunteers', 'Volunteer Hours', 'Volunteer Leaving Rate (%)'], { ...end }),
    ctx.data.run('Volunteers', ['Region'], ['Active Volunteers', 'Volunteer Leaving Rate (%)'], raisersCur),
    ctx.data.run('Services', ['Service'], ['People Supported', 'People Waiting for Service', 'Sessions Delivered'], end),
  ]);

  const line = (view: string, measure: string, extra?: Record<string, string>): ChartSpec => ({ type: 'line', view, dims: ['Month'], measures: [{ name: measure }], scope: { ...all, ...(extra ? { extra } : {}) }, area: true, bare: true, colour: '#3860be' });
  const kpis: Kpi[] = [
    { label: 'Active volunteers', hint: 'End of period', value: n(volEnd[0], 'Active Volunteers'), format: fmt.int, deltas: [versus(n(volEnd[0], 'Active Volunteers'), n(volEndL[0], 'Active Volunteers'), 'vs last year')], spark: line('Volunteers', 'Active Volunteers') },
    { label: 'Hours given', value: n(vol[0], 'Volunteer Hours'), format: fmt.numC, deltas: [versus(n(vol[0], 'Volunteer Hours'), n(volL[0], 'Volunteer Hours'), 'vs last year')], spark: line('Volunteers', 'Volunteer Hours') },
    { label: 'Monthly leaving rate', hint: 'Volunteers leaving each month', value: n(vol[0], 'Volunteer Leaving Rate (%)'), format: (v) => fmt.pct(v, 2), deltas: [versus(n(vol[0], 'Volunteer Leaving Rate (%)'), n(volL[0], 'Volunteer Leaving Rate (%)'), 'vs last year', false)], spark: line('Volunteers', 'Volunteer Leaving Rate (%)') },
    { label: 'Puppy raising families', hint: 'Active puppy raisers, end of period', value: n(raisers[0], 'Active Volunteers'), format: fmt.int, deltas: [versus(n(raisers[0], 'Active Volunteers'), n(raisersL[0], 'Active Volunteers'), 'vs last year')], spark: line('Volunteers', 'Active Volunteers', RAISERS) },
    { label: 'People supported', hint: 'Month-end, all services', value: n(svc[0], 'People Supported'), format: fmt.int, deltas: [versus(n(svc[0], 'People Supported'), n(svcL[0], 'People Supported'), 'vs last year')], spark: line('Services', 'People Supported') },
    { label: 'Waiting for a service', hint: 'Month-end, all services', value: n(svc[0], 'People Waiting for Service'), format: fmt.int, deltas: [versus(n(svc[0], 'People Waiting for Service'), n(svcL[0], 'People Waiting for Service'), 'vs last year', false)], spark: line('Services', 'People Waiting for Service') },
  ];

  const grid = el('section', 'grid');
  grid.append(
    chartCard(ctx, 'Volunteers by role, month by month', 'Month-end active volunteers', { type: 'bar', view: 'Volunteers', dims: ['Month', 'Role'], measures: [{ name: 'Active Volunteers' }], scope: all, sort: 'dimension', labels: false }, 360, 'span-8'),
    chartCard(ctx, 'Who is leaving', `Monthly leaving rate by role, ${ctx.period.label}`, { type: 'bar', view: 'Volunteers', dims: ['Role'], measures: [{ name: 'Volunteer Leaving Rate (%)' }], scope: cur, horizontal: true, colour: '#f5b800' }, 360, 'span-4'),
    chartCard(ctx, 'Puppy raisers leaving, by region', `Monthly leaving rate, ${ctx.period.label}. The regions with the longest queues for training lose raisers fastest`, { type: 'bar', view: 'Volunteers', dims: ['Region'], measures: [{ name: 'Volunteer Leaving Rate (%)' }], scope: raisersCur, horizontal: true, colour: '#e58f65' }, 340, 'span-5'),
    chartCard(ctx, 'People supported, by service', 'Month-end, over time', { type: 'bar', view: 'Services', dims: ['Month', 'Service'], measures: [{ name: 'People Supported' }], scope: all, sort: 'dimension', labels: false }, 340, 'span-7'),
    chartCard(ctx, 'Waiting for a service', 'Month-end, by service', { type: 'bar', view: 'Services', dims: ['Service'], measures: [{ name: 'People Waiting for Service', colour: '#f5b800' }], scope: end, horizontal: true, colour: '#f5b800' }, 300, 'span-5'),
    chartCard(ctx, 'Services in the period', 'People supported and sessions delivered', { type: 'table', view: 'Services', dims: ['Service'], measures: [{ name: 'People Supported', label: 'People supported' }, { name: 'Sessions Delivered', label: 'Sessions' }, { name: 'People Waiting for Service', label: 'Waiting' }], scope: end, rows: 8 }, 300, 'span-7'),
  );

  host.append(kpiRow(ctx, kpis), grid);
  stagger(host);

  ctx.setExport('volunteers-services', [
    { name: 'Volunteers by role', columns: ['Role', 'Active volunteers (end of period)', 'Hours (end month)', 'Monthly leaving rate'], rows: byRole.map((r) => [String(r['Role']), n(r, 'Active Volunteers'), n(r, 'Volunteer Hours'), n(r, 'Volunteer Leaving Rate (%)')]) },
    { name: 'Puppy raisers by region', columns: ['Region', 'Active puppy raisers (summed over period)', 'Monthly leaving rate'], rows: raisersRegion.map((r) => [String(r['Region']), n(r, 'Active Volunteers'), n(r, 'Volunteer Leaving Rate (%)')]) },
    { name: 'Services', columns: ['Service', 'People supported', 'Waiting', 'Sessions'], rows: byService.map((r) => [String(r['Service']), n(r, 'People Supported'), n(r, 'People Waiting for Service'), n(r, 'Sessions Delivered')]) },
  ]);
  void cur;
};
