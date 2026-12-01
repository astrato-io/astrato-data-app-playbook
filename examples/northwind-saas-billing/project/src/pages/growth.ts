import type { Ctx } from '../ctx';
import { money, monthName, num, pct } from '../ui';
import { chartCard, grid, statStrip, type KpiDef } from './shared';

const KPIS: readonly KpiDef[] = [
  { label: 'New MRR', measure: 'New MRR', format: (n) => money(n), delta: 'pct', goodWhenUp: true, hint: 'MRR from customers who started paying this month' },
  { label: 'New customers', measure: 'New Customers', format: num, delta: 'pct', goodWhenUp: true, hint: 'Trials that converted to a paid plan this month' },
  { label: 'Trial conversion', measure: 'Trial Conversion Rate', format: (n) => pct(n), delta: 'pts', goodWhenUp: true, hint: 'Trials started this month that became paying customers' },
  { label: 'Expansion MRR', measure: 'Expansion MRR', format: (n) => money(n), delta: 'pct', goodWhenUp: true, hint: 'Upgrades and extra seats on existing accounts' },
];

export const renderGrowth = async (ctx: Ctx, host: HTMLElement): Promise<void> => {
  const series = await ctx.series();
    host.append(statStrip(ctx, KPIS, series));
  host.append(
    grid(
      'g-2',
      chartCard(ctx, 'Net new MRR', 'New + expansion − contraction − churn, every month', () => ({ type: 'bar', dims: ['Month'], measures: [{ name: 'Net New MRR' }], filters: ctx.f(), sort: 'dimension', labels: false }), '', 300),
      chartCard(ctx, 'New and churned customers', 'Customers won and lost each month', () => ({ type: 'bar', dims: ['Month'], measures: [{ name: 'New Customers', colour: '#635BFF' }, { name: 'Churned Customers', colour: '#FF6118' }], filters: ctx.f(), sort: 'dimension', labels: false }), '', 300),
    ),
    grid(
      'g-2',
      chartCard(ctx, 'Trials started and converted', 'By the month the trial began', () => ({ type: 'bar', dims: ['Month'], measures: [{ name: 'Trials Started', colour: '#B9B6FF' }, { name: 'Trials Converted', colour: '#635BFF' }], filters: ctx.f(), sort: 'dimension', labels: false }), '', 300),
      chartCard(ctx, 'Trial conversion by channel', 'All months, for the customers in view', () => ({ type: 'bar', dims: ['Channel'], measures: [{ name: 'Trial Conversion Rate' }], filters: ctx.f(), horizontal: true }), '', 300),
    ),
    grid(
      'g-3',
      chartCard(ctx, 'New MRR by channel', () => monthName(ctx.state.month), () => ({ type: 'bar', dims: ['Channel'], measures: [{ name: 'New MRR' }], filters: ctx.f({ month: true }), horizontal: true }), '', 280),
      chartCard(ctx, 'Expansion and contraction', 'Existing-account movement, every month', () => ({ type: 'bar', dims: ['Month'], measures: [{ name: 'Expansion MRR', colour: '#00D66F' }, { name: 'Contraction MRR', colour: '#EA2261' }], filters: ctx.f(), sort: 'dimension', labels: false }), '', 280),
      chartCard(ctx, 'ARPA by plan', () => monthName(ctx.state.month), () => ({ type: 'bar', dims: ['Plan'], measures: [{ name: 'ARPA' }], filters: ctx.f({ month: true }) }), '', 280),
    ),
  );
};
