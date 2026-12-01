/** Supervisor tabs: Floor (team figures, aisle watchlist, shift swaps) and Plan (volume scenario and staffing decisions). Workflow state is held in memory only. */

import { AMBER, INK, ORANGE, ROSE, SAND, TEAL } from './charts';
import { SCENARIOS, SHIFTS, TODAY, TOMORROW, by, card, chip, count, dec, el, kpiRow, lastDates, num, pct, pct0, prettyDate, shiftFilter, toast, type Ctx } from './ui';
import type { Table } from './xlsx';

type Decision = 'Pending' | 'Approved' | 'Declined';
interface Swap {
  id: number;
  from: string;
  to: string;
  shift: string;
  date: string;
  reason: string;
  state: Decision;
}
interface Action {
  id: number;
  text: string;
  why: string;
  state: Decision;
}
const swaps: Swap[] = [
  { id: 1, from: 'Leo Brennan', to: 'Connor Doyle', shift: 'Early', date: 'Sat 17 Oct', reason: 'Family wedding', state: 'Pending' },
  { id: 2, from: 'Nadia Petrova', to: 'Marcus Bell', shift: 'Late', date: 'Mon 19 Oct', reason: 'Course day', state: 'Pending' },
  { id: 3, from: 'Cal Redmond', to: 'Hana Sato', shift: 'Night', date: 'Sat 17 Oct', reason: 'Childcare', state: 'Pending' },
  { id: 4, from: 'Ellie Sutton', to: 'Zainab Yusuf', shift: 'Early', date: 'Tue 20 Oct', reason: 'Appointment', state: 'Pending' },
];
const flagged = new Set<string>();
const actions = new Map<string, Action[]>();
let nextId = 10;

const addCard = (grid: HTMLElement, ctx: Ctx, scope: string, title: string, sub: string, spec: Parameters<Ctx['charts']['mount']>[1], h = 300, cls = ''): void => {
  const c = card(title, sub, cls);
  c.host.style.height = `${h}px`;
  grid.append(c.box);
  ctx.charts.mount(c.host, spec, scope);
};

const decide = (list: { state: Decision }[], item: { state: Decision }, to: Decision, ctx: Ctx, message: string): void => {
  void list;
  item.state = to;
  toast(message);
  ctx.redraw();
};

const shiftChips = (ctx: Ctx): HTMLElement => {
  const bar = el('div', 'filters');
  bar.append(el('span', 'label', 'Shift'));
  for (const s of ['All', ...SHIFTS] as const) {
    bar.append(
      chip(s, ctx.state.shift === s, () => {
        ctx.state.shift = s;
        ctx.redraw();
      }),
    );
  }
  return bar;
};

// ------------------------------------------------------------------ Floor
export const renderFloor = async (ctx: Ctx): Promise<void> => {
  const { page, data } = ctx;
  const sf = shiftFilter(ctx);
  page.append(shiftChips(ctx));
  const [weeks, aisleWeeks, watch] = await Promise.all([
    data.query('Picks', ['Week'], ['Pick Rate', 'Accuracy', 'Pace Vs Standard', 'Lines Picked'], sf),
    data.query('Aisles', ['Week'], ['Blocked Minutes Total', 'Short Picks Total']),
    data.query('Aisles', ['Aisle', 'Zone'], ['Aisle Difficulty', 'Blocked Minutes Total', 'Short Picks Total'], [{ field: 'Week', values: ['2026-10-12'] }]),
  ]);
  const ws = by(weeks, (r) => String(r['Week']));
  const cur = ws[ws.length - 1];
  const prev = ws[ws.length - 2];
  const aw = by(aisleWeeks, (r) => String(r['Week']));
  const pending = swaps.filter((s) => s.state === 'Pending').length;

  const hero = el('section', 'coach floor');
  hero.append(
    el('span', 'eyebrow', 'Supervisor view · same numbers pickers see'),
    el('h2', undefined, `${pending} swap request${pending === 1 ? '' : 's'} waiting, ${flagged.size} aisle${flagged.size === 1 ? '' : 's'} flagged.`),
    el('p', undefined, 'Pick rate and accuracy come from the same definitions as every picker’s own page. This view shows teams and aisles, never a ranking of individuals.'),
  );
  page.append(hero);

  page.append(
    kpiRow(ctx, 'floor', [
      { label: 'Team pick rate', value: num(cur, 'Pick Rate'), format: (v) => `${dec(v, 0)}/h`, delta: pct0(num(cur, 'Pick Rate'), num(prev, 'Pick Rate')), spark: { type: 'line', view: 'Picks', dims: ['Week'], measures: [{ name: 'Pick Rate' }], filters: sf, bare: true, area: true } },
      { label: 'Team accuracy', value: num(cur, 'Accuracy'), format: (v) => pct(v, 2), delta: pct0(num(cur, 'Accuracy'), num(prev, 'Accuracy')), spark: { type: 'line', view: 'Picks', dims: ['Week'], measures: [{ name: 'Accuracy' }], filters: sf, bare: true, area: true, colours: [TEAL] } },
      { label: 'Fair pace', value: num(cur, 'Pace Vs Standard'), format: (v) => dec(v, 0), delta: pct0(num(cur, 'Pace Vs Standard'), num(prev, 'Pace Vs Standard')), sub: '100 = on standard', spark: { type: 'line', view: 'Picks', dims: ['Week'], measures: [{ name: 'Pace Vs Standard' }], filters: sf, bare: true, area: true, colours: [AMBER] } },
      { label: 'Blocked minutes', value: num(aw[aw.length - 1], 'Blocked Minutes Total'), format: (v) => `${count(v)} min`, delta: pct0(num(aw[aw.length - 1], 'Blocked Minutes Total'), num(aw[aw.length - 2], 'Blocked Minutes Total')), lowerIsBetter: true, spark: { type: 'bar', view: 'Aisles', dims: ['Week'], measures: [{ name: 'Blocked Minutes Total' }], bare: true, sort: 'dimension', colours: [ROSE] } },
    ]),
  );

  const grid = el('div', 'grid g2');
  addCard(grid, ctx, 'floor', 'Pace through the shift', 'Pick rate by hour of shift, one line per shift', { type: 'line', view: 'Picks', dims: ['Hour Of Shift', 'Shift'], measures: [{ name: 'Pick Rate' }], legend: true, valueColours: { Early: ORANGE, Late: INK, Night: TEAL }, colours: [ORANGE, INK, TEAL] }, 300);
  addCard(grid, ctx, 'floor', 'Fair pace by zone', 'Standard minutes earned over minutes taken. 100 is on standard.', { type: 'bar', view: 'Picks', dims: ['Zone'], measures: [{ name: 'Pace Vs Standard' }], filters: sf, horizontal: true, sort: 'measure', colours: [AMBER], labels: true, bands: [{ start: 100, end: 140, color: '#0fa38f22' }] }, 300);
  addCard(grid, ctx, 'floor', 'Pick rate by zone', 'Raw lines per hour, from the same definition every picker sees. Zones have different standards, so read it beside fair pace.', { type: 'bar', view: 'Picks', dims: ['Zone'], measures: [{ name: 'Pick Rate' }], filters: sf, horizontal: true, sort: 'measure', colours: [ORANGE], labels: true }, 300, 'span2');

  // Aisle watchlist: native sparkline per row and a flag action.
  const wl = card('Aisle watchlist', 'This week’s hardest aisles. Flag one as blocked to reroute pickers (mocked, nothing is sent).', 'span2 watch');
  wl.host.remove();
  const list = el('div', 'rows');
  for (const r of [...watch].sort((a, b) => num(b, 'Aisle Difficulty') - num(a, 'Aisle Difficulty')).slice(0, 7)) {
    const aisle = String(r['Aisle']);
    const row = el('div', 'row');
    const text = el('div', 'row-text');
    text.append(el('strong', undefined, `${aisle} · ${r['Zone']}`), el('span', undefined, `Difficulty ${dec(num(r, 'Aisle Difficulty'), 0)}/100 · ${count(num(r, 'Blocked Minutes Total'))} min blocked · ${count(num(r, 'Short Picks Total'))} short picks`));
    const spark = el('div', 'row-spark');
    ctx.charts.mount(spark, { type: 'line', view: 'Aisles', dims: ['Work Date'], measures: [{ name: 'Aisle Difficulty' }], filters: [{ field: 'Aisle', values: [aisle] }, { field: 'Work Date', values: lastDates(TODAY, 21) }], bare: true, area: true, colours: [flagged.has(aisle) ? ROSE : ORANGE] }, 'floor');
    const btn = el('button', flagged.has(aisle) ? 'btn small ghost' : 'btn small', flagged.has(aisle) ? 'Unflag' : 'Flag blocked');
    btn.addEventListener('click', () => {
      if (flagged.has(aisle)) flagged.delete(aisle);
      else flagged.add(aisle);
      toast(flagged.has(aisle) ? `${aisle} flagged. Pickers get a reroute notice (mock).` : `${aisle} reopened.`);
      ctx.redraw();
    });
    row.append(text, spark, flagged.has(aisle) ? el('span', 'pill bad', 'Blocked') : el('span', 'pill', ''), btn);
    list.append(row);
  }
  wl.box.append(list);
  grid.append(wl.box);

  // Shift swaps.
  const sw = card('Shift swap requests', 'Approve or decline. A live build would write back to the rota; here it is a mock held in this session.', 'span2 workflow');
  sw.host.remove();
  const rows = el('div', 'rows');
  for (const s of swaps) {
    const row = el('div', `row ${s.state.toLowerCase()}`);
    const text = el('div', 'row-text');
    text.append(el('strong', undefined, `${s.from} swaps with ${s.to}`), el('span', undefined, `${s.shift} shift · ${s.date} · ${s.reason}`));
    row.append(text);
    if (s.state === 'Pending') {
      const ok = el('button', 'btn small', 'Approve');
      ok.addEventListener('click', () => decide(swaps, s, 'Approved', ctx, `Swap approved. ${s.from} and ${s.to} are notified (mock).`));
      const no = el('button', 'btn small ghost', 'Decline');
      no.addEventListener('click', () => decide(swaps, s, 'Declined', ctx, 'Swap declined. The picker is asked to propose another day (mock).'));
      row.append(ok, no);
    } else row.append(el('span', `pill ${s.state === 'Approved' ? 'good' : 'bad'}`, s.state));
    rows.append(row);
  }
  sw.box.append(rows);
  grid.append(sw.box);
  page.append(grid);

  ctx.setExport(async (): Promise<Table> => {
    const rows2 = await data.query('Picks', ['Week', 'Zone', 'Shift'], ['Lines Picked', 'Picking Hours', 'Pick Rate', 'Errors Made', 'Accuracy', 'Pace Vs Standard']);
    return {
      columns: ['Week', 'Zone', 'Shift', 'Lines', 'Picking hours', 'Pick rate (lines/h)', 'Errors', 'Accuracy (%)', 'Fair pace'],
      rows: by(rows2, (r) => String(r['Week'])).map((r) => [r['Week'], r['Zone'], r['Shift'], num(r, 'Lines Picked'), num(r, 'Picking Hours'), num(r, 'Pick Rate'), num(r, 'Errors Made'), num(r, 'Accuracy'), num(r, 'Pace Vs Standard')]),
    };
  });
  void SAND;
};

// ------------------------------------------------------------------ Plan
export const renderPlan = async (ctx: Ctx): Promise<void> => {
  const { page, data } = ctx;
  const sc = SCENARIOS.find((s) => s.pct === ctx.state.scenario) ?? SCENARIOS[0];
  const f = [{ field: 'Scenario', values: [sc.name] }];
  const b0 = [{ field: 'Scenario', values: ['Baseline'] }];
  const [now, base, cells, aisles] = await Promise.all([
    data.query('Roster', [], ['Roster Predicted Lines', 'Roster Capacity', 'Pickers Short', 'Lines At Risk', 'Coverage Pct', 'Pickers Needed', 'Pickers Rostered'], f),
    data.query('Roster', [], ['Roster Predicted Lines', 'Roster Capacity', 'Pickers Short', 'Lines At Risk', 'Coverage Pct', 'Pickers Needed', 'Pickers Rostered'], b0),
    data.query('Roster', ['Shift', 'Zone'], ['Pickers Short', 'Pickers Needed', 'Pickers Rostered'], f),
    data.query('Forecast', ['Aisle'], ['Tough Aisles'], f),
  ]);
  const n = now[0];
  const b = base[0];
  const tough = aisles.reduce((a, r) => a + num(r, 'Tough Aisles'), 0);

  const hero = el('section', 'coach plan');
  hero.append(
    el('span', 'eyebrow', `Planning ${prettyDate(TOMORROW)}`),
    el('h2', undefined, sc.pct === 0 ? 'Baseline looks covered, with a few thin cells.' : `At +${sc.pct}% volume you are ${count(num(n, 'Pickers Short'))} pickers short.`),
    el('p', undefined, `${sc.pct === 0 ? 'Drag the volume control to test a promo spike or a late wave.' : `${count(num(n, 'Lines At Risk'))} lines would miss the cut-off without action.`} ${tough} aisles would be tough at this volume.`),
  );
  page.append(hero);

  // Scenario control.
  const control = el('section', 'card scenario');
  const head = el('div', 'card-head');
  const t = el('div');
  t.append(el('h3', undefined, 'What if volume changes tomorrow?'), el('p', undefined, 'Pick a volume uplift. Every chart below re-reads the semantic layer for that scenario.'));
  head.append(t);
  const row = el('div', 'filters');
  for (const s of SCENARIOS) {
    row.append(
      chip(s.pct === 0 ? 'Baseline' : `+${s.pct}%`, s.pct === ctx.state.scenario, () => {
        ctx.state.scenario = s.pct;
        ctx.redraw();
      }),
    );
  }
  const slider = Object.assign(el('input', 'range'), { type: 'range', min: '0', max: '30', step: '10', value: String(ctx.state.scenario) });
  slider.setAttribute('aria-label', 'Volume uplift for tomorrow');
  slider.addEventListener('change', () => {
    ctx.state.scenario = Number(slider.value);
    ctx.redraw();
  });
  control.append(head, slider, row);
  page.append(control);

  const roster = (k: string): number => num(n, k);
  page.append(
    kpiRow(ctx, 'plan', [
      { label: 'Expected lines', value: roster('Roster Predicted Lines'), format: count, delta: pct0(roster('Roster Predicted Lines'), num(b, 'Roster Predicted Lines')), deltaLabel: 'vs baseline', spark: { type: 'bar', view: 'Roster', dims: ['Zone'], measures: [{ name: 'Roster Predicted Lines' }], filters: f, bare: true, sort: 'dimension', colours: [ORANGE] } },
      { label: 'Pickers short', value: roster('Pickers Short'), format: (v) => `${Math.round(v)}`, absDelta: roster('Pickers Short') - num(b, 'Pickers Short'), deltaLabel: 'vs baseline', lowerIsBetter: true, spark: { type: 'bar', view: 'Roster', dims: ['Shift'], measures: [{ name: 'Pickers Short' }], filters: f, bare: true, sort: 'dimension', colours: [ROSE] } },
      { label: 'Lines at risk', value: roster('Lines At Risk'), format: count, absDelta: roster('Lines At Risk') - num(b, 'Lines At Risk'), deltaLabel: 'vs baseline', lowerIsBetter: true, spark: { type: 'bar', view: 'Roster', dims: ['Zone'], measures: [{ name: 'Lines At Risk' }], filters: f, bare: true, sort: 'dimension', colours: [AMBER] } },
      { label: 'Capacity cover', value: roster('Coverage Pct'), format: (v) => pct(v, 0), delta: pct0(roster('Coverage Pct'), num(b, 'Coverage Pct')), deltaLabel: 'vs baseline', spark: { type: 'bar', view: 'Roster', dims: ['Shift'], measures: [{ name: 'Coverage Pct' }], filters: f, bare: true, sort: 'dimension', colours: [TEAL] } },
    ]),
  );

  const grid = el('div', 'grid g2');
  addCard(grid, ctx, 'plan', 'Demand against capacity', 'Predicted lines and what the rota can cover, by zone', { type: 'bar', view: 'Roster', dims: ['Zone'], measures: [{ name: 'Roster Predicted Lines', label: 'Predicted lines' }, { name: 'Roster Capacity', label: 'Rota capacity' }], filters: f, sort: 'dimension', legend: true, colours: [ORANGE, INK] }, 320);
  addCard(grid, ctx, 'plan', 'Where the gaps are', 'Pickers short by zone, split by shift', { type: 'bar', view: 'Roster', dims: ['Zone', 'Shift'], measures: [{ name: 'Pickers Short' }], filters: f, stacked: true, sort: 'dimension', legend: true, valueColours: { Early: ORANGE, Late: INK, Night: TEAL } }, 320);
  addCard(grid, ctx, 'plan', 'Aisle difficulty at this volume', 'The aisles that tip into tough as volume rises', { type: 'bar', view: 'Forecast', dims: ['Aisle'], measures: [{ name: 'Forecast Difficulty' }], filters: f, horizontal: true, sort: 'measure', topN: 10, colours: [ROSE], labels: true }, 360, 'span2');

  // Recommended actions: the three thinnest shift-zone cells, each an approve or decline decision.
  const key = sc.name;
  if (!actions.has(key)) {
    const worst = [...cells].filter((c) => num(c, 'Pickers Short') > 0).sort((a, c) => num(c, 'Pickers Short') - num(a, 'Pickers Short')).slice(0, 4);
    actions.set(
      key,
      worst.map((c) => ({
        id: nextId++,
        text: `Add ${count(num(c, 'Pickers Short'))} picker${num(c, 'Pickers Short') === 1 ? '' : 's'} to ${c['Zone']} on ${c['Shift']}`,
        why: `${count(num(c, 'Pickers Needed'))} needed, ${count(num(c, 'Pickers Rostered'))} rostered at ${sc.pct === 0 ? 'baseline' : `+${sc.pct}%`} volume. Offer overtime or move cover from a quieter zone.`,
        state: 'Pending' as Decision,
      })),
    );
  }
  const todo = actions.get(key) ?? [];
  const ac = card('Recommended actions', 'Approve to send the request, decline to leave the rota as it is. Mocked: nothing is written to the rota.', 'span2 workflow');
  ac.host.remove();
  const rows = el('div', 'rows');
  if (!todo.length) rows.append(el('p', 'note', 'No gaps at this volume. Nothing to approve.'));
  for (const a of todo) {
    const r = el('div', `row ${a.state.toLowerCase()}`);
    const text = el('div', 'row-text');
    text.append(el('strong', undefined, a.text), el('span', undefined, a.why));
    r.append(text);
    if (a.state === 'Pending') {
      const ok = el('button', 'btn small', 'Approve');
      ok.addEventListener('click', () => decide(todo, a, 'Approved', ctx, 'Approved. Cover request sent (mock).'));
      const no = el('button', 'btn small ghost', 'Decline');
      no.addEventListener('click', () => decide(todo, a, 'Declined', ctx, 'Declined. Rota unchanged.'));
      r.append(ok, no);
    } else r.append(el('span', `pill ${a.state === 'Approved' ? 'good' : 'bad'}`, a.state));
    rows.append(r);
  }
  if (flagged.size) rows.append(el('p', 'note', `Blocked aisles from the Floor view feed this plan: ${[...flagged].join(', ')}.`));
  ac.box.append(rows);
  grid.append(ac.box);
  page.append(grid);

  ctx.setExport(async (): Promise<Table> => {
    const all = await data.query('Roster', ['Scenario', 'Shift', 'Zone'], ['Roster Predicted Lines', 'Roster Capacity', 'Pickers Rostered', 'Pickers Needed', 'Pickers Short', 'Lines At Risk']);
    return {
      columns: ['Scenario', 'Shift', 'Zone', 'Predicted lines', 'Rota capacity', 'Pickers rostered', 'Pickers needed', 'Pickers short', 'Lines at risk'],
      rows: by(all, (r) => `${r['Scenario']}${r['Shift']}${r['Zone']}`).map((r) => [r['Scenario'], r['Shift'], r['Zone'], num(r, 'Roster Predicted Lines'), num(r, 'Roster Capacity'), num(r, 'Pickers Rostered'), num(r, 'Pickers Needed'), num(r, 'Pickers Short'), num(r, 'Lines At Risk')]),
    };
  });
};
