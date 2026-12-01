/**
 * Plan and decisions.
 *
 * The four drivers are parameters of stored measures in the semantic layer (Scenario Qualified Dogs, Scenario
 * Waiting End, Scenario Income, Scenario Cost, Scenario Funding Gap ...), which re-price the next twelve months of
 * the Plan baseline. Moving a slider re-queries them in the engine, and the charts stay mounted: only their
 * parameters change (`charts.reparam`). The decision queue is a mock: it lives in this browser.
 */

import type { Ctx } from '../app';
import type { Params, Row } from '../data';
import { n } from '../data';
import { segmented, slider } from '../pickers';
import { el, fmt, safeGet, safeSet, toast, tweenTo } from '../ui';
import { chartCard, stagger } from './shared';

const P = {
  bred: 'Puppies Bred Change (%)',
  capacity: 'Trainer Capacity Change (%)',
  attrition: 'Donor Attrition Change (pp)',
  uplift: 'Fundraising Uplift (%)',
} as const;
type Key = keyof typeof P;
type Drivers = Record<(typeof P)[Key], number>;

const BASE: Drivers = { [P.bred]: 0, [P.capacity]: 0, [P.attrition]: 0, [P.uplift]: 0 };

const SLIDERS: { key: Key; label: string; hint: string; min: number; max: number; step: number; unit: string }[] = [
  { key: 'bred', label: 'Puppies bred', hint: 'Change on the baseline breeding programme', min: -20, max: 30, step: 2.5, unit: '%' },
  { key: 'capacity', label: 'Trainer capacity', hint: 'Dogs the training teams can take through in a year', min: -20, max: 30, step: 2.5, unit: '%' },
  { key: 'attrition', label: 'Donor attrition', hint: 'Extra points of annual regular-giver attrition', min: -2, max: 4, step: 0.5, unit: ' pp' },
  { key: 'uplift', label: 'Fundraising uplift', hint: 'Growth in income from campaigns and appeals', min: -5, max: 12, step: 0.5, unit: '%' },
];

const PRESETS: { id: string; label: string; note: string; d: Drivers }[] = [
  { id: 'base', label: 'Plan as it stands', note: 'No change to the baseline', d: BASE },
  { id: 'dogs', label: 'Breed more puppies', note: 'Puppies +20%, trainers unchanged', d: { ...BASE, [P.bred]: 20 } },
  { id: 'train', label: 'Hire trainers', note: 'Trainer capacity +15%', d: { ...BASE, [P.capacity]: 15 } },
  { id: 'both', label: 'Grow both, fund it', note: 'Puppies and trainers +15%, fundraising +6%', d: { [P.bred]: 15, [P.capacity]: 15, [P.attrition]: 0, [P.uplift]: 6 } },
  { id: 'shock', label: 'Donor attrition shock', note: 'Attrition +2 pp, appeals soften 3%', d: { ...BASE, [P.attrition]: 2, [P.uplift]: -3 } },
];

const describe = (d: Drivers): string => {
  const bits: string[] = [];
  if (d[P.bred]) bits.push(`puppies bred ${d[P.bred] > 0 ? '+' : ''}${d[P.bred]}%`);
  if (d[P.capacity]) bits.push(`trainer capacity ${d[P.capacity] > 0 ? '+' : ''}${d[P.capacity]}%`);
  if (d[P.attrition]) bits.push(`donor attrition ${d[P.attrition] > 0 ? '+' : ''}${d[P.attrition]} pp`);
  if (d[P.uplift]) bits.push(`fundraising ${d[P.uplift] > 0 ? '+' : ''}${d[P.uplift]}%`);
  return bits.join(', ') || 'no change to the baseline';
};

// ── Decisions (mock) ─────────────────────────────────────────────────────────────────────────
interface Step {
  at: string;
  who: string;
  what: string;
}
interface Decision {
  id: string;
  kind: 'match' | 'budget' | 'plan';
  title: string;
  detail: string;
  value: string;
  status: 'Pending' | 'Approved' | 'Declined';
  history: Step[];
}

const KIND_LABEL = { match: 'Dog-to-client match', budget: 'Campaign budget', plan: 'Scenario' } as const;
const QUEUE_KEY = 'gd-decisions-v2';
const TOWNS: Record<string, string[]> = {
  'London & South East': ['Croydon', 'Reading', 'Brighton'], 'South West': ['Exeter', 'Truro', 'Bath'], 'East of England': ['Norwich', 'Ipswich', 'Cambridge'],
  Midlands: ['Leicester', 'Derby', 'Coventry'], 'North West': ['Bolton', 'Preston', 'Chester'], 'North East & Yorkshire': ['Leeds', 'Hull', 'Sunderland'],
  Scotland: ['Dundee', 'Paisley', 'Inverness'], Wales: ['Swansea', 'Newport', 'Wrexham'], 'Northern Ireland': ['Lisburn', 'Derry', 'Armagh'],
};
const today = (): string => new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

const seedQueue = async (ctx: Ctx): Promise<Decision[]> => {
  const [dogs, camps] = await Promise.all([
    ctx.data.run('Dogs', ['Dog Name', 'Breed', 'Programme', 'Region'], ['Average Months in Stage'], { extra: { Stage: 'Awaiting match' } }),
    ctx.data.run('Campaigns', ['Campaign', 'Channel'], ['Campaign Spend', 'Campaign Return per Pound'], { months: ctx.months.slice(-12) }),
  ]);
  const waiting = [...dogs].sort((a, b) => Number(b['Average Months in Stage']) - Number(a['Average Months in Stage'])).slice(0, 3);
  const ref = [4471, 4502, 4518];
  const matches: Decision[] = waiting.map((d: Row, i) => {
    const town = TOWNS[String(d['Region'])]?.[i % 3] ?? String(d['Region']);
    const months = Math.round(Number(d['Average Months in Stage']));
    return {
      id: `m${i}`,
      kind: 'match',
      title: `Match ${d['Dog Name']} (${String(d['Breed'])}) with client GC-${ref[i]}, ${town}`,
      detail: `${String(d['Programme'])}, qualified ${months} month${months === 1 ? '' : 's'} ago. Mobility assessment and home visit complete; trial week proposed.`,
      value: `${months} months waiting`,
      status: i === 2 ? 'Approved' : 'Pending',
      history: [
        { at: '9 Oct 2026', who: 'Matching team', what: 'Proposed the match and attached the assessment' },
        ...(i === 2 ? [{ at: '12 Oct 2026', who: 'Head of Dog Services', what: 'Approved: trial week booked' }] : []),
      ],
    };
  });
  const top = [...camps].filter((c) => Number(c['Campaign Spend']) > 200000).sort((a, b) => Number(b['Campaign Return per Pound']) - Number(a['Campaign Return per Pound']));
  const weak = [...top].reverse()[0];
  const strong = top[0];
  const budgets: Decision[] = [];
  if (strong) {
    const amt = Math.round(Number(strong['Campaign Spend']) / 3 / 5000) * 5000;
    budgets.push({
      id: 'b1', kind: 'budget', title: `Release ${fmt.gbpC(amt)}: ${String(strong['Campaign'])}, ${String(strong['Channel']).toLowerCase()}`,
      detail: `Next tranche. Returned £${Number(strong['Campaign Return per Pound']).toFixed(2)} per £1 over the last twelve months.`, value: fmt.gbpC(amt), status: 'Pending',
      history: [{ at: '14 Oct 2026', who: 'Head of Fundraising', what: 'Requested the tranche; return per £1 is above the portfolio average' }],
    });
  }
  if (weak) {
    const amt = Math.round(Number(weak['Campaign Spend']) / 4 / 5000) * 5000;
    budgets.push({
      id: 'b2', kind: 'budget', title: `Release ${fmt.gbpC(amt)}: ${String(weak['Campaign'])}, ${String(weak['Channel']).toLowerCase()}`,
      detail: `Renewal tranche, but it has returned only £${Number(weak['Campaign Return per Pound']).toFixed(2)} per £1 over twelve months. Finance asks for a decision on the mix.`, value: fmt.gbpC(amt), status: 'Pending',
      history: [{ at: '15 Oct 2026', who: 'Finance partner', what: 'Flagged for review: below the cost threshold' }],
    });
  }
  const plan: Decision = {
    id: 'p1', kind: 'plan', title: 'Plan: breed 15% more puppies and add trainer capacity', detail: 'Puppies +15%, trainer capacity +15%, fundraising +6%. Closes most of the funding gap by year end.', value: 'Qualified dogs +15%',
    status: 'Approved', history: [{ at: '2 Oct 2026', who: 'Director of Operations', what: 'Submitted for sign-off' }, { at: '6 Oct 2026', who: 'Chief Executive', what: 'Approved for the next planning round' }],
  };
  return [...matches, ...budgets, plan];
};

export const renderPlan = async (ctx: Ctx, host: HTMLElement): Promise<void> => {
  const scope = ctx.scope();
  let drivers: Drivers = { ...BASE };
  let preset = 'base';
  let timer = 0;
  let token = 0;
  let chartsBuilt = false;
  let latest = { qualified: 0, base: 0, gap: 0 };

  const layout = el('div', 'planner');
  const side = el('aside', 'panel');
  const main = el('div', 'planner-main');
  layout.append(side, main);
  host.append(layout);

  // ── Controls ─────────────────────────────────────────────────────────────────────────────
  const presetRow = el('div', 'presets');
  const sliders = new Map<Key, ReturnType<typeof slider>>();
  const paintPresets = () => presetRow.querySelectorAll('button').forEach((b) => b.classList.toggle('is-on', b.dataset['id'] === preset));
  for (const p of PRESETS) {
    const b = el('button', 'preset');
    b.type = 'button';
    b.dataset['id'] = p.id;
    b.append(el('b', undefined, p.label), el('small', undefined, p.note));
    b.addEventListener('click', () => {
      preset = p.id;
      drivers = { ...p.d };
      for (const s of SLIDERS) sliders.get(s.key)!.set(drivers[P[s.key]]);
      paintPresets();
      schedule(0);
    });
    presetRow.append(b);
  }
  const sliderBox = el('div', 'sliders');
  for (const s of SLIDERS) {
    const row = el('div', 'slider');
    const sl = slider({ min: s.min, max: s.max, step: s.step, value: 0, format: (v) => `${v > 0 ? '+' : ''}${v}${s.unit}` }, (v) => {
      drivers = { ...drivers, [P[s.key]]: v };
      preset = 'custom';
      paintPresets();
      schedule(380);
    });
    sliders.set(s.key, sl);
    row.append(el('b', undefined, s.label), sl.root, el('small', undefined, s.hint));
    sliderBox.append(row);
  }
  const nameField = el('input', 'text');
  nameField.type = 'text';
  nameField.placeholder = 'Name this plan';
  nameField.maxLength = 70;
  const submit = el('button', 'btn btn-solid', 'Submit for sign-off');
  submit.type = 'button';
  side.append(el('h3', undefined, 'Next twelve months'), el('p', 'panel-note', 'Re-prices the plan baseline in the engine. Puppies and trainers set how many dogs qualify; donors and fundraising set the funding gap.'), presetRow, sliderBox, el('div', 'divider'), nameField, submit);

  // ── Results ──────────────────────────────────────────────────────────────────────────────
  const kpis = el('section', 'planner-kpis');
  const grid = el('section', 'grid');
  main.append(kpis, grid);
  const cards = new Map<string, { val: HTMLElement; body: HTMLElement; value: number }>();
  const bindingNote = el('p', 'binding');
  main.insertBefore(bindingNote, grid);

  const params = (): Params => drivers;
  const drawResults = async () => {
    const mine = ++token;
    const [tot, regionRows] = await Promise.all([
      ctx.data.run('Plan', [], ['Plan Income', 'Scenario Income', 'Plan Cost', 'Scenario Cost', 'Plan Funding Gap', 'Scenario Funding Gap', 'Plan Puppy Cost', 'Plan Training Cost', 'Scenario Puppy Cost', 'Scenario Training Cost'], scope, params()),
      ctx.data.run('Plan', ['Region'], ['Plan Qualified Dogs', 'Scenario Qualified Dogs', 'Plan Waiting End', 'Scenario Waiting End', 'Scenario Ready Qualified', 'Scenario Capacity Qualified'], scope, params()),
    ]);
    if (mine !== token) return;
    const sumOf = (key: string) => regionRows.reduce((s, r) => s + (Number.isFinite(Number(r[key])) ? Number(r[key]) : 0), 0);
    const baseQ = sumOf('Plan Qualified Dogs');
    const scQ = sumOf('Scenario Qualified Dogs');
    const baseW = sumOf('Plan Waiting End');
    const scW = sumOf('Scenario Waiting End');
    const trainerLimited = regionRows.filter((r) => Number(r['Scenario Capacity Qualified']) < Number(r['Scenario Ready Qualified'])).length;
    const gapBase = n(tot[0], 'Plan Funding Gap');
    const gap = n(tot[0], 'Scenario Funding Gap');
    latest = { qualified: scQ, base: baseQ, gap };

    const card = (key: string, label: string, value: number, format: (v: number) => string, lines: string[], good: boolean) => {
      let c = cards.get(key);
      if (!c) {
        const root = el('article', 'pk reveal');
        const val = el('p', 'pk-value');
        const body = el('div', 'pk-lines');
        root.append(el('p', 'kpi-label', label), val, body);
        kpis.append(root);
        c = { val, body, value: Number.NaN };
        cards.set(key, c);
      }
      tweenTo(c.val, c.value, value, format);
      c.value = value;
      c.val.classList.toggle('is-good', good);
      c.val.classList.toggle('is-bad', !good);
      c.body.replaceChildren(...lines.map((l) => el('p', 'pk-line', l)));
    };
    card('q', 'Qualified dogs a year', scQ, fmt.int, [`${fmt.sint(scQ - baseQ)} on the baseline`, `Baseline ${fmt.int(baseQ)}`], scQ >= baseQ);
    card('w', 'People waiting, a year on', scW, fmt.int, [`${fmt.sint(scW - baseW)} on the baseline`, `Baseline ${fmt.int(baseW)}`], scW <= baseW);
    card('i', 'Income', n(tot[0], 'Scenario Income'), fmt.gbpC, [`${fmt.sgbpC(n(tot[0], 'Scenario Income') - n(tot[0], 'Plan Income'))} on the baseline`, `Baseline ${fmt.gbpC(n(tot[0], 'Plan Income'))}`], n(tot[0], 'Scenario Income') >= n(tot[0], 'Plan Income'));
    card('c', 'Cost to deliver', n(tot[0], 'Scenario Cost'), fmt.gbpC, [`${fmt.sgbpC(n(tot[0], 'Scenario Cost') - n(tot[0], 'Plan Cost'))} on the baseline`, `Baseline ${fmt.gbpC(n(tot[0], 'Plan Cost'))}`], n(tot[0], 'Scenario Cost') <= n(tot[0], 'Plan Cost'));
    card('g', 'Funding gap', gap, fmt.gbpC, [`${fmt.sgbpC(gap - gapBase)} on the baseline`, `Baseline ${fmt.gbpC(gapBase)}`], gap <= gapBase);
    const perDogBase = baseQ ? (n(tot[0], 'Plan Puppy Cost') + n(tot[0], 'Plan Training Cost')) / baseQ : Number.NaN;
    const perDog = scQ ? (n(tot[0], 'Scenario Puppy Cost') + n(tot[0], 'Scenario Training Cost')) / scQ : Number.NaN;
    card('k', 'Cost per qualified dog', perDog, fmt.gbpC, [`${fmt.sgbpC(perDog - perDogBase)} on the baseline`, `Baseline ${fmt.gbpC(perDogBase)}. Breeding, raising and training`], perDog <= perDogBase);
    stagger(kpis);
    bindingNote.textContent =
      trainerLimited === 0 ? 'Every region is limited by the dogs available: more trainers would not qualify more dogs.'
      : trainerLimited === regionRows.length ? 'Every region is limited by trainer capacity: breeding more puppies would only lengthen the queue.'
      : `${trainerLimited} of ${regionRows.length} regions are limited by trainer capacity; the rest by the dogs available.`;

    if (chartsBuilt) {
      ctx.charts.reparam(params());
    } else {
      chartsBuilt = true;
      grid.replaceChildren(
        chartCard(ctx, 'Qualified dogs a year, by region', 'Baseline against scenario', { type: 'bar', view: 'Plan', dims: ['Region'], measures: [{ name: 'Plan Qualified Dogs', label: 'Baseline', colour: '#7cd2ff' }, { name: 'Scenario Qualified Dogs', label: 'Scenario', colour: '#002b5b' }], scope, params: params(), multi: true, horizontal: true }, 340, 'span-6'),
        chartCard(ctx, 'Where the bottleneck is', 'Dogs the programme can qualify if dogs are the limit, against if trainers are', { type: 'bar', view: 'Plan', dims: ['Region'], measures: [{ name: 'Scenario Ready Qualified', label: 'Limit: dogs ready', colour: '#f5b800' }, { name: 'Scenario Capacity Qualified', label: 'Limit: trainers', colour: '#3860be' }], scope, params: params(), multi: true, horizontal: true }, 340, 'span-6'),
        chartCard(ctx, 'Funding gap by region', 'Cost to deliver less income, next twelve months', { type: 'bar', view: 'Plan', dims: ['Region'], measures: [{ name: 'Plan Funding Gap', label: 'Baseline', colour: '#7cd2ff' }, { name: 'Scenario Funding Gap', label: 'Scenario', colour: '#f5b800' }], scope, params: params(), multi: true, horizontal: true }, 330, 'span-6'),
        chartCard(ctx, 'People waiting a year on, by region', 'Baseline against scenario', { type: 'bar', view: 'Plan', dims: ['Region'], measures: [{ name: 'Plan Waiting End', label: 'Baseline', colour: '#7cd2ff' }, { name: 'Scenario Waiting End', label: 'Scenario', colour: '#002b5b' }], scope, params: params(), multi: true, horizontal: true }, 330, 'span-6'),
      );
      stagger(grid);
    }
    ctx.setExport('plan', [
      { name: 'Scenario', columns: ['Driver', 'Value'], rows: [['Scenario', nameField.value || PRESETS.find((p) => p.id === preset)?.label || 'Custom'], ['Puppies bred change (%)', drivers[P.bred]], ['Trainer capacity change (%)', drivers[P.capacity]], ['Donor attrition change (pp)', drivers[P.attrition]], ['Fundraising uplift (%)', drivers[P.uplift]], ['Qualified dogs a year', scQ], ['Baseline qualified dogs', baseQ], ['People waiting a year on', scW], ['Baseline people waiting', baseW], ['Income (GBP)', n(tot[0], 'Scenario Income')], ['Cost to deliver (GBP)', n(tot[0], 'Scenario Cost')], ['Funding gap (GBP)', gap]] },
      { name: 'By region', columns: ['Region', 'Baseline qualified', 'Scenario qualified', 'Baseline waiting', 'Scenario waiting', 'Limit: dogs ready', 'Limit: trainers'], rows: regionRows.map((r) => [String(r['Region']), n(r, 'Plan Qualified Dogs'), n(r, 'Scenario Qualified Dogs'), n(r, 'Plan Waiting End'), n(r, 'Scenario Waiting End'), n(r, 'Scenario Ready Qualified'), n(r, 'Scenario Capacity Qualified')]) },
      { name: 'Decisions', columns: ['Type', 'Item', 'Status', 'Last step'], rows: queue.map((d) => [KIND_LABEL[d.kind], d.title, d.status, `${d.history.at(-1)?.at ?? ''}: ${d.history.at(-1)?.what ?? ''}`]) },
    ]);
  };

  const schedule = (ms: number) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void drawResults(), ms);
  };

  // ── Decision queue (mock) ────────────────────────────────────────────────────────────────
  let queue: Decision[] = [];
  try {
    const raw = safeGet(QUEUE_KEY);
    if (raw) queue = JSON.parse(raw) as Decision[];
  } catch {
    queue = [];
  }
  if (!queue.length) queue = await seedQueue(ctx);
  let filter = 'all';
  const approvals = el('section', 'card approvals reveal span-12');
  host.append(approvals);

  const drawQueue = () => {
    safeSet(QUEUE_KEY, JSON.stringify(queue));
    const pending = queue.filter((d) => d.status === 'Pending').length;
    const head = el('header', 'card-head');
    const text = el('div');
    text.append(el('h3', undefined, 'Decisions'), el('p', undefined, `${pending} waiting for a decision. Matches, campaign budgets and plans share one queue with a full history. A mock workflow: decisions stay in this browser.`));
    head.append(text, segmented([{ id: 'all', label: 'All' }, { id: 'match', label: 'Matches' }, { id: 'budget', label: 'Budgets' }, { id: 'plan', label: 'Plans' }], filter, (id) => {
      filter = id;
      drawQueue();
    }, 'seg seg-small'));
    const list = el('ul', 'queue');
    for (const d of queue.filter((x) => filter === 'all' || x.kind === filter)) {
      const li = el('li', 'queue-item');
      const info = el('div', 'queue-info');
      const top = el('div', 'queue-top');
      top.append(el('span', `kind kind-${d.kind}`, KIND_LABEL[d.kind]), el('b', undefined, d.title));
      info.append(top, el('small', undefined, d.detail));
      const hist = el('ol', 'history');
      hist.hidden = true;
      for (const h of d.history) {
        const step = el('li');
        step.append(el('time', undefined, h.at), el('span', undefined, `${h.who}: ${h.what}`));
        hist.append(step);
      }
      const toggle = el('button', 'link', `History (${d.history.length})`);
      toggle.type = 'button';
      toggle.addEventListener('click', () => {
        hist.hidden = !hist.hidden;
      });
      info.append(toggle, hist);
      const side2 = el('div', 'queue-side');
      side2.append(el('span', 'queue-value', d.value), el('span', `status status-${d.status.toLowerCase()}`, d.status));
      li.append(info, side2);
      if (d.status === 'Pending') {
        const actions = el('div', 'queue-actions');
        for (const [label, status] of [['Approve', 'Approved'], ['Decline', 'Declined']] as const) {
          const b = el('button', label === 'Approve' ? 'btn btn-small btn-solid' : 'btn btn-small', label);
          b.type = 'button';
          b.addEventListener('click', () => {
            d.status = status;
            d.history.push({ at: today(), who: 'You', what: status === 'Approved' ? 'Approved' : 'Declined, back to the requester with a note' });
            toast(`${status}: ${d.title.slice(0, 54)}`);
            drawQueue();
          });
          actions.append(b);
        }
        li.append(actions);
      }
      list.append(li);
    }
    approvals.replaceChildren(head, list);
  };
  submit.addEventListener('click', () => {
    const name = nameField.value.trim() || PRESETS.find((p) => p.id === preset)?.label || 'Custom plan';
    queue = [{ id: `p${Date.now()}`, kind: 'plan', title: `Plan: ${name}`, detail: `${describe(drivers)}. Funding gap ${fmt.gbpC(latest.gap)}.`, value: `${fmt.sint(latest.qualified - latest.base)} dogs`, status: 'Pending', history: [{ at: today(), who: 'You', what: 'Submitted for sign-off' }] }, ...queue];
    nameField.value = '';
    filter = 'all';
    toast(`“${name}” sent for sign-off`);
    drawQueue();
  });

  stagger(host);
  paintPresets();
  drawQueue();
  await drawResults();
};
