import type { Ctx } from '../ctx';
import { money, monthName, num, pct } from '../ui';
import { chartCard, grid, statStrip, type KpiDef } from './shared';

const KPIS: readonly KpiDef[] = [
  { label: 'Collected', measure: 'Collected', format: (n) => money(n), delta: 'pct', goodWhenUp: true, hint: 'Invoice value successfully charged' },
  { label: 'Collection rate', measure: 'Collection Rate', format: (n) => pct(n), delta: 'pts', goodWhenUp: true, hint: 'Collected as a share of invoiced' },
  { label: 'Payment failures', measure: 'Payment Failure Rate', format: (n) => pct(n), delta: 'pts', goodWhenUp: false, hint: 'Invoices whose first charge attempt failed' },
  { label: 'Recovery rate', measure: 'Recovery Rate', format: (n) => pct(n), delta: 'pts', goodWhenUp: true, hint: 'Failed payments recovered by smart retries and dunning' },
  { label: 'Processing fees', measure: 'Processing Fees', format: (n) => money(n), delta: 'pct', goodWhenUp: false, hint: 'Card and bank debit processing fees' },
  { label: 'Disputes', measure: 'Disputes', format: num, delta: 'pct', goodWhenUp: false, hint: 'Card chargebacks opened this month' },
];

export const renderPayments = async (ctx: Ctx, host: HTMLElement): Promise<void> => {
  const series = await ctx.series();
    host.append(statStrip(ctx, KPIS, series));
  host.append(
    grid(
      'g-2',
      chartCard(ctx, 'Invoiced and collected', 'The gap between the bars is revenue lost to unrecovered failed payments', () => ({ type: 'bar', dims: ['Month'], measures: [{ name: 'Invoiced', colour: '#B9B6FF' }, { name: 'Collected', colour: '#635BFF' }], filters: ctx.f(), sort: 'dimension', labels: false }), '', 300),
      chartCard(ctx, 'Failure rate by payment method', 'All months; cards fail most, bank debits least', () => ({ type: 'bar', dims: ['Payment Method'], measures: [{ name: 'Payment Failure Rate' }], filters: ctx.f(), colour: '#FF6118' }), '', 300),
    ),
    grid(
      'g-2',
      chartCard(ctx, 'Failure rate by method and plan', 'Starter customers fail more often, all months', () => ({ type: 'heatMap', dims: ['Payment Method', 'Plan'], measures: [{ name: 'Payment Failure Rate' }], filters: ctx.f(), ramp: 'orange' }), '', 300),
      chartCard(ctx, 'Failure rate by country', 'All months', () => ({ type: 'bar', dims: ['Country'], measures: [{ name: 'Payment Failure Rate' }], filters: ctx.f(), horizontal: true, topN: 10, colour: '#FF6118' }), '', 300),
    ),
    chartCard(
      ctx,
      'Payment methods',
      () => `${monthName(ctx.state.month)}: what each rail collects, costs and loses`,
      {
        type: 'table',
        dims: ['Payment Method'],
        measures: [
          { name: 'Collected', label: 'Collected' },
          { name: 'Processing Fees', label: 'Processing fees' },
          { name: 'Payment Failure Rate', label: 'Failure rate' },
          { name: 'Recovery Rate', label: 'Recovery rate' },
          { name: 'Refunds', label: 'Refunds' },
          { name: 'Disputes', label: 'Disputes' },
        ],
        filters: ctx.f({ month: true }),
        rows: 8,
      },
      '',
      240,
    ),
  );
};
