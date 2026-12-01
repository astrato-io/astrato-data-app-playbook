/** The shell: nav, hero, filter bar, a hash router, and the Excel export every page feeds. */

import { createCharts } from './charts';
import type { ChartFilter, Ctx, FilterName, Series, State } from './ctx';
import { createData } from './data';
import { loadCatalog } from './fields';
import { renderActions } from './pages/actions';
import { renderGrowth } from './pages/growth';
import { renderOverview } from './pages/overview';
import { renderPayments } from './pages/payments';
import { renderRetention } from './pages/retention';
import type { AstratoApp } from './runtime';
import { download, dropdown, el, html, monthName, monthPicker, safeGet, safeSet, toast } from './ui';
import { toXlsx, type Table } from './xlsx';

interface Route {
  readonly id: string;
  readonly label: string;
  readonly title: string;
  readonly blurb: string;
  readonly render: (ctx: Ctx, host: HTMLElement, app: AstratoApp) => Promise<void>;
}

const ROUTES: readonly Route[] = [
  { id: 'overview', label: 'Overview', title: 'Subscription revenue', blurb: 'Recurring revenue, customers and retention for the month, read live from the governed layer.', render: renderOverview },
  { id: 'growth', label: 'Growth', title: 'Growth & acquisition', blurb: 'Where new revenue comes from, how trials convert and how accounts expand.', render: renderGrowth },
  { id: 'retention', label: 'Retention', title: 'Retention & churn', blurb: 'Who stays, who leaves and why, by plan, segment and channel.', render: renderRetention },
  { id: 'payments', label: 'Payments', title: 'Payments & collections', blurb: 'Invoices, failed charges, recoveries, refunds, disputes and processing fees.', render: renderPayments },
  { id: 'actions', label: 'Revenue ops scenario', title: 'Revenue ops scenario', blurb: 'Work the failed-payment queue and model a price change before it goes for approval.', render: renderActions },
];

/** The measures every page reads per month; one query feeds the KPI cards, deltas and the Excel export. */
export const SERIES_MEASURES = [
  'MRR', 'ARR', 'New MRR', 'Expansion MRR', 'Contraction MRR', 'Churned MRR', 'Net New MRR', 'Opening MRR',
  'Net Revenue Retention', 'Gross MRR Churn Rate', 'Active Customers', 'New Customers', 'Churned Customers', 'ARPA',
  'Logo Churn Rate', 'Trials Started', 'Trials Converted', 'Trial Conversion Rate', 'Invoiced', 'Collected',
  'Collection Rate', 'Failed Payments', 'Recovered Payments', 'Payment Failure Rate', 'Recovery Rate', 'Refunds',
  'Disputes', 'Processing Fees', 'Net Revenue Collected',
] as const;

const FILTERS: readonly { name: FilterName; field: string; label: string }[] = [
  { name: 'segment', field: 'Segment', label: 'Segment' },
  { name: 'plan', field: 'Plan', label: 'Plan' },
  { name: 'region', field: 'Region', label: 'Region' },
  { name: 'channel', field: 'Channel', label: 'Channel' },
];

const STATE_KEY = 'nw-billing-state';

export const runApp = async (app: AstratoApp, report: (s: string) => void): Promise<void> => {
  report('Reading the semantic layer…');
  const catalog = await loadCatalog(app);
  const data = createData(app, catalog);
  const charts = createCharts(app, catalog);

  report('Loading the subscription base…');
  const monthRows = await data.run(['Month Label'], ['MRR']);
  const months = monthRows.map((r) => String(r['Month Label'])).sort();
  const options: Record<FilterName, string[]> = { segment: [], plan: [], region: [], channel: [] };
  await Promise.all(FILTERS.map(async (f) => (options[f.name] = await data.values(f.field))));
  options.plan = ['Starter', 'Growth', 'Scale', 'Enterprise'].filter((p) => options.plan.includes(p));
  options.segment = ['SMB', 'Mid-market', 'Enterprise'].filter((p) => options.segment.includes(p));

  const fieldKey: Record<FilterName, string> = {
    segment: catalog.dimension('Segment').key,
    plan: catalog.dimension('Plan').key,
    region: catalog.dimension('Region').key,
    channel: catalog.dimension('Channel').key,
  };
  const monthKey = catalog.dimension('Month Label').key;

  const state: State = { month: months.at(-1)!, segment: '', plan: '', region: '', channel: '' };
  try {
    const saved = JSON.parse(safeGet(STATE_KEY) ?? '{}') as Partial<State>;
    if (saved.month && months.includes(saved.month)) state.month = saved.month;
    for (const f of FILTERS) if (saved[f.name] && options[f.name].includes(saved[f.name]!)) state[f.name] = saved[f.name]!;
  } catch {
    // A bad saved state just falls back to the defaults.
  }

  let exporter: { name: string; table: Table } | undefined;
  let refreshers: (() => void | Promise<void>)[] = [];
  let seriesCache: { key: string; value: Promise<Series> } | undefined;

  const ctx: Ctx = {
    data,
    charts,
    state,
    months,
    f(opts = {}) {
      const out: ChartFilter[] = [];
      for (const f of FILTERS) {
        if (opts.skip?.includes(f.name)) continue;
        if (state[f.name]) out.push({ field: fieldKey[f.name], values: [state[f.name]] });
      }
      if (opts.month) out.push({ field: monthKey, values: [state.month] });
      // Rates in the first months of a young subscription base swing wildly; `settled` starts after them.
      else if (opts.settled) out.push({ field: monthKey, values: months.slice(5) });
      return out;
    },
    key: (name) => catalog.dimension(name).key,
    series() {
      const filters = ctx.f();
      const key = JSON.stringify(filters);
      if (seriesCache?.key !== key) {
        const value = data.run(['Month Label'], SERIES_MEASURES, filters).then((rows) => {
          const map = new Map<string, Record<string, number>>();
          for (const r of rows) {
            const entry: Record<string, number> = {};
            for (const m of SERIES_MEASURES) entry[m] = Number(r[m] ?? 0);
            map.set(String(r['Month Label']), entry);
          }
          return map as Series;
        });
        seriesCache = { key, value };
      }
      return seriesCache.value;
    },
    previousMonth() {
      return months[months.indexOf(state.month) - 1];
    },
    setExport(name, table) {
      exporter = { name, table };
    },
    onRefresh(fn) {
      refreshers.push(fn);
    },
  };

  // ── Shell ────────────────────────────────────────────────────────────────────────────────
  const root = document.getElementById('root')!;
  root.className = 'shell';
  const nav = el('header', 'nav');
  const mark = html('<a class="wordmark" href="#/overview" aria-label="Northwind Billing"><span class="wordmark-glyph" aria-hidden="true"></span><span>Northwind</span><small>Billing</small></a>');
  const tabs = el('nav', 'tabs');
  const links = new Map<string, HTMLAnchorElement>();
  for (const route of ROUTES) {
    const a = el('a', undefined, route.label);
    a.href = `#/${route.id}`;
    links.set(route.id, a);
    tabs.append(a);
  }
  const exportButton = el('button', 'btn ghost', 'Export to Excel');
  exportButton.type = 'button';
  nav.append(mark, tabs, exportButton);

  const hero = el('section', 'hero');
  const heroTitle = el('h1');
  const heroBlurb = el('p');
  const heroMeta = el('p', 'hero-meta');
  hero.append(el('p', 'eyebrow', 'Subscription analytics'), heroTitle, heroBlurb, heroMeta);

  const bar = el('section', 'filters');
  const page = el('main', 'page');
  const footer = el('footer', 'foot', 'Illustrative data for a fictional company, generated for this demo and stored in MotherDuck.');
  root.append(nav, hero, bar, page, footer);

  let renderToken = 0;
  let route = ROUTES[0]!;

  const persist = () => safeSet(STATE_KEY, JSON.stringify(state));

  const renderBar = () => {
    bar.replaceChildren();
    bar.append(
      monthPicker({ months, value: state.month, onChange: (v) => { state.month = v; changed(); } }),
      ...FILTERS.map((f) => dropdown({ label: f.label, options: options[f.name].map((v) => ({ value: v, label: v })), value: state[f.name], allLabel: 'All', onChange: (v) => { state[f.name] = v; changed(); } })),
    );
    const reset = el('button', 'btn text', 'Reset filters');
    reset.type = 'button';
    reset.addEventListener('click', () => {
      for (const f of FILTERS) state[f.name] = '';
      state.month = months.at(-1)!;
      changed();
      renderBar();
    });
    bar.append(reset);
  };

  const renderPage = async () => {
    const token = ++renderToken;
    charts.clear();
    exporter = undefined;
    refreshers = [];
    page.classList.add('loading');
    const host = el('div', 'page-inner');
    try {
      await route.render(ctx, host, app);
    } catch (error) {
      console.error(error);
      host.replaceChildren(el('p', 'chart-error', 'This page could not load.'));
    }
    if (token !== renderToken) return;
    page.replaceChildren(host);
    page.classList.remove('loading');
    charts.flush();
    paintMeta();
  };

  const paintMeta = () => {
    heroMeta.textContent = `Showing ${monthName(state.month)} · ${[...FILTERS.map((f) => state[f.name]).filter(Boolean)].join(' · ') || 'all customers'}`;
  };

  /** A filter changed: keep the page and its charts, and push the new filters into them. */
  const refreshPage = async () => {
    paintMeta();
    await Promise.all(refreshers.map((fn) => fn()));
    await charts.update();
  };

  let timer = 0;
  const changed = () => {
    persist();
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void refreshPage(), 160);
  };

  const route_ = () => {
    const id = location.hash.replace(/^#\//, '') || 'overview';
    route = ROUTES.find((r) => r.id === id) ?? ROUTES[0]!;
    for (const [rid, a] of links) a.classList.toggle('on', rid === route.id);
    heroTitle.textContent = route.title;
    heroBlurb.textContent = route.blurb;
    document.title = `${route.title} · Northwind Billing`;
    window.scrollTo({ top: 0 });
    void renderPage();
  };
  window.addEventListener('hashchange', route_);
  window.addEventListener('scroll', () => nav.classList.toggle('stuck', window.scrollY > 24), { passive: true });

  exportButton.addEventListener('click', async () => {
    const series = await ctx.series();
    const table: Table = {
      columns: ['Month', ...SERIES_MEASURES],
      rows: [...series.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([m, v]) => [m, ...SERIES_MEASURES.map((k) => Number((v[k] ?? 0).toFixed(4)))]),
    };
    const chosen = exporter ?? { name: 'monthly-metrics', table };
    download(`northwind-${chosen.name}.xlsx`, toXlsx(chosen.table));
    toast(exporter ? 'Exported the table on this page' : 'Exported monthly metrics');
  });

  renderBar();
  route_();
  document.getElementById('splash')!.classList.add('done');
  window.setTimeout(() => document.getElementById('splash')?.remove(), 700);
};
