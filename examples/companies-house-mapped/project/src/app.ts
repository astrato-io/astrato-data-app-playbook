/**
 * Companies by Town: the Companies House preview (previews/companies-house) rebuilt on the
 * semantic layer. A sticky blue header with three filters, a side column of KPIs and Astrato
 * objects, and a Leaflet map pinned full height beside it. Every filter, chart click and map click
 * is a selection in one group, so everything cross-filters.
 */
import {
  AGE_BAND,
  AGE_BUCKET,
  COMPANY,
  AGE_BANDS,
  CONDITIONAL,
  SECTORS,
  TOWNS,
  DEFAULT_TOWN,
  HEADLINE,
  INCORPORATED,
  MAP_MEASURES,
  POSTCODE,
  SECTOR,
  SNAPSHOT,
  STATUS,
  TOWN,
  type Format,
  type Kpi,
} from './config';
import type { Catalog } from './fields';
import { createMapView, type PostcodeRow } from './map';
import { createObject, createRuntime, type ChartSpec, type MountedObject, type Palette } from './objects';
import { dimensionFor, download, measureQuery, runQuery, selectionFilters, toCsv, toNumber } from './queries';
import { GROUP, selectionKey, type AstratoApp, type SelectionLike } from './runtime';
import { createSelectionBar } from './selections';

const PALETTE: Palette = { ink: '#0b0c0c', muted: '#505a5f', line: '#b1b4b6', surface: '#ffffff', accent: '#1d70b8', dark: false };

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const titleCase = (s: string) => s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()).replace(' Upon ', ' upon ');
const int = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 });

const format = (value: number | undefined, kind: Format): string => {
  if (value === undefined) return 'n/a';
  if (kind === 'int') return int.format(value);
  if (kind === 'years') return `${value.toFixed(1)} yrs`;
  if (kind === 'pct') return `${(value * 100).toFixed(0)}%`;
  return `${value >= 0 ? '+' : ''}${(value * 100).toFixed(0)}%`;
};

const changeHtml = (value: number | undefined, label: string): string =>
  value === undefined
    ? `<span class="yoy na">n/a: no prior-period companies in this filter</span>`
    : `<span class="yoy ${value >= 0 ? 'up' : 'dn'}">${value >= 0 ? '▲' : '▼'} ${format(value, 'change')}</span> <span class="chg">${esc(label)}</span>`;

export const runApp = async (app: AstratoApp, catalog: Catalog): Promise<void> => {
  const selections = app.client.hostServices.selections;
  const root = document.getElementById('app')!;
  root.innerHTML = `
  <div class="top" id="top">
    <header class="site-header"><div class="wrap">
      <span class="logo">Companies, Mapped</span>
      <span class="svcnav"><span class="svc">Company age &amp; incorporation trends</span>
      <span class="unofficial">Unofficial data preview, not endorsed by Companies House</span></span>
    </div></header>
    <div class="filters"><div class="wrap">
      <label>Town <select id="town" aria-label="Town"></select></label>
      <label>Sector <select id="sector" aria-label="Sector"><option value="">All sectors</option></select></label>
      <label>Company age band <select id="band" aria-label="Company age band"><option value="">All ages</option></select></label>
      <span id="bar-slot"></span>
    </div></div>
  </div>
  <main>
    <section class="side">
      <div class="notice" role="note"><b>Three caveats.</b> This snapshot holds only companies still on the register (no dissolved companies at all), so ages are ages of survivors and <b>survival or failure rates cannot be computed</b>. We sample 5,000 companies per town, so incorporation counts and their changes reflect this sample, not the full register. The registered office is often an agent's address, not where a company trades.</div>
      <h1 id="headline">Loading…</h1>
      <div class="kpis" id="kpis"><p class="msg-inline">Loading headline numbers…</p></div>
      <h2 class="sub">Conditional measures</h2>
      <div class="kpis" id="ckpis"></div>
      <div class="card"><h2>Age bands <small>bucketed; click a bar to filter</small></h2><div class="obj" id="o-band"></div></div>
      <div class="card"><h2>Age distribution <small>5-year buckets, 40+ in the last</small></h2><div class="obj" id="o-age"></div></div>
      <div class="card"><h2>Incorporations per year <small>in sample; click to filter</small></h2><div class="obj" id="o-year"></div><p class="small" id="yoyNote"></p></div>
      <div class="card"><h2>Status mix</h2><div class="obj short" id="o-status"></div></div>
      <div class="card"><h2>Sector mix, with YoY <small>${'YoY = incorporations 2025 vs 2024'}</small></h2><div class="obj tall" id="o-sector"></div></div>
      <div class="card"><h2>Oldest companies still registered</h2><div class="obj tall" id="o-oldest"></div></div>
      <p class="actions"><button type="button" id="csv">Download companies by postcode (CSV)</button></p>
      <p class="foot">Source: Companies House Basic Company Data, snapshot ${SNAPSHOT}, sampled 5,000 companies per town (town sizes are not proportional). Postcode centroids from postcodes.io. Map &copy; OpenStreetMap contributors. Contains public sector information licensed under the Open Government Licence v3.0. <b>Unofficial data preview, not endorsed by Companies House.</b> Built on the Astrato semantic layer "Companies by Town (Companies House)".</p>
    </section>
    <section class="mapwrap"><div id="map"></div>
      <div class="msg" id="map-msg" role="status" hidden>The map could not load (the query failed or timed out). Change a filter to retry.</div>
      <div class="legend"><span>Median age</span><span>young</span><em class="bar"></em><span>20+ yrs</span></div>
    </section>
  </main>`;
  const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

  const mapView = createMapView($('map'));

  // The sticky header's height drives the map's top and height.
  const top = $('top');
  const setTop = () => document.documentElement.style.setProperty('--top', `${top.offsetHeight}px`);
  new ResizeObserver(() => {
    setTop();
    mapView.resize();
  }).observe(top);
  setTop();

  const bar = createSelectionBar(app);
  $('bar-slot').replaceWith(bar.element);

  /* --- filters: selects that write into the selection group ------------------------------ */
  const keyOf = (name: string) => catalog.dimension(name).key;
  // Stored dimension -> the view field behind it (a mapping dimension surfaces as a field too).
  const BEHIND: Record<string, string> = { [TOWN]: 'Post Town', [POSTCODE]: 'Postcode', [COMPANY]: 'Company Name', [SECTOR]: 'Sector', [AGE_BAND]: 'Age_Band', [STATUS]: 'Status_Group', 'Company Status': 'Company Status', 'SIC Description': 'SIC Description' };
  const fieldKeyFor = new Map<string, string>();
  for (const [dim, field] of Object.entries(BEHIND)) {
    const match = catalog.availableFields.find((f) => f.name === field && !('kind' in f && (f as { kind?: string }).kind === 'dimension'));
    if (match && catalog.hasDimension(dim)) fieldKeyFor.set(keyOf(dim), match.fieldKey);
  }
  const remap = (key: string) => fieldKeyFor.get(key) ?? key;
  const townKey = remap(keyOf(TOWN));
  const sectorKey = remap(keyOf(SECTOR));
  const bandKey = remap(keyOf(AGE_BAND));
  // Option lists are fixed by the layer (12 sampled towns, the Sector and Age Band mappings), so
  // they are constants: no startup query stands between the reader and the page.
  const [towns, sectors, bands] = [TOWNS, SECTORS, AGE_BANDS];
  const townSel = $<HTMLSelectElement>('town');
  const sectorSel = $<HTMLSelectElement>('sector');
  const bandSel = $<HTMLSelectElement>('band');
  townSel.innerHTML = `<option value="">All 12 towns</option>${towns.map((t) => `<option value="${esc(t)}">${esc(titleCase(t))}</option>`).join('')}`;
  sectorSel.innerHTML += sectors.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join('');
  bandSel.innerHTML += bands.map((b) => `<option value="${esc(b)}">${esc(b.replace(/^0(\d)/, '$1').replace('-0', '-'))}</option>`).join('');

  const setFilter = (key: string, value: string) => {
    if (value) selections.selectValues(GROUP, { fieldKey: key, field: { fieldKey: key }, operator: 'inList', values: [value] } as never);
    else selections.removeSelection(GROUP, { fieldKey: key } as never);
    selections.applyPendingSelections(GROUP);
  };
  townSel.addEventListener('change', () => setFilter(townKey, townSel.value));
  sectorSel.addEventListener('change', () => setFilter(sectorKey, sectorSel.value));
  bandSel.addEventListener('change', () => setFilter(bandKey, bandSel.value));

  /* --- objects ---------------------------------------------------------------------------- */
  const runtime = createRuntime(app);
  const d = (name: string) => catalog.dimension(name);
  const m = (name: string) => catalog.measure(name);
  const specs: [string, ChartSpec][] = [
    ['o-band', { id: 'age-band', type: 'bar', title: 'Age bands', dimensions: [d(AGE_BAND)], measures: [m('Companies')], sort: 'dimension', horizontal: true }],
    ['o-age', { id: 'age-bucket', type: 'bar', title: 'Age distribution', dimensions: [d(AGE_BUCKET)], measures: [m('Companies')], sort: 'dimension' }],
    ['o-year', { id: 'by-year', type: 'line', title: 'Incorporations per year', dimensions: [d(INCORPORATED)], measures: [m('Companies')], sort: 'dimension', grain: 'year' }],
    ['o-status', { id: 'status', type: 'bar', title: 'Status mix', dimensions: [d(STATUS)], measures: [m('Companies')], sort: 'measure', horizontal: true }],
    ['o-sector', { id: 'sector', type: 'table', title: 'Sector mix', dimensions: [d(SECTOR)], measures: [m('Companies'), m('Incorporations YoY %')], sortBy: { by: 'm0', direction: 'desc' } }],
    ['o-oldest', { id: 'oldest', type: 'table', title: 'Oldest companies', dimensions: [d(COMPANY), d(SECTOR)], measures: [m('Avg Age (Years)')], sortBy: { by: 'm0', direction: 'desc' }, topN: 10 }],
  ];
  const objects: MountedObject[] = specs.map(([hostId, spec]) => {
    const object = createObject(app, runtime, catalog, spec);
    $(hostId).append(object.host);
    return object;
  });
  for (const object of objects) object.show(PALETTE);

  /* --- KPIs: one governed query for all of them -------------------------------------------- */
  const kpiHtml = (k: Kpi, value: number | undefined, change: number | undefined, cond: boolean) =>
    `<div class="kpi${cond ? ' cond' : ''}"><b>${format(value, k.format)}</b><span>${esc(k.label)}</span>${k.change ? changeHtml(change, k.change.label) : ''}${k.rule ? `<em>${esc(k.rule)}</em>` : ''}</div>`;
    // Three small queries in parallel, painted as each arrives, so a slow period comparison never
  // holds back the counts (published requests have a shorter time limit than astrato dev).
  const KPI_GROUPS: readonly (readonly string[])[] = [
    ['Companies', 'Median Age (Years)', 'Aged 20+ Share'],
    ['Established Share', 'Incorporated Last 12 Months', 'Active 5+ Years', 'Young Company Distress Rate'],
    ['Incorporations (Latest Year)', 'Incorporations (Previous Year)', 'Incorporations YoY %', 'Incorporations 12M vs Prior 12M %'],
  ];
  let kpiRequest = 0;
  const refreshKpis = async (filters: object[]) => {
    const request = ++kpiRequest;
    const values = new Map<string, number | undefined>();
    const failed = new Set<string>();
    const v = (name: string) => values.get(name);
    const cell = (k: Kpi, cond: boolean) =>
      failed.has(k.measure) ? `<div class="kpi${cond ? ' cond' : ''}"><b>–</b><span>${esc(k.label)}: could not load</span></div>`
        : values.has(k.measure) ? kpiHtml(k, v(k.measure), k.change && v(k.change.measure), cond)
        : `<div class="kpi${cond ? ' cond' : ''}"><b>…</b><span>${esc(k.label)}</span></div>`;
    const paint = () => {
      if (request !== kpiRequest) return;
      $('kpis').innerHTML = HEADLINE.map((k) => cell(k, false)).join('');
      $('ckpis').innerHTML = CONDITIONAL.map((k) => cell(k, true)).join('');
      headline(v('Median Age (Years)'));
      $('yoyNote').textContent = values.has('Incorporations YoY %')
        ? `YoY compares 2025 (${format(v('Incorporations (Latest Year)'), 'int')}) with 2024 (${format(v('Incorporations (Previous Year)'), 'int')}) companies in this sample: ${format(v('Incorporations YoY %'), 'change')}. ` +
          '2026 is a part year (to 30 Sep), so the rolling comparison is 12 months vs the 12 before, labelled as such. Only companies still registered are counted.'
        : failed.has('Incorporations YoY %') ? 'The year-on-year comparison could not load.' : '';
    };
    paint();
    const results = await Promise.allSettled(
      KPI_GROUPS.map(async (group, index) => {
        try {
          const table = await runQuery(app, { dimensions: [], calculations: group.map((name) => measureQuery(catalog, name)), filters }, `kpis ${index + 1}`);
          const row = table.rows[0] ?? [];
          group.forEach((name, i) => values.set(name, toNumber(row[i])));
        } catch (error) {
          for (const name of group) failed.add(name);
          throw error;
        } finally {
          paint();
        }
      }),
    );
    const rejected = results.find((r) => r.status === 'rejected');
    if (rejected) throw (rejected as PromiseRejectedResult).reason;
  };

  const headline = (median: number | undefined) => {
    const parts = [townSel.value ? titleCase(townSel.value) : 'All 12 towns', sectorSel.value || 'all sectors'];
    if (bandSel.value) parts.push(bandSel.selectedOptions[0]?.textContent ?? '');
    $('headline').textContent = `${parts.join(': ').replace(/: ([^:]*)$/, ': $1')} - median age ${median === undefined ? 'n/a' : median.toFixed(1)} years`;
  };

  /* --- map ---------------------------------------------------------------------------------- */
  mapView.onPick((postcodes) => {
    // With no town chosen the map shows one circle per town, and a click picks that town.
    if (postcodes.every((p) => TOWNS.includes(p))) return setFilter(townKey, postcodes[0]!);
    const key = remap(keyOf(POSTCODE));
    selections.selectValues(GROUP, { fieldKey: key, field: { fieldKey: key }, operator: 'inList', values: postcodes } as never);
    selections.applyPendingSelections(GROUP);
  });
  let mapRequest = 0;
  let lastTown: string | undefined;
  // Postcode grain only inside one town (a few thousand rows). Across all 12 towns the map is one
  // circle per town: ~30,000 postcode rows is too big a reply for a published app's time limit.
  const mapQuery = (filters: object[], byTown = false) => ({
    dimensions: [byTown ? dimensionFor(d(TOWN), TOWN) : dimensionFor(d(POSTCODE), POSTCODE)],
    calculations: MAP_MEASURES.map((name) => measureQuery(catalog, name)),
    filters,
    limit: 20000,
  });
  const refreshMap = async (filters: object[], applied: readonly SelectionLike[]) => {
    const request = ++mapRequest;
    const byTown = !applied.some((s) => selectionKey(s) === townKey || selectionKey(s) === remap(keyOf(POSTCODE)));
    const table = await runQuery(app, mapQuery(filters, byTown), byTown ? 'map (towns)' : 'map');
    if (request !== mapRequest) return;
    const rows = table.rows.flatMap((row): PostcodeRow[] => {
      const [companies, medianAge, lat, lon] = [1, 2, 3, 4].map((i) => toNumber(row[i]));
      return companies && lat !== undefined && lon !== undefined ? [{ postcode: String(row[0]), companies, medianAge: medianAge ?? 0, lat, lon }] : [];
    });
    // Fly only when the town changes; a postcode or chart filter keeps the view.
    const town = JSON.stringify(applied.find((s) => selectionKey(s) === townKey)?.values ?? []);
    mapView.setData(rows, town !== lastTown);
    lastTown = town;
  };

  $('csv').addEventListener('click', async () => {
    const table = await runQuery(app, mapQuery(selectionFilters(bar.applied() as SelectionLike[], remap)), 'csv');
    download('companies-by-postcode.csv', toCsv(table), 'text/csv');
  });

  /* --- one refresh per change to what is applied ------------------------------------------- */
  const sync = (applied: readonly SelectionLike[]) => {
    const value = (key: string) => {
      const s = applied.find((x) => selectionKey(x) === key);
      const vals = (s?.values ?? []) as unknown[];
      return vals.length === 1 ? String(vals[0]) : '';
    };
    townSel.value = value(townKey);
    sectorSel.value = value(sectorKey);
    bandSel.value = value(bandKey);
  };
  const onApplied = () => {
    const applied = bar.applied() as SelectionLike[];
    sync(applied);
    const filters = selectionFilters(applied, remap);
    const oneLine = (error: unknown) => String(error).split(/\r?\n/).join(' | ');
    refreshKpis(filters).catch((error) => {
      console.error('KPI query failed', oneLine(error));
    });
    refreshMap(filters, applied)
      .then(() => ($('map-msg').hidden = true))
      .catch((error) => {
        console.error('Map query failed', oneLine(error));
        $('map-msg').hidden = false;
      });
  };
  bar.onApplied(onApplied);
  setFilter(townKey, DEFAULT_TOWN);
};
