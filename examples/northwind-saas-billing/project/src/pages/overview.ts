import type { Ctx } from '../ctx';
import { money, monthName, num, pct } from '../ui';
import { chartCard, grid, kpiStrip, type KpiDef } from './shared';

export const PLAN_COLOURS = [
  { value: 'Starter', color: '#B9B6FF' },
  { value: 'Growth', color: '#635BFF' },
  { value: 'Scale', color: '#2E1FB8' },
  { value: 'Enterprise', color: '#061B31' },
];

export const OVERVIEW_KPIS: readonly KpiDef[] = [
  { label: 'MRR', measure: 'MRR', format: (n) => money(n, 0), delta: 'pct', goodWhenUp: true, hint: 'Monthly recurring revenue at month end' },
  { label: 'Net new MRR', measure: 'Net New MRR', format: (n) => money(n), delta: 'pct', goodWhenUp: true, hint: 'New + expansion − contraction − churn' },
  { label: 'Active customers', measure: 'Active Customers', format: num, delta: 'pct', goodWhenUp: true, hint: 'Customers with a paid subscription' },
  { label: 'Net revenue retention', measure: 'Net Revenue Retention', format: (n) => pct(n), delta: 'pts', goodWhenUp: true, hint: 'MRR kept from last month’s customers, including expansion' },
  { label: 'Gross MRR churn', measure: 'Gross MRR Churn Rate', format: (n) => pct(n, 2), delta: 'pts', goodWhenUp: false, hint: 'Churn plus contraction as a share of opening MRR' },
  { label: 'ARPA', measure: 'ARPA', format: (n) => `$${Math.round(n).toLocaleString('en-GB')}`, delta: 'pct', goodWhenUp: true, hint: 'Average MRR per active account' },
];

export const renderOverview = async (ctx: Ctx, host: HTMLElement): Promise<void> => {
  const series = await ctx.series();
  host.append(kpiStrip(ctx, OVERVIEW_KPIS, series));

  host.append(
    grid(
      'g-2-1',
      chartCard(ctx, 'MRR by plan', 'Every month, stacked by the plan each customer is on', () => ({ type: 'bar', dims: ['Month', 'Plan'], measures: [{ name: 'MRR' }], filters: ctx.f(), stacked: true, sort: 'dimension', overwrites: PLAN_COLOURS }), '', 330),
      chartCard(
        ctx,
        'MRR bridge',
        () => `Opening to closing MRR in ${monthName(ctx.state.month)}`,
        () => ({ type: 'waterfall', dims: [], measures: [{ name: 'Opening MRR' }, { name: 'New MRR' }, { name: 'Expansion MRR' }, { name: 'Lost to Contraction' }, { name: 'Lost to Churn' }, { name: 'MRR' }], filters: ctx.f({ month: true }) }),
        '',
        330,
      ),
    ),
    grid(
      'g-3',
      chartCard(ctx, 'MRR by region', () => monthName(ctx.state.month), () => ({ type: 'bar', dims: ['Region'], measures: [{ name: 'MRR' }], filters: ctx.f({ month: true }), horizontal: true }), '', 280),
      chartCard(ctx, 'MRR by segment', () => monthName(ctx.state.month), () => ({ type: 'pie', donut: true, dims: ['Segment'], measures: [{ name: 'MRR' }], filters: ctx.f({ month: true }) }), '', 280),
      chartCard(
        ctx,
        'Largest accounts',
        () => `By MRR in ${monthName(ctx.state.month)}`,
        () => ({ type: 'table', dims: ['Customer Name', 'Plan'], measures: [{ name: 'MRR', label: 'MRR' }], filters: ctx.f({ month: true }), rows: 10 }),
        '',
        280,
      ),
    ),
  );
};
