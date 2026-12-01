import type { Ctx } from '../app';
import type { ChartSpec } from '../charts';
import { n, type Row } from '../data';
import { el, fmt } from '../ui';
import { chartCard, kpiRow, stagger, tiles, versus, type Kpi } from './shared';

export const renderDogs = async (ctx: Ctx, host: HTMLElement): Promise<void> => {
  const cur = ctx.scope();
  const ly = ctx.scope({ months: 'ly' });
  const end = ctx.scope({ months: 'end' });
  const endLy = ctx.scope({ months: 'endLy' });
  const all = ctx.scope({ months: 'all' });
  const dogsScope = ctx.scope({ months: 'all', extra: { Stage: 'Awaiting match' } });

  const pipM = ['Puppies Born', 'Qualified Dogs', 'Training Success (%)', 'Raising Success (%)', 'Months Birth to Qualified', 'Months Waiting for Match', 'Dogs Matched'];
  const [pip, pipL, stock, stockL, waitNow, waitLy, region, breed, reasons] = await Promise.all([
    ctx.data.run('Pipeline', [], pipM, cur),
    ctx.data.run('Pipeline', [], pipM, ly),
    ctx.data.run('Pipeline', [], ['Dogs Awaiting Match', 'Dogs in Training', 'Dogs in Raising'], end),
    ctx.data.run('Pipeline', [], ['Dogs Awaiting Match'], endLy),
    ctx.data.run('Matching', [], ['Clients Waiting'], { ...end }),
    ctx.data.run('Matching', [], ['Clients Waiting'], { ...endLy }),
    ctx.data.run('Pipeline', ['Region'], ['Qualified Dogs', 'Training Success (%)', 'Months Birth to Qualified', 'Months in Training', 'Months Waiting for Match'], cur),
    ctx.data.run('Pipeline', ['Breed'], ['Puppies Born', 'Raising Success (%)', 'Training Success (%)', 'Qualified Dogs'], cur),
    ctx.data.run('Dogs', ['Withdrawal Reason'], ['Dog Count'], { ...ctx.scope({ months: 'all', extra: { Stage: 'Withdrawn' } }) }),
  ]);
  void dogsScope;

  const line = (measure: string): ChartSpec => ({ type: 'line', view: 'Pipeline', dims: ['Month'], measures: [{ name: measure }], scope: all, area: true, bare: true, colour: '#3860be' });
  const born = n(pip[0], 'Puppies Born');
  const qualified = n(pip[0], 'Qualified Dogs');
  const kpis: Kpi[] = [
    { label: 'Puppies born', value: born, format: fmt.int, deltas: [versus(born, n(pipL[0], 'Puppies Born'), 'vs last year')], spark: line('Puppies Born') },
    { label: 'Qualified dogs', value: qualified, format: fmt.int, deltas: [versus(qualified, n(pipL[0], 'Qualified Dogs'), 'vs last year')], spark: line('Qualified Dogs') },
    { label: 'Training success', hint: 'Share of dogs that pass training', value: n(pip[0], 'Training Success (%)'), format: (v) => fmt.pct(v, 1), deltas: [versus(n(pip[0], 'Training Success (%)'), n(pipL[0], 'Training Success (%)'), 'vs last year')], spark: line('Training Success (%)') },
    { label: 'Months, birth to qualified', value: n(pip[0], 'Months Birth to Qualified'), format: fmt.dec1, deltas: [versus(n(pip[0], 'Months Birth to Qualified'), n(pipL[0], 'Months Birth to Qualified'), 'vs last year', false)], spark: line('Months Birth to Qualified') },
    { label: 'Dogs awaiting a match', hint: 'Qualified dogs not yet matched, end of period', value: n(stock[0], 'Dogs Awaiting Match'), format: fmt.int, deltas: [versus(n(stock[0], 'Dogs Awaiting Match'), n(stockL[0], 'Dogs Awaiting Match'), 'vs last year', false)], spark: line('Dogs Awaiting Match') },
    { label: 'People waiting for a dog', hint: 'End of period', value: n(waitNow[0], 'Clients Waiting'), format: fmt.int, deltas: [versus(n(waitNow[0], 'Clients Waiting'), n(waitLy[0], 'Clients Waiting'), 'vs last year', false)], spark: { type: 'line', view: 'Matching', dims: ['Month'], measures: [{ name: 'Clients Waiting' }], scope: all, area: true, bare: true, colour: '#3860be' } },
  ];

  const best = (rows: readonly Row[], key: string, desc = true) => [...rows].filter((r) => Number.isFinite(Number(r[key]))).sort((a, b) => (desc ? Number(b[key]) - Number(a[key]) : Number(a[key]) - Number(b[key])))[0];
  const bestBreed = best(breed.filter((r) => Number(r['Qualified Dogs']) > 20), 'Training Success (%)');
  const worstBreed = best(breed.filter((r) => Number(r['Qualified Dogs']) > 5 || Number(r['Puppies Born']) > 30), 'Training Success (%)', false);
  const slowRegion = best(region, 'Months in Training');
  const cards = tiles([
    { k: 'Most successful breed', v: String(bestBreed?.['Breed'] ?? '–'), s: bestBreed ? `${fmt.pct(Number(bestBreed['Training Success (%)']), 0)} of dogs trained go on to qualify` : '' },
    { k: 'Hardest breed to train', v: String(worstBreed?.['Breed'] ?? '–'), s: worstBreed ? `${fmt.pct(Number(worstBreed['Training Success (%)']), 0)} pass training` : '' },
    { k: 'Longest in training', v: String(slowRegion?.['Region'] ?? '–'), s: slowRegion ? `${fmt.dec1(Number(slowRegion['Months in Training']))} months from starting training to qualifying` : '' },
    { k: 'Share lost before training', v: fmt.pct(1 - n(pip[0], 'Raising Success (%)'), 0), s: 'of dogs placed with raisers are withdrawn before training starts' },
  ]);

  const grid = el('section', 'grid');
  grid.append(
    chartCard(ctx, 'Dogs at each stage, month by month', 'Month-end stock: with puppy raisers, in training, qualified and waiting for a match', { type: 'bar', view: 'Pipeline', dims: ['Month'], measures: [{ name: 'Dogs in Raising', colour: '#7cd2ff' }, { name: 'Dogs in Training', colour: '#3860be' }, { name: 'Dogs Awaiting Match', colour: '#f5b800' }], scope: all, multi: true, stacked: true, sort: 'dimension', labels: false }, 360, 'span-8'),
    chartCard(ctx, 'Success by breed', `${ctx.period.label}: share passing raising and training`, { type: 'bar', view: 'Pipeline', dims: ['Breed'], measures: [{ name: 'Raising Success (%)', colour: '#7cd2ff' }, { name: 'Training Success (%)', colour: '#002b5b' }], scope: cur, multi: true, horizontal: true }, 360, 'span-4'),
    chartCard(ctx, 'Why dogs leave the programme', 'Withdrawals in raising and training, by reason', { type: 'bar', view: 'Dogs', dims: ['Withdrawal Reason'], measures: [{ name: 'Dog Count' }], scope: ctx.scope({ months: 'all', extra: { Stage: 'Withdrawn' } }), horizontal: true, colour: '#e58f65' }, 340, 'span-4'),
    chartCard(ctx, 'Time in the pipeline, by region', 'Average months for dogs that qualified', { type: 'bar', view: 'Pipeline', dims: ['Region'], measures: [{ name: 'Months in Training', colour: '#3860be' }, { name: 'Months Waiting for Match', colour: '#f5b800' }], scope: cur, multi: true, horizontal: true }, 340, 'span-4'),
    chartCard(ctx, 'Qualified dogs waiting to be matched', 'Longest waiting first', { type: 'table', view: 'Dogs', dims: ['Dog Name', 'Breed', 'Programme', 'Region'], measures: [{ name: 'Average Months in Stage', label: 'Months waiting' }], scope: dogsScope, rows: 15 }, 340, 'span-4'),
  );

  host.append(kpiRow(ctx, kpis), cards, grid);
  stagger(host);

  ctx.setExport('dog-pipeline', [
    { name: 'By region', columns: ['Region', 'Qualified dogs', 'Training success', 'Months birth to qualified', 'Months in training', 'Months waiting for match'], rows: region.map((r) => [String(r['Region']), n(r, 'Qualified Dogs'), n(r, 'Training Success (%)'), n(r, 'Months Birth to Qualified'), n(r, 'Months in Training'), n(r, 'Months Waiting for Match')]) },
    { name: 'By breed', columns: ['Breed', 'Puppies born', 'Raising success', 'Training success', 'Qualified dogs'], rows: breed.map((r) => [String(r['Breed']), n(r, 'Puppies Born'), n(r, 'Raising Success (%)'), n(r, 'Training Success (%)'), n(r, 'Qualified Dogs')]) },
    { name: 'Withdrawal reasons', columns: ['Reason', 'Dogs'], rows: reasons.map((r) => [String(r['Withdrawal Reason']), n(r, 'Dog Count')]) },
  ]);
};
