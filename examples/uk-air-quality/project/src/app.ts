/**
 * UK Air Quality: the AURN network by site, 2019-2025, on the "UK Air Quality (AURN)" layer.
 *
 * Page brief
 *   Question:   How clean is the air at each UK monitoring site, how does it compare with the WHO
 *               guidelines, and is it getting better?
 *   Layout:     the preview in previews/air-quality: hero with the network DAQI, sticky section nav,
 *               KPI row and monthly DAQI strip, map + filters + bands, four rankings, site detail.
 *   Group:      'board' carries Year, Region, Site Type and Site Code. Year is always one value.
 *               Year-on-year queries drop the Year filter (they need the prior year in scope), and
 *               the site-detail table lives in 'trend', which mirrors every non-year selection.
 *   Time:       governed YoY measures on the Reading Year Axis. For 2019, the first year in the
 *               data, there is no prior year, so the KPI shows the governed month-on-month measure
 *               (December vs November 2019) and says so.
 */

import { DAQI, DEFAULT_YEAR, F, ITEMS, METRICS, NO_DATA, RAMP, SOURCE, YEARS, type Metric, type MetricKey } from './config';
import { createContextMenu, type MenuItem } from './context-menu';
import type { Catalog } from './fields';
import { createSiteMap, type SitePoint } from './map';
import { createRuntime, MountedObject, type ObjectSpec, type ObjectState } from './objects';
import { download, runQuery, selectionFilters, toCsv, toNumber, type Table } from './queries';
import { GROUP, selectionKey, type AstratoApp, type SelectionLike } from './runtime';
import { createSelectionBar } from './selections';

const TREND_GROUP = 'trend';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const NAME: Record<MetricKey, string> = { daqi: 'DAQI', no2: 'NO₂', pm25: 'PM2.5', pm10: 'PM10', o3: 'O₃' };
/** The raw daily column behind each metric: its COUNT is the number of valid days. */
const DAILY: Record<MetricKey, string> = { daqi: 'DAQI Index', no2: 'NO2 Daily Mean', pm25: 'PM2.5 Daily Mean', pm10: 'PM10 Daily Mean', o3: 'O3 Daily Mean' };
/** A site's year counts when it has at least this many valid days of the metric (about six months). */
const FULL_YEAR_DAYS = 183;

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const unescapeHtml = (text: string) => text.replaceAll('&amp;', '&');
const esc = (text: string) => text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const fmt = (v: number | undefined, k: MetricKey) => (v === undefined ? 'n/a' : k === 'daqi' ? v.toFixed(1) : `${v.toFixed(1)} µg/m³`);
const int = new Intl.NumberFormat('en-GB');

/** Growth comes back as a ratio (0.176 = +17.6%). */
const yfmt = (d: number | undefined) => (d === undefined ? 'n/a' : `${d > 0 ? '▲ ' : d < 0 ? '▼ ' : ''}${Math.abs(d * 100).toFixed(1)}%`);
const ycls = (d: number | undefined) => (d === undefined ? '' : d > 0.0005 ? 'up' : d < -0.0005 ? 'dn' : '');
const yhtml = (d: number | undefined) => `<i class="yy ${ycls(d)}">${yfmt(d)}</i>`;

const colour = (m: Metric, v: number | undefined) => {
  if (v === undefined) return NO_DATA;
  if (m.key === 'daqi') return DAQI[Math.min(10, Math.max(1, Math.round(v)))]!;
  const r = v / (m.who ?? 40);
  return RAMP[r <= 1 ? 0 : r <= 1.5 ? 1 : r <= 2 ? 2 : r <= 3 ? 3 : 4]!;
};
const bands = (m: Metric): [string, number][] => {
  if (m.key === 'daqi') return [['Low (1-3)', 3.5], ['Moderate (4-6)', 6.5], ['High (7-9)', 9.5], ['Very high (10)', 99]];
  const r = m.who ?? 40;
  return [[`≤${r}`, r], [`≤${r * 1.5}`, r * 1.5], [`≤${r * 2}`, r * 2], [`≤${r * 3}`, r * 3], [`>${r * 3}`, 1e9]];
};
const bandOf = (m: Metric, v: number | undefined) => (v === undefined ? undefined : bands(m).find((b) => v <= b[1])?.[0]);
const bandColour = (m: Metric, i: number) => (m.key === 'daqi' ? DAQI[[2, 5, 8, 10][i]!]! : RAMP[i]!);
const daqiWord = (a: number) => (a < 3.5 ? 'Low' : a < 6.5 ? 'Moderate' : a < 9.5 ? 'High' : 'Very high');

/** A period-axis cell: epoch milliseconds or an ISO date. */
const dateOf = (cell: unknown): Date | undefined => {
  if (typeof cell === 'number') return new Date(cell);
  if (typeof cell === 'string' && /^\d{4}-\d{2}/.test(cell)) return new Date(`${cell.slice(0, 10)}T00:00:00Z`);
  return undefined;
};

interface SiteYear {
  readonly code: string;
  readonly name: string;
  readonly type: string;
  readonly region: string;
  readonly lat: number;
  readonly lon: number;
  /** year -> mean, only years with enough valid days. */
  readonly byYear: Map<number, number>;
}

export const runApp = async (app: AstratoApp, catalog: Catalog): Promise<void> => {
  // Charts draw their text on canvas in Roboto; one drawn before the font arrives keeps a serif.
  await Promise.race([document.fonts.load('400 12px Roboto'), new Promise((resolve) => setTimeout(resolve, 3000))]).catch(() => undefined);
  const runtime = createRuntime(app);
  const selections = app.client.hostServices.selections;
  for (const m of METRICS) [m.mean, m.yoy, m.mom, ...(m.above ? [m.above] : []), ...(m.aboveShare ? [m.aboveShare] : [])].forEach((n) => catalog.measure(n));
  const key = (pair: readonly [string, string]) => catalog.field(pair[0], pair[1]).key;
  const K = {
    siteCode: key(F.siteCode),
    siteName: key(F.siteName),
    region: key(F.region),
    siteType: key(F.siteType),
    lat: key(F.lat),
    lon: key(F.lon),
    year: key(F.year),
    month: key(F.month),
  };
  const item = (name: string) => ({ itemKey: catalog.measure(name).key, label: name });
  const axis = (name: string) => ({ itemKey: catalog.dimension(name).key });
  const raw = (fieldKey: string, name: string) => ({ fieldKey, name });
  const countOf = (m: Metric) => ({ label: `${m.short} days`, calculation: '{m1}', measures: [{ fieldKeys: [catalog.field('Daily Readings', DAILY[m.key]).key], aggregation: 'COUNT' }] });

  let metric: Metric = METRICS[0]!;
  let year = DEFAULT_YEAR;
  let bandFilter = '';
  let detailTab: MetricKey = 'no2';

  /* --- shell (the preview's markup) ------------------------------------------------------ */
  const root = document.getElementById('app')!;
  root.innerHTML = `
<header class="hero">
 <div class="brand"><p class="eyebrow">UK AURN &middot; Defra UK-AIR &middot; 2019&ndash;2025</p><h1>Air quality <em>by town</em></h1></div>
 <div class="breathe" id="breathe" aria-live="polite"></div>
 <div class="ctl"><label>Show <select id="metric">${METRICS.map((m) => `<option value="${m.key}">${m.label}</option>`).join('')}</select></label></div>
</header>
<nav class="snav" aria-label="Sections"><a href="#overview">Overview</a><a href="#mapsec">Map</a><a href="#rankings">Rankings</a><a href="#detail">Site detail</a><span class="navsel" id="navsel"></span><span class="navyear" id="navyear"></span></nav>
<main>
<section id="overview"><div class="kpis" id="kpis" aria-live="polite"></div>
 <div class="glass strip" data-object-id="strip"><h2><span id="striph">Network mean DAQI by month</span><button class="menu" type="button" aria-label="Options for the monthly strip">&hellip;</button></h2><div id="strip"></div></div></section>
<section class="grid" id="mapsec">
 <div class="glass mapcard" data-object-id="map"><div id="map" role="application" aria-label="Map of monitoring sites"></div>
  <div class="yearbar"><button id="play" type="button" aria-label="Play years">&#9654;</button><div class="yr"><input type="range" id="year" min="2019" max="2025" value="${DEFAULT_YEAR}" aria-label="Year"><div class="ticks">${YEARS.map((y) => `<span>${y}</span>`).join('')}</div></div><output id="yl">${DEFAULT_YEAR}</output></div>
  <div class="legend" id="legend"></div></div>
 <aside class="side">
  <div class="glass filters"><h2>Filters</h2><label>Region <select id="region"><option value="">All regions</option></select></label><label>Site type <select id="stype"><option value="">All site types</option></select></label><button id="reset" type="button" class="link">Reset filters</button></div>
  <div class="glass" data-object-id="sitebands"><h2>Sites by band <small>click to filter</small><button class="menu" type="button" aria-label="Options for sites by band">&hellip;</button></h2><div id="bands"></div></div>
  <div class="glass" data-object-id="daybands"><h2><span id="dbh">Site-days by band</span><button class="menu" type="button" aria-label="Options for site-days by band">&hellip;</button></h2><div class="vizhost" id="daybands"></div><p class="note" id="dbnote"></p></div>
 </aside>
</section>
<section class="ranks" id="rankings">
  <div class="glass" data-object-id="best"><h2>Cleanest<button class="menu" type="button" aria-label="Options for cleanest sites">&hellip;</button></h2><ol class="rank" id="best"></ol></div>
  <div class="glass" data-object-id="worst"><h2>Most polluted<button class="menu" type="button" aria-label="Options for most polluted sites">&hellip;</button></h2><ol class="rank" id="worst"></ol></div>
  <div class="glass" data-object-id="improved"><h2>Biggest improvers <small>year on year</small><button class="menu" type="button" aria-label="Options for biggest improvers">&hellip;</button></h2><ol class="rank" id="improved"></ol></div>
  <div class="glass" data-object-id="worsened"><h2>Most worsened <small>year on year</small><button class="menu" type="button" aria-label="Options for most worsened">&hellip;</button></h2><ol class="rank" id="worsened"></ol></div>
</section>
<section class="glass detail" id="detail" data-object-id="detail"><div class="empty">Click a monitoring site on the map or in the rankings to see its pollutant trends against WHO guideline levels.</div></section>
<footer>${SOURCE} Unofficial data preview built on Astrato, not an official Defra product and not endorsed by Defra. DAQI derived from daily data (no SO&#8322;); WHO 2021 annual guidelines: NO&#8322; 10, PM2.5 5, PM10 15 &micro;g/m&sup3;; 24-hour guidelines NO&#8322; 25, PM2.5 15, PM10 45; ozone 8-hour 100. Year-on-year changes are the layer's governed measures; 2019 has no prior year, so its change is month-on-month (Dec vs Nov) and labelled as such.</footer>
</main>
<div class="toasts" id="toasts" role="status" aria-live="polite"></div>`;

  const toast = (message: string, kind: 'info' | 'error' = 'info') => {
    const t = document.createElement('div');
    t.className = 'toast';
    t.dataset.kind = kind;
    t.textContent = message;
    $('toasts').append(t);
    window.setTimeout(() => t.remove(), kind === 'error' ? 8000 : 3500);
  };

  const selectionBar = createSelectionBar(app);
  $('navsel').append(selectionBar.element);

  /* --- selections ------------------------------------------------------------------------ */
  const setValues = (fieldKey: string, values: (string | number)[]) => {
    if (values.length === 0) selections.removeSelection(GROUP, { fieldKey } as never);
    else selections.selectValues(GROUP, { fieldKey, field: { fieldKey }, operator: 'inList', values } as never);
    selections.applyPendingSelections(GROUP);
  };
  const applied = () => selectionBar.applied() as SelectionLike[];
  const valuesOf = (fieldKey: string) => applied().find((s) => selectionKey(s) === fieldKey)?.values ?? [];
  const selectedSite = () => {
    const v = valuesOf(K.siteCode);
    return v.length === 1 ? String(v[0]) : undefined;
  };
  /** Applied filters as query filters, leaving out some fields. */
  const filters = (...without: string[]) => selectionFilters(applied().filter((s) => !without.includes(selectionKey(s) ?? '')));

  /* --- mounted objects -------------------------------------------------------------------- */
  const onState = (host: HTMLElement, label: string) => (state: ObjectState, error?: unknown) => {
    host.dataset.state = state;
    if (state === 'error') {
      toast(`${label} could not load.`, 'error');
      if (error) console.error(label, error);
    }
  };
  const objects = new Map<string, MountedObject>();
  const mount = (host: HTMLElement, spec: ObjectSpec, label: string) => {
    for (const [id, o] of objects) if (o.mounted && id !== spec.id && id.startsWith(spec.id.split('--')[0]!)) void o.hide();
    let o = objects.get(spec.id);
    if (!o) {
      o = new MountedObject(app, runtime, catalog, spec, onState(host, label));
      objects.set(spec.id, o);
    }
    host.replaceChildren();
    const inner = document.createElement('div');
    inner.className = 'vizinner';
    host.append(inner);
    void o.hide().then(() => o!.show(inner));
  };

  const dayBandSpec = (m: Metric): ObjectSpec => {
    const dimension = catalog.dimension(m.bandDimension);
    // The colour domain is the band labels sorted A→Z: "1 …" to "5 …" for the WHO bands; High, Low,
    // Moderate, Very High for the DAQI band.
    const colours = m.key === 'daqi' ? [DAQI[8]!, DAQI[2]!, DAQI[5]!, DAQI[10]!] : RAMP;
    return {
      id: `daybands--${m.key}`,
      type: 'bar',
      colours,
      definition: () => ({
        version: 1,
        type: 'bar',
        data: {
          dimensions: [{ ref: 'd', fieldKey: dimension.key, showNullValues: false, format: { formatType: 'none' } }],
          measures: [{ ref: 'm', fieldKey: catalog.measure(ITEMS.siteDays).key }],
        },
        sorting: m.key === 'daqi' ? [{ by: 'm', direction: 'desc' }] : [{ by: 'd', direction: 'asc' }],
        presentation: { orientation: 'horizontal', legend: { visible: false }, axes: { dimension: { titleVisible: false }, primaryMeasure: { titleVisible: false } } },
      }),
    };
  };
  const detailTableSpec = (m: Metric): ObjectSpec => ({
    id: `detailtable--${m.key}`,
    type: 'table',
    group: TREND_GROUP,
    definition: () => ({
      version: 1,
      type: 'table',
      data: {
        structure: 'normal',
        columns: [
          { ref: 'd', role: 'dimension', fieldKey: catalog.field('Daily Readings', 'Year').key, showNullValues: false, format: { formatType: 'none' } },
          { ref: 'm', role: 'measure', fieldKey: catalog.measure(m.mean).key },
          { ref: 'x', role: 'measure', fieldKey: catalog.measure(ITEMS.siteDays).key },
          ...(m.above ? [{ ref: 'a', role: 'measure', fieldKey: catalog.measure(m.above).key }] : []),
          { ref: 'h', role: 'measure', fieldKey: catalog.measure(ITEMS.daysHigh).key },
        ],
      },
      sorting: [{ by: 'd', direction: 'asc' }],
      limiting: { queryLimit: 20 },
    }),
    refOperations: (refs, host) => [
      ...(refs['m'] ? [{ name: 'setColumnLabel', payload: { ...refs['m'], label: `${m.short} mean` } }] : []),
      ...(refs['a'] ? [{ name: 'setColumnLabel', payload: { ...refs['a'], label: `Days above ${m.aboveLabel?.replace(/ guideline.*/, '')}` } }] : []),
      ...(refs['h'] ? [{ name: 'setColumnLabel', payload: { ...refs['h'], label: 'Days DAQI High+' } }] : []),
      { name: 'setTableAllColumnsResponsiveWidth', payload: false },
      { name: 'setTableAllColumnsWidth', payload: Math.max(90, Math.floor(((host.clientWidth || 600) - 8) / (m.above ? 5 : 4))) },
    ],
  });

  /* --- the map ------------------------------------------------------------------------------ */
  const siteMap = createSiteMap($('map'));
  siteMap.onPick((code) => pickSite(code));
  const pickSite = (code: string) => {
    setValues(K.siteCode, selectedSite() === code ? [] : [code]);
  };

  /* --- data ------------------------------------------------------------------------------------ */
  let sites: SiteYear[] = [];
  let siteYoy = new Map<string, number>();
  let networkYoy: { value?: number; high?: number; label: string } = { label: '' };

  const loadSites = async (m: Metric) => {
    // Every site, every year: the map, rankings, sparklines and site bands. Region and type filter
    // it; Year and Site Code do not (the map always shows the network, the selected site ringed).
    const t = await runQuery(app, {
      dimensions: [raw(K.siteCode, 'code'), raw(K.siteName, 'name'), raw(K.siteType, 'type'), raw(K.region, 'region'), raw(K.lat, 'lat'), raw(K.lon, 'lon'), raw(K.year, 'year')],
      calculations: [item(m.mean), countOf(m)],
      filters: filters(K.year, K.siteCode),
      limit: 5000,
    });
    const by = new Map<string, SiteYear>();
    for (const r of t.rows) {
      const code = String(r[0]);
      let s = by.get(code);
      if (!s) {
        s = { code, name: String(r[1]), type: String(r[2]), region: unescapeHtml(String(r[3])), lat: Number(r[4]), lon: Number(r[5]), byYear: new Map() };
        by.set(code, s);
      }
      const v = toNumber(r[7]);
      const n = toNumber(r[8]) ?? 0;
      if (v !== undefined && n >= FULL_YEAR_DAYS) s.byYear.set(Number(r[6]), v);
    }
    sites = [...by.values()].filter((s) => Number.isFinite(s.lat) && Number.isFinite(s.lon));
  };

  const loadYoy = async (m: Metric, y: number) => {
    // Governed YoY: the axis needs the prior year in scope, so the Year filter is dropped here.
    const [perSite, network] = await Promise.all([
      runQuery(app, { dimensions: [axis(ITEMS.yearAxis), raw(K.siteCode, 'code')], calculations: [item(m.yoy)], filters: filters(K.year, K.siteCode), limit: 5000 }),
      runQuery(app, { dimensions: [axis(ITEMS.yearAxis)], calculations: [item(m.yoy), item(ITEMS.daysHighYoy)], filters: filters(K.year), limit: 50 }),
    ]);
    siteYoy = new Map();
    for (const r of perSite.rows) {
      if (dateOf(r[0])?.getUTCFullYear() !== y) continue;
      const v = toNumber(r[2]);
      if (v !== undefined) siteYoy.set(String(r[1]), v);
    }
    const row = network.rows.find((r) => dateOf(r[0])?.getUTCFullYear() === y);
    networkYoy = { value: toNumber(row?.[1]), high: toNumber(row?.[2]), label: `vs ${y - 1}, year on year` };
    if (y === YEARS[0]) {
      // No 2018 data: fall back to the governed month-on-month measure, December vs November.
      const mom = await runQuery(app, { dimensions: [axis(ITEMS.monthAxis)], calculations: [item(m.mom)], filters: filters(K.year), limit: 200 });
      const dec = mom.rows.find((r) => {
        const d = dateOf(r[0]);
        return d?.getUTCFullYear() === y && d.getUTCMonth() === 11;
      });
      networkYoy = { value: toNumber(dec?.[1]), label: `Dec vs Nov ${y}, month on month (no ${y - 1} data for a year-on-year change)` };
    }
  };

  /* --- render ------------------------------------------------------------------------------ */
  const annual = (s: SiteYear, y = year) => s.byYear.get(y);
  const visible = () => sites.filter((s) => !bandFilter || bandOf(metric, annual(s)) === bandFilter);

  const renderMap = () => {
    const sel = selectedSite();
    const vis = new Set(visible().map((s) => s.code));
    const points: SitePoint[] = sites
      .filter((s) => vis.has(s.code))
      .map((s) => {
        const v = annual(s);
        return {
          code: s.code, name: s.name, type: s.type, lat: s.lat, lon: s.lon, value: v, colour: colour(metric, v),
          tooltip: `<b>${esc(s.name)}</b><br>${esc(s.type)} &middot; ${fmt(v, metric.key)}<br>${year > YEARS[0] ? `vs ${year - 1}: ${yhtml(siteYoy.get(s.code))}` : 'first year in the data'}`,
        };
      });
    siteMap.setPoints(points, sel);
    const L_ = metric.key === 'daqi' ? bands(metric).map((b, i) => [b[0], bandColour(metric, i)]) : bands(metric).map((b, i) => [b[0], RAMP[i]!]);
    $('legend').innerHTML =
      L_.map((x) => `<span><i style="background:${x[1]}"></i>${x[0]}</span>`).join('') +
      `<span><i style="background:${NO_DATA}"></i>Insufficient data</span>` +
      (metric.who ? `<span>Bands = multiples of the WHO annual guideline (${metric.who} µg/m³)</span>` : metric.key === 'o3' ? '<span>Ozone: multiples of 40 µg/m³ (no WHO annual guideline)</span>' : '');
  };

  const renderBands = () => {
    const b = bands(metric);
    const cnt = new Map(b.map((x) => [x[0], 0]));
    let none = 0;
    for (const s of sites) {
      const n = bandOf(metric, annual(s));
      if (n) cnt.set(n, (cnt.get(n) ?? 0) + 1);
      else none += 1;
    }
    const mx = Math.max(1, ...cnt.values());
    $('bands').innerHTML =
      b.map((x, i) => `<button type="button" class="bar${bandFilter === x[0] ? ' on' : ''}" data-b="${x[0]}"><span class="bl">${x[0]}</span><span class="bt"><i style="width:${((cnt.get(x[0]) ?? 0) / mx) * 100}%;background:${bandColour(metric, i)}"></i></span><span class="bn">${cnt.get(x[0])}</span></button>`).join('') +
      (none ? `<div class="note">${none} sites without ${FULL_YEAR_DAYS}+ valid days in ${year}</div>` : '');
    $('bands').querySelectorAll<HTMLButtonElement>('.bar').forEach((e) => {
      e.onclick = () => {
        bandFilter = bandFilter === e.dataset.b ? '' : e.dataset.b!;
        renderLocal();
      };
    });
  };

  const spark = (s: SiteYear) => {
    const ys = YEARS.map((y) => annual(s, y));
    const ok = ys.filter((v): v is number => v !== undefined);
    if (ok.length < 2) return '<svg class="spark" aria-hidden="true"></svg>';
    const mx = Math.max(...ok), mn = Math.min(...ok);
    const X = (i: number) => (i * 52) / 6, Y = (v: number) => 16 - (mx === mn ? 0.5 : (v - mn) / (mx - mn)) * 14;
    let d = '', pen = false;
    ys.forEach((v, i) => {
      if (v === undefined) { pen = false; return; }
      d += `${pen ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`;
      pen = true;
    });
    const yi = year - YEARS[0], cv = ys[yi];
    return `<svg class="spark" viewBox="0 0 52 18" aria-hidden="true"><path d="${d}" fill="none" stroke="#8a857c" stroke-width="1.3" stroke-linejoin="round"/>${cv === undefined ? '' : `<circle cx="${X(yi)}" cy="${Y(cv)}" r="2.4" fill="${colour(metric, cv)}"/>`}</svg>`;
  };

  const renderRanks = () => {
    const vs = visible();
    const r = vs.map((s) => [s, annual(s)] as const).filter((x): x is readonly [SiteYear, number] => x[1] !== undefined).sort((a, b) => a[1] - b[1]);
    const li = (s: SiteYear, right: string) =>
      `<li tabindex="0" data-c="${esc(s.code)}"><span class="d" style="background:${colour(metric, annual(s))}"></span><span class="n" title="${esc(s.name)}">${esc(s.name)}</span>${spark(s)}${right}</li>`;
    const ys = vs.map((s) => [s, siteYoy.get(s.code)] as const).filter((x): x is readonly [SiteYear, number] => x[1] !== undefined).sort((a, b) => a[1] - b[1]);
    const noPrior = year === YEARS[0] ? `<li class="na">n/a: ${year} is the first year in the data, so there is no prior year to compare</li>` : '<li class="na">No site with data in both years</li>';
    $('best').innerHTML = r.slice(0, 6).map(([s, v]) => li(s, `<span class="v">${v.toFixed(1)}</span>${yhtml(siteYoy.get(s.code))}`)).join('') || '<li class="na">No data</li>';
    $('worst').innerHTML = r.slice(-6).reverse().map(([s, v]) => li(s, `<span class="v">${v.toFixed(1)}</span>${yhtml(siteYoy.get(s.code))}`)).join('') || '<li class="na">No data</li>';
    $('improved').innerHTML = ys.filter((x) => x[1] < 0).slice(0, 6).map(([s, d]) => li(s, yhtml(d))).join('') || noPrior;
    $('worsened').innerHTML = ys.filter((x) => x[1] > 0).slice(-6).reverse().map(([s, d]) => li(s, yhtml(d))).join('') || noPrior;
    document.querySelectorAll<HTMLElement>('.rank li[data-c]').forEach((e) => {
      e.onclick = () => { pickSite(e.dataset.c!); };
      e.onkeydown = (ev) => { if (ev.key === 'Enter') pickSite(e.dataset.c!); };
    });
  };

  const renderLocal = () => {
    renderMap();
    renderBands();
    renderRanks();
  };

  let kpiRequest = 0;
  const renderKpis = async () => {
    const request = ++kpiRequest;
    $('kpis').setAttribute('aria-busy', 'true');
    const m = metric;
    const calcs = [item(ITEMS.sites), item(m.mean), item(ITEMS.meanDaqi), item(ITEMS.shareModerate), item(ITEMS.daysHigh), ...(m.above ? [item(m.above)] : []), ...(m.aboveShare ? [item(m.aboveShare)] : [])];
    const [t, strip] = await Promise.all([
      runQuery(app, { dimensions: [], calculations: calcs, filters: filters() }),
      runQuery(app, { dimensions: [raw(K.month, 'month')], calculations: [item(ITEMS.meanDaqi)], filters: filters(), limit: 20 }),
    ]);
    if (request !== kpiRequest) return;
    const row = t.rows[0] ?? [];
    const n = (i: number) => toNumber(row[i]);
    const sel = selectedSite();
    const withData = sites.filter((s) => annual(s) !== undefined);
    const over = m.who ? withData.filter((s) => annual(s)! > m.who!).length : undefined;
    const cards: [string, string][] = [
      [`${int.format(n(0) ?? 0)}`, `sites reporting in ${year}${sel ? ' (selected site)' : ''}; ${withData.length} with ${FULL_YEAR_DAYS}+ valid ${m.short} days`],
      [fmt(n(1), m.key), `mean ${m.short} across site-days${m.key === 'daqi' ? ' (daily index)' : ''}`],
      [yhtml(networkYoy.value), `${networkYoy.label || 'change'} (lower is better)`],
      [n(3) === undefined ? 'n/a' : `${(n(3)! * 100).toFixed(1)}%`, 'site-days at Moderate DAQI or worse'],
      [`${int.format(n(4) ?? 0)} <small>site-days</small>`, `at DAQI High or worse (index ≥ 7)${year > YEARS[0] ? ` &middot; ${yfmt(networkYoy.high)} vs ${year - 1}` : ''}`],
      ...(m.above
        ? [[`${int.format(n(5) ?? 0)} <small>site-days${m.aboveShare && n(6) !== undefined ? ` (${(n(6)! * 100).toFixed(1)}%)` : ''}</small>`, `daily ${m.short} above the ${m.aboveLabel}`] as [string, string]]
        : []),
      [over === undefined ? '–' : `${Math.round((over / Math.max(withData.length, 1)) * 100)}%`, over === undefined ? `no WHO annual guideline for ${m.short}` : `sites above the WHO annual guideline (${m.who} µg/m³)`],
    ];
    $('kpis').innerHTML = cards.map((c) => `<div class="kpi"><b>${c[0]}</b><span>${c[1]}</span></div>`).join('');
    $('kpis').setAttribute('aria-busy', 'false');

    // Breathe: the network typical DAQI.
    const a = n(2);
    $('breathe').innerHTML = `<span class="big">${a === undefined ? '–' : a.toFixed(1)}</span><div class="btx">${sel ? 'Selected site' : 'Network'} typical DAQI, ${year}<strong>${a === undefined ? 'n/a' : daqiWord(a)}</strong>${int.format(n(0) ?? 0)} sites in view<div class="scale">${DAQI.slice(1).map((x, i) => `<i class="${a !== undefined && Math.round(a) === i + 1 ? 'on' : ''}" style="background:${x}"></i>`).join('')}</div></div>`;

    // Monthly strip.
    const byMonth = new Map(strip.rows.map((r) => [Number(r[0]), toNumber(r[1])]));
    $('striph').textContent = `${sel ? 'Selected site' : valuesOf(K.region).length + valuesOf(K.siteType).length ? 'Sites in view:' : 'Network'} mean DAQI by month, ${year}`;
    $('strip').innerHTML = `<div class="months">${MONTHS.map((mo, j) => {
      const v = byMonth.get(j + 1);
      return `<div class="mcell${v === undefined ? ' na' : v >= 7.5 ? ' dk' : ''}" style="background:${colour(METRICS[0]!, v)}" title="${mo} ${year}: ${v === undefined ? 'n/a' : v.toFixed(2)}"><span class="tt">${v === undefined ? '–' : v.toFixed(1)}</span>${mo}</div>`;
    }).join('')}</div>`;
  };

  /* --- site detail ----------------------------------------------------------------------------- */
  let detailRequest = 0;
  const renderDetail = async () => {
    const code = selectedSite();
    const host = $('detail');
    if (!code) {
      for (const [id, o] of objects) if (id.startsWith('detailtable') && o.mounted) void o.hide();
      host.innerHTML = '<div class="empty">Click a monitoring site on the map or in the rankings to see its pollutant trends against WHO guideline levels.</div>';
      return;
    }
    const request = ++detailRequest;
    const s = sites.find((x) => x.code === code);
    const tm = METRICS.find((m) => m.key === detailTab) ?? METRICS[1]!;
    const siteFilter = { fieldKey: K.siteCode, operator: 'inList', values: [{ dataType: 'string', valueString: code }] };
    const [siteSeries, net] = await Promise.all([
      runQuery(app, { dimensions: [raw(K.year, 'year'), raw(K.month, 'month')], calculations: [...METRICS.slice(1).map((m) => item(m.mean))], filters: [siteFilter], limit: 200 }),
      runQuery(app, { dimensions: [raw(K.year, 'year'), raw(K.month, 'month')], calculations: [item(tm.mean)], filters: [], limit: 200 }),
    ]);
    if (request !== detailRequest) return;
    const idx = (r: readonly unknown[]) => (Number(r[0]) - YEARS[0]) * 12 + Number(r[1]) - 1;
    const N = YEARS.length * 12;
    const series = (t: Table, col: number) => {
      const a: (number | undefined)[] = Array(N).fill(undefined);
      for (const r of t.rows) a[idx(r)] = toNumber(r[col]);
      return a;
    };
    const avail = METRICS.slice(1).filter((_m, i) => series(siteSeries, 2 + i).some((v) => v !== undefined));
    if (!avail.some((m) => m.key === detailTab) && avail[0]) {
      detailTab = avail[0].key;
      if (detailTab !== tm.key) return renderDetail();
    }
    const ser = series(siteSeries, 2 + METRICS.slice(1).indexOf(tm));
    const netSer = series(net, 2);
    const W = 900, H = 280, pl = 44, pr = 12, pt = 12, pb = 26;
    const all = [...ser, ...netSer].filter((v): v is number => v !== undefined);
    const who = tm.who;
    const mx = Math.max(...all, who ?? 0) * 1.1 || 10;
    const X = (i: number) => pl + (i * (W - pl - pr)) / (N - 1), Y = (v: number) => pt + (H - pt - pb) * (1 - v / mx);
    const path = (a: (number | undefined)[]) => {
      let d = '', pen = false;
      a.forEach((v, i) => {
        if (v === undefined) { pen = false; return; }
        d += `${pen ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`;
        pen = true;
      });
      return d;
    };
    let g = '';
    for (let t = 0; t <= 4; t += 1) {
      const v = (mx * t) / 4;
      g += `<line x1="${pl}" x2="${W - pr}" y1="${Y(v)}" y2="${Y(v)}" stroke="currentColor" opacity=".12"/><text x="${pl - 6}" y="${Y(v) + 4}" text-anchor="end">${v.toFixed(0)}</text>`;
    }
    for (const y of YEARS) g += `<text x="${X((y - YEARS[0]) * 12 + 5.5)}" y="${H - 6}" text-anchor="middle">${y}</text>`;
    const y0 = (year - YEARS[0]) * 12;
    const hl = `<rect x="${X(y0)}" y="${pt}" width="${X(y0 + 11) - X(y0)}" height="${H - pt - pb}" fill="#1d4e89" opacity=".06"/>`;
    const whoLine = who ? `<line x1="${pl}" x2="${W - pr}" y1="${Y(who)}" y2="${Y(who)}" stroke="#a8322a" stroke-width="1.6" stroke-dasharray="6 4"/><text x="${W - pr - 4}" y="${Y(who) - 5}" text-anchor="end" style="fill:#a8322a">WHO annual guideline ${who}</text>` : '';
    const a = s ? annual(s) : undefined;
    host.innerHTML = `<div class="dh"><h3>${esc(s?.name ?? code)}</h3><span>${esc(s?.type ?? '')} &middot; ${esc(s?.region ?? '')} &middot; ${esc(code)} &middot; <button type="button" class="link" id="clearsite">Clear site</button><button class="menu" type="button" aria-label="Options for site detail">&hellip;</button></span></div>
 <div class="note">${year}: ${NAME[metric.key]} ${fmt(a, metric.key)} &middot; ${year > YEARS[0] ? `vs ${year - 1}: ${yhtml(siteYoy.get(code))}` : 'first year in the data'}${a !== undefined && metric.key === 'daqi' ? ` &middot; ${daqiWord(a)} on a typical day` : ''}</div>
 <div class="tabs" role="tablist">${avail.map((m) => `<button type="button" role="tab" aria-selected="${m.key === tm.key}" class="${m.key === tm.key ? 'on' : ''}" data-t="${m.key}">${NAME[m.key]}</button>`).join('')}</div>
 <svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Monthly ${NAME[tm.key]} trend for ${esc(s?.name ?? code)}">${hl}${g}${whoLine}<path d="${path(netSer)}" fill="none" stroke="#8a857c" stroke-width="1.4" stroke-dasharray="3 3"/><path class="ln" d="${path(ser)}"/></svg>
 <div class="note">Solid: monthly mean ${NAME[tm.key]} (&micro;g/m&sup3;) at this site &middot; grey dashed: all-site average &middot; shaded: selected year${who ? '' : ' &middot; no WHO annual guideline for ozone'}</div>
 <h4 class="subh">${NAME[tm.key]} by year at this site <small>Astrato table, governed measures</small></h4><div class="vizhost vizhost--table" id="detailtable"></div>`;
    host.querySelectorAll<HTMLButtonElement>('.tabs button').forEach((b) => {
      b.onclick = () => { detailTab = b.dataset.t as MetricKey; void renderDetail(); };
    });
    $('clearsite').onclick = () => setValues(K.siteCode, []);
    mount($('detailtable'), detailTableSpec(tm), 'The site table');
  };

  /* --- the trend group mirrors every non-year selection ------------------------------------- */
  selections.setSelectionMode?.('manual', TREND_GROUP);
  const mirrored = new Set<string>();
  const mirrorToTrend = () => {
    const others = applied().filter((s) => selectionKey(s) !== K.year && selectionKey(s) !== undefined);
    const keep = new Set(others.map((s) => selectionKey(s)!));
    for (const k of [...mirrored]) {
      if (keep.has(k)) continue;
      selections.removeSelection(TREND_GROUP, { fieldKey: k } as never);
      mirrored.delete(k);
    }
    for (const s of others) {
      const k = selectionKey(s)!;
      selections.selectValues(TREND_GROUP, { fieldKey: k, field: { fieldKey: k }, operator: 'inList', values: s.values } as never);
      mirrored.add(k);
    }
    selections.applyPendingSelections(TREND_GROUP);
  };

  /* --- refresh ---------------------------------------------------------------------------------- */
  let refreshId = 0;
  let lastScope = '[[],[]]';
  const refresh = async () => {
    const id = ++refreshId;
    $('yl').textContent = String(year);
    ($('year') as HTMLInputElement).value = String(year);
    const region = valuesOf(K.region)[0];
    $('navyear').textContent = `${year}${region ? ` · ${unescapeHtml(String(region))}` : ''}`;
    $('dbh').textContent = metric.key === 'daqi' ? `Site-days by DAQI band, ${year}` : `Site-days by daily ${metric.short} vs WHO, ${year}`;
    $('dbnote').textContent = metric.key === 'daqi' ? 'Stored dimension DAQI Band · measure Site-Days' : `Stored bucketed dimension ${metric.bandDimension} (multiples of the ${metric.aboveLabel}) · measure Site-Days`;
    try {
      await Promise.all([loadSites(metric), loadYoy(metric, year)]);
      if (id !== refreshId) return;
      renderLocal();
      const scope = JSON.stringify([valuesOf(K.region), valuesOf(K.siteType)]);
      if (scope !== lastScope) {
        lastScope = scope;
        siteMap.fit(valuesOf(K.region).length + valuesOf(K.siteType).length === 0);
      }
      await renderKpis();
      await renderDetail();
    } catch (error) {
      console.error(error);
      toast('Some figures could not load.', 'error');
    }
  };

  /* --- controls ----------------------------------------------------------------------------- */
  const setYear = (y: number) => {
    year = y;
    selections.selectValues(GROUP, { fieldKey: K.year, field: { fieldKey: K.year }, operator: 'inList', values: [y] } as never);
    selections.applyPendingSelections(GROUP);
  };
  ($('metric') as HTMLSelectElement).onchange = (e) => {
    metric = METRICS.find((m) => m.key === (e.target as HTMLSelectElement).value) ?? METRICS[0]!;
    bandFilter = '';
    mount($('daybands'), dayBandSpec(metric), 'Site-days by band');
    void refresh();
  };
  let yearTimer: number | undefined;
  ($('year') as HTMLInputElement).oninput = (e) => {
    const y = Number((e.target as HTMLInputElement).value);
    $('yl').textContent = String(y);
    window.clearTimeout(yearTimer);
    yearTimer = window.setTimeout(() => setYear(y), 250);
  };
  let timer: number | undefined;
  $('play').onclick = () => {
    if (timer) {
      window.clearInterval(timer);
      timer = undefined;
      $('play').innerHTML = '&#9654;';
      return;
    }
    $('play').innerHTML = '&#10074;&#10074;';
    const step = () => {
      const next = year >= 2025 ? 2019 : year + 1;
      setYear(next);
      if (next === 2025) {
        window.clearInterval(timer);
        timer = undefined;
        $('play').innerHTML = '&#9654;';
      }
    };
    step();
    timer = window.setInterval(step, reduce ? 2500 : 2200);
  };
  ($('region') as HTMLSelectElement).onchange = (e) => setValues(K.region, (e.target as HTMLSelectElement).value ? [(e.target as HTMLSelectElement).value] : []);
  ($('stype') as HTMLSelectElement).onchange = (e) => setValues(K.siteType, (e.target as HTMLSelectElement).value ? [(e.target as HTMLSelectElement).value] : []);
  $('reset').onclick = () => {
    bandFilter = '';
    for (const k of [K.region, K.siteType, K.siteCode]) selections.removeSelection(GROUP, { fieldKey: k } as never);
    selections.applyPendingSelections(GROUP);
    renderLocal();
  };

  // Filter options from the layer itself.
  void runQuery(app, { dimensions: [raw(K.region, 'region')], calculations: [], filters: [], limit: 100 }).then((t) => {
    for (const r of t.rows.map((x) => String(x[0])).sort()) ($('region') as HTMLSelectElement).append(new Option(unescapeHtml(r), r));
  });
  void runQuery(app, { dimensions: [raw(K.siteType, 'type')], calculations: [], filters: [], limit: 100 }).then((t) => {
    for (const r of t.rows.map((x) => String(x[0])).sort()) ($('stype') as HTMLSelectElement).append(new Option(r, r));
  });

  /* --- applied selections -------------------------------------------------------------------- */
  let lastSite: string | undefined;
  const onApplied = () => {
    const y = Number(valuesOf(K.year)[0]);
    if (!Number.isFinite(y) || !(YEARS as readonly number[]).includes(y)) {
      setYear(year); // the page is always one year: "Clear all" puts it back
      return;
    }
    year = y;
    ($('region') as HTMLSelectElement).value = String(valuesOf(K.region)[0] ?? '');
    ($('stype') as HTMLSelectElement).value = String(valuesOf(K.siteType)[0] ?? '');
    mirrorToTrend();
    const site = selectedSite();
    if (site && site !== lastSite) {
      siteMap.focus(site);
      if (lastSite === undefined || site !== lastSite) $('detail').scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest' });
    }
    if (!site && lastSite) lastScope = ''; // re-fit the map once the site is cleared
    lastSite = site;
    void refresh();
  };
  selectionBar.onApplied(onApplied);
  // Deep links: ?metric=no2&year=2019&site=MY1 open the page in that state.
  const params = new URLSearchParams(location.search);
  const linked = METRICS.find((m) => m.key === params.get('metric'));
  if (linked) {
    metric = linked;
    ($('metric') as HTMLSelectElement).value = linked.key;
  }
  const linkedYear = Number(params.get('year'));
  setYear((YEARS as readonly number[]).includes(linkedYear) ? linkedYear : DEFAULT_YEAR);
  if (params.get('site')) setValues(K.siteCode, [params.get('site')!]);
  mount($('daybands'), dayBandSpec(metric), 'Site-days by band');

  /* --- sticky nav active state --------------------------------------------------------------- */
  const links = [...document.querySelectorAll<HTMLAnchorElement>('.snav a')];
  const io = new IntersectionObserver(
    (es) => es.forEach((e) => { if (e.isIntersecting) links.forEach((a) => a.classList.toggle('on', a.getAttribute('href') === `#${e.target.id}`)); }),
    { rootMargin: '-40% 0px -55% 0px' },
  );
  links.forEach((a) => { const t = document.querySelector(a.getAttribute('href')!); if (t) io.observe(t); });
  window.addEventListener('resize', () => siteMap.invalidate());

  /* --- object menu: show as table, export CSV ------------------------------------------------- */
  const menu = createContextMenu();
  const dialog = document.createElement('dialog');
  dialog.className = 'data-dialog';
  document.body.append(menu.element, dialog);
  const siteTable = (rows: readonly (readonly [SiteYear, number | undefined])[], valueLabel: string): Table => ({
    columns: ['Site', 'Site code', 'Site type', 'Region', valueLabel],
    rows: rows.map(([s, v]) => [s.name, s.code, s.type, s.region, v ?? null]),
  });
  const objectData = (id: string): { title: string; query: () => Promise<Table> } | undefined => {
    const label = `${metric.short} ${year}`;
    const ranked = () => visible().map((s) => [s, annual(s)] as const).filter((x) => x[1] !== undefined).sort((a, b) => a[1]! - b[1]!);
    const yoyRows = () => visible().map((s) => [s, siteYoy.get(s.code)] as const).filter((x) => x[1] !== undefined).sort((a, b) => a[1]! - b[1]!);
    switch (id) {
      case 'map':
      case 'sitebands':
        return { title: `Sites ${label}`, query: async () => siteTable(visible().map((s) => [s, annual(s)] as const), `${metric.short} annual mean`) };
      case 'best':
        return { title: `Cleanest sites ${label}`, query: async () => siteTable(ranked().slice(0, 6), `${metric.short} annual mean`) };
      case 'worst':
        return { title: `Most polluted sites ${label}`, query: async () => siteTable(ranked().slice(-6).reverse(), `${metric.short} annual mean`) };
      case 'improved':
      case 'worsened':
        return { title: `${metric.short} change vs ${year - 1} by site`, query: async () => siteTable(yoyRows(), `${metric.yoy} (ratio)`) };
      case 'strip':
        return { title: `Mean DAQI by month ${year}`, query: () => runQuery(app, { dimensions: [raw(K.month, 'Month')], calculations: [item(ITEMS.meanDaqi)], filters: filters(), limit: 20 }) };
      case 'daybands':
        return { title: `Site-days by band ${label}`, query: () => runQuery(app, { dimensions: [{ itemKey: catalog.dimension(metric.bandDimension).key }], calculations: [item(ITEMS.siteDays)], filters: filters(), limit: 20 }) };
      case 'detail':
        return { title: `Site ${selectedSite() ?? ''} by year`, query: () => runQuery(app, { dimensions: [raw(K.year, 'Year')], calculations: METRICS.map((m) => item(m.mean)), filters: filters(K.year), limit: 20 }) };
      default:
        return undefined;
    }
  };
  const slug = (text: string) => text.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const showTable = async (title: string, query: () => Promise<Table>) => {
    dialog.innerHTML = `<div class="data-dialog__head"><h2>${esc(title)}</h2><button type="button" class="link">Close</button></div><div class="data-dialog__body">Loading…</div>`;
    dialog.querySelector('button')!.onclick = () => dialog.close();
    dialog.showModal();
    try {
      const t = await query();
      dialog.querySelector('.data-dialog__body')!.innerHTML = `<table><thead><tr>${t.columns.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${t.rows.filter((r) => r[0] !== null && r[0] !== undefined && r[0] !== '').map((r) => `<tr>${r.map((v) => `<td>${v === null || v === undefined ? '' : typeof v === 'number' && !Number.isInteger(v) ? v.toFixed(Math.abs(v) < 1 ? 3 : 1) : esc(String(v))}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    } catch (error) {
      console.error(error);
      dialog.querySelector('.data-dialog__body')!.textContent = 'The data could not be loaded.';
    }
  };
  const openMenu = (x: number, y: number, host: HTMLElement) => {
    const data = objectData(host.dataset.objectId ?? '');
    if (!data) return;
    const items: MenuItem[] = [
      { label: 'Show as table', run: () => showTable(data.title, data.query) },
      { label: 'Export data as CSV', run: async () => { download(`${slug(data.title)}.csv`, toCsv(await data.query()), 'text/csv'); toast('CSV exported'); } },
      { label: 'Export image', disabled: true, title: 'Not available in this App yet' },
    ];
    menu.open({ x, y }, items);
  };
  document.addEventListener('click', (event) => {
    const trigger = (event.target as Element | null)?.closest?.<HTMLButtonElement>('.menu');
    const host = trigger?.closest<HTMLElement>('[data-object-id]');
    if (!trigger || !host) return;
    const box = trigger.getBoundingClientRect();
    openMenu(box.left, box.bottom, host);
  });
  document.addEventListener('contextmenu', (event) => {
    const host = (event.target as Element | null)?.closest?.<HTMLElement>('[data-object-id]');
    if (!host || host.id === 'mapsec' || (event.target as Element).closest('#map')) return;
    event.preventDefault();
    openMenu(event.clientX, event.clientY, host);
  });

  (window as unknown as { __air: unknown }).__air = { selections, query: (q: Record<string, unknown>) => runQuery(app, q), K, sites: () => sites, yoy: () => networkYoy };
};
