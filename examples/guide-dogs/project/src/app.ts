/** The shell: navy header with a journey rail, the filter bar, a hash router and the Export button each page feeds. */

import { createCharts, type Charts } from './charts';
import { createData, periodChoices, shiftMonth, type Data, type Period, type Scope } from './data';
import { loadCatalog, type Catalog } from './fields';
import { startPawTrail } from './fx';
import { dropdown, segmented } from './pickers';
import { renderDogs } from './pages/dogs';
import { renderOverview } from './pages/overview';
import { renderPeople } from './pages/people';
import { renderPlan } from './pages/plan';
import { renderSupporters } from './pages/supporters';
import type { AstratoApp } from './runtime';
import { download, el, html, monthLabel, safeGet, safeSet, toast } from './ui';
import { toXlsx, type Sheet } from './xlsx';

export type FilterKey = 'region' | 'programme' | 'breed' | 'campaign' | 'channel';

export interface Selection {
  region: string;
  programme: string;
  breed: string;
  campaign: string;
  channel: string;
}

export interface ScopeOptions {
  /** `period` (default), every month, the last month of the period, and the same four shifted back a year. */
  months?: 'period' | 'all' | 'end' | 'ly' | 'endLy' | 'allLy';
  extra?: Record<string, string>;
}

export interface Ctx {
  readonly data: Data;
  readonly charts: Charts;
  readonly catalog: Catalog;
  readonly period: Period;
  readonly months: readonly string[];
  readonly sel: Selection;
  readonly filters: readonly FilterKey[];
  scope(options?: ScopeOptions): Scope;
  setExport(name: string, sheets: readonly Sheet[]): void;
}

interface Route {
  readonly id: string;
  readonly label: string;
  readonly title: string;
  readonly blurb: string;
  readonly filters: readonly FilterKey[];
  readonly render: (ctx: Ctx, host: HTMLElement) => Promise<void>;
}

const ROUTES: readonly Route[] = [
  { id: 'overview', label: 'The journey', title: 'The whole journey, in one place', blurb: 'From a supporter’s gift to a working guide dog partnership', filters: ['region'], render: renderOverview },
  { id: 'supporters', label: 'Supporters and income', title: 'Supporters and income', blurb: 'Who gives, what it costs to raise, and which campaigns earn their budget', filters: ['region', 'campaign', 'channel'], render: renderSupporters },
  { id: 'dogs', label: 'Dog pipeline', title: 'Dog pipeline', blurb: 'Puppies bred, raised, trained and matched, and where the journey slows', filters: ['region', 'programme', 'breed'], render: renderDogs },
  { id: 'people', label: 'Volunteers and services', title: 'Volunteers and services', blurb: 'The people who raise the dogs and the services that follow', filters: ['region'], render: renderPeople },
  { id: 'plan', label: 'Plan and decisions', title: 'Plan and decisions', blurb: 'Model the next twelve months, then decide matches, budgets and plans', filters: ['region', 'programme'], render: renderPlan },
];

export const PROMPT = [
  'Build a Guide Dogs journey app on Snowflake, one governed semantic layer, illustrative data only (not Guide Dogs data).',
  'Data: income by stream and region, campaigns by channel (spend, income, responses), supporters (opening, new, lapsed), the dog pipeline by breed and programme (born, raised, training, qualified, matched, withdrawn, stocks), the matching waiting list, volunteers by role, services, a register of 5,000 dogs and a 12-month plan baseline.',
  'The journey page: KPI cards with sparklines (income, cost per pound raised, donor attrition, qualified dogs, clients waiting, volunteers), a four-stage strip from supporters to partnerships, income by stream and a pipeline funnel.',
  'Supporters and income: attrition by supporter type, campaign return per pound by channel, a campaign table, cost per pound raised by stream.',
  'Dog pipeline: stock by stage by month, success by breed (Labrador, Golden Retriever, Lab x Golden Retriever ...), withdrawal reasons, months to qualify by region, dogs awaiting a match.',
  'Volunteers and services: volunteers by role, puppy raiser retention by region, people supported and waiting by service.',
  'Plan and decisions: sliders for puppies bred, trainer capacity, donor attrition and fundraising uplift that re-price parameterised layer measures, showing qualified dogs a year, the waiting list and the funding gap against baseline; an approve / decline queue for dog-to-client matches, campaign budget releases and scenarios with status history.',
  'Guide Dogs look (navy, gold, friendly), a logo in the header, paw prints drifting gently, Excel export on each page, data labels on the charts.',
].join('\n');

const PERIOD_KEY = 'gd-period';
const SEL_KEY = 'gd-selection';
const ALL = '';
const FILTER_LABEL: Record<FilterKey, string> = { region: 'Region', programme: 'Programme', breed: 'Breed', campaign: 'Campaign', channel: 'Channel' };

export const runApp = async (app: AstratoApp, report: (s: string) => void): Promise<void> => {
  report('Reading the semantic layer…');
  const catalog = await loadCatalog(app);
  const data = createData(app, catalog);
  const charts = createCharts(app, catalog);
  report('Loading the journey…');
  const monthRows = await data.run('Income', ['Month'], ['Total Income']);
  const months = monthRows.map((r) => String(r['Month'])).sort();
  const [regions, programmes, breeds, campaigns, channels] = await Promise.all([
    data.run('Income', ['Region'], ['Total Income']),
    data.run('Pipeline', ['Programme'], ['Puppies Born']),
    data.run('Pipeline', ['Breed'], ['Puppies Born']),
    data.run('Campaigns', ['Campaign'], ['Campaign Income']),
    data.run('Campaigns', ['Channel'], ['Campaign Income']),
  ]);
  const order = (rows: typeof regions, dim: string, measure: string) => rows.sort((a, b) => Number(b[measure]) - Number(a[measure])).map((r) => String(r[dim]));
  const options: Record<FilterKey, string[]> = {
    region: order(regions, 'Region', 'Total Income'),
    programme: order(programmes, 'Programme', 'Puppies Born'),
    breed: order(breeds, 'Breed', 'Puppies Born'),
    campaign: order(campaigns, 'Campaign', 'Campaign Income'),
    channel: order(channels, 'Channel', 'Campaign Income'),
  };
  const choices = periodChoices(months);
  let period = choices.find((c) => c.id === safeGet(PERIOD_KEY)) ?? choices[0]!;
  const sel: Selection = { region: ALL, programme: ALL, breed: ALL, campaign: ALL, channel: ALL };
  try {
    Object.assign(sel, JSON.parse(safeGet(SEL_KEY) ?? '{}'));
  } catch {
    // Start unfiltered.
  }
  let exporter: { name: string; sheets: readonly Sheet[] } | undefined;

  const root = document.getElementById('root')!;
  root.className = 'shell';

  // ── Header ───────────────────────────────────────────────────────────────────────────────
  const header = el('header', 'topbar');
  const fx = el('canvas', 'header-fx');
  fx.setAttribute('aria-hidden', 'true');
  header.append(fx);
  startPawTrail(fx);
  const brand = html('<a class="wordmark" href="#/overview" aria-label="Guide Dogs journey, illustrative"><img src="/brand/logo.svg" alt="" /><span>Illustrative</span></a>');
  const nav = el('nav', 'rail');
  const links = new Map<string, HTMLAnchorElement>();
  ROUTES.forEach((route, i) => {
    const a = el('a');
    a.href = `#/${route.id}`;
    a.append(el('i', undefined, String(i + 1)), el('span', undefined, route.label));
    links.set(route.id, a);
    nav.append(a);
  });
  const exportButton = el('button', 'btn btn-gold', 'Export to Excel');
  exportButton.type = 'button';
  exportButton.addEventListener('click', () => {
    if (!exporter) return;
    download(`guide-dogs-${exporter.name}-${new Date().toISOString().slice(0, 10)}.xlsx`, toXlsx(exporter.sheets));
    toast(`Exported ${exporter.sheets.length} sheet${exporter.sheets.length === 1 ? '' : 's'} to Excel`);
  });
  const tip = el('div', 'tip');
  const tipBtn = el('button', 'icon-btn', '✦');
  tipBtn.type = 'button';
  tipBtn.setAttribute('aria-label', 'Show the sample prompt that could build this app');
  const pop = el('div', 'tip-pop');
  pop.setAttribute('role', 'tooltip');
  pop.append(el('h4', undefined, 'Sample prompt for Claude / Nash'), el('pre', undefined, PROMPT));
  const copy = el('button', 'btn btn-gold', 'Copy prompt');
  copy.type = 'button';
  copy.addEventListener('click', () => {
    void navigator.clipboard?.writeText(PROMPT).then(() => toast('Prompt copied'));
  });
  pop.append(copy);
  tip.append(tipBtn, pop);
  tipBtn.addEventListener('click', () => tip.classList.toggle('open'));
  header.append(brand, nav, tip, exportButton);

  // ── Filter bar ───────────────────────────────────────────────────────────────────────────
  const bar = el('div', 'filters');
  const seg = segmented(choices.map((c) => ({ id: c.id, label: c.label })), period.id, (id) => {
    period = choices.find((c) => c.id === id)!;
    safeSet(PERIOD_KEY, id);
    void show();
  });
  const menus = el('div', 'menus');
  const clear = el('button', 'link', 'Clear filters');
  clear.type = 'button';
  clear.addEventListener('click', () => {
    Object.assign(sel, { region: ALL, programme: ALL, breed: ALL, campaign: ALL, channel: ALL });
    safeSet(SEL_KEY, JSON.stringify(sel));
    void show();
  });
  bar.append(seg, menus, clear);

  // ── Page ─────────────────────────────────────────────────────────────────────────────────
  const title = el('div', 'page-title');
  const h1 = el('h1');
  const blurb = el('p');
  title.append(h1, blurb);
  const body = el('main', 'page');
  const foot = html('<footer class="foot">Illustrative data generated for this demo: not Guide Dogs data, and not affiliated with or endorsed by Guide Dogs. Dogs, clients, campaigns and figures are fictional. The Guide Dogs name belongs to The Guide Dogs for the Blind Association; the logo in this copy is a placeholder.</footer>');
  root.replaceChildren(header, bar, title, body, foot);

  let token = 0;
  async function show() {
    const id = location.hash.replace(/^#\//, '').split('?')[0] || 'overview';
    const route = ROUTES.find((r) => r.id === id) ?? ROUTES[0]!;
    const mine = ++token;
    for (const [rid, a] of links) a.classList.toggle('is-on', rid === route.id);
    seg.querySelectorAll('button').forEach((b) => b.classList.toggle('is-on', b.dataset['id'] === period.id));
    menus.replaceChildren(
      ...route.filters.map((key) => {
        const wrap = el('div', 'menu');
        wrap.append(
          el('span', undefined, FILTER_LABEL[key]),
          dropdown([{ value: ALL, label: 'All' }, ...options[key].map((v) => ({ value: v, label: v }))], sel[key], (v) => {
            sel[key] = v;
            safeSet(SEL_KEY, JSON.stringify(sel));
            void show();
          }),
        );
        return wrap;
      }),
    );
    h1.textContent = route.title;
    const span = period.months.length === 1 ? monthLabel(period.months[0]!) : `${monthLabel(period.months[0]!)} – ${monthLabel(period.months.at(-1)!)}`;
    blurb.textContent = route.id === 'plan' ? route.blurb : `${route.blurb} · ${span}`;
    document.title = `${route.title} · Guide Dogs journey (illustrative)`;
    exporter = undefined;
    exportButton.disabled = true;
    bar.classList.toggle('is-quiet', route.id === 'plan');
    charts.clear();
    document.body.dataset['ready'] = '';
    body.replaceChildren(html('<div class="loading"><i></i><i></i><i></i></div>'));
    const inner = el('div', 'page-inner');
    const end = period.months.at(-1)!;
    const ctx: Ctx = {
      data,
      charts,
      catalog,
      period,
      months,
      sel,
      filters: route.filters,
      scope(opts = {}) {
        const mode = opts.months ?? 'period';
        const base =
          mode === 'all' ? months
          : mode === 'end' ? [end]
          : mode === 'ly' ? period.months.map((m) => shiftMonth(m, -12))
          : mode === 'endLy' ? [shiftMonth(end, -12)]
          : mode === 'allLy' ? months.filter((m) => m >= shiftMonth(months[0]!, 12)).map((m) => shiftMonth(m, -12))
          : period.months;
        const s: Scope = { months: base, ...(opts.extra ? { extra: opts.extra } : {}) };
        for (const key of route.filters) if (sel[key]) (s as Record<string, unknown>)[key] = sel[key];
        return s;
      },
      setExport(name, sheets) {
        if (mine !== token) return;
        exporter = { name, sheets };
        exportButton.disabled = false;
      },
    };
    try {
      await route.render(ctx, inner);
      if (mine !== token) return;
      body.replaceChildren(inner);
      document.body.dataset['ready'] = '';
      void charts.flush().then(() => setTimeout(() => { if (mine === token) document.body.dataset['ready'] = route.id; }, 4500));
    } catch (error) {
      console.error(error);
      if (mine !== token) return;
      body.replaceChildren(html(`<div class="error-card"><h3>Could not load this page</h3><p>${String((error as Error).message ?? error).slice(0, 600)}</p></div>`));
    }
  }

  window.addEventListener('hashchange', () => void show());
  document.getElementById('splash')!.hidden = true;
  await show();
};
