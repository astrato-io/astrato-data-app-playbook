/**
 * Tideline: river levels and flood warnings across England, driven by the semantic layer
 * "UK River Levels and Flood Warnings" through the Astrato runtime.
 *
 * Every filter on the page is a selection in one selection group (runtime.ts GROUP): the day
 * picker, the river/catchment/band/trend filters, the bucket rows, a click on a map marker and a
 * click on a mounted chart. The app's own queries read the applied selections and pass them as
 * filters; the mounted @astrato/visualizations objects apply them themselves.
 */

import 'leaflet/dist/leaflet.css';
import L from 'leaflet';

import { BANDS, COLOURS, DIM, MEAS, SOURCE, TRENDS } from './config';
import { createContextMenu, type MenuItem } from './context-menu';
import type { Catalog } from './fields';
import { createRuntime, dimensionEntry, measureEntry, MountedObject, type ObjectSpec } from './objects';
import { calculationFor, dimensionFor, download, runQuery, selectionFilters, toCsv, toNumber, type Table } from './queries';
import { GROUP, selectionKey, type AstratoApp, type SelectionLike } from './runtime';
import { createSelectionBar } from './selections';

const esc = (value: unknown): string =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
const cm = (x: number): string => `${x >= 0 ? '+' : ''}${(x * 100).toFixed(1)} cm`;
const pct = (x: number): string => `${x >= 0 ? '+' : ''}${(x * 100).toFixed(1)}%`;
const int = (x: number | undefined): string => (x === undefined ? 'n/a' : Math.round(x).toLocaleString('en-GB'));
const reduceMotion = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A Reading Day comes back as epoch milliseconds (UTC midnight) or as an ISO string. */
const dayKey = (raw: unknown): string => {
  if (raw && typeof raw === 'object' && 'valueDate' in raw) return String((raw as { valueDate: unknown }).valueDate).slice(0, 10);
  if (typeof raw === 'number') return new Date(raw).toISOString().slice(0, 10);
  return String(raw ?? '').slice(0, 10);
};
const dayLabel = (key: string, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }): string =>
  new Date(`${key}T00:00:00Z`).toLocaleDateString('en-GB', { ...opts, timeZone: 'UTC' });

const BRAND = `<svg width="36" height="36" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="6" fill="#13365a"/><path d="M4 13q4-4 6 0t6 0 6 0 6 0" fill="none" stroke="#f7f4ee" stroke-width="2.2" stroke-linecap="round"/><path d="M4 21q4-4 6 0t6 0 6 0 6 0" fill="none" stroke="#5fb3b8" stroke-width="2.2" stroke-linecap="round"/></svg>`;

const PAGE = `
<header class="hero" id="overview">
  <div class="wrap">
    <div>
      <div class="brand">${BRAND}<div><div class="eyebrow">England &middot; river levels</div><h1>Tideline</h1></div></div>
      <p class="lede">River levels and flood warnings across England, from Environment Agency open data.</p>
      <div class="stamp" id="stamp">Loading from the semantic layer&hellip;</div>
      <div class="status" id="status" hidden><i></i><span></span></div>
    </div>
    <section class="kpis" id="kpis" aria-label="Key figures" aria-busy="true"></section>
  </div>
  <div class="tide" aria-hidden="true">
    <svg class="w2" viewBox="0 0 2880 28" preserveAspectRatio="none"><path d="M0 14 Q180 4 360 14 T720 14 T1080 14 T1440 14 T1800 14 T2160 14 T2520 14 T2880 14 V28 H0Z" fill="#13365a"/></svg>
    <svg class="w1" viewBox="0 0 2880 28" preserveAspectRatio="none"><path d="M0 18 Q240 8 480 18 T960 18 T1440 18 T1920 18 T2400 18 T2880 18 V28 H0Z" fill="#f7f4ee"/></svg>
  </div>
</header>
<nav class="sec" aria-label="Sections"><div class="wrap">
  <a href="#explore">Map</a><a href="#detail-sec">Station</a><a href="#movers-sec">Movers</a><a href="#buckets-sec">Buckets</a><a href="#rivers-sec">Rivers</a><a href="#warnings-sec">Warnings</a><a href="#about">About the data</a>
  <span class="sp"></span><span class="ct" id="navct"></span>
</div></nav>
<main class="wrap">
  <div class="note"><b>Time comparisons:</b> the Snowflake snapshot holds 7 complete UTC days of hourly readings and no earlier history, so there is no year-on-year or week-on-week figure. Every change on this page is <b>day over day</b>: a station's daily mean level against its own previous day (a day needs 12+ hourly readings), plus the layer's governed <b>latest day vs previous day</b> comparison of the average level. Percentages only where the earlier day is at least 0.1 m.</div>
  <section id="explore">
    <div class="sh"><h2>Explore stations</h2><p id="count" role="status"></p></div>
    <div class="card controls">
      <div class="scrub" aria-label="Day over day">
        <div class="lab">Day over day<b id="dLab"></b></div>
        <div class="days" id="days" role="group" aria-label="Choose day"></div>
        <div class="arrows"><button id="dPrev" type="button" aria-label="Previous day">&lsaquo;</button><button id="dNext" type="button" aria-label="Next day">&rsaquo;</button></div>
      </div>
      <p class="muted" style="margin:-8px 0 0">Daily mean level (UTC day) vs the day before, from the layer's Station Days view. Picking a day filters every figure below.</p>
      <div class="filters" aria-label="Filters">
        <label>River<input id="fRiver" list="rivers" placeholder="All rivers" autocomplete="off"></label>
        <datalist id="rivers"></datalist>
        <label>Catchment<select id="fCatch"><option value="">All catchments</option></select></label>
        <label>Level band<select id="fBand"><option value="">All bands</option>${BANDS.map(([b]) => `<option>${esc(b)}</option>`).join('')}</select></label>
        <label>Day-over-day trend<select id="fTr"><option value="">All</option>${TRENDS.map(([t]) => `<option>${esc(t)}</option>`).join('')}</select></label>
        <label>Colour map by<select id="fMode"><option value="band">Level vs typical range</option><option value="dod">Day-over-day change</option></select></label>
        <button id="reset" type="button" class="btn-ghost">Reset filters</button>
      </div>
      <div class="chips" id="chips"></div>
    </div>
  </section>
  <section class="grid">
    <div class="mapwrap">
      <div id="map" role="application" aria-label="Map of river level stations"></div>
      <div class="legend" id="legend"></div>
    </div>
    <div class="side">
      <div class="card" id="detail-sec" data-card="Station detail"><div id="detail"><h3>Station detail</h3><div class="empty"><svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="7" fill="#1d70b8" stroke="#fff" stroke-width="2"/><circle cx="20" cy="20" r="14" fill="none" stroke="#cfc8ba"/></svg><div>Select a station on the map, or a mover below,<br>to filter the page to it and see its 7-day hourly level against its typical range.</div></div></div></div>
      <div class="card" id="movers-sec" data-card="Biggest daily movers"><h3>Biggest daily movers</h3><p class="sub" id="mvLab"></p><div id="movers"></div></div>
    </div>
  </section>
  <section class="row3">
    <div class="card" id="buckets-sec" data-card="Stations by bucket"><h3>Stations by bucket</h3><p class="sub">Stored bucketed dimensions. Click a row to filter; click again to clear.</p><div id="buckets"></div></div>
    <div class="card" id="rivers-sec" data-card="Top rising rivers"><h3>Top rising rivers</h3><p class="sub">Median day-over-day change of a river's stations (stored measure). Click a bar to filter the page.</p><div class="chart-host" id="riversChart"></div></div>
    <div class="card" id="warnings-sec" data-card="Flood warnings"><h3>Flood warnings</h3><p class="sub">As listed by the Environment Agency at download time.</p><div id="warnings"></div></div>
  </section>
  <section class="card" id="table-sec" data-card="Stations in view"><div class="sh" style="margin:0"><h3>Stations in view</h3><p class="muted">Mounted Astrato table: daily mean and change for the stations and day in view. Right-click any card for CSV.</p></div><div class="chart-host chart-host--table" id="stationTable"></div></section>
</main>
<footer id="about"><div class="wrap">
<p>Contains Environment Agency information &copy; Environment Agency and database right, under the Open Government Licence v3.0. Source: ${esc(SOURCE)}.</p>
<p>Unofficial data preview, not endorsed by the Environment Agency; do not use it for flood decisions. Check <a href="https://www.gov.uk/check-flooding">gov.uk/check-flooding</a>.</p>
<p>Map tiles &copy; OpenStreetMap contributors (ODbL). Built on the Astrato semantic layer &ldquo;UK River Levels and Flood Warnings&rdquo;.</p>
</div></footer>`;

interface StationRow {
  id: string;
  name: string;
  river: string;
  lat: number;
  lon: number;
  band: string;
  trend: string;
  dod?: number;
  mean?: number;
}

export const runApp = async (app: AstratoApp, catalog: Catalog): Promise<void> => {
  document.getElementById('app')!.innerHTML = PAGE;
  const selections = app.client.hostServices.selections;
  const bar = createSelectionBar(app);
  $('chips').append(bar.element);
  const menu = createContextMenu();
  document.body.append(menu.element);

  const dim = (name: string) => dimensionFor(catalog.dimension(name), name);
  const col = (view: string, name: string) => dimensionFor(catalog.column(view, name), `${view} ${name}`);
  const calc = (name: string) => calculationFor(catalog.measure(name), name);
  const key = (name: string) => catalog.dimension(name).key;
  // Selections and filters use raw column keys: the engine refuses a query filter on a stored
  // dimension's key ([dimension].[Reading Day], [dimension].[Station ID]; HTTP 400, measured
  // 2026-10-06), so each filterable dimension is filtered through the column it is built on.
  const keys = {
    day: catalog.column('Station Days', 'Reading Day').key,
    stationId: catalog.column('Stations', 'Station ID').key,
    river: catalog.column('Stations', 'River').key,
    catchment: catalog.column('Stations', 'Catchment').key,
    band: catalog.column('Station Days', 'Level Band Label').key,
    trend: catalog.column('Station Days', 'Day over Day Trend Label').key,
  };
  /** A selection a mounted chart wrote on a stored dimension, mapped onto its column. */
  const RAW: Record<string, string> = {
    [key(DIM.day)]: keys.day,
    [key(DIM.stationId)]: keys.stationId,
    [key(DIM.river)]: keys.river,
    [key(DIM.catchment)]: keys.catchment,
    [key(DIM.band)]: keys.band,
    [key(DIM.trend)]: keys.trend,
  };

  /** What the page last queried, per card, for the menu's CSV export. */
  const lastTables = new Map<string, Table>();
  const query = async (card: string, q: Record<string, unknown>): Promise<Table> => {
    // The engine returns 200 rows unless asked for more; the map needs every station (about 3,300).
    const table = await runQuery(app, { limit: 10_000, ...q });
    lastTables.set(card, table);
    return table;
  };
  const applied = (): SelectionLike[] =>
    (bar.applied() as SelectionLike[]).map((s) => {
      const k = selectionKey(s);
      return k && RAW[k] ? { fieldKey: RAW[k], values: s.values } : s;
    });
  const filtersExcept = (...drop: string[]): object[] =>
    selectionFilters(applied().filter((s) => !drop.includes(selectionKey(s) ?? '')));
  const valueOf = (fieldKey: string): unknown => applied().find((s) => selectionKey(s) === fieldKey)?.values?.[0];

  const select = (fieldKey: string, value: unknown | null): void => {
    if (value === null || value === undefined || value === '') selections.removeSelection(GROUP, { fieldKey } as never);
    else selections.selectValues(GROUP, { fieldKey, field: { fieldKey }, operator: 'inList', values: [value] } as never);
    selections.applyPendingSelections(GROUP);
  };

  // ---- Days: the picker is a Reading Day selection.
  let days: { key: string }[] = [];
  const dayTable = await query('Days', { dimensions: [dim(DIM.day)], calculations: [calc(MEAS.reporting)], filters: [] });
  days = dayTable.rows.map((r) => ({ key: dayKey(r[0]) })).sort((a, b) => a.key.localeCompare(b.key));
  $('days').innerHTML = days
    .map((d, i) => `<button type="button" data-i="${i}" ${i ? '' : 'disabled title="No prior day to compare"'}>${dayLabel(d.key, { weekday: 'short' })} ${dayLabel(d.key)}</button>`)
    .join('');
  const currentDayIndex = (): number => {
    const v = valueOf(keys.day);
    if (v === undefined) return days.length - 1;
    const i = days.findIndex((d) => d.key === dayKey(v));
    return i < 0 ? days.length - 1 : i;
  };
  // A date selection is a typed value (level3-orders/src/app.ts); a bare epoch number is refused.
  const setDay = (i: number) => select(keys.day, { dataType: 'date', valueDate: days[Math.max(1, Math.min(days.length - 1, i))]!.key });
  document.querySelectorAll<HTMLButtonElement>('#days button').forEach((b) => (b.onclick = () => setDay(Number(b.dataset.i))));
  $('dPrev').onclick = () => setDay(currentDayIndex() - 1);
  $('dNext').onclick = () => setDay(currentDayIndex() + 1);
  const t0 = days[0]?.key;
  const t1 = days[days.length - 1]?.key;
  $('stamp').innerHTML = `Hourly readings ${t0 ? dayLabel(t0) : ''} to ${t1 ? dayLabel(t1, { day: 'numeric', month: 'short', year: 'numeric' }) : ''} (UTC)<br>Snapshot in Snowflake, not a live feed`;

  // ---- River and catchment lists.
  const lists = await query('Rivers', { dimensions: [dim(DIM.river), dim(DIM.catchment)], calculations: [calc(MEAS.stations)], filters: [] });
  const rivers = [...new Set(lists.rows.map((r) => r[0]).filter((x): x is string => typeof x === 'string' && x !== ''))].sort();
  const catchments = [...new Set(lists.rows.map((r) => r[1]).filter((x): x is string => typeof x === 'string' && x !== ''))].sort();
  $('rivers').innerHTML = rivers.map((r) => `<option value="${esc(r)}">`).join('');
  $('fCatch').insertAdjacentHTML('beforeend', catchments.map((c) => `<option>${esc(c)}</option>`).join(''));
  const fRiver = $<HTMLInputElement>('fRiver');
  fRiver.addEventListener('change', () => {
    const v = fRiver.value.trim();
    const match = rivers.find((r) => r.toLowerCase() === v.toLowerCase());
    select(keys.river, match ?? null);
  });
  $<HTMLSelectElement>('fCatch').onchange = (e) => select(keys.catchment, (e.target as HTMLSelectElement).value || null);
  $<HTMLSelectElement>('fBand').onchange = (e) => select(keys.band, (e.target as HTMLSelectElement).value || null);
  $<HTMLSelectElement>('fTr').onchange = (e) => select(keys.trend, (e.target as HTMLSelectElement).value || null);
  $('reset').onclick = () => {
    for (const k of [keys.river, keys.catchment, keys.band, keys.trend, keys.stationId]) selections.removeSelection(GROUP, { fieldKey: k } as never);
    selections.applyPendingSelections(GROUP);
  };

  // ---- Map.
  let mode: 'band' | 'dod' = 'band';
  const map = L.map('map', { preferCanvas: true, zoomControl: true, scrollWheelZoom: false }).setView([52.7, -1.6], 6);
  map.on('click', () => map.scrollWheelZoom.enable());
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    // OSM's tile servers refuse requests with no Referer; set it per tile so a host that sends no-referrer cannot strip it.
    referrerPolicy: 'strict-origin-when-cross-origin',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 19,
  }).addTo(map);
  const layer = L.layerGroup().addTo(map);
  const areaLayer = L.layerGroup();
  L.control.layers(undefined, { 'Flood warning/alert areas': areaLayer }, { collapsed: false }).addTo(map);

  const bandColour = (b: string) => BANDS.find(([x]) => x === b)?.[1] ?? COLOURS.grey;
  const trendColour = (t: string) => TRENDS.find(([x]) => x === t)?.[1] ?? COLOURS.grey;
  const colour = (s: StationRow) => (mode === 'dod' ? trendColour(s.trend) : bandColour(s.band));
  const radius = (s: StationRow) => {
    if (mode === 'dod') {
      if (s.dod === undefined) return 3;
      const a = Math.abs(s.dod);
      return a > 0.5 ? 8 : a > 0.1 ? 6 : 4;
    }
    return s.band === BANDS[4]![0] ? 7 : s.band === BANDS[0]![0] || s.band === BANDS[3]![0] ? 5 : s.band === BANDS[5]![0] ? 3 : 4;
  };
  const legend = () => {
    const row = (c: string, t: string) => `<div class="r"><i style="background:${c}"></i>${esc(t)}</div>`;
    const i = currentDayIndex();
    $('legend').innerHTML =
      mode === 'dod'
        ? `<div class="lt">Change, ${days[i] ? dayLabel(days[i]!.key) : ''} vs ${days[i - 1] ? dayLabel(days[i - 1]!.key) : ''}</div>${TRENDS.map(([t, c]) => row(c, t)).join('')}`
        : `<div class="lt">Daily mean vs typical range</div>${BANDS.map(([b, c]) => row(c, b)).join('')}`;
  };
  $<HTMLSelectElement>('fMode').onchange = (e) => {
    mode = (e.target as HTMLSelectElement).value as 'band' | 'dod';
    legend();
    drawMarkers();
  };

  let stations: StationRow[] = [];
  const drawMarkers = () => {
    layer.clearLayers();
    const selected = valueOf(keys.stationId);
    [...stations]
      .sort((a, b) => radius(a) - radius(b))
      .forEach((s) => {
        const on = s.id === selected;
        const m = L.circleMarker([s.lat, s.lon], {
          radius: on ? 10 : radius(s),
          weight: on ? 3 : 1.2,
          color: on ? COLOURS.navy : '#ffffff',
          fillColor: colour(s),
          fillOpacity: 1,
        });
        m.on('click', () => select(keys.stationId, on ? null : s.id));
        m.bindTooltip(`${esc(s.name)}${s.river ? ` &middot; ${esc(s.river)}` : ''}${s.dod !== undefined ? ` &middot; ${cm(s.dod)}` : ''}`);
        layer.addLayer(m);
      });
  };

  let mapRequest = 0;
  const refreshStations = async () => {
    const request = ++mapRequest;
    // The station filter is left out so every marker stays on the map; the selected one is ringed.
    const table = await query('Stations', {
      dimensions: [dim(DIM.stationId), dim(DIM.station), dim(DIM.river), col('Stations', 'Lat'), col('Stations', 'Lon'), dim(DIM.band), dim(DIM.trend)],
      calculations: [calc(MEAS.avgDod), calc(MEAS.meanLevel)],
      filters: filtersExcept(keys.stationId),
    });
    if (request !== mapRequest) return;
    stations = table.rows
      .map((r) => ({
        id: String(r[0]),
        name: String(r[1] ?? r[0]),
        river: typeof r[2] === 'string' ? r[2] : '',
        lat: toNumber(r[3]) ?? NaN,
        lon: toNumber(r[4]) ?? NaN,
        band: String(r[5] ?? ''),
        trend: String(r[6] ?? ''),
        dod: toNumber(r[7]),
        mean: toNumber(r[8]),
      }))
      .filter((s) => Number.isFinite(s.lat) && Number.isFinite(s.lon));
    const txt = `${stations.length.toLocaleString('en-GB')} stations shown`;
    $('count').textContent = txt;
    $('navct').textContent = txt;
    drawMarkers();
    if ((valueOf(keys.river) || valueOf(keys.catchment)) && stations.length)
      map.fitBounds(L.latLngBounds(stations.map((s) => [s.lat, s.lon] as [number, number])).pad(0.15), { maxZoom: 12 });
    movers();
  };

  // ---- Movers, from the station rows.
  const movers = () => {
    const i = currentDayIndex();
    $('mvLab').textContent = `${days[i] ? dayLabel(days[i]!.key) : ''} vs ${days[i - 1] ? dayLabel(days[i - 1]!.key) : ''}, change in daily mean level`;
    const v = stations.filter((s) => s.dod !== undefined);
    const up = [...v].sort((a, b) => b.dod! - a.dod!).slice(0, 5);
    const dn = [...v].sort((a, b) => a.dod! - b.dod!).slice(0, 5);
    const mx = Math.max(0.01, ...up.concat(dn).map((s) => Math.abs(s.dod!)));
    const row = (s: StationRow) =>
      `<div class="rise" data-id="${esc(s.id)}" role="button" tabindex="0" title="${esc(s.name)}${s.river ? ` · ${esc(s.river)}` : ''}"><span class="nm">${esc(s.name)}</span><span class="sb"><i style="width:${Math.max(4, (Math.abs(s.dod!) / mx) * 100)}%;background:${trendColour(s.trend)}"></i></span><b>${cm(s.dod!)}</b></div>`;
    $('movers').innerHTML = v.length
      ? `<div class="rk"><div><h4>Risers</h4>${up.map(row).join('')}</div><div><h4>Fallers</h4>${dn.map(row).join('')}</div></div>`
      : '<div class="empty">No stations have readings on both days within this filter.</div>';
    lastTables.set('Biggest daily movers', { columns: ['Station', 'River', 'Day over day change (m)'], rows: up.concat(dn).map((s) => [s.name, s.river, s.dod]) });
    document.querySelectorAll<HTMLElement>('#movers .rise').forEach((e) => {
      const go = () => {
        const s = stations.find((x) => x.id === e.dataset.id)!;
        map.setView([s.lat, s.lon], Math.max(map.getZoom(), 10));
        select(keys.stationId, s.id);
        if (innerWidth < 1100) $('detail-sec').scrollIntoView();
      };
      e.onclick = go;
      e.onkeydown = (k) => {
        if (k.key === 'Enter' || k.key === ' ') {
          k.preventDefault();
          go();
        }
      };
    });
  };

  // ---- KPIs.
  const kpis = async () => {
    const i = currentDayIndex();
    const dlab = `${days[i] ? dayLabel(days[i]!.key) : ''} vs ${days[i - 1] ? dayLabel(days[i - 1]!.key) : ''}`;
    const [main, gov, warn] = await Promise.all([
      query('Key figures', {
        dimensions: [],
        calculations: [MEAS.reporting, MEAS.medianDod, MEAS.medianDodPct, MEAS.withPair, MEAS.rising, MEAS.falling, MEAS.shareRising, MEAS.shareFalling, MEAS.aboveHigh, MEAS.belowLow, MEAS.withRange].map(calc),
        filters: filtersExcept(),
      }),
      // The governed comparison is anchored at the latest day by its time axis, so the day pick is left out.
      query('Latest day vs previous day', {
        dimensions: [],
        calculations: [MEAS.levelVsPrev, MEAS.levelVsPrevPct, MEAS.reportingVsPrev].map(calc),
        filters: filtersExcept(keys.day),
      }),
      query('Warnings', { dimensions: [], calculations: [MEAS.warningsListed, MEAS.warningsInForce, MEAS.floodAreas].map(calc), filters: [] }),
    ]);
    const n = (main.rows[0] ?? []).map(toNumber);
    const g = (gov.rows[0] ?? []).map(toNumber);
    const w = (warn.rows[0] ?? []).map(toNumber);
    const [reporting, med, medPct, pair, rising, falling, shR, shF, above, below] = n;
    const live = w[1] ?? 0;
    const status = $('status');
    status.hidden = false;
    status.querySelector('span')!.textContent = live ? `${live} warning${live > 1 ? 's' : ''} in force` : 'All clear: no warnings in force';
    (status.querySelector('i') as HTMLElement).style.background = live ? COLOURS.red : COLOURS.green;
    const share = (x?: number) => (x === undefined ? 'n/a' : `${Math.round(x * 100)}%`);
    const k: [string, string, string, string, string | null, boolean][] = [
      ['Day over day', med === undefined ? 'n/a' : cm(med), `${dlab}, median station${medPct === undefined ? '' : `, ${pct(medPct)} (prior day &ge; 0.1 m)`}`, 'Daily mean vs previous day mean', null, true],
      ['Rising / falling', `${share(shR)} / ${share(shF)}`, `${int(pair)} station${pair === 1 ? "" : "s"} with both days; &gt; 10 cm up / down`, '', null, true],
      ['Rising &gt; 10 cm', int(rising), dlab, 'Condition: daily mean &gt; 10 cm above prior day', COLOURS.amber, true],
      ['Above typical high', int(above), 'stations, daily mean on the day', 'Condition: range position &gt; 1', COLOURS.red, true],
      ['Warnings in force', int(live), `${int(w[0])} listed; ${int(w[2])} warning areas`, 'Condition: severity 1 to 3', live ? COLOURS.red : COLOURS.green, true],
      ['Stations reporting', int(reporting), 'with a valid daily mean (12+ hours)', '', null, false],
      ['Below typical low', int(below), 'stations, daily mean on the day', 'Condition: range position &lt; 0', COLOURS.deep, false],
      ['Falling &gt; 10 cm', int(falling), dlab, 'Condition: daily mean &gt; 10 cm below prior day', COLOURS.blue, false],
      [
        'Latest day vs previous day',
        g[0] === undefined ? 'n/a' : cm(g[0]),
        `average daily mean level, ${t1 ? dayLabel(t1) : ''} vs day before${g[1] === undefined ? '' : `, ${pct(g[1])}`}`,
        'Governed period comparison (Reading Day Axis)',
        null,
        false,
      ],
      ['Stations reporting, change', g[2] === undefined ? 'n/a' : `${g[2] >= 0 ? '+' : ''}${int(g[2])}`, 'latest day vs previous day', 'Governed period comparison', null, false],
    ];
    $('kpis').innerHTML = k
      .map(
        ([t, v, sub, cond, c, lead]) =>
          `<div class="kpi${lead ? ' lead' : ''}"><div class="t">${c ? `<i style="background:${c}"></i>` : ''}${t}</div><b>${v}</b><span>${sub}</span>${cond ? `<span class="cond">${cond}</span>` : ''}</div>`,
      )
      .join('');
    $('kpis').setAttribute('aria-busy', 'false');
  };

  // ---- Buckets: two stored bucketed dimensions, each with its stored sort key.
  const buckets = async () => {
    const [b, t] = await Promise.all([
      query('Stations by level band', { dimensions: [dim(DIM.bandOrder), dim(DIM.band)], calculations: [calc(MEAS.reporting)], filters: filtersExcept(keys.band) }),
      query('Stations by day-over-day trend', { dimensions: [dim(DIM.trendOrder), dim(DIM.trend)], calculations: [calc(MEAS.reporting)], filters: filtersExcept(keys.trend) }),
    ]);
    const group = (title: string, fieldKey: string, cats: readonly (readonly [string, string])[], table: Table) => {
      const counts = new Map(table.rows.map((r) => [String(r[1]), toNumber(r[2]) ?? 0]));
      const mx = Math.max(1, ...counts.values());
      const current = valueOf(fieldKey);
      return (
        `<div class="bgh">${title}</div>` +
        cats
          .map(([label, c]) => {
            const v = counts.get(label) ?? 0;
            return `<div class="bk${current === label ? ' on' : ''}" data-f="${esc(fieldKey)}" data-v="${esc(label)}" role="button" tabindex="0" aria-pressed="${current === label}" title="Click to filter"><span>${esc(label)}</span><span class="bt"><i style="width:${(v / mx) * 100}%;background:${c}"></i></span><b>${v.toLocaleString('en-GB')}</b></div>`;
          })
          .join('')
      );
    };
    $('buckets').innerHTML = group('Level vs typical range', keys.band, BANDS, b) + group('Day-over-day trend', keys.trend, TRENDS, t);
    lastTables.set('Stations by bucket', { columns: ['Bucket', 'Value', 'Stations'], rows: [...b.rows.map((r) => ['Level band', r[1], r[2]]), ...t.rows.map((r) => ['Day-over-day trend', r[1], r[2]])] });
    document.querySelectorAll<HTMLElement>('.bk').forEach((e) => {
      const go = () => select(e.dataset.f!, valueOf(e.dataset.f!) === e.dataset.v ? null : e.dataset.v!);
      e.onclick = go;
      e.onkeydown = (k) => {
        if (k.key === 'Enter' || k.key === ' ') {
          k.preventDefault();
          go();
        }
      };
    });
  };

  // ---- Warnings list (the table is tiny and not filtered by stations).
  const warnings = async () => {
    const table = await query('Flood warnings', {
      dimensions: ['Description', 'Severity', 'County', 'Ea Area', 'Time Severity Changed', 'Message'].map((c) => col('Flood Warnings', c)),
      calculations: [calc(MEAS.warningsInForce)],
      filters: [],
    });
    const rows = table.rows;
    const live = rows.filter((r) => (toNumber(r[6]) ?? 0) > 0);
    const ft = (x: unknown) => {
      const d = new Date(`${String(x).replace(' ', 'T')}${/Z|[+-]\d\d:?\d\d$/.test(String(x)) ? '' : 'Z'}`);
      return Number.isNaN(d.getTime()) ? String(x ?? '') : `${d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' })} UTC`;
    };
    $('warnings').innerHTML =
      (live.length
        ? ''
        : `<div class="clear"><svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="15" fill="#2e7d4f"/><path d="M9 16.5l4.5 4.5L23 11.5" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg><div><h4>All clear</h4><p>No flood warnings or alerts in force at download time.</p></div></div>`) +
      (rows.length
        ? `<div class="wl"><div class="bgh">Listed (${rows.length})</div>${rows
            .map(
              (r) =>
                `<div class="warn"><div class="wh"><b>${esc(r[0])}</b></div><div><span class="tag">${esc(r[1])}</span> <span class="tag">${esc(r[2])}</span> <span class="tag">${esc(r[3])}</span></div><div class="m">Changed ${esc(ft(r[4]))}. ${esc(String(r[5] ?? '').replace(/\s+/g, ' ').slice(0, 150))}&hellip;</div></div>`,
            )
            .join('')}</div>`
        : '') +
      `<p class="muted" style="margin:12px 0 0">Warning/alert area centroids can be overlaid on the map (top right); dashed rings mark the areas of listed warnings.</p>`;
    const areas = await query('Flood areas', {
      dimensions: [col('Flood Areas', 'Flood Area ID'), col('Flood Areas', 'Label'), col('Flood Areas', 'County'), col('Flood Areas', 'Lat'), col('Flood Areas', 'Lon')],
      calculations: [calc(MEAS.floodAreas)],
      filters: [],
    });
    const listed = new Set((await query('Warned areas', { dimensions: [col('Flood Warnings', 'Flood Area ID')], calculations: [calc(MEAS.warningsListed)], filters: [] })).rows.map((r) => String(r[0])));
    for (const a of areas.rows) {
      const lat = toNumber(a[3]);
      const lon = toNumber(a[4]);
      if (lat === undefined || lon === undefined) continue;
      const w = listed.has(String(a[0]));
      L.circleMarker([lat, lon], { radius: w ? 9 : 3, color: w ? COLOURS.navy : '#5d6873', weight: w ? 1.5 : 0, dashArray: w ? '3 3' : undefined, fillOpacity: w ? 0.08 : 0.25, fillColor: w ? COLOURS.navy : '#5d6873' })
        .bindTooltip(`${esc(a[1])}${a[2] ? ` (${esc(a[2])})` : ''}${w ? ' &middot; listed warning' : ''}`)
        .addTo(areaLayer);
    }
  };

  // ---- Station detail.
  let detailRequest = 0;
  const detail = async () => {
    const id = valueOf(keys.stationId);
    const request = ++detailRequest;
    if (id === undefined) {
      return;
    }
    const only = [{ fieldKey: keys.stationId, operator: 'inList', values: [{ dataType: 'string', valueString: String(id) }] }];
    const [info, daily] = await Promise.all([
      query('Station', {
        dimensions: [dim(DIM.station), dim(DIM.river), col('Stations', 'Town'), dim(DIM.catchment), col('Station Days', 'Qualifier'), col('Station Days', 'Unit'), col('Station Days', 'Measure'), col('Stations', 'Typical High'), col('Stations', 'Typical Low')],
        calculations: [calc(MEAS.stations)],
        filters: only,
      }),
      query('Station daily means', { dimensions: [dim(DIM.day), dim(DIM.band), dim(DIM.trend)], calculations: [calc(MEAS.meanLevel), calc(MEAS.avgDod)], filters: only }),
    ]);
    const r = info.rows[0];
    if (!r || request !== detailRequest) return;
    const measure = String(r[6] ?? '');
    const hourly = await query('Hourly level', {
      dimensions: [col('Readings', 'Hour Utc')],
      calculations: [calc(MEAS.hourly)],
      filters: [...only, { fieldKey: catalog.column('Readings', 'Measure').key, operator: 'inList', values: [{ dataType: 'string', valueString: measure }] }],
    });
    if (request !== detailRequest) return;
    const hi = toNumber(r[7]);
    const lo = toNumber(r[8]);
    const unit = String(r[5] ?? '');
    const q = String(r[4] ?? '');
    const rng = hi !== undefined && lo !== undefined && hi > lo && (q === 'Stage' || q === 'Downstream Stage');
    const dm = new Map(daily.rows.map((x) => [dayKey(x[0]), { mean: toNumber(x[3]), dod: toNumber(x[4]), band: String(x[1] ?? ''), trend: String(x[2] ?? '') }]));
    const di = currentDayIndex();
    const today = dm.get(days[di]?.key ?? '');
    const pts = hourly.rows
      .map((x) => ({ t: String(x[0]), v: toNumber(x[1]) }))
      .filter((p): p is { t: string; v: number } => p.v !== undefined)
      .sort((a, b) => a.t.localeCompare(b.t));
    const last = pts[pts.length - 1];
    $('detail').innerHTML = `<div class="bgh" style="margin:0">Station &middot; filtering the page</div><h3 style="font-size:20px">${esc(r[0])}</h3><div class="muted">${esc(r[1] || 'River not given')}${r[2] ? ` · ${esc(r[2])}` : ''}${r[3] ? ` · ${esc(r[3])}` : ''}</div>
      <div class="pills"><span class="pill"><i style="background:${bandColour(today?.band ?? '')}"></i>${esc(today?.band || 'No daily mean')}</span>${last ? `<span class="pill">Latest hour <b>${last.v.toFixed(2)}</b> ${esc(unit)}</span>` : ''}<span class="pill"><i style="background:${trendColour(today?.trend ?? '')}"></i>${days[di] ? dayLabel(days[di]!.key) : ''} vs day before: ${today?.dod !== undefined ? cm(today.dod) : 'n/a'}</span><button type="button" class="chip" id="clearStation">Clear station &times;</button></div>
      <div style="position:relative"><svg class="chart" id="chart" viewBox="0 0 520 220" preserveAspectRatio="none" role="img" aria-label="Hourly level, last 7 days"></svg><div class="tip" id="tip"></div></div>
      <div class="muted">${esc(q)} (${esc(unit)}), hourly mean, ${pts.length} hours.${rng ? ` Shaded band: typical range ${lo} to ${hi}.` : ' No typical range published for this measure.'}</div>`;
    $('clearStation').onclick = () => select(keys.stationId, null);
    lastTables.set('Station detail', hourly);
    hourlyChart(pts, rng ? { hi: hi!, lo: lo! } : undefined, unit);
    dayChart(dm, unit);
  };

  const hourlyChart = (pts: { t: string; v: number }[], range: { hi: number; lo: number } | undefined, unit: string) => {
    const c = $('chart') as unknown as SVGSVGElement;
    if (!pts.length) {
      c.innerHTML = '<text x="260" y="110" text-anchor="middle" fill="#8a929a" font-size="12">No hourly readings</text>';
      return;
    }
    const W = 520, H = 220, pl = 40, pb = 22, pt = 10, pr = 70;
    const start = Date.parse(`${days[0]!.key}T00:00:00Z`);
    const hours = days.length * 24;
    const xi = (t: string) => (Date.parse(`${t.replace(' ', 'T').slice(0, 19)}Z`) - start) / 36e5;
    let lo = Math.min(...pts.map((p) => p.v));
    let hi = Math.max(...pts.map((p) => p.v));
    if (range) {
      lo = Math.min(lo, range.lo);
      hi = Math.max(hi, range.hi);
    }
    if (hi - lo < 0.05) {
      hi += 0.03;
      lo -= 0.03;
    }
    const pad = (hi - lo) * 0.08;
    lo -= pad;
    hi += pad;
    const X = (i: number) => pl + (i / (hours - 1)) * (W - pl - pr);
    const Y = (y: number) => H - pb - ((y - lo) / (hi - lo)) * (H - pb - pt);
    let path = '';
    let prev = -2;
    for (const p of pts) {
      const i = xi(p.t);
      path += `${i - prev > 1.5 ? 'M' : 'L'}${X(i).toFixed(1)} ${Y(p.v).toFixed(1)}`;
      prev = i;
    }
    const T = 'font-family="Inter" font-size="10"';
    const grid = days
      .map((d, k) => `<line x1="${X(k * 24)}" x2="${X(k * 24)}" y1="${pt}" y2="${H - pb}" stroke="#ece7dd" stroke-width=".8"/><text x="${X(k * 24) + 3}" y="${H - 7}" fill="#5d6873" ${T}>${dayLabel(d.key)}</text>`)
      .join('');
    const ticks = [0, 0.5, 1]
      .map((f) => {
        const y = lo + (hi - lo) * f;
        return `<line x1="${pl}" x2="${W - pr}" y1="${Y(y)}" y2="${Y(y)}" stroke="#ece7dd" stroke-width=".8"/><text x="${pl - 6}" y="${Y(y) + 3}" fill="#5d6873" text-anchor="end" ${T}>${y.toFixed(2)}</text>`;
      })
      .join('');
    const band = range
      ? `<rect x="${pl}" width="${W - pl - pr}" y="${Y(range.hi)}" height="${Y(range.lo) - Y(range.hi)}" fill="#2e7d4f" fill-opacity=".09"/><line x1="${pl}" x2="${W - pr}" y1="${Y(range.hi)}" y2="${Y(range.hi)}" stroke="#2e7d4f" stroke-opacity=".5" stroke-dasharray="3 3"/><line x1="${pl}" x2="${W - pr}" y1="${Y(range.lo)}" y2="${Y(range.lo)}" stroke="#2e7d4f" stroke-opacity=".5" stroke-dasharray="3 3"/><text x="${W - pr + 4}" y="${Y(range.hi) + 3}" fill="#2e7d4f" ${T}>Typical high</text><text x="${W - pr + 4}" y="${Y(range.lo) + 3}" fill="#2e7d4f" ${T}>Typical low</text>`
      : '';
    const last = pts[pts.length - 1]!;
    const lab = `<circle cx="${X(xi(last.t))}" cy="${Y(last.v)}" r="3.5" fill="${COLOURS.navy}" stroke="#fff" stroke-width="1.5"/><text x="${X(xi(last.t)) + 6}" y="${Y(last.v) - 6}" fill="${COLOURS.navy}" font-weight="600" ${T}>${last.v.toFixed(2)} ${esc(unit)}</text>`;
    c.innerHTML = `${ticks}${grid}${band}<line x1="${pl}" x2="${W - pr}" y1="${H - pb}" y2="${H - pb}" stroke="#cfc8ba"/><path id="ln" d="${path}" fill="none" stroke="${COLOURS.navy}" stroke-width="1.8" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>${lab}<line id="cur" y1="${pt}" y2="${H - pb}" stroke="${COLOURS.accent}" stroke-width="1" visibility="hidden"/>`;
    const ln = c.querySelector('#ln') as SVGPathElement;
    if (!reduceMotion() && ln.getTotalLength) {
      const len = ln.getTotalLength();
      ln.style.strokeDasharray = String(len);
      ln.style.strokeDashoffset = String(len);
      ln.getBoundingClientRect();
      ln.style.transition = 'stroke-dashoffset .9s ease';
      ln.style.strokeDashoffset = '0';
      window.setTimeout(() => (ln.style.strokeDasharray = 'none'), 1000);
    }
    const tip = $('tip');
    c.onmousemove = (e) => {
      const r = c.getBoundingClientRect();
      const i = (((e.clientX - r.left) / r.width) * W - pl) / (W - pl - pr) * (hours - 1);
      const p = pts.reduce((best, q) => (Math.abs(xi(q.t) - i) < Math.abs(xi(best.t) - i) ? q : best), pts[0]!);
      const cur = c.querySelector('#cur')!;
      cur.setAttribute('x1', String(X(xi(p.t))));
      cur.setAttribute('x2', String(X(xi(p.t))));
      cur.setAttribute('visibility', 'visible');
      tip.style.display = 'block';
      tip.style.left = `${Math.min(r.width - 150, (X(xi(p.t)) / W) * r.width + 8)}px`;
      tip.style.top = '6px';
      tip.textContent = `${p.t.slice(5, 16).replace('-', '/')} UTC · ${p.v.toFixed(2)} ${unit}`;
    };
    c.onmouseleave = () => {
      tip.style.display = 'none';
      c.querySelector('#cur')?.setAttribute('visibility', 'hidden');
    };
  };

  const dayChart = (dm: Map<string, { mean?: number; dod?: number; trend: string }>, unit: string) => {
    const n = days.length, W = 520, H = 150, pl = 4, pr = 4, pt = 18, pb = 36, bw = (W - pl - pr) / n;
    const ch = days.map((d) => dm.get(d.key)?.dod);
    const mx = Math.max(0.02, ...ch.filter((x): x is number => x !== undefined).map(Math.abs));
    // 80% of the half-height, so a value label always fits beyond the longest bar.
    const mid = pt + (H - pt - pb) / 2, sc = ((H - pt - pb) / 2 / mx) * 0.8;
    const di = currentDayIndex();
    const bars = days
      .map((d, i) => {
        const c = ch[i];
        const x = dm.get(d.key)?.mean;
        const cx = pl + i * bw + bw / 2;
        const on = i === di;
        const col = trendColour(dm.get(d.key)?.trend ?? '');
        return (
          (on ? `<rect x="${pl + i * bw + 2}" y="2" width="${bw - 4}" height="${H - 4}" rx="3" fill="#e3efef"/>` : '') +
          (c !== undefined
            ? `<rect x="${cx - bw * 0.22}" y="${c >= 0 ? mid - c * sc : mid}" width="${bw * 0.44}" height="${Math.max(1.5, Math.abs(c) * sc)}" fill="${col}"><title>${dayLabel(d.key)}: ${cm(c)}</title></rect><text x="${cx}" y="${c >= 0 ? mid - c * sc - 4 : mid - c * sc + 11}" fill="#14212e" font-size="10" font-family="Inter" text-anchor="middle">${(c >= 0 ? '+' : '') + (c * 100).toFixed(0)}</text>`
            : `<text x="${cx}" y="${mid - 4}" fill="#8a929a" font-size="10" font-family="Inter" text-anchor="middle">${i ? 'n/a' : 'first day'}</text>`) +
          `<text x="${cx}" y="${H - 20}" fill="${on ? '#0b2540' : '#5d6873'}" font-weight="${on ? 600 : 400}" font-size="10" font-family="Inter" text-anchor="middle">${dayLabel(d.key)}</text><text x="${cx}" y="${H - 7}" fill="#8a929a" font-size="10" font-family="Inter" text-anchor="middle">${x === undefined ? 'no data' : x.toFixed(2)}</text>`
        );
      })
      .join('');
    $('detail').insertAdjacentHTML(
      'beforeend',
      `<div class="bgh" style="margin-top:16px">Daily mean and change vs prior day (cm)</div><svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block" role="img" aria-label="Daily mean level and day-over-day change">${bars}<line x1="${pl}" x2="${W - pr}" y1="${mid}" y2="${mid}" stroke="#cfc8ba"/></svg><div class="muted">Bars: change in daily mean vs the day before. Under each date: daily mean (${esc(unit)}). Days with under 12 hourly readings show as no data.</div>`,
    );
  };

  const resetDetail = () => {
    $('detail').innerHTML = `<h3>Station detail</h3><div class="empty"><svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="7" fill="#1d70b8" stroke="#fff" stroke-width="2"/><circle cx="20" cy="20" r="14" fill="none" stroke="#cfc8ba"/></svg><div>Select a station on the map, or a mover,<br>to filter the page to it and see its 7-day hourly level against its typical range.</div></div>`;
  };

  // ---- Mounted Astrato objects.
  const runtime = createRuntime(app);
  const riverSpec: ObjectSpec = {
    id: 'rising-rivers',
    type: 'bar',
    definition: () => ({
      version: 1,
      type: 'bar',
      data: { dimensions: [dimensionEntry(catalog, DIM.river, 'd')], measures: [measureEntry(catalog, { name: MEAS.medianDod, label: 'Median change' }, 'm')] },
      sorting: [{ by: 'm', direction: 'desc' }],
      limiting: { topN: { by: 'm', count: 8, direction: 'desc', showOthers: false } },
      presentation: { orientation: 'horizontal', legend: { visible: false }, axes: { dimension: { titleVisible: false }, primaryMeasure: { titleVisible: false } } },
    }),
  };
  const tableSpec: ObjectSpec = {
    id: 'stations-table',
    type: 'table',
    definition: () => ({
      version: 1,
      type: 'table',
      data: {
        structure: 'normal',
        columns: [
          { ...dimensionEntry(catalog, DIM.station, 's'), role: 'dimension' },
          { ...dimensionEntry(catalog, DIM.river, 'r'), role: 'dimension' },
          { ...dimensionEntry(catalog, DIM.band, 'b'), role: 'dimension' },
          { ...dimensionEntry(catalog, DIM.trend, 't'), role: 'dimension' },
          { ...measureEntry(catalog, { name: MEAS.meanLevel, label: 'Daily mean' }, 'm'), role: 'measure' },
          { ...measureEntry(catalog, { name: MEAS.avgDod, label: 'Change vs prior day' }, 'c'), role: 'measure' },
        ],
      },
      sorting: [{ by: 'c', direction: 'desc' }],
      limiting: { queryLimit: 500 },
    }),
    refOperations: (refs, host) => [
      // Per-column widths are ignored; share the card's width out instead (World Bank Economics).
      { name: 'setTableAllColumnsResponsiveWidth', payload: false },
      { name: 'setTableAllColumnsWidth', payload: Math.max(120, Math.floor(((host.clientWidth || 900) - 16) / 6)) },
      ...(refs['m'] ? [{ name: 'setColumnLabel', payload: { ...refs['m'], label: 'Daily mean (m)' } }] : []),
      ...(refs['c'] ? [{ name: 'setColumnLabel', payload: { ...refs['c'], label: 'Change vs prior day (m)' } }] : []),
    ],
  };
  const mounted = [
    { object: new MountedObject(app, runtime, catalog, riverSpec), host: $('riversChart') },
    { object: new MountedObject(app, runtime, catalog, tableSpec), host: $('stationTable') },
  ];
  for (const m of mounted) void m.object.show(m.host);

  // ---- Object menu: CSV of what each card last showed.
  document.querySelectorAll<HTMLElement>('[data-card]').forEach((card) => {
    card.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      const name = card.dataset.card!;
      const candidates = [...lastTables.keys()].filter((k) => k === name || name.startsWith(k) || k.startsWith(name.split(' ')[0]!));
      const tableName = candidates[0];
      const items: MenuItem[] = [
        {
          label: 'Export data (CSV)',
          disabled: !tableName,
          title: tableName ? undefined : 'This card has no data rows yet; mounted objects export from their own query below.',
          run: () => download(`tideline-${name.toLowerCase().replace(/\W+/g, '-')}.csv`, toCsv(lastTables.get(tableName!)!), 'text/csv'),
        },
        {
          label: 'Export stations in view (CSV)',
          run: () => download('tideline-stations.csv', toCsv(lastTables.get('Stations') ?? { columns: [], rows: [] }), 'text/csv'),
        },
        { label: 'Export image', disabled: true, title: 'Image export is not available in an App yet.' },
      ];
      menu.open({ x: event.clientX, y: event.clientY }, items);
    });
  });

  // ---- Section nav highlight.
  const links = [...document.querySelectorAll<HTMLAnchorElement>('nav.sec a')];
  const obs = new IntersectionObserver(
    (es) => es.forEach((e) => e.isIntersecting && links.forEach((a) => a.classList.toggle('on', a.getAttribute('href') === `#${e.target.id}`))),
    { rootMargin: '-60px 0px -70% 0px' },
  );
  links.forEach((a) => {
    const t = document.querySelector(a.getAttribute('href')!);
    if (t) obs.observe(t);
  });

  // ---- Reflect applied selections in the controls, then refresh everything.
  const syncControls = () => {
    const i = currentDayIndex();
    document.querySelectorAll<HTMLButtonElement>('#days button').forEach((b, k) => {
      b.classList.toggle('on', k === i);
      b.setAttribute('aria-pressed', String(k === i));
    });
    $('dLab').textContent = days[i] && days[i - 1] ? `${dayLabel(days[i]!.key)} vs ${dayLabel(days[i - 1]!.key)}` : '';
    ($('dPrev') as HTMLButtonElement).disabled = i <= 1;
    ($('dNext') as HTMLButtonElement).disabled = i >= days.length - 1;
    const str = (k: string) => {
      const v = valueOf(k);
      return typeof v === 'string' ? v : '';
    };
    if (document.activeElement !== fRiver) fRiver.value = str(keys.river);
    $<HTMLSelectElement>('fCatch').value = str(keys.catchment);
    $<HTMLSelectElement>('fBand').value = str(keys.band);
    $<HTMLSelectElement>('fTr').value = str(keys.trend);
    legend();
  };

  const fail = (where: string) => (error: unknown) => {
    console.error(`${where} failed`, error);
  };
  const refresh = () => {
    // Day over day needs one day: put the latest back if the day selection was cleared.
    if (valueOf(keys.day) === undefined && days.length) {
      setDay(days.length - 1);
      return;
    }
    syncControls();
    void kpis().catch(fail('KPIs'));
    void refreshStations().catch(fail('Stations'));
    void buckets().catch(fail('Buckets'));
    if (valueOf(keys.stationId) === undefined) resetDetail();
    else void detail().catch(fail('Station detail'));
  };
  bar.onApplied(refresh);
  void warnings().catch(fail('Warnings'));
  refresh();
};
