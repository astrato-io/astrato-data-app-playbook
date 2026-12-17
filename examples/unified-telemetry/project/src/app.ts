/** The shell: brand bar, page nav, filter bar, hash router, and the Excel export each page feeds. */

import { loadCatalog } from './catalog';
import { createCharts } from './charts';
import { dropdown } from './controls';
import { VIEW_FILTERS, type Ctx, type FilterName, type State, type View } from './ctx';
import { renderAssets } from './pages/assets';
import { renderFields } from './pages/fields';
import { renderHealth } from './pages/health';
import { renderPeople } from './pages/people';
import { renderPlatforms } from './pages/platforms';
import { renderPulse } from './pages/pulse';
import { renderModel } from './pages/model';
import { createQuery } from './query';
import { applyMode, getMode } from './theme';
import type { AstratoApp } from './runtime';
import { download, el, monthName, safeGet, safeSet, toast } from './ui';
import { toXlsx, type Table } from './xlsx';

interface Route {
  readonly id: string;
  readonly label: string;
  readonly title: string;
  readonly blurb: string;
  readonly render: (ctx: Ctx, host: HTMLElement) => Promise<void> | void;
}

const ROUTES: readonly Route[] = [
  { id: 'pulse', label: 'Pulse', title: 'Workspace pulse', blurb: 'Every Astrato query on this data connection, read from the unified telemetry model.', render: renderPulse },
  { id: 'health', label: 'Health', title: 'Health and recommendations', blurb: 'Spilling, compute pressure, latency and errors on this connection, what is drifting off-track, and what to do about it.', render: renderHealth },
  { id: 'source', label: 'Data source', title: 'Data source detail', blurb: 'The core measures every source shares, then what only this connection’s query log reports.', render: renderPlatforms },
  { id: 'assets', label: 'Assets', title: 'Workbooks, Data Apps and reports', blurb: 'What people open, what it costs to answer, which objects are slow, and what Data Apps ask for.', render: renderAssets },
  { id: 'people', label: 'People', title: 'Adoption and sessions', blurb: 'Who uses Astrato, how often and for how long, by group and role.', render: renderPeople },
  { id: 'fields', label: 'Fields', title: 'Semantic layer field usage', blurb: 'Which dimensions and measures queries ask for, and which nobody uses.', render: renderFields },
  { id: 'model', label: 'Model', title: 'The unified telemetry model', blurb: 'One core every data source fills, plus an extension table per platform. This is the reference the App is built on.', render: renderModel },
];

const STATE_KEY = 'astrato-telemetry-filters';
const ALL = '';

/**
 * Query history is stored once per data source, and an App is connected to one source at a time. The
 * sample holds all four in one table; the connection picker turns that into an App-level filter on
 * Platform, so nothing stored is removed.
 */
export const CONNECTIONS: readonly { platform: string; name: string }[] = [
  { platform: 'Snowflake', name: 'Snowflake Finance' },
  { platform: 'BigQuery', name: 'BigQuery Marketing' },
  { platform: 'ClickHouse', name: 'ClickHouse Fleet' },
  { platform: 'Postgres', name: 'Supabase Portal' },
];
const DEFAULT_PLATFORM = 'Snowflake';

export const start = async (app: AstratoApp, report: (s: string) => void): Promise<void> => {
  report('Reading the semantic layer…');
  const catalog = await loadCatalog(app);
  const q = createQuery(app, catalog);
  const charts = createCharts(app, catalog);

  report('Loading 90 days of telemetry…');
  const [dayRows, platformRows, typeRows, roleRows] = await Promise.all([
    q(['Queries|Day'], ['Queries']),
    q(['Queries|Platform'], ['Queries']),
    q(['Queries|Asset Type'], ['Queries']),
    q(['Queries|Role'], ['Queries']),
  ]);
  const days = dayRows.map((r) => String(r['Queries|Day'])).filter(Boolean).sort();
  const months = [...new Set(days.map((d) => d.slice(0, 7)))].sort();
  const byVolume = (rows: typeof typeRows, col: string) =>
    rows.sort((a, b) => Number(b['Queries']) - Number(a['Queries'])).map((r) => String(r[col]));
  const options: Record<FilterName, string[]> = {
    month: months,
    platform: CONNECTIONS.map((c) => c.platform).filter((p) => platformRows.some((r) => r['Queries|Platform'] === p)),
    assetType: byVolume(typeRows, 'Queries|Asset Type'),
    role: byVolume(roleRows, 'Queries|Role'),
  };

  const state: State = { month: ALL, platform: DEFAULT_PLATFORM, assetType: ALL, role: ALL };
  try {
    const saved = JSON.parse(safeGet(STATE_KEY) ?? '{}') as Partial<State>;
    for (const k of Object.keys(state) as FilterName[]) if (saved[k] && options[k].includes(saved[k]!)) state[k] = saved[k]!;
  } catch {
    // A bad saved state falls back to everything.
  }

  let exporter: { name: string; make: () => Promise<Table> } | undefined;
  let refreshers: (() => void | Promise<void>)[] = [];

  const ctx: Ctx = {
    q,
    charts,
    catalog,
    state,
    months,
    days,
    f(view: View, extra = [], skip = []) {
      const map = VIEW_FILTERS[view];
      const out = (Object.keys(map) as FilterName[])
        .filter((k) => state[k] && !skip.includes(k))
        .map((k) => ({ field: catalog.column(`${view}|${map[k]}`).key, values: [state[k]] }));
      for (const e of extra) out.push({ field: catalog.column(`${view}|${e.col}`).key, values: [...e.values] });
      return out;
    },
    daysInScope: () => (state.month ? days.filter((d) => d.startsWith(state.month)) : [...days]),
    setExport(name, make) {
      exporter = { name, make };
    },
    onRefresh(fn) {
      refreshers.push(fn);
    },
    go(route) {
      location.hash = route;
    },
  };

  // ── shell ──
  const root = document.getElementById('root')!;
  const top = el('header', 'top');
  const brand = el('a', 'brand');
  brand.href = '#pulse';
  brand.setAttribute('aria-label', 'Astrato Telemetry, home');
  const logo = el('img', 'brand-logo');
  logo.dataset.logo = '';
  logo.src = getMode() === 'dark' ? '/astrato-logo-white.svg' : '/astrato-logo-ink.svg';
  logo.alt = 'Astrato';
  brand.append(logo, el('span', 'brand-text', 'Telemetry'));
  const connection = dropdown(
    'Connected to',
    CONNECTIONS.filter((c) => options.platform.includes(c.platform)).map((c) => ({ value: c.platform, label: c.name })),
    state.platform,
    (v) => {
      state.platform = v;
      safeSet(STATE_KEY, JSON.stringify(state));
      void show();
    },
  );
  connection.classList.add('connection');
  const nav = el('nav', 'nav');
  nav.setAttribute('aria-label', 'Pages');
  const excel = el('button', 'btn btn-ghost', 'Export to Excel');
  excel.type = 'button';
  const SUN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
  const MOON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';
  const themeBtn = el('button', 'btn btn-ghost theme-toggle');
  themeBtn.type = 'button';
  const paintTheme = () => {
    const dark = getMode() === 'dark';
    themeBtn.innerHTML = `${dark ? SUN : MOON}<span>${dark ? 'Light' : 'Dark'}</span>`;
    themeBtn.setAttribute('aria-label', dark ? 'Switch to the light theme' : 'Switch to the dark theme');
  };
  themeBtn.addEventListener('click', () => {
    applyMode(getMode() === 'dark' ? 'light' : 'dark');
    paintTheme();
    window.dispatchEvent(new Event('themechange'));
    // Native charts take their colours when they are composed: redraw the page in the new theme.
    void show();
  });
  paintTheme();
  top.append(brand, connection, nav, themeBtn, excel);

  const bar = el('div', 'filters');
  bar.setAttribute('role', 'toolbar');
  bar.setAttribute('aria-label', 'Filters');
  const main = el('main', 'page');
  root.append(top, bar, main);

  const opt = (values: string[], all: string, label: (v: string) => string = (v) => v) => [{ value: ALL, label: all }, ...values.map((v) => ({ value: v, label: label(v) }))];
  const scope = el('span', 'scope');
  const paintScope = () => {
    const d = ctx.daysInScope();
    scope.textContent = d.length ? `${d.length} days · ${d[0]} to ${d.at(-1)}` : '';
  };
  const changed = async (k: FilterName, v: string) => {
    state[k] = v;
    safeSet(STATE_KEY, JSON.stringify(state));
    paintScope();
    await Promise.all([charts.refresh(), ...refreshers.map((fn) => fn())]);
  };
  bar.append(
    dropdown('Month', opt(months, 'All 90 days', monthName), state.month, (v) => void changed('month', v)),
    dropdown('Asset type', opt(options.assetType, 'All assets'), state.assetType, (v) => void changed('assetType', v)),
    dropdown('Role', opt(options.role, 'All roles'), state.role, (v) => void changed('role', v)),
    scope,
  );
  paintScope();

  excel.addEventListener('click', async () => {
    if (!exporter) return toast('Nothing to export on this page.');
    excel.disabled = true;
    try {
      const table = await exporter.make();
      download(toXlsx(table), `astrato-telemetry-${exporter.name}.xlsx`);
      toast(`Exported ${table.rows.length} rows.`);
    } catch (e) {
      console.error(e);
      toast('The export failed. Try again.');
    } finally {
      excel.disabled = false;
    }
  });

  const show = async () => {
    const route = ROUTES.find((r) => r.id === location.hash.slice(1).split("/")[0]) ?? ROUTES[0]!;
    charts.clear();
    refreshers = [];
    exporter = undefined;
    nav.replaceChildren(
      ...ROUTES.map((r) => {
        const a = el('a', `nav-link${r === route ? ' is-on' : ''}`, r.label);
        a.href = `#${r.id}`;
        if (r === route) a.setAttribute('aria-current', 'page');
        return a;
      }),
    );
    bar.hidden = route.id === 'model';
    main.replaceChildren();
    const head = el('div', 'page-head');
    head.append(el('h1', undefined, route.title), el('p', undefined, route.blurb));
    const body = el('div', 'page-body');
    main.append(head, body);
    await route.render(ctx, body);
    charts.flush();
    window.scrollTo({ top: 0 });
  };
  window.addEventListener('hashchange', () => void show());
  await show();
  document.getElementById('splash')!.hidden = true;
};
