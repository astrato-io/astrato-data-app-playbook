/**
 * Recruitment Desk & Market Pulse: a UK legal-market dashboard. Shell (header, period picker, shared selection chips, hash router) plus three pages:
 *  - Market pulse: KPIs with native sparklines, movement trend, practice and firm-type mix
 *  - Firms & practices: league table with sparklines, net gainers, PQE mix
 *  - Recruiter desk: fee KPIs, a mocked scenario model and a mocked approach queue (approve / reject / raise ticket)
 */
import { COL, ACCENT, GROUP, NAVY, ORANGE, VIOLET, columnName, createCharts, createData, loadCatalog, selectionKey, type AstratoApp, type Charts, type Data, type Filter, type Row, type SelectionLike } from './lib';
import { toXlsx, type Table } from './xlsx';

type PeriodId = '3m' | '6m' | '12m' | 'all';
const PERIODS: readonly { id: PeriodId; label: string; n: number }[] = [
  { id: '3m', label: '3M', n: 3 },
  { id: '6m', label: '6M', n: 6 },
  { id: '12m', label: '12M', n: 12 },
  { id: 'all', label: '36M', n: 36 },
];

interface Ctx {
  readonly data: Data;
  readonly charts: Charts;
  window(): { months: string[]; previous: string[] };
  periodFilter(previous?: boolean): Filter[];
  queryFilters(previous?: boolean): Filter[];
  setExport(t: Table[]): void;
}
type Refresh = (() => void | Promise<void>) | void;
type Page = (ctx: Ctx, root: HTMLElement) => Promise<Refresh>;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};
const nf = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 });
const gbpC = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', notation: 'compact', maximumFractionDigits: 2 });
const fmt = {
  int: (v: number) => nf.format(v),
  gbp: (v: number) => gbpC.format(v),
  pct: (v: number) => `${(v * 100).toFixed(2)}%`,
  days: (v: number) => `${v.toFixed(0)} days`,
  signed: (v: number) => `${v > 0 ? '+' : ''}${nf.format(v)}`,
};
const monthName = (m: string): string => new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1, 1).toLocaleDateString('en-GB', { month: 'short', year: '2-digit' });
const toast = (text: string): void => {
  const t = el('div', 'toast', text);
  document.body.append(t);
  requestAnimationFrame(() => t.classList.add('in'));
  setTimeout(() => {
    t.classList.remove('in');
    setTimeout(() => t.remove(), 300);
  }, 2400);
};
const card = (title: string, sub?: string): HTMLElement => {
  const n = el('section', 'card');
  const h = el('header', 'card-head');
  h.append(el('h3', undefined, title));
  if (sub) h.append(el('p', undefined, sub));
  n.append(h);
  return n;
};
const host = (h: number): HTMLElement => Object.assign(el('div', 'chart-host'), { style: `height:${h}px` });
const read = <T,>(key: string, fallback: T): T => {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? 'null') as T | null) ?? fallback;
  } catch {
    return fallback;
  }
};
const write = (key: string, v: unknown): void => {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* session only */
  }
};

// ── KPI row ──
interface KpiDef {
  readonly label: string;
  readonly measure: string;
  readonly format: (v: number) => string;
  readonly goodWhenUp: boolean;
  readonly tone: string;
}
const kpiRow = async (ctx: Ctx, defs: readonly KpiDef[]): Promise<{ node: HTMLElement; refresh: () => Promise<void> }> => {
  const row = el('section', 'kpis');
  const names = defs.map((d) => d.measure);
  const cards = defs.map((d, i) => {
    const node = el('article', 'kpi');
    node.style.setProperty('--i', String(i));
    node.style.setProperty('--tone', d.tone);
    const value = el('p', 'kpi-value', '…');
    const foot = el('div', 'kpi-foot');
    const spark = el('div', 'kpi-spark');
    node.append(el('p', 'kpi-label', d.label), value, foot, spark);
    ctx.charts.mount(spark, { type: 'line', dims: ['Month Label'], measures: [{ name: d.measure }], filters: ctx.periodFilter(), area: true, bare: true, colour: d.tone });
    row.append(node);
    return { value, foot };
  });
  const refresh = async () => {
    const hasPrev = ctx.window().previous.length > 0;
    const [now, before] = await Promise.all([ctx.data.run([], names, ctx.queryFilters()), hasPrev ? ctx.data.run([], names, ctx.queryFilters(true)) : Promise.resolve([] as Row[])]);
    defs.forEach((d, i) => {
      const v = Number(now[0]?.[d.measure] ?? 0);
      const p = before[0] ? Number(before[0][d.measure] ?? 0) : 0;
      const c = cards[i]!;
      c.value.textContent = d.format(v);
      c.foot.replaceChildren();
      if (p) {
        const change = (v / p - 1) * 100;
        const up = change >= 0;
        c.foot.append(el('span', `delta ${d.goodWhenUp === up ? 'is-good' : 'is-bad'}`, `${up ? '▲' : '▼'} ${Math.abs(change).toFixed(1)}%`), el('span', undefined, `vs prior ${ctx.window().previous.length}m`));
      } else c.foot.append(el('span', undefined, 'no earlier period'));
    });
  };
  await refresh();
  return { node: row, refresh };
};

// ── Pages ──
const pulse: Page = async (ctx, root) => {
  const k = await kpiRow(ctx, [
    { label: 'Lawyers tracked', measure: 'Lawyers Tracked', format: fmt.int, goodWhenUp: true, tone: NAVY },
    { label: 'Joiners', measure: 'Joiners', format: fmt.int, goodWhenUp: true, tone: VIOLET },
    { label: 'Leavers', measure: 'Leavers', format: fmt.int, goodWhenUp: false, tone: ORANGE },
    { label: 'Net moves', measure: 'Net Moves', format: fmt.signed, goodWhenUp: true, tone: ACCENT },
    { label: 'Open roles', measure: 'Open Roles', format: fmt.int, goodWhenUp: true, tone: NAVY },
    { label: 'Churn index', measure: 'Churn Index', format: fmt.pct, goodWhenUp: false, tone: ORANGE },
  ]);
  const trend = card('Joiners and leavers by month', 'Every tracked move in the period');
  const th = host(300);
  trend.append(th);
  const mix = card('Moves by firm type', 'Joiners, click a slice to filter');
  const mh = host(300);
  mix.append(mh);
  const prac = card('Net moves by practice area', 'Where lawyers are arriving and leaving');
  const ph = host(320);
  prac.append(ph);
  const pqe = card('Joiners by PQE band', 'Seniority of the lateral market');
  const qh = host(320);
  pqe.append(qh);
  const f = ctx.periodFilter();
  ctx.charts.mount(th, { type: 'line', dims: ['Month Label'], measures: [{ name: 'Joiners' }, { name: 'Leavers' }], filters: f });
  ctx.charts.mount(mh, { type: 'pie', dims: ['Firm Type'], measures: [{ name: 'Joiners' }], filters: f, donut: true });
  ctx.charts.mount(ph, { type: 'bar', dims: ['Practice Area'], measures: [{ name: 'Net Moves' }], filters: f, horizontal: true, colour: ACCENT });
  ctx.charts.mount(qh, { type: 'bar', dims: ['Pqe Band'], measures: [{ name: 'Joiners' }], filters: f, sort: 'dimension', colour: VIOLET });
  const a = el('div', 'grid two');
  a.append(trend, mix);
  const b = el('div', 'grid even');
  b.append(prac, pqe);
  root.append(k.node, a, b);
  const exportRows = async () => {
    const rows = await ctx.data.run(['Practice Area'], ['Joiners', 'Leavers', 'Net Moves', 'Monthly Attrition %'], ctx.queryFilters());
    ctx.setExport([{ name: 'By practice area', columns: ['Practice area', 'Joiners', 'Leavers', 'Net moves', 'Monthly attrition'], rows: rows.map((r) => [r['Practice Area'], r['Joiners'], r['Leavers'], r['Net Moves'], r['Monthly Attrition %']]) }]);
  };
  await exportRows();
  return async () => {
    await Promise.all([k.refresh(), exportRows()]);
  };
};

const firms: Page = async (ctx, root) => {
  const f = ctx.periodFilter();
  const league = card('Firm league table', 'Movement, attrition and a native trend of net moves for every firm; click a row to filter');
  const lh = host(520);
  league.append(lh);
  ctx.charts.mount(lh, {
    type: 'table',
    dims: ['Firm', 'Firm Type'],
    measures: [{ name: 'Lawyers Tracked', label: 'Lawyers' }, { name: 'Joiners' }, { name: 'Leavers' }, { name: 'Net Moves', label: 'Net' }, { name: 'Monthly Attrition %', label: 'Attrition / mo' }],
    spark: { measure: 'Net Moves', axis: 'Month Label', label: 'Net trend' },
    filters: f,
    rows: 60,
  });
  const gain = card('Top 12 net gainers', 'Firms winning lateral talent');
  const gh = host(380);
  gain.append(gh);
  ctx.charts.mount(gh, { type: 'bar', dims: ['Firm'], measures: [{ name: 'Net Moves' }], filters: f, horizontal: true, topN: 12, colour: VIOLET });
  const hq = card('Open roles by HQ region', 'Demand outside London');
  const hh = host(380);
  hq.append(hh);
  ctx.charts.mount(hh, { type: 'bar', dims: ['Hq Region'], measures: [{ name: 'Open Roles' }], filters: f, colour: NAVY });
  const g = el('div', 'grid even');
  g.append(gain, hq);
  root.append(league, g);
  const exportRows = async () => {
    const rows = await ctx.data.run(['Firm', 'Firm Type'], ['Lawyers Tracked', 'Joiners', 'Leavers', 'Net Moves', 'Open Roles'], ctx.queryFilters());
    ctx.setExport([{ name: 'Firms', columns: ['Firm', 'Type', 'Lawyers', 'Joiners', 'Leavers', 'Net moves', 'Open roles'], rows: rows.map((r) => [r['Firm'], r['Firm Type'], r['Lawyers Tracked'], r['Joiners'], r['Leavers'], r['Net Moves'], r['Open Roles']]) }]);
  };
  await exportRows();
  return exportRows;
};

interface QueueItem {
  readonly firm: string;
  readonly detail: string;
  status: 'pending' | 'approved' | 'rejected';
  ticket?: string;
}
const desk: Page = async (ctx, root) => {
  const k = await kpiRow(ctx, [
    { label: 'Placements', measure: 'Placements', format: fmt.int, goodWhenUp: true, tone: VIOLET },
    { label: 'Fees', measure: 'Fees', format: fmt.gbp, goodWhenUp: true, tone: ACCENT },
    { label: 'Average fee', measure: 'Average Fee', format: (v) => fmt.gbp(v), goodWhenUp: true, tone: NAVY },
    { label: 'Days to fill', measure: 'Days To Fill', format: fmt.days, goodWhenUp: false, tone: ORANGE },
  ]);
  const fees = card('Fees by practice area', 'Where the recruiter fee pool sits');
  const fh = host(300);
  fees.append(fh);
  ctx.charts.mount(fh, { type: 'bar', dims: ['Practice Area'], measures: [{ name: 'Fees' }], filters: ctx.periodFilter(), horizontal: true, colour: ACCENT });
  const ttf = card('Days to fill by firm type', 'How long roles take to place');
  const th = host(300);
  ttf.append(th);
  ctx.charts.mount(th, { type: 'bar', dims: ['Firm Type'], measures: [{ name: 'Days To Fill' }], filters: ctx.periodFilter(), colour: ORANGE });

  // Scenario model (mocked): applies uplifts to the live baseline.
  const sc = card('Scenario model', 'Test levers against the live baseline for the period and selection');
  const sliders = el('div', 'sliders');
  const levers = [
    { id: 'demand', label: 'Lateral demand', min: -20, max: 30, val: 8, unit: '%' },
    { id: 'fee', label: 'Fee rate change', min: -10, max: 15, val: 3, unit: '%' },
    { id: 'speed', label: 'Faster time to fill', min: 0, max: 30, val: 10, unit: '%' },
  ];
  const vals: Record<string, number> = Object.fromEntries(levers.map((l) => [l.id, l.val]));
  const results = el('div', 'results');
  let base = { placements: 0, fees: 0, days: 0 };
  const paintScenario = () => {
    const demand = 1 + vals['demand']! / 100;
    const fee = 1 + vals['fee']! / 100;
    const speed = 1 - vals['speed']! / 100;
    const placements = base.placements * demand * (1 + (1 - speed) * 0.5);
    const total = placements * (base.placements ? base.fees / base.placements : 0) * fee;
    const days = base.days * speed;
    const cell = (label: string, value: string, delta: number) => {
      const r = el('div', 'result');
      r.append(el('small', undefined, label), el('b', undefined, value), el('div', 'up', `${delta >= 0 ? '+' : ''}${delta.toFixed(1)}% vs baseline`));
      return r;
    };
    results.replaceChildren(
      cell('Placements', fmt.int(placements), base.placements ? (placements / base.placements - 1) * 100 : 0),
      cell('Fees', fmt.gbp(total), base.fees ? (total / base.fees - 1) * 100 : 0),
      cell('Days to fill', fmt.days(days), base.days ? (days / base.days - 1) * 100 : 0),
    );
  };
  for (const l of levers) {
    const w = el('div', 'slider');
    const lab = el('label');
    const out = el('span', undefined, `${l.val}${l.unit}`);
    lab.append(el('span', undefined, l.label), out);
    const input = Object.assign(el('input'), { type: 'range', min: String(l.min), max: String(l.max), value: String(l.val) });
    input.addEventListener('input', () => {
      vals[l.id] = Number(input.value);
      out.textContent = `${input.value}${l.unit}`;
      paintScenario();
    });
    w.append(lab, input);
    sliders.append(w);
  }
  sc.append(sliders, results);
  const loadBase = async () => {
    const r = (await ctx.data.run([], ['Placements', 'Fees', 'Days To Fill'], ctx.queryFilters()))[0];
    base = { placements: Number(r?.['Placements'] ?? 0), fees: Number(r?.['Fees'] ?? 0), days: Number(r?.['Days To Fill'] ?? 0) };
    paintScenario();
  };
  await loadBase();

  // Approach queue (mocked workflow): firms losing the most lawyers; sign off, reject or raise a ticket.
  const qc = card('Approach queue', 'Firms with the most leavers: approve outreach, reject, or raise a ticket');
  const list = el('div', 'queue');
  const hist = el('div', 'history');
  qc.append(list, hist);
  let items: QueueItem[] = [];
  const log = read<string[]>('rdmp-history', []);
  const paintHist = () => hist.replaceChildren(...log.slice(0, 8).map((l) => el('div', undefined, l)));
  const note = (text: string) => {
    log.unshift(`${new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}  ${text}`);
    write('rdmp-history', log.slice(0, 30));
    paintHist();
  };
  const paintQueue = () => {
    list.replaceChildren();
    for (const it of items) {
      const row = el('div', 'item');
      const left = el('div');
      left.append(el('b', undefined, it.firm), el('small', undefined, it.detail));
      const acts = el('div', 'acts');
      if (it.status === 'pending') {
        const ok = el('button', 'btn btn--sm', 'Approve');
        const no = el('button', 'btn btn--sm btn--ghost', 'Reject');
        ok.type = no.type = 'button';
        ok.addEventListener('click', () => {
          it.status = 'approved';
          write('rdmp-status', Object.fromEntries(items.map((x) => [x.firm, [x.status, x.ticket]])));
          note(`Approved outreach to ${it.firm}`);
          toast(`Outreach to ${it.firm} approved`);
          paintQueue();
        });
        no.addEventListener('click', () => {
          it.status = 'rejected';
          write('rdmp-status', Object.fromEntries(items.map((x) => [x.firm, [x.status, x.ticket]])));
          note(`Rejected ${it.firm}`);
          paintQueue();
        });
        acts.append(ok, no);
      } else acts.append(el('span', `badge ${it.status}`, it.status));
      if (it.status === 'approved' && !it.ticket) {
        const t = el('button', 'btn btn--sm btn--ghost', 'Raise ticket');
        t.type = 'button';
        t.addEventListener('click', () => {
          it.ticket = `ATL-${1000 + Math.floor(Math.random() * 9000)}`;
          write('rdmp-status', Object.fromEntries(items.map((x) => [x.firm, [x.status, x.ticket]])));
          note(`Raised ${it.ticket} for ${it.firm}`);
          toast(`Ticket ${it.ticket} raised (mock)`);
          paintQueue();
        });
        acts.append(t);
      }
      if (it.ticket) acts.append(el('span', 'badge ticket', it.ticket));
      row.append(left, acts);
      list.append(row);
    }
  };
  const loadQueue = async () => {
    const rows = await ctx.data.run(['Firm'], ['Leavers', 'Net Moves', 'Open Roles'], ctx.queryFilters());
    const saved = read<Record<string, [QueueItem['status'], string | undefined]>>('rdmp-status', {});
    items = rows
      .sort((a, b) => Number(b['Leavers']) - Number(a['Leavers']))
      .slice(0, 6)
      .map((r) => ({ firm: String(r['Firm']), detail: `${fmt.int(Number(r['Leavers']))} leavers, net ${fmt.signed(Number(r['Net Moves']))}, ${fmt.int(Number(r['Open Roles']))} open roles`, status: saved[String(r['Firm'])]?.[0] ?? 'pending', ticket: saved[String(r['Firm'])]?.[1] }));
    paintQueue();
  };
  await loadQueue();
  paintHist();

  const a = el('div', 'grid even');
  a.append(fees, ttf);
  const b = el('div', 'grid even');
  b.append(sc, qc);
  root.append(k.node, a, b);
  const exportRows = async () => {
    const rows = await ctx.data.run(['Practice Area'], ['Placements', 'Fees', 'Average Fee', 'Days To Fill'], ctx.queryFilters());
    ctx.setExport([
      { name: 'Fees by practice', columns: ['Practice area', 'Placements', 'Fees (GBP)', 'Average fee', 'Days to fill'], rows: rows.map((r) => [r['Practice Area'], r['Placements'], r['Fees'], r['Average Fee'], r['Days To Fill']]) },
      { name: 'Approach queue', columns: ['Firm', 'Detail', 'Status', 'Ticket'], rows: items.map((i) => [i.firm, i.detail, i.status, i.ticket ?? '']) },
    ]);
  };
  await exportRows();
  return async () => {
    await Promise.all([k.refresh(), loadBase(), loadQueue()]);
    await exportRows();
  };
};

const ROUTES = [
  { id: 'pulse', label: 'Market pulse', title: 'The UK legal market, in motion', blurb: 'Lawyer moves across firms, practices and seniority for the period and selection above', render: pulse },
  { id: 'firms', label: 'Firms & practices', title: 'Who is winning and losing talent', blurb: 'Firm-by-firm movement, attrition and where the open roles are', render: firms },
  { id: 'desk', label: 'Recruiter desk', title: 'Fees, scenarios and the approach queue', blurb: 'Model the fee outlook, then sign off outreach to firms losing lawyers', render: desk },
] as const;

const PROMPT = [
  'Build me a dashboard for a UK legal recruitment desk, on governed data: 51 firms, 10 practice areas, 5 PQE bands, 36 months of lawyer moves.',
  'Market pulse page with KPIs for lawyers tracked, joiners, leavers, net moves, open roles and churn, each with a sparkline and change on the prior period.',
  'A firms page with a league table carrying trend sparklines, top net gainers and open roles by region.',
  'A recruiter desk with fee KPIs, a scenario model (lateral demand, fee rate, time to fill) and an approach queue I can approve, reject and raise tickets from.',
  'Click-to-filter across every chart, a period picker, Excel export, navy and aqua, with a quiet contour shader behind the cards.',
].join('\n');

export const runApp = async (app: AstratoApp, report: (s: string) => void): Promise<void> => {
  report('Reading the semantic layer…');
  const catalog = await loadCatalog(app);
  const data = createData(app, catalog);
  const charts = createCharts(app, catalog);
  report('Loading months…');
  const months = await data.months();
  let period: PeriodId = '12m';
  let exporter: Table[] = [];
  let refresh: Refresh;
  let applied: SelectionLike[] = [];
  const selections = app.client.hostServices.selections;
  selections.setSelectionMode?.('auto', GROUP);

  const root = document.getElementById('root')!;
  root.className = 'shell';

  const bar = el('header', 'bar');
  const inner = el('div', 'bar-inner');
  const brand = el('div', 'brand');
  brand.innerHTML = '<span class="wordmark">Recruitment Desk <b>&amp;</b> Market Pulse</span>';
  const nav = el('nav', 'tabs');
  const links = new Map<string, HTMLAnchorElement>();
  for (const r of ROUTES) {
    const a = Object.assign(el('a', undefined, r.label), { href: `#/${r.id}` });
    links.set(r.id, a);
    nav.append(a);
  }
  const tools = el('div', 'tools');
  const tip = el('div', 'tip');
  const tipBtn = el('button', 'icon-btn');
  tipBtn.type = 'button';
  tipBtn.setAttribute('aria-label', 'Show the sample prompt for this dashboard');
  tipBtn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M12 2l1.9 5.6L19.5 9.5l-5.6 1.9L12 17l-1.9-5.6L4.5 9.5l5.6-1.9z" fill="currentColor"/></svg>';
  const tipBody = el('div', 'tip-body');
  tipBody.append(el('b', undefined, 'Sample prompt'), el('small', undefined, 'What you could ask Claude or Nash for a dashboard like this'), el('pre', undefined, PROMPT));
  const copy = el('button', 'btn btn--ghost btn--sm', 'Copy prompt');
  copy.type = 'button';
  copy.addEventListener('click', () => void navigator.clipboard?.writeText(PROMPT).then(() => toast('Prompt copied'), () => toast('Select the text to copy it')));
  tipBody.append(copy);
  tip.append(tipBtn, tipBody);
  const exportButton = el('button', 'btn', 'Export to Excel');
  exportButton.type = 'button';
  exportButton.addEventListener('click', () => {
    if (!exporter.length) return;
    const url = URL.createObjectURL(toXlsx(exporter));
    const a = Object.assign(document.createElement('a'), { href: url, download: `recruitment-desk-${new Date().toISOString().slice(0, 10)}.xlsx` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast(`Exported ${exporter.length} sheet${exporter.length > 1 ? 's' : ''} to Excel`);
  });
  tools.append(tip, exportButton);
  inner.append(brand, nav, tools);
  bar.append(inner);

  const strip = el('div', 'strip');
  const stripInner = el('div', 'strip-inner');
  strip.append(stripInner);
  const main = el('main', 'main');
  const head = el('div', 'page-head');
  const h1 = el('h1');
  const blurb = el('p');
  head.append(h1, blurb);
  const body = el('div', 'page');
  main.append(head, body, el('p', 'disclaimer', 'Illustrative synthetic data for demonstration only. The figures are invented; no affiliation with the firms named is implied.'));
  root.replaceChildren(bar, strip, main);

  const windowFor = () => {
    const n = PERIODS.find((p) => p.id === period)!.n;
    const cur = months.slice(-n);
    const at = months.length - cur.length;
    return { months: cur, previous: at >= cur.length ? months.slice(at - cur.length, at) : [] };
  };
  const selectionFilters = (): Filter[] =>
    applied.flatMap((s) => {
      const field = selectionKey(s);
      const values = (s.values ?? []).filter((v) => typeof v === 'string' || typeof v === 'number').map(String);
      return field && values.length ? [{ field, values }] : [];
    });
  const ctx: Ctx = {
    data,
    charts,
    window: windowFor,
    periodFilter: (previous) => [{ field: COL.month, values: previous ? windowFor().previous : windowFor().months }],
    queryFilters(previous) {
      return [...this.periodFilter(previous), ...selectionFilters().filter((f) => f.field !== COL.month)];
    },
    setExport(t) {
      exporter = t;
      exportButton.disabled = !t.length;
    },
  };

  const paintStrip = () => {
    stripInner.replaceChildren();
    const w = windowFor().months;
    const left = el('div', 'strip-group');
    const seg = el('div', 'seg');
    for (const p of PERIODS) {
      const b = el('button', p.id === period ? 'is-on' : '', p.label);
      b.type = 'button';
      b.addEventListener('click', () => {
        period = p.id;
        paintStrip();
        void show();
      });
      seg.append(b);
    }
    left.append(el('span', 'strip-label', 'Period'), seg, el('span', 'strip-range', `${monthName(w[0]!)} to ${monthName(w[w.length - 1]!)}`));
    const chips = el('div', 'strip-group');
    const sel = applied.flatMap((s) => {
      const key = selectionKey(s);
      const vals = (s.values ?? []).map(String);
      return key && vals.length ? [`${columnName(key)}: ${vals.length > 2 ? `${vals.slice(0, 2).join(', ')} +${vals.length - 2}` : vals.join(', ')}`] : [];
    });
    for (const label of sel) chips.append(el('span', 'filter-chip', label));
    if (sel.length) {
      const clear = el('button', 'btn btn--ghost btn--sm', 'Clear selection');
      clear.type = 'button';
      clear.addEventListener('click', () => selections.clearAllSelections(GROUP));
      chips.append(clear);
    } else chips.append(el('span', 'strip-hint', 'Click any bar, slice or row to filter every chart on the page'));
    stripInner.append(left, chips);
  };
  paintStrip();

  let signature = '';
  selections.onActiveSelectionChange(GROUP).subscribe((state) => {
    applied = (state.applied ?? []) as SelectionLike[];
    const sig = JSON.stringify(applied.map((s) => [selectionKey(s), s.values]));
    if (sig === signature) return;
    signature = sig;
    paintStrip();
    if (refresh) void Promise.resolve(refresh()).catch((e: unknown) => console.error(e));
  });

  let token = 0;
  async function show() {
    const id = location.hash.replace(/^#\//, '') || 'pulse';
    const route = ROUTES.find((r) => r.id === id) ?? ROUTES[0];
    const mine = ++token;
    for (const [rid, a] of links) a.classList.toggle('is-on', rid === route.id);
    h1.textContent = route.title;
    blurb.textContent = route.blurb;
    document.title = `${route.title} · Recruitment Desk & Market Pulse`;
    refresh = undefined;
    ctx.setExport([]);
    charts.clear();
    body.replaceChildren(el('div', 'loading'));
    const page = el('div', 'page-inner');
    try {
      const r = await route.render(ctx, page);
      if (mine !== token) return;
      refresh = r;
      body.replaceChildren(page);
      charts.flush();
    } catch (error) {
      console.error(error);
      if (mine !== token) return;
      body.replaceChildren(Object.assign(el('div', 'error-card'), { textContent: `Could not load this page: ${String((error as Error).message ?? error)}` }));
    }
  }
  window.addEventListener('hashchange', () => void show());
  document.getElementById('splash')!.hidden = true;
  await show();
};
