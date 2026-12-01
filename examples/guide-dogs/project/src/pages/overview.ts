import type { Ctx } from '../app';
import type { ChartSpec } from '../charts';
import { n, type Row } from '../data';
import { countUp, el, fmt, html } from '../ui';
import { chartCard, kpiRow, stagger, tiles, versus, versusPp, type Kpi } from './shared';

const REGULAR = { 'Supporter Type': 'Regular giver' } as const;

export const renderOverview = async (ctx: Ctx, host: HTMLElement): Promise<void> => {
  const cur = ctx.scope();
  const ly = ctx.scope({ months: 'ly' });
  const end = ctx.scope({ months: 'end' });
  const endLy = ctx.scope({ months: 'endLy' });
  const all = ctx.scope({ months: 'all' });
  const reg = ctx.scope({ extra: REGULAR });
  const regLy = ctx.scope({ months: 'ly', extra: REGULAR });

  const incM = ['Total Income', 'Fundraising Cost', 'Cost per Pound Raised'];
  const pipM = ['Puppies Born', 'Placed with Raisers', 'Entered Training', 'Qualified Dogs', 'Dogs Matched', 'Training Success (%)'];
  const [inc, incL, att, attL, pip, pipL, wait, waitL, vol, volL, regionPipe, regionAtt, camps] = await Promise.all([
    ctx.data.run('Income', [], incM, cur),
    ctx.data.run('Income', [], incM, ly),
    ctx.data.run('Supporters', [], ['Monthly Attrition (%)', 'Supporters Gained'], reg),
    ctx.data.run('Supporters', [], ['Monthly Attrition (%)'], regLy),
    ctx.data.run('Pipeline', [], pipM, cur),
    ctx.data.run('Pipeline', [], pipM, ly),
    ctx.data.run('Matching', [], ['Clients Waiting', 'Working Partnerships'], end),
    ctx.data.run('Matching', [], ['Clients Waiting', 'Working Partnerships'], endLy),
    ctx.data.run('Volunteers', [], ['Active Volunteers'], end),
    ctx.data.run('Volunteers', [], ['Active Volunteers'], endLy),
    ctx.data.run('Pipeline', ['Region'], ['Qualified Dogs', 'Months Birth to Qualified'], cur),
    ctx.data.run('Supporters', ['Region'], ['Monthly Attrition (%)'], reg),
    ctx.data.run('Campaigns', ['Campaign'], ['Campaign Return per Pound', 'Campaign Spend'], cur),
  ]);
  const income = n(inc[0], 'Total Income');
  const qualified = n(pip[0], 'Qualified Dogs');
  const waiting = n(wait[0], 'Clients Waiting');
  const volunteers = n(vol[0], 'Active Volunteers');

  const line = (view: string, measure: string, extra?: Record<string, string>): ChartSpec => ({
    type: 'line', view, dims: ['Month'], measures: [{ name: measure }], scope: { ...ctx.scope({ months: 'all' }), ...(extra ? { extra } : {}) }, area: true, bare: true, colour: '#3860be',
  });
  const kpis: Kpi[] = [
    { label: 'Income raised', value: income, format: fmt.gbpC, deltas: [versus(income, n(incL[0], 'Total Income'), 'vs last year')], spark: line('Income', 'Total Income') },
    { label: 'Cost per £ raised', hint: 'Fundraising cost divided by income', value: n(inc[0], 'Cost per Pound Raised'), format: fmt.pence, deltas: [versus(n(inc[0], 'Cost per Pound Raised'), n(incL[0], 'Cost per Pound Raised'), 'vs last year', false)], spark: line('Income', 'Cost per Pound Raised') },
    { label: 'Regular-giver attrition', hint: 'Regular givers lapsing each month', value: n(att[0], 'Monthly Attrition (%)'), format: (v) => fmt.pct(v, 2), deltas: [versusPp(n(att[0], 'Monthly Attrition (%)'), n(attL[0], 'Monthly Attrition (%)'), 'vs last year', false)], spark: line('Supporters', 'Monthly Attrition (%)', REGULAR) },
    { label: 'Qualified dogs', value: qualified, format: fmt.int, deltas: [versus(qualified, n(pipL[0], 'Qualified Dogs'), 'vs last year')], spark: line('Pipeline', 'Qualified Dogs') },
    { label: 'People waiting for a dog', hint: 'At the end of the period', value: waiting, format: fmt.int, deltas: [versus(waiting, n(waitL[0], 'Clients Waiting'), 'vs last year', false)], spark: line('Matching', 'Clients Waiting') },
    { label: 'Active volunteers', hint: 'At the end of the period', value: volunteers, format: fmt.int, deltas: [versus(volunteers, n(volL[0], 'Active Volunteers'), 'vs last year')], spark: line('Volunteers', 'Active Volunteers') },
  ];

  // ── Journey strip ────────────────────────────────────────────────────────────────────────
  const stage = (no: string, name: string, big: string, small: string): HTMLElement => {
    const a = el('article', 'stage reveal');
    a.append(el('i', 'stage-no', no), el('p', 'stage-name', name), el('p', 'stage-big', big), el('p', 'stage-small', small));
    return a;
  };
  const strip = el('section', 'journey');
  strip.append(
    stage('1', 'Supporters give', fmt.gbpC(income), `${fmt.int(n(att[0], 'Supporters Gained'))} new regular givers · ${fmt.pence(n(inc[0], 'Cost per Pound Raised'))} to raise each £1`),
    stage('2', 'Puppies are born and raised', fmt.int(n(pip[0], 'Puppies Born')), `${fmt.int(n(pip[0], 'Placed with Raisers'))} placed with volunteer raising families`),
    stage('3', 'Dogs train', fmt.int(n(pip[0], 'Entered Training')), `${fmt.int(qualified)} qualified · ${fmt.pct(n(pip[0], 'Training Success (%)'), 0)} of those trained pass`),
    stage('4', 'Partnerships begin', fmt.int(n(pip[0], 'Dogs Matched')), `${fmt.int(n(wait[0], 'Working Partnerships'))} working partnerships · ${fmt.int(waiting)} people still waiting`),
  );
  const hero = html('<section class="hero"><div><p class="eyebrow"></p><p class="hero-line"></p></div></section>');
  hero.querySelector('.eyebrow')!.textContent = `Income raised · ${ctx.period.label}`;
  const heroLine = hero.querySelector<HTMLElement>('.hero-line')!;
  countUp(heroLine, income, (v) => `${fmt.gbpC(v)} raised, ${fmt.int(qualified)} dogs qualified, ${fmt.int(waiting)} people waiting`, 1400);

  // ── Highlights ───────────────────────────────────────────────────────────────────────────
  const best = (rows: readonly Row[], key: string, desc = true) => [...rows].filter((r) => Number.isFinite(Number(r[key]))).sort((a, b) => (desc ? Number(b[key]) - Number(a[key]) : Number(a[key]) - Number(b[key])))[0];
  const attWorst = best(regionAtt, 'Monthly Attrition (%)');
  const slow = best(regionPipe, 'Months Birth to Qualified');
  const campBest = best(camps.filter((r) => Number(r['Campaign Spend']) > 50000), 'Campaign Return per Pound');
  const campWorst = best(camps.filter((r) => Number(r['Campaign Spend']) > 50000), 'Campaign Return per Pound', false);
  const cards = tiles([
    { k: 'Highest donor attrition', v: String(attWorst?.['Region'] ?? '–'), s: attWorst ? `${fmt.pct(Number(attWorst['Monthly Attrition (%)']), 2)} of regular givers lapse each month` : '' },
    { k: 'Slowest to qualify a dog', v: String(slow?.['Region'] ?? '–'), s: slow ? `${fmt.dec1(Number(slow['Months Birth to Qualified']))} months from birth to qualified` : '' },
    { k: 'Best campaign return', v: String(campBest?.['Campaign'] ?? '–'), s: campBest ? `£${Number(campBest['Campaign Return per Pound']).toFixed(2)} raised per £1 spent` : '' },
    { k: 'Weakest campaign return', v: String(campWorst?.['Campaign'] ?? '–'), s: campWorst ? `£${Number(campWorst['Campaign Return per Pound']).toFixed(2)} raised per £1 spent` : '' },
  ]);

  // ── Charts ───────────────────────────────────────────────────────────────────────────────
  const grid = el('section', 'grid');
  grid.append(
    chartCard(ctx, 'Income by month and stream', 'Legacies carry the year; appeals peak in the run-up to Christmas, community giving in summer', { type: 'bar', view: 'Income', dims: ['Month', 'Stream'], measures: [{ name: 'Total Income' }], scope: all, sort: 'dimension' }, 360, 'span-8'),
    chartCard(ctx, 'From puppy to partnership, by breed', ctx.period.label, { type: 'bar', view: 'Pipeline', dims: ['Breed'], measures: [{ name: 'Puppies Born', colour: '#7cd2ff' }, { name: 'Entered Training', colour: '#3860be' }, { name: 'Qualified Dogs', colour: '#f5b800' }, { name: 'Dogs Matched', colour: '#002b5b' }], scope: cur, multi: true, labels: false }, 360, 'span-4'),
    chartCard(ctx, 'People waiting for a dog', 'End of each month, all programmes', { type: 'line', view: 'Matching', dims: ['Month'], measures: [{ name: 'Clients Waiting' }], scope: all, area: true, colour: '#f5b800' }, 330, 'span-5'),
    chartCard(ctx, 'Where the journey slows, by region', ctx.period.label, {
      type: 'table', view: 'Pipeline', dims: ['Region'],
      measures: [{ name: 'Qualified Dogs', label: 'Qualified' }, { name: 'Training Success (%)', label: 'Training success' }, { name: 'Months Birth to Qualified', label: 'Months to qualify' }, { name: 'Months Waiting for Match', label: 'Months waiting' }],
      scope: cur, rows: 12,
    }, 330, 'span-7'),
  );

  host.append(hero, kpiRow(ctx, kpis), strip, cards, grid);
  stagger(host);

  ctx.setExport('journey', [
    {
      name: 'Headline numbers',
      columns: ['Measure', ctx.period.label, 'Same period last year'],
      rows: [
        ['Income raised (GBP)', income, n(incL[0], 'Total Income')],
        ['Fundraising cost (GBP)', n(inc[0], 'Fundraising Cost'), n(incL[0], 'Fundraising Cost')],
        ['Cost per pound raised', n(inc[0], 'Cost per Pound Raised'), n(incL[0], 'Cost per Pound Raised')],
        ['Regular-giver monthly attrition', n(att[0], 'Monthly Attrition (%)'), n(attL[0], 'Monthly Attrition (%)')],
        ['Puppies born', n(pip[0], 'Puppies Born'), n(pipL[0], 'Puppies Born')],
        ['Dogs entering training', n(pip[0], 'Entered Training'), n(pipL[0], 'Entered Training')],
        ['Qualified dogs', qualified, n(pipL[0], 'Qualified Dogs')],
        ['Dogs matched', n(pip[0], 'Dogs Matched'), n(pipL[0], 'Dogs Matched')],
        ['People waiting for a dog (end of period)', waiting, n(waitL[0], 'Clients Waiting')],
        ['Working partnerships (end of period)', n(wait[0], 'Working Partnerships'), n(waitL[0], 'Working Partnerships')],
        ['Active volunteers (end of period)', volunteers, n(volL[0], 'Active Volunteers')],
      ],
    },
    { name: 'By region', columns: ['Region', 'Qualified dogs', 'Months birth to qualified', 'Regular-giver monthly attrition'], rows: regionPipe.map((r) => [String(r['Region']), n(r, 'Qualified Dogs'), n(r, 'Months Birth to Qualified'), n(regionAtt.find((a) => a['Region'] === r['Region']), 'Monthly Attrition (%)')]) },
    { name: 'Campaigns', columns: ['Campaign', 'Spend (GBP)', 'Return per pound'], rows: camps.map((r) => [String(r['Campaign']), n(r, 'Campaign Spend'), n(r, 'Campaign Return per Pound')]) },
  ]);
};
