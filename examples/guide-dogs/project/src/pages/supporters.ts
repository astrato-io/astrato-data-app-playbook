import type { Ctx } from '../app';
import type { ChartSpec } from '../charts';
import { n } from '../data';
import { el, fmt } from '../ui';
import { chartCard, kpiRow, stagger, versus, versusPp, type Kpi } from './shared';

const REGULAR = { 'Supporter Type': 'Regular giver' } as const;

export const renderSupporters = async (ctx: Ctx, host: HTMLElement): Promise<void> => {
  const cur = ctx.scope();
  const ly = ctx.scope({ months: 'ly' });
  const all = ctx.scope({ months: 'all' });
  const reg = ctx.scope({ extra: REGULAR });
  const regLy = ctx.scope({ months: 'ly', extra: REGULAR });
  const regGiving = ctx.scope({ extra: { Stream: 'Regular giving' } });
  const regGivingLy = ctx.scope({ months: 'ly', extra: { Stream: 'Regular giving' } });

  const [inc, incL, rg, rgL, att, attL, camp, campL, streams, campRows, channels] = await Promise.all([
    ctx.data.run('Income', [], ['Total Income', 'Cost per Pound Raised', 'Gifts'], cur),
    ctx.data.run('Income', [], ['Total Income', 'Cost per Pound Raised', 'Gifts'], ly),
    ctx.data.run('Income', [], ['Total Income'], regGiving),
    ctx.data.run('Income', [], ['Total Income'], regGivingLy),
    ctx.data.run('Supporters', [], ['Monthly Attrition (%)', 'Supporters Gained'], reg),
    ctx.data.run('Supporters', [], ['Monthly Attrition (%)', 'Supporters Gained'], regLy),
    ctx.data.run('Campaigns', [], ['Campaign Return per Pound', 'Campaign Spend', 'Campaign Income', 'Campaign New Supporters'], cur),
    ctx.data.run('Campaigns', [], ['Campaign Return per Pound'], ly),
    ctx.data.run('Income', ['Stream'], ['Total Income', 'Fundraising Cost', 'Cost per Pound Raised', 'Gifts'], cur),
    ctx.data.run('Campaigns', ['Campaign', 'Channel'], ['Campaign Spend', 'Campaign Income', 'Campaign Return per Pound', 'Responses', 'Campaign New Supporters'], cur),
    ctx.data.run('Campaigns', ['Channel'], ['Campaign Spend', 'Campaign Income', 'Campaign Return per Pound'], cur),
  ]);

  const line = (view: string, measure: string, extra?: Record<string, string>): ChartSpec => ({
    type: 'line', view, dims: ['Month'], measures: [{ name: measure }], scope: { ...all, ...(extra ? { extra } : {}) }, area: true, bare: true, colour: '#3860be',
  });
  const kpis: Kpi[] = [
    { label: 'Income raised', value: n(inc[0], 'Total Income'), format: fmt.gbpC, deltas: [versus(n(inc[0], 'Total Income'), n(incL[0], 'Total Income'), 'vs last year')], spark: line('Income', 'Total Income') },
    { label: 'Regular giving income', value: n(rg[0], 'Total Income'), format: fmt.gbpC, deltas: [versus(n(rg[0], 'Total Income'), n(rgL[0], 'Total Income'), 'vs last year')], spark: line('Income', 'Total Income', { Stream: 'Regular giving' }) },
    { label: 'Regular-giver attrition', hint: 'Share of regular givers lapsing each month', value: n(att[0], 'Monthly Attrition (%)'), format: (v) => fmt.pct(v, 2), deltas: [versusPp(n(att[0], 'Monthly Attrition (%)'), n(attL[0], 'Monthly Attrition (%)'), 'vs last year', false)], spark: line('Supporters', 'Monthly Attrition (%)', REGULAR) },
    { label: 'New regular givers', value: n(att[0], 'Supporters Gained'), format: fmt.int, deltas: [versus(n(att[0], 'Supporters Gained'), n(attL[0], 'Supporters Gained'), 'vs last year')], spark: line('Supporters', 'Supporters Gained', REGULAR) },
    { label: 'Cost per £ raised', value: n(inc[0], 'Cost per Pound Raised'), format: fmt.pence, deltas: [versus(n(inc[0], 'Cost per Pound Raised'), n(incL[0], 'Cost per Pound Raised'), 'vs last year', false)], spark: line('Income', 'Cost per Pound Raised') },
    { label: 'Campaign return per £1', hint: 'Attributed campaign income per £1 of campaign spend', value: n(camp[0], 'Campaign Return per Pound'), format: (v) => `£${v.toFixed(2)}`, deltas: [versus(n(camp[0], 'Campaign Return per Pound'), n(campL[0], 'Campaign Return per Pound'), 'vs last year')], spark: line('Campaigns', 'Campaign Return per Pound') },
  ];

  const grid = el('section', 'grid');
  grid.append(
    chartCard(ctx, 'Income by stream', ctx.period.label, { type: 'bar', view: 'Income', dims: ['Stream'], measures: [{ name: 'Total Income' }], scope: cur, horizontal: true }, 340, 'span-4'),
    chartCard(ctx, 'Monthly donor attrition', 'Share of supporters who lapse each month. Regular givers are the stream to watch', { type: 'line', view: 'Supporters', dims: ['Month', 'Supporter Type'], measures: [{ name: 'Monthly Attrition (%)' }], scope: all, multi: true }, 340, 'span-8'),
    chartCard(ctx, 'Campaigns: what earns its budget', `${ctx.period.label}, attributed income per £1 spent`, {
      type: 'table', view: 'Campaigns', dims: ['Campaign', 'Channel'],
      measures: [{ name: 'Campaign Spend', label: 'Spend' }, { name: 'Campaign Income', label: 'Income' }, { name: 'Campaign Return per Pound', label: 'Return per £1' }, { name: 'Responses', label: 'Responses' }, { name: 'Campaign New Supporters', label: 'New supporters' }],
      scope: cur, rows: 20,
    }, 400, 'span-7'),
    chartCard(ctx, 'Return per £1 by channel', ctx.period.label, { type: 'bar', view: 'Campaigns', dims: ['Channel'], measures: [{ name: 'Campaign Return per Pound' }], scope: cur, horizontal: true, colour: '#3860be' }, 400, 'span-5'),
    chartCard(ctx, 'Regular-giver attrition by region', 'Share of regular givers lapsing each month', { type: 'bar', view: 'Supporters', dims: ['Region'], measures: [{ name: 'Monthly Attrition (%)' }], scope: reg, horizontal: true, colour: '#f5b800' }, 330, 'span-6'),
    chartCard(ctx, 'Cost to raise £1, by stream', 'Fundraising cost divided by income', { type: 'bar', view: 'Income', dims: ['Stream'], measures: [{ name: 'Cost per Pound Raised' }], scope: cur, horizontal: true, colour: '#002b5b' }, 330, 'span-6'),
    chartCard(ctx, 'Supporters gained and lost', 'All supporter types, by month', { type: 'bar', view: 'Supporters', dims: ['Month'], measures: [{ name: 'Supporters Gained', colour: '#3860be' }, { name: 'Supporters Lapsed', colour: '#f5b800' }], scope: all, multi: true, sort: 'dimension', labels: false }, 300, 'span-12'),
  );

  host.append(kpiRow(ctx, kpis), grid);
  stagger(host);

  ctx.setExport('supporters-income', [
    { name: 'Income by stream', columns: ['Stream', 'Income (GBP)', 'Fundraising cost (GBP)', 'Cost per pound raised', 'Gifts'], rows: streams.map((r) => [String(r['Stream']), n(r, 'Total Income'), n(r, 'Fundraising Cost'), n(r, 'Cost per Pound Raised'), n(r, 'Gifts')]) },
    { name: 'Campaigns', columns: ['Campaign', 'Channel', 'Spend (GBP)', 'Income (GBP)', 'Return per pound', 'Responses', 'New supporters'], rows: campRows.map((r) => [String(r['Campaign']), String(r['Channel']), n(r, 'Campaign Spend'), n(r, 'Campaign Income'), n(r, 'Campaign Return per Pound'), n(r, 'Responses'), n(r, 'Campaign New Supporters')]) },
    { name: 'Channels', columns: ['Channel', 'Spend (GBP)', 'Income (GBP)', 'Return per pound'], rows: channels.map((r) => [String(r['Channel']), n(r, 'Campaign Spend'), n(r, 'Campaign Income'), n(r, 'Campaign Return per Pound')]) },
  ]);
};
