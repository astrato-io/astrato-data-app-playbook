import type { Ctx } from '../ctx';
import { money, monthName, pct } from '../ui';
import { PLAN_COLOURS } from './overview';
import { chartCard, grid, statStrip, type KpiDef } from './shared';

const KPIS: readonly KpiDef[] = [
  { label: 'Net revenue retention', measure: 'Net Revenue Retention', format: (n) => pct(n), delta: 'pts', goodWhenUp: true, hint: 'MRR kept from last month’s customers, including expansion' },
  { label: 'Gross MRR churn', measure: 'Gross MRR Churn Rate', format: (n) => pct(n, 2), delta: 'pts', goodWhenUp: false, hint: 'Churn plus contraction as a share of opening MRR' },
  { label: 'Logo churn', measure: 'Logo Churn Rate', format: (n) => pct(n, 2), delta: 'pts', goodWhenUp: false, hint: 'Customers lost as a share of opening customers' },
  { label: 'Churned MRR', measure: 'Churned MRR', format: (n) => money(n), delta: 'pct', goodWhenUp: false, hint: 'MRR from customers who cancelled this month' },
];

export const renderRetention = async (ctx: Ctx, host: HTMLElement): Promise<void> => {
  const series = await ctx.series();
  host.append(statStrip(ctx, KPIS, series));
  const allTime = (skip?: ('plan' | 'segment' | 'region' | 'channel')[]) => ctx.f({ skip, settled: true });
  host.append(
    grid(
      'g-2',
      chartCard(ctx, 'Gross MRR churn rate', `Churn plus contraction as a share of opening MRR, ${monthName(ctx.months[5]!)} onwards`, () => ({ type: 'line', dims: ['Month'], measures: [{ name: 'Gross MRR Churn Rate' }], filters: allTime(), area: true }), '', 290),
      chartCard(ctx, 'Net revenue retention', 'Above 100% means existing customers grew faster than they churned', () => ({ type: 'line', dims: ['Month'], measures: [{ name: 'Net Revenue Retention' }], filters: allTime(), colour: '#00B26A' }), '', 290),
    ),
    grid(
      'g-2',
      chartCard(
        ctx,
        'Logo churn by plan',
        'Starter churn jumped from March to June 2026, after its list price rose to $35',
        () => ({ type: 'line', dims: ['Month', 'Plan'], measures: [{ name: 'Logo Churn Rate' }], filters: allTime(['plan']), overwrites: PLAN_COLOURS }),
        '',
        300,
      ),
      chartCard(ctx, 'Why customers leave', `Churned MRR by cancellation reason, ${monthName(ctx.months[5]!)} onwards`, () => ({ type: 'bar', dims: ['Churn Reason'], measures: [{ name: 'Churned MRR' }], filters: allTime(), horizontal: true }), '', 300),
    ),
    grid(
      'g-2',
      chartCard(ctx, 'Churn by segment and channel', `Gross MRR churn rate, ${monthName(ctx.months[5]!)} onwards`, () => ({ type: 'heatMap', dims: ['Segment', 'Channel'], measures: [{ name: 'Gross MRR Churn Rate' }], filters: allTime(['segment', 'channel']), ramp: 'violet' }), '', 300),
      chartCard(ctx, 'Gross churn by industry', `Customer industry, ${monthName(ctx.months[5]!)} to ${monthName(ctx.months.at(-1)!)}`, () => ({ type: 'bar', dims: ['Industry'], measures: [{ name: 'Gross MRR Churn Rate' }], filters: allTime(), horizontal: true }), '', 300),
    ),
  );
};
