/** Picker tabs: Today (your pace vs your best), Tomorrow (forecast, tough aisles, shortest route) and Wins (private badges). */

import { AMBER, INK, ORANGE, ROSE, SAND, TEAL } from './charts';
import type { Row } from './layer';
import { TODAY, TOMORROW, ZONES, addDays, by, card, count, dec, el, firstName, kpiRow, lastDates, num, pct, pct0, prettyDate, select, signed, toast, type Ctx } from './ui';
import type { Table } from './xlsx';

const mine = (ctx: Ctx) => [{ field: 'Picker', values: [ctx.me.name] }];
const dateSort = (rows: Row[], key = 'Work Date'): Row[] => [...rows].sort((a, b) => String(a[key]).localeCompare(String(b[key])));

/** Last week (partial, Mon to today) and the week before, for period-over-period figures. */
const weekPair = (weeks: Row[]): { cur: Row | undefined; prev: Row | undefined } => {
  const s = dateSort(weeks, 'Week');
  return { cur: s[s.length - 1], prev: s[s.length - 2] };
};

const addTable = (grid: HTMLElement, ctx: Ctx, scope: string, title: string, sub: string, spec: Parameters<Ctx['charts']['mount']>[1], h = 300, cls = ''): HTMLElement => {
  const c = card(title, sub, cls);
  c.host.style.height = `${h}px`;
  grid.append(c.box);
  ctx.charts.mount(c.host, spec, scope);
  return c.box;
};

// ------------------------------------------------------------------ Today
export const renderToday = async (ctx: Ctx): Promise<void> => {
  const { page, data } = ctx;
  const f = mine(ctx);
  const [weeks, daily, hourly, zones] = await Promise.all([
    data.query('Picks', ['Week'], ['Pick Rate', 'Accuracy', 'Pace Vs Standard', 'Lines Picked'], f),
    data.query('Picks', ['Work Date'], ['Pick Rate', 'Accuracy', 'Lines Picked', 'Personal Best Rate', 'Pace Vs Standard'], f),
    data.query('Picks', ['Hour Of Shift'], ['Pick Rate'], f),
    data.query('Picks', ['Zone'], ['Pace Vs Standard', 'Accuracy', 'Lines Picked'], f),
  ]);
  const { cur, prev } = weekPair(weeks);
  const days = dateSort(daily);
  const pb = num(days[0], 'Personal Best Rate');
  const last7 = days.filter((d) => String(d['Work Date']) > addDays(TODAY, -7));
  const before7 = days.filter((d) => String(d['Work Date']) <= addDays(TODAY, -7) && String(d['Work Date']) > addDays(TODAY, -14));
  const bestWeek = Math.max(0, ...last7.map((d) => num(d, 'Pick Rate')));
  const bestPrev = Math.max(0, ...before7.map((d) => num(d, 'Pick Rate')));
  const lastDay = days[days.length - 1];
  const rate = num(cur, 'Pick Rate');

  // Hero: a coach, not a scoreboard.
  const hero = el('section', 'coach');
  const gap = pb - bestWeek;
  const hours = by(hourly, (r) => String(r['Hour Of Shift']));
  const h3 = num(hours[2], 'Pick Rate');
  const dip = hours.slice(5).reduce((a, r) => Math.min(a, num(r, 'Pick Rate')), Infinity);
  hero.append(
    el('span', 'eyebrow', `Your coach · ${ctx.me.shift} shift · ${ctx.me.zone} regular`),
    el('h2', undefined, gap <= 0.5 ? `Personal best territory, ${firstName(ctx.me.name)}.` : `${dec(gap, 0)} lines an hour from your best, ${firstName(ctx.me.name)}.`),
    el(
      'p',
      undefined,
      `Your best week day averaged ${dec(bestWeek, 0)} lines an hour; your personal best is ${dec(pb, 0)}. ${
        Number.isFinite(dip) && h3 > 0 && dip < h3 * 0.93 ? `Your pace eases after the fifth hour (${dec(dip, 0)} against ${dec(h3, 0)} at hour 3), so a quick stretch and a drink around then is worth a try.` : 'Your pace holds steady through the shift, which is the hard part.'
      } Only you see this page. Nobody is ranked.`,
    ),
  );
  page.append(hero);

  page.append(
    kpiRow(ctx, 'today', [
      { label: 'Pick rate', value: rate, format: (v) => `${dec(v, 0)}/h`, delta: pct0(rate, num(prev, 'Pick Rate')), sub: 'Order lines per picking hour', spark: { type: 'line', view: 'Picks', dims: ['Week'], measures: [{ name: 'Pick Rate' }], filters: f, bare: true, area: true } },
      { label: 'Accuracy', value: num(cur, 'Accuracy'), format: (v) => pct(v, 2), delta: pct0(num(cur, 'Accuracy'), num(prev, 'Accuracy')), sub: 'Lines picked right first time', spark: { type: 'line', view: 'Picks', dims: ['Week'], measures: [{ name: 'Accuracy' }], filters: f, bare: true, area: true, colours: [TEAL] } },
      { label: 'Fair pace', value: num(cur, 'Pace Vs Standard'), format: (v) => `${dec(v, 0)}`, delta: pct0(num(cur, 'Pace Vs Standard'), num(prev, 'Pace Vs Standard')), sub: '100 = on standard for your zones', spark: { type: 'line', view: 'Picks', dims: ['Week'], measures: [{ name: 'Pace Vs Standard' }], filters: f, bare: true, area: true, colours: [AMBER] } },
      { label: 'Best day this week', value: bestWeek, format: (v) => `${dec(v, 0)}/h`, delta: pct0(bestWeek, bestPrev), sub: `Personal best ${dec(pb, 0)}/h`, spark: { type: 'bar', view: 'Picks', dims: ['Work Date'], measures: [{ name: 'Pick Rate' }], filters: [...f, { field: 'Work Date', values: lastDates(TODAY, 14) }], bare: true, sort: 'dimension', colours: [ORANGE] } },
    ]),
  );

  const grid = el('div', 'grid g2');
  addTable(grid, ctx, 'today', 'Your pace against your best', 'Last four weeks. The dark line is your own personal best, not anyone else’s.', {
    type: 'line', view: 'Picks', dims: ['Work Date'], measures: [{ name: 'Pick Rate', label: 'Your pick rate' }, { name: 'Personal Best Rate', label: 'Personal best' }],
    filters: [...f, { field: 'Work Date', values: lastDates(TODAY, 28) }], legend: true, colours: [ORANGE, INK],
  }, 320, 'span2');
  addTable(grid, ctx, 'today', 'How your shift flows', 'Pick rate by hour of shift, over the last 12 weeks', { type: 'bar', view: 'Picks', dims: ['Hour Of Shift'], measures: [{ name: 'Pick Rate' }], filters: f, sort: 'dimension', colours: [ORANGE] }, 300);
  addTable(grid, ctx, 'today', 'Mistakes to watch', 'Where your errors came from, by type, over 12 weeks', { type: 'bar', view: 'Picks', dims: ['Zone'], measures: [{ name: 'Wrong Item Errors', label: 'Wrong item' }, { name: 'Short Qty Errors', label: 'Short quantity' }, { name: 'Damaged Errors', label: 'Damaged' }], filters: f, sort: 'dimension', legend: true, colours: [ORANGE, INK, AMBER] }, 300);
  page.append(grid);

  page.append(goalPlanner(rate, pb, days));

  ctx.setExport(async (): Promise<Table> => ({
    columns: ['Date', 'Pick rate (lines/h)', 'Accuracy (%)', 'Lines', 'Fair pace (100 = standard)', 'Personal best (lines/h)'],
    rows: days.map((d) => [d['Work Date'], num(d, 'Pick Rate'), num(d, 'Accuracy'), num(d, 'Lines Picked'), num(d, 'Pace Vs Standard'), num(d, 'Personal Best Rate')]),
  }));
  void lastDay;
  void zones;
};

/** A small scenario for the picker: set a pace and see the shift it adds up to. Nothing is stored. */
const goalPlanner = (rate: number, pb: number, days: Row[]): HTMLElement => {
  const box = el('section', 'card goal');
  const typical = days.length ? days.reduce((a, d) => a + num(d, 'Lines Picked'), 0) / days.length : 0;
  const head = el('div', 'card-head');
  const t = el('div');
  t.append(el('h3', undefined, 'Set tomorrow’s pace'), el('p', undefined, 'A what-if just for you. Slide a target and see the shift it adds up to.'));
  head.append(t);
  const lo = Math.round(rate * 0.8);
  const hi = Math.round(pb * 1.05);
  const slider = Object.assign(el('input', 'range'), { type: 'range', min: String(lo), max: String(hi), step: '1', value: String(Math.round(rate)) });
  const read = el('div', 'goal-read');
  const bar = el('div', 'meter');
  const fill = el('i');
  bar.append(fill);
  const out = el('p', 'goal-out');
  const update = (): void => {
    const v = Number(slider.value);
    const lines = v * 7.4;
    const vsBest = pb ? (v / pb) * 100 : 0;
    read.replaceChildren(el('strong', undefined, `${v}`), el('span', undefined, ' lines an hour'));
    fill.style.width = `${Math.min(100, vsBest)}%`;
    out.textContent = `About ${count(lines)} lines in a shift of 7.4 picking hours${typical ? `, ${signed(((lines - typical) / typical) * 100, 0)}% against your usual ${count(typical)}` : ''}. That is ${dec(vsBest, 0)}% of your personal best.`;
  };
  slider.addEventListener('input', update);
  const save = el('button', 'btn', 'Lock in my target');
  save.addEventListener('click', () => toast(`Target of ${slider.value} an hour saved for tomorrow. Only you can see it.`));
  update();
  box.append(head, read, slider, bar, out, save);
  return box;
};

// ------------------------------------------------------------------ Tomorrow
export const renderTomorrow = async (ctx: Ctx): Promise<void> => {
  const { page, data } = ctx;
  const f = mine(ctx);
  const base = [{ field: 'Scenario', values: ['Baseline'] }];
  const [fc, lastSat, weekRoutes] = await Promise.all([
    data.query('Forecast', ['Aisle', 'Zone', 'Why', 'Peak Hour', 'Difficulty Band'], ['Forecast Difficulty', 'Forecast Lines', 'Forecast Secs Per Line'], base),
    data.query('Aisles', [], ['Aisle Lines'], [{ field: 'Work Date', values: ['2026-10-10'] }]),
    data.query('Routes', ['Route'], ['Leg Metres', 'Route Minutes'], [{ field: 'Zone', values: [ctx.state.zone] }]),
  ]);
  void f;
  const sorted = [...fc].sort((a, b) => num(b, 'Forecast Difficulty') - num(a, 'Forecast Difficulty'));
  const tough = sorted.filter((r) => r['Difficulty Band'] === 'Tough');
  const myZone = fc.filter((r) => r['Zone'] === ctx.state.zone);
  const zoneDiff = myZone.reduce((a, r) => a + num(r, 'Forecast Difficulty'), 0) / Math.max(1, myZone.length);
  const totalLines = fc.reduce((a, r) => a + num(r, 'Forecast Lines'), 0);
  const route = (name: string) => weekRoutes.find((r) => r['Route'] === name);
  const usualM = num(route('Usual route'), 'Leg Metres');
  const suggM = num(route('Suggested route'), 'Leg Metres');
  const usualMin = num(route('Usual route'), 'Route Minutes');
  const suggMin = num(route('Suggested route'), 'Route Minutes');

  const hero = el('section', 'coach tomorrow');
  hero.append(
    el('span', 'eyebrow', `Before your shift · ${prettyDate(TOMORROW)}`),
    el('h2', undefined, tough.length ? `${tough.length} tough aisle${tough.length === 1 ? '' : 's'} tomorrow. Here is how to beat them.` : 'A smooth day ahead. Nothing flagged as tough.'),
    el('p', undefined, `${tough.slice(0, 3).map((r) => r['Aisle']).join(', ') || 'No aisles'} will test you most. Your zone, ${ctx.state.zone}, looks ${zoneDiff >= 52 ? 'tough' : zoneDiff >= 40 ? 'steady' : 'easy'}. The suggested route below saves about ${count(usualM - suggM)} m of walking every round, around ${dec(((usualM - suggM) * 25) / 1000, 1)} km over a shift.`),
  );
  page.append(hero);

  page.append(
    kpiRow(ctx, 'tomorrow', [
      { label: 'Tough aisles', value: tough.length, format: (v) => `${Math.round(v)}`, delta: undefined, deltaLabel: 'of 36 aisles tomorrow', spark: { type: 'bar', view: 'Forecast', dims: ['Zone'], measures: [{ name: 'Tough Aisles' }], filters: base, bare: true, sort: 'dimension', colours: [ROSE] } },
      { label: 'Expected lines', value: totalLines, format: (v) => count(v), delta: pct0(totalLines, num(lastSat[0], 'Aisle Lines')), deltaLabel: 'vs last Saturday', spark: { type: 'bar', view: 'Forecast', dims: ['Zone'], measures: [{ name: 'Forecast Lines' }], filters: base, bare: true, sort: 'dimension', colours: [ORANGE] } },
      { label: `${ctx.state.zone} difficulty`, value: zoneDiff, format: (v) => `${dec(v, 0)}/100`, delta: undefined, deltaLabel: '52+ is tough', lowerIsBetter: true, spark: { type: 'bar', view: 'Forecast', dims: ['Aisle'], measures: [{ name: 'Forecast Difficulty' }], filters: [...base, { field: 'Zone', values: [ctx.state.zone] }], bare: true, sort: 'dimension', colours: [AMBER] } },
      { label: 'Walking saved', value: usualM - suggM, format: (v) => `${count(v)} m`, delta: pct0(suggM, usualM), deltaLabel: 'vs usual route', lowerIsBetter: true, spark: { type: 'line', view: 'Routes', dims: ['Leg No'], measures: [{ name: 'Cumulative Metres' }], filters: [{ field: 'Zone', values: [ctx.state.zone] }, { field: 'Route', values: ['Suggested route'] }], bare: true, area: true, colours: [TEAL] } },
    ]),
  );

  const grid = el('div', 'grid g2');
  const colours: Record<string, string> = {};
  for (const r of sorted) colours[String(r['Aisle'])] = r['Difficulty Band'] === 'Tough' ? ROSE : r['Difficulty Band'] === 'Steady' ? AMBER : TEAL;
  addTable(grid, ctx, 'tomorrow', 'Tough aisles, ranked', 'Difficulty out of 100, from walking time, congestion, short picks and tomorrow’s promos', {
    type: 'bar', view: 'Forecast', dims: ['Aisle'], measures: [{ name: 'Forecast Difficulty' }], filters: base, horizontal: true, sort: 'measure', topN: 12, colours: [ORANGE], valueColours: colours, labels: true,
  }, 400);

  // Watchlist table with a native sparkline per row: each aisle's last 3 weeks of difficulty.
  const watch = card('Why, and when to watch', 'The five to plan for, with their recent trend', 'watch');
  watch.host.remove();
  const list = el('div', 'rows');
  for (const r of sorted.slice(0, 5)) {
    const row = el('div', 'row');
    const text = el('div', 'row-text');
    text.append(el('strong', undefined, `${r['Aisle']} · ${r['Zone']}`), el('span', undefined, `${r['Why']}. Busiest around ${r['Peak Hour']}.`));
    const spark = el('div', 'row-spark');
    ctx.charts.mount(spark, { type: 'line', view: 'Aisles', dims: ['Work Date'], measures: [{ name: 'Aisle Difficulty' }], filters: [{ field: 'Aisle', values: [String(r['Aisle'])] }, { field: 'Work Date', values: lastDates(TODAY, 21) }], bare: true, area: true, colours: [r['Difficulty Band'] === 'Tough' ? ROSE : AMBER] }, 'tomorrow');
    const score = el('span', `pill ${r['Difficulty Band'] === 'Tough' ? 'bad' : 'warn'}`, `${dec(num(r, 'Forecast Difficulty'), 0)}`);
    row.append(text, spark, score);
    list.append(row);
  }
  watch.box.append(list);
  grid.append(watch.box);

  // Shortest route.
  const rc = card('Your shortest route', 'Walking distance as the round builds, usual order against the suggested sweep', 'span2');
  const zonePick = select('Zone', ZONES, ctx.state.zone, (v) => {
    ctx.state.zone = v;
    ctx.redraw();
  });
  rc.head.append(zonePick);
  rc.host.style.height = '300px';
  grid.append(rc.box);
  ctx.charts.mount(rc.host, { type: 'line', view: 'Routes', dims: ['Leg No', 'Route'], measures: [{ name: 'Cumulative Metres' }], filters: [{ field: 'Zone', values: [ctx.state.zone] }], legend: true, valueColours: { 'Usual route': SAND, 'Suggested route': ORANGE }, colours: [SAND, ORANGE] }, 'tomorrow');
  const saving = el('p', 'route-note');
  saving.textContent = `Suggested: sweep ${ctx.state.zone} one way instead of following the pick-list order. ${count(usualM)} m becomes ${count(suggM)} m a round. Over about 25 rounds a shift that is ${dec(((usualM - suggM) * 25) / 1000, 1)} km and roughly ${dec(((usualMin - suggMin) * 25), 0)} minutes back.`;
  rc.box.append(saving);
  page.append(grid);

  ctx.setExport(async (): Promise<Table> => ({
    columns: ['Aisle', 'Zone', 'Difficulty band', 'Difficulty (0-100)', 'Expected lines', 'Peak hour', 'Why'],
    rows: sorted.map((r) => [r['Aisle'], r['Zone'], r['Difficulty Band'], num(r, 'Forecast Difficulty'), num(r, 'Forecast Lines'), r['Peak Hour'], r['Why']]),
  }));
};

// ------------------------------------------------------------------ Wins
interface Badge {
  readonly title: string;
  readonly blurb: string;
  readonly earned: boolean;
  readonly progress: number;
  readonly detail: string;
}

export const renderWins = async (ctx: Ctx): Promise<void> => {
  const { page, data } = ctx;
  const f = mine(ctx);
  const [daily, zones, hourly, weeks] = await Promise.all([
    data.query('Picks', ['Work Date'], ['Pick Rate', 'Accuracy', 'Lines Picked', 'Personal Best Rate'], f),
    data.query('Picks', ['Zone'], ['Pace Vs Standard', 'Lines Picked'], f),
    data.query('Picks', ['Hour Of Shift'], ['Pick Rate'], f),
    data.query('Picks', ['Week'], ['Pick Rate'], f),
  ]);
  const days = dateSort(daily);
  const pb = num(days[0], 'Personal Best Rate');
  const recent = days.slice(-14);
  const bestRecent = Math.max(0, ...recent.map((d) => num(d, 'Pick Rate')));

  let streak = 0;
  for (let i = days.length - 1; i >= 0 && num(days[i], 'Accuracy') >= 99; i--) streak++;
  const ws = dateSort(weeks, 'Week').map((w) => num(w, 'Pick Rate'));
  let climb = 0;
  for (let i = ws.length - 1; i > 0 && ws[i]! > ws[i - 1]!; i--) climb++;
  const cold = zones.filter((z) => z['Zone'] === 'Chilled' || z['Zone'] === 'Frozen');
  const coldPace = cold.length ? cold.reduce((a, z) => a + num(z, 'Pace Vs Standard') * num(z, 'Lines Picked'), 0) / Math.max(1, cold.reduce((a, z) => a + num(z, 'Lines Picked'), 0)) : 0;
  const hrs = hourly.map((h) => num(h, 'Pick Rate'));
  const mean = hrs.reduce((a, b) => a + b, 0) / Math.max(1, hrs.length);
  const cv = mean ? Math.sqrt(hrs.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, hrs.length)) / mean : 1;
  const median = [...days.map((d) => num(d, 'Lines Picked'))].sort((a, b) => a - b)[Math.floor(days.length / 2)] ?? 0;
  const big = days.filter((d) => num(d, 'Lines Picked') >= median * 1.12).length;

  const badges: Badge[] = [
    { title: 'Within reach of your best', blurb: 'A day within 5% of your personal best in the last fortnight', earned: pb > 0 && bestRecent >= pb * 0.95, progress: pb ? bestRecent / (pb * 0.95) : 0, detail: `Best recent day ${dec(bestRecent, 0)} against ${dec(pb, 0)}` },
    { title: 'Clean run', blurb: 'Five shifts in a row at 99% accuracy or better', earned: streak >= 5, progress: streak / 5, detail: `${streak} shift${streak === 1 ? '' : 's'} in a row so far` },
    { title: 'On the up', blurb: 'Pick rate higher three weeks running', earned: climb >= 3, progress: climb / 3, detail: `${climb} week${climb === 1 ? '' : 's'} of improvement` },
    { title: 'Cold-aisle champion', blurb: 'At or above standard in Chilled and Frozen, judged against the zone’s own standard', earned: cold.length > 0 && coldPace >= 100, progress: coldPace / 100, detail: cold.length ? `Fair pace ${dec(coldPace, 0)} in the cold zones` : 'Not yet worked a cold zone' },
    { title: 'Steady hands', blurb: 'A level pace from hour one to hour eight', earned: cv < 0.1, progress: Math.min(1, 0.1 / Math.max(cv, 0.001)), detail: `Hour-to-hour swing ${dec(cv * 100, 0)}%` },
    { title: 'Big-shift days', blurb: 'Days well above your own normal, ten of them', earned: big >= 10, progress: big / 10, detail: `${big} of ${days.length} days beat your usual by 12%` },
  ];
  const earned = badges.filter((b) => b.earned).length;

  const hero = el('section', 'coach wins');
  hero.append(
    el('span', 'eyebrow', 'Private to you'),
    el('h2', undefined, earned ? `${earned} of ${badges.length} wins banked, ${firstName(ctx.me.name)}.` : `Your first win is close, ${firstName(ctx.me.name)}.`),
    el('p', undefined, 'Wins are measured against your own history and the standard for the zone you worked. Cold or heavy aisles are not penalised, and nobody can see or compare your badges.'),
  );
  page.append(hero);

  const gridB = el('div', 'badges');
  for (const b of badges) {
    const c = el('article', `badge${b.earned ? ' earned' : ''}`);
    const meter = el('div', 'meter');
    const fill = el('i');
    meter.append(fill);
    requestAnimationFrame(() => (fill.style.width = `${Math.min(100, b.progress * 100)}%`));
    c.append(el('span', 'badge-tag', b.earned ? 'Earned' : 'In progress'), el('h3', undefined, b.title), el('p', undefined, b.blurb), meter, el('small', undefined, b.detail));
    gridB.append(c);
  }
  page.append(gridB);

  const grid = el('div', 'grid g2');
  addTable(grid, ctx, 'wins', 'Fair pace by zone', 'Standard minutes earned over minutes taken. 100 is on standard.', { type: 'bar', view: 'Picks', dims: ['Zone'], measures: [{ name: 'Pace Vs Standard' }], filters: f, horizontal: true, sort: 'measure', colours: [AMBER], labels: true, bands: [{ start: 100, end: 140, color: '#0fa38f22' }] }, 300);
  addTable(grid, ctx, 'wins', 'Your weeks', 'Pick rate week by week', { type: 'bar', view: 'Picks', dims: ['Week'], measures: [{ name: 'Pick Rate' }], filters: f, sort: 'dimension', colours: [ORANGE] }, 300);
  page.append(grid);

  ctx.setExport(async (): Promise<Table> => ({
    columns: ['Badge', 'Status', 'Progress (%)', 'Detail'],
    rows: badges.map((b) => [b.title, b.earned ? 'Earned' : 'In progress', Math.round(Math.min(1, b.progress) * 100), b.detail]),
  }));
};
