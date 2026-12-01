/**
 * The page: the preview's scrolling explorer (previews/land-registry), driven by the semantic layer
 * "London House Prices (Price Paid)" instead of a data.json.
 *
 * - Filters are applied selections in one selection group (runtime.ts GROUP): the chips, the
 *   borough select, a map click, a table row and a click on a mounted Astrato chart all write
 *   there, and every query and every mounted chart reads from there.
 * - "Include flagged outliers" is not a filter: it swaps the stored measures (Median Price vs
 *   Median Price (all), ...), because the excluding ones carry the condition in the layer.
 * - Period comparisons: governed YoY measures (time axis "Sale Period (latest year)") wherever
 *   both years have 5+ sales; otherwise another period, labelled plainly (see compare()).
 */

import type { Catalog } from './fields';
import { createContextMenu, type MenuItem } from './context-menu';
import { createPriceMap, colour, COLS, type MapMode, type Point } from './map';
import { createRuntime, dimensionEntry, measureEntry, MountedObject, type ObjectSpec } from './objects';
import { calculationFor, dimensionFor, download, runQuery, selectionFilters, toCsv, toNumber, type Table } from './queries';
import { createSelectionBar } from './selections';
import { GROUP, selectionKey, type AstratoApp, type SelectionLike } from './runtime';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const REDUCE = matchMedia('(prefers-reduced-motion: reduce)').matches;
const TYPES = ['Detached', 'Semi-detached', 'Terraced', 'Flat', 'Other'];
const BANDS = ['1. Under £250k', '2. £250k–£500k', '3. £500k–£1m', '4. £1m and over'];
const bandLabel = (b: string) => b.replace(/^\d\.\s*/, '');
const YEARS = [2023, 2024, 2025];
const LONDON: [number, number] = [51.505, -0.11];

const gbp = (v: number) => (v >= 1e6 ? `£${(v / 1e6).toFixed(v >= 1e7 ? 1 : 2)}m` : `£${Math.round(v / 1000).toLocaleString('en-GB')}k`);
const gbpFull = (v: number) => `£${Math.round(v).toLocaleString('en-GB')}`;
const nf = (v: number) => Math.round(v).toLocaleString('en-GB');
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** Dates come back as epoch seconds or milliseconds, or as ISO text. */
const isoDate = (raw: unknown): string => {
  const n = typeof raw === 'number' ? raw : /^\d+$/.test(String(raw)) ? Number(raw) : NaN;
  if (Number.isFinite(n)) return new Date(n < 1e11 ? n * 1000 : n).toISOString().slice(0, 10);
  return String(raw ?? '').slice(0, 10);
};
const pctS = (x: number | undefined) => (x === undefined ? '–' : `${(x * 100).toFixed(1)}%`);

/** A selection value as a plain string, whether the service hands back raw or typed values. */
const plain = (raw: unknown): string => {
  if (raw && typeof raw === 'object') {
    const v = Object.entries(raw as Record<string, unknown>).find(([k]) => k.startsWith('value'));
    return String(v?.[1] ?? '');
  }
  return String(raw);
};

/* ---------- period comparisons ---------- */

/** Per-year medians and counts for one member: index 0..2 = 2023..2025. */
interface YearStats {
  n: number[];
  m: number[];
}
const emptyStats = (): YearStats => ({ n: [0, 0, 0], m: [0, 0, 0] });

export interface Cmp {
  readonly pct?: number;
  /** What is compared, e.g. "25 v 24" — anything other than YoY says so. */
  readonly label: string;
  readonly yoy: boolean;
  readonly small: boolean;
  readonly reason?: string;
}

const MIN = 5;
const SMALL = 10;
const yy = (i: number) => String(YEARS[i]).slice(2);

/**
 * Pick the comparison for a member: YoY 2025 v 2024 when both have 5+ sales (the governed figure
 * when given); else 2025 v 2023 (a two-year change); else 2024 v 2023; else the latest two years
 * with any sales, flagged as a small sample; else n/a with the reason.
 */
const compare = (s: YearStats, kind: 'price' | 'volume', governed?: number, pair: [number, number] = [2, 1]): Cmp => {
  const value = (a: number, b: number) => (kind === 'price' ? s.m[a]! / s.m[b]! - 1 : s.n[a]! / s.n[b]! - 1);
  const small = (a: number, b: number) => s.n[a]! < SMALL || s.n[b]! < SMALL;
  const [a0, b0] = pair;
  if (s.n[a0]! >= MIN && s.n[b0]! >= MIN) {
    const g = a0 === 2 && b0 === 1 ? governed : pair[0] === 1 ? governed : undefined;
    return { pct: g ?? value(a0, b0), label: `${yy(a0)} v ${yy(b0)}`, yoy: true, small: small(a0, b0) };
  }
  const options: [number, number, string][] = pair[0] === 2
    ? [[2, 0, '2-yr'], [1, 0, 'YoY']]
    : [];
  for (const [a, b, tag] of options) {
    if (s.n[a]! >= MIN && s.n[b]! >= MIN) return { pct: value(a, b), label: `${yy(a)} v ${yy(b)}${tag === '2-yr' ? ' (2-yr)' : ''}`, yoy: tag === 'YoY', small: small(a, b) };
  }
  if (pair[0] !== 2) {
    if (s.n[a0]! > 0 && s.n[b0]! > 0) return { pct: value(a0, b0), label: `${yy(a0)} v ${yy(b0)}`, yoy: true, small: true };
    return { label: 'n/a', yoy: false, small: false, reason: `No sales in ${s.n[a0] ? YEARS[b0] : YEARS[a0]} under these filters` };
  }
  const have = [2, 1, 0].filter((i) => s.n[i]! > 0);
  if (have.length >= 2 && (kind === 'price' || s.n[have[1]!]! > 0)) {
    const [a, b] = [have[0]!, have[1]!];
    return { pct: value(a, b), label: `${yy(a)} v ${yy(b)}${a - b === 2 ? ' (2-yr)' : ''}`, yoy: a - b === 1, small: true };
  }
  return { label: 'n/a', yoy: false, small: false, reason: have.length === 1 ? `Sales in ${YEARS[have[0]!]} only: no earlier period to compare` : 'No sales under these filters' };
};

const arrow = (c: Cmp, showLabel = true): string => {
  if (c.pct === undefined || !Number.isFinite(c.pct)) return `<span class="sm" title="${esc(c.reason ?? 'Not comparable')}">n/a</span>`;
  const p = c.pct * 100;
  const tag = c.small ? '<sup title="Small sample: under 10 sales in a period">†</sup>' : '';
  const lab = showLabel && !c.yoy ? `<span class="cmp" title="Not year on year: ${esc(c.label)}">${esc(c.label)}</span>` : showLabel ? `<span class="cmp">${esc(c.label)}</span>` : '';
  return `<span class="${p >= 0 ? 'up' : 'down'}">${p >= 0 ? '▲' : '▼'} ${Math.abs(p).toFixed(1)}%</span>${tag}${lab}`;
};

/* ---------- the page ---------- */

export const runApp = async (app: AstratoApp, catalog: Catalog): Promise<void> => {
  const selections = app.client.hostServices.selections;
  const runtime = createRuntime(app);
  const menu = createContextMenu();
  document.body.append(menu.element);

  // Raw fields carry the filters; stored dimensions and measures carry the analysis.
  const K = {
    type: catalog.dimension('Property Type Label').key,
    year: catalog.dimension('Sale Year').key,
    band: catalog.dimension('Price Band Label').key,
    borough: catalog.dimension('Borough Name').key,
    street: catalog.dimension('Street and Borough').key,
    postcode: catalog.dimension('Postcode').key,
    lat: catalog.dimension('Latitude').key,
    lon: catalog.dimension('Longitude').key,
  };
  // `Sale Year` resolves to the stored dimension first; the raw field is the filter.
  const rawKey = (name: string) => catalog.availableFields.find((f) => f.name === name && !('kind' in f && (f as { kind?: string }).kind === 'dimension'))?.fieldKey;
  K.year = rawKey('Sale Year') ?? K.year;
  K.postcode = rawKey('Postcode') ?? K.postcode;

  const dim = (name: string) => dimensionFor(catalog.dimension(name), name);
  const meas = (name: string) => calculationFor(catalog.measure(name), name);
  const rawAgg = (name: string, aggregation: string) => calculationFor(catalog.dimension(name) as never, name, aggregation);

  let incOut = false;
  const M = () => ({
    med: incOut ? 'Median Price (all)' : 'Median Price',
    n: incOut ? 'Sales (all)' : 'Sales',
    yoyN: incOut ? 'Sales YoY % (all)' : 'Sales YoY %',
    share1m: incOut ? 'Share £1m+ (all)' : 'Share £1m+',
    nb: incOut ? 'New-build Sales (all)' : 'New-build Sales',
    fh: incOut ? 'Freehold Share (all)' : 'Freehold Share',
  });
  const AXIS = 'Sale Period (latest year)';

  /* --- selections ------------------------------------------------------------------------- */
  const bar = createSelectionBar(app);
  $('applyBar').replaceWith(bar.element);
  const applied = (): readonly SelectionLike[] => bar.applied() as readonly SelectionLike[];
  const valuesOf = (key: string): string[] => (applied().find((s) => selectionKey(s) === key)?.values ?? []).map(plain);
  const filters = (...without: string[]) => selectionFilters(applied().filter((s) => !without.includes(selectionKey(s) ?? '')));

  const setValues = (key: string, values: readonly (string | number)[] | undefined) => {
    if (!values || values.length === 0) selections.removeSelection(GROUP, { fieldKey: key } as never);
    else selections.selectValues(GROUP, { fieldKey: key, field: { fieldKey: key }, operator: 'inList', values: [...values] } as never);
    selections.applyPendingSelections(GROUP);
  };

  /* --- controls ----------------------------------------------------------------------------- */
  $('types').innerHTML = TYPES.map((t) => `<button class="chip" type="button" data-t="${t}" aria-pressed="true">${t}</button>`).join(' ');
  $('bandChips').innerHTML = BANDS.map((b) => `<button class="chip" type="button" data-b="${esc(b)}" aria-pressed="true">${esc(bandLabel(b))}</button>`).join(' ');
  $('years').innerHTML = [['All', ''], ...YEARS.map((y) => [String(y), String(y)])].map(([l, v]) => `<button class="chip" type="button" data-y="${v}" aria-pressed="${v === ''}">${l}</button>`).join(' ');
  const COLS_KEY = $('keySc');
  COLS_KEY.innerHTML = COLS.map((c) => `<i style="background:${c}"></i>`).join('');

  const toggle = (key: string, all: readonly string[], value: string) => {
    const now = valuesOf(key);
    const current = new Set(now.length ? now : all);
    if (current.has(value)) current.delete(value);
    else current.add(value);
    if (current.size === 0) current.add(value);
    setValues(key, current.size === all.length ? undefined : all.filter((v) => current.has(v)));
  };
  $('types').addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-t]');
    if (b) toggle(K.type, TYPES, b.dataset.t!);
  });
  const toggleBand = (band: string) => toggle(K.band, BANDS, band);
  $('bandChips').addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-b]');
    if (b) toggleBand(b.dataset.b!);
  });
  $('bandChart').addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-b]');
    if (b) toggleBand(b.dataset.b!);
  });
  $('years').addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-y]');
    if (b) setValues(K.year, b.dataset.y ? [Number(b.dataset.y)] : undefined);
  });
  const distSel = $<HTMLSelectElement>('distSel');
  distSel.addEventListener('change', () => selectBorough(distSel.value || undefined, true));
  $<HTMLInputElement>('incOut').addEventListener('change', (e) => {
    incOut = (e.target as HTMLInputElement).checked;
    syncObjects();
    void refresh();
  });
  $('reset').addEventListener('click', () => {
    $<HTMLInputElement>('incOut').checked = false;
    incOut = false;
    selections.clearAllSelections(GROUP);
    syncObjects();
    map.flyTo(LONDON[0], LONDON[1], 10);
  });

  const syncControls = () => {
    const types = valuesOf(K.type);
    for (const c of $('types').children) c.setAttribute('aria-pressed', String(!types.length || types.includes((c as HTMLElement).dataset.t!)));
    const bands = valuesOf(K.band);
    for (const c of $('bandChips').children) c.setAttribute('aria-pressed', String(!bands.length || bands.includes((c as HTMLElement).dataset.b!)));
    const year = valuesOf(K.year)[0] ?? '';
    for (const c of $('years').children) c.setAttribute('aria-pressed', String((c as HTMLElement).dataset.y === String(year).replace(/\.0$/, '')));
    distSel.value = valuesOf(K.borough)[0] ?? '';
  };

  /* --- map ---------------------------------------------------------------------------------- */
  const map = createPriceMap($('map'), REDUCE);
  const centres = new Map<string, { lat: number; lon: number }>();
  for (const b of document.querySelectorAll<HTMLElement>('.maptools [data-m]')) {
    b.addEventListener('click', () => {
      for (const x of document.querySelectorAll('.maptools [data-m]')) x.setAttribute('aria-pressed', String(x === b));
      map.setMode(b.dataset.m as MapMode);
    });
  }

  const selectBorough = (name: string | undefined, fly: boolean) => {
    selections.removeSelection(GROUP, { fieldKey: K.street } as never);
    setValues(K.borough, name ? [name] : undefined);
    const c = name ? centres.get(name) : undefined;
    if (fly) c ? map.flyTo(c.lat, c.lon, 12) : map.flyTo(LONDON[0], LONDON[1], 10);
  };
  const selectStreet = async (name: string, fit = true) => {
    $<HTMLInputElement>('q').value = name;
    $('sugg').style.display = 'none';
    selections.removeSelection(GROUP, { fieldKey: K.borough } as never);
    setValues(K.street, [name]);
    if (fit) {
      const t = await runQuery(app, { dimensions: [dim('Postcode')], calculations: [rawAgg('Latitude', 'AVG'), rawAgg('Longitude', 'AVG')], filters: [{ fieldKey: K.street, operator: 'inList', values: [{ dataType: 'string', valueString: name }] }], limit: 200 });
      map.fit(t.rows.map((r) => ({ lat: toNumber(r[1]) ?? 0, lon: toNumber(r[2]) ?? 0 })).filter((p) => p.lat));
    }
    document.getElementById('streets')?.scrollIntoView({ behavior: REDUCE ? 'auto' : 'smooth' });
  };
  map.onBorough((id) => selectBorough(id, true));
  (window as unknown as { resetScope: () => void }).resetScope = () => {
    selections.removeSelection(GROUP, { fieldKey: K.street } as never);
    selectBorough(undefined, true);
  };

  map.onPostcode(async (p) => {
    const t = await runQuery(app, {
      dimensions: [dim('Street')],
      calculations: [meas(M().n), meas(M().med)],
      filters: [...filters(K.street, K.borough), { fieldKey: K.postcode, operator: 'inList', values: [{ dataType: 'string', valueString: p.id }] }],
      limit: 50,
    });
    const rows = [...t.rows].sort((a, b) => (toNumber(b[1]) ?? 0) - (toNumber(a[1]) ?? 0));
    map.popup(p.lat, p.lon, `<div class="pcname">${esc(p.id)}</div><div style="color:#505a5f;margin-bottom:4px">${nf(p.sales)} sales · median ${gbpFull(p.median)}</div>` +
      rows.slice(0, 12).map((r) => `<button type="button" data-s="${esc(r[0])}"><span>${esc(String(r[0]).replace(/, [^,]+$/, ''))} <small style="color:#505a5f">(${nf(toNumber(r[1]) ?? 0)})</small></span><span>${gbp(toNumber(r[2]) ?? 0)}</span></button>`).join(''));
  });
  document.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('.leaflet-popup-content button[data-s]');
    if (b) {
      map.closePopup();
      void selectStreet(b.dataset.s!, false);
    }
  });

  let pcRequest = 0;
  const refreshPostcodes = async () => {
    if (!map.wantsPostcodes()) return;
    const request = ++pcRequest;
    const b = map.bounds();
    const t = await runQuery(app, {
      dimensions: [dim('Postcode')],
      calculations: [meas(M().med), meas(M().n), rawAgg('Latitude', 'AVG'), rawAgg('Longitude', 'AVG')],
      filters: [...filters(K.street), { fieldKey: K.lat, operator: 'between', values: [b.south, b.north] }, { fieldKey: K.lon, operator: 'between', values: [b.west, b.east] }],
      limit: 6500,
    });
    if (request !== pcRequest) return;
    map.setPostcodes(t.rows.flatMap((r): Point[] => {
      const [id, med, n, lat, lon] = [String(r[0]), toNumber(r[1]), toNumber(r[2]), toNumber(r[3]), toNumber(r[4])];
      if (!med || !n || lat === undefined || lon === undefined) return [];
      return [{ id, lat, lon, median: med, sales: n, tip: `<b>${esc(id)}</b><br>${gbpFull(med)} median · ${nf(n)} sale${n > 1 ? 's' : ''}` }];
    }));
  };
  let moveTimer = 0;
  map.onMove(() => {
    window.clearTimeout(moveTimer);
    moveTimer = window.setTimeout(() => void refreshPostcodes().catch(fail('Postcodes')), 250);
  });

  /* --- mounted Astrato objects --------------------------------------------------------------- */
  const mounted = new Map<string, MountedObject>();
  const mount = (hostId: string, spec: ObjectSpec, stateId: string) => {
    for (const [id, o] of mounted) if (id.startsWith(`${hostId}:`) && id !== spec.id) void o.hide();
    let o = mounted.get(spec.id);
    if (!o) {
      o = new MountedObject(app, runtime, catalog, spec, (state, error) => {
        const label = state === 'ready' ? 'Astrato chart · click a bar to select' : state === 'loading' ? 'Loading…' : state === 'timeout' ? 'Still loading…' : 'Could not load';
        if (stateId === 'trendNote') $(stateId).textContent = state === 'ready' ? 'Astrato line chart' : label;
        else $(stateId).textContent = label;
        if (error) console.error(spec.id, error);
      });
      mounted.set(spec.id, o);
    }
    const host = $(hostId);
    host.replaceChildren();
    void o.show(host);
  };
  const syncObjects = () => {
    const m = M();
    mount('bucketHost', {
      id: `bucketHost:${m.n}`,
      type: 'bar',
      zero: true,
      definition: () => ({
        version: 1,
        type: 'bar',
        data: { dimensions: [dimensionEntry(catalog, 'Price Bucket (£250k steps)', 'd', 'inherit')], measures: [measureEntry(catalog, m.n, 'm')] },
        sorting: [{ by: 'd', direction: 'asc' }],
        presentation: { orientation: 'vertical', legend: { visible: false }, axes: { dimension: { titleVisible: false }, primaryMeasure: { titleVisible: false } } },
      }),
    }, 'bucketState');
    mount('trendHost', {
      id: `trendHost:${m.med}`,
      type: 'line',
      definition: () => ({
        version: 1,
        type: 'line',
        data: { dimensions: [dimensionEntry(catalog, 'Sale Month', 'd', 'inherit')], measures: [measureEntry(catalog, m.med, 'm')] },
        sorting: [{ by: 'd', direction: 'asc' }],
        presentation: { legend: { visible: false }, axes: { dimension: { titleVisible: false }, primaryMeasure: { titleVisible: false } } },
      }),
    }, 'trendNote');
  };

  /* --- data for the sections ------------------------------------------------------------------ */
  const tables: Record<string, Table> = {};
  const statsBy = (t: Table): Map<string, YearStats> => {
    const out = new Map<string, YearStats>();
    for (const r of t.rows) {
      const key = String(r[0]);
      const y = YEARS.indexOf(Number(r[1]));
      if (y < 0) continue;
      const s = out.get(key) ?? emptyStats();
      s.m[y] = toNumber(r[2]) ?? 0;
      s.n[y] = toNumber(r[3]) ?? 0;
      out.set(key, s);
    }
    return out;
  };
  const governedBy = (t: Table, col: number): Map<string, number> => {
    const out = new Map<string, number>();
    // Rows are [axis, member, measures...]; the axis column comes first.
    for (const r of t.rows) {
      const v = toNumber(r[col]);
      if (v !== undefined) out.set(String(r[1]), v);
    }
    return out;
  };

  const scopeName = () => valuesOf(K.street)[0] ?? valuesOf(K.borough)[0] ?? 'Greater London';

  const refreshKpis = async () => {
    const m = M();
    const [head, gov, years, quarter] = await Promise.all([
      runQuery(app, { dimensions: [], calculations: [meas(m.med), meas(m.n), meas('Flagged Outliers'), meas(m.share1m), meas(m.nb), meas(m.fh)], filters: filters() }),
      runQuery(app, { dimensions: [dim(AXIS)], calculations: [meas(m.yoyN)], filters: filters(K.year) }).catch(() => ({ columns: [], rows: [] }) as Table),
      runQuery(app, { dimensions: [dim('Sale Year')], calculations: [meas(m.med), meas(m.n)], filters: filters(K.year) }),
      runQuery(app, { dimensions: [dim('Sale Quarter')], calculations: [meas(m.med), meas(m.n)], filters: filters(K.year), limit: 20 }),
    ]);
    tables.kpis = head;
    const r = head.rows[0] ?? [];
    const med = toNumber(r[0]);
    const n = toNumber(r[1]) ?? 0;
    setKpi('k1', med, gbp);
    setKpi('k2', n, nf);
    setKpi('k4', toNumber(r[2]) ?? 0, nf);
    $('k4l').textContent = incOut ? 'Flagged outliers (included)' : 'Flagged outliers (excluded)';
    $('eyeN').textContent = `${Math.round(n / 1000)}k`;

    const s = emptyStats();
    for (const row of years.rows) {
      const y = YEARS.indexOf(Number(row[0]));
      if (y >= 0) {
        s.m[y] = toNumber(row[1]) ?? 0;
        s.n[y] = toNumber(row[2]) ?? 0;
      }
    }
    const g = gov.rows[0] ?? [];
    const yearNote = valuesOf(K.year).length ? ' · all years' : '';
    // Median change is derived from the governed per-year Median Price: the engine cannot
    // compare MEDIAN across periods. Volume change is the governed Sales YoY % measure.
    const c3 = compare(s, 'price');
    const c5 = compare(s, 'volume', toNumber(g[1]));
    const c6 = compare(s, 'price', undefined, [1, 0]);
    const qRow = (label: string) => quarter.rows.find((r) => String(r[0]) === label) ?? [];
    const [q4, q3] = [qRow('2025 Q4'), qRow('2025 Q3')];
    const qOk = (toNumber(q4[2]) ?? 0) >= MIN && (toNumber(q3[2]) ?? 0) >= MIN;
    const qoq: Cmp = { pct: qOk ? (toNumber(q4[1]) ?? 0) / (toNumber(q3[1]) ?? 1) - 1 : undefined, label: 'Q4 v Q3 2025', yoy: false, small: false, reason: 'Under 5 sales in 2025 Q3 or Q4' };
    const q = [0, 0, qOk ? (toNumber(q4[2]) ?? 0) / (toNumber(q3[2]) ?? 1) - 1 : undefined];
    // When YoY is impossible for the scope, the latest quarter vs the one before is the fallback.
    const kpiCmp = (id: string, c: Cmp, what: string, fallback?: Cmp) => {
      const use = c.pct === undefined && fallback?.pct !== undefined ? fallback : c;
      $(id).innerHTML = arrow(use, false);
      $(`${id}l`).textContent = use.pct === undefined ? `${what}: ${use.reason ?? 'n/a'}` : `${what}, ${use.yoy ? '' : 'not YoY: '}${use.label.replace(/(\d\d) v (\d\d)/, '20$1 vs 20$2')}${yearNote}`;
    };
    kpiCmp('k3', c3, 'Median price', qoq);
    kpiCmp('k5', c5, 'Sales volume', { ...qoq, pct: toNumber(q[2]) });
    kpiCmp('k6', c6, 'Median price');

    $('condScope').textContent = scopeName();
    const qText = qoq.pct === undefined ? '–' : `${qoq.pct >= 0 ? '▲' : '▼'} ${Math.abs(qoq.pct * 100).toFixed(1)}%`;
    $('cond').innerHTML =
      `<div><b>${pctS(toNumber(r[3]))}</b><span>Share of sales of £1m or more (price ≥ £1,000,000)${incOut ? '' : ', outliers excluded'}</span></div>` +
      `<div><b>${nf(toNumber(r[4]) ?? 0)}</b><span>New-build sales (new build = Y), ${n ? ((100 * (toNumber(r[4]) ?? 0)) / n).toFixed(1) : '–'}% of sales</span></div>` +
      `<div><b>${pctS(toNumber(r[5]))}</b><span>Freehold share (tenure = freehold)</span></div>` +
      `<div><b>${qText}</b><span>Median price, latest quarter vs the one before (2025 Q4 v Q3). Not year on year.</span></div>`;
    const name = scopeName();
    const yr = valuesOf(K.year)[0] ?? '2023–2025';
    const types = valuesOf(K.type);
    $('scopeLine').innerHTML = `<b>${esc(name)}</b> · ${esc(yr)} · ${types.length ? esc(types.join(', ').toLowerCase()) : 'all property types'}` +
      (name !== 'Greater London' ? ' · <button class="clear" type="button" onclick="resetScope()">Show all London</button>' : '');
  };

  const shown: Record<string, number> = {};
  const setKpi = (id: string, value: number | undefined, fmt: (v: number) => string) => {
    const el = $(id);
    if (value === undefined) {
      el.textContent = '–';
      return;
    }
    if (REDUCE || document.hidden) {
      el.textContent = fmt(value);
      shown[id] = value;
      return;
    }
    const from = shown[id] ?? 0;
    const t0 = performance.now();
    shown[id] = value;
    const step = (t: number) => {
      const f = Math.min(1, (t - t0) / 500);
      const e = 1 - Math.pow(1 - f, 3);
      el.textContent = fmt(from + (value - from) * e);
      if (f < 1 && shown[id] === value) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };

  const refreshBoroughs = async () => {
    const m = M();
    const [cur, years, gov, geo] = await Promise.all([
      runQuery(app, { dimensions: [dim('Borough')], calculations: [meas(m.med), meas(m.n)], filters: filters(K.borough, K.street), limit: 100 }),
      runQuery(app, { dimensions: [dim('Borough'), dim('Sale Year')], calculations: [meas(m.med), meas(m.n)], filters: filters(K.borough, K.street, K.year), limit: 200 }),
      runQuery(app, { dimensions: [dim(AXIS), dim('Borough')], calculations: [meas(m.yoyN)], filters: filters(K.borough, K.street, K.year), limit: 100 }).catch(() => ({ columns: [], rows: [] }) as Table),
      centres.size ? Promise.resolve(undefined) : runQuery(app, { dimensions: [dim('Borough')], calculations: [rawAgg('Latitude', 'AVG'), rawAgg('Longitude', 'AVG')], filters: [], limit: 100 }),
    ]);
    if (geo) for (const r of geo.rows) centres.set(String(r[0]), { lat: toNumber(r[1]) ?? 0, lon: toNumber(r[2]) ?? 0 });
    if (distSel.options.length <= 1) {
      for (const name of [...centres.keys()].sort()) distSel.append(new Option(name, name));
      syncControls();
    }
    const stats = statsBy(years);
    const gM = new Map<string, number>();
    const gN = governedBy(gov, 2);
    const sel = valuesOf(K.borough)[0];
    const rows = cur.rows
      .map((r) => ({ name: String(r[0]), med: toNumber(r[1]) ?? 0, n: toNumber(r[2]) ?? 0 }))
      .filter((r) => r.n > 0)
      .sort((a, b) => b.med - a.med);
    const max = Math.max(1, ...rows.map((r) => r.med));
    const out: (string | number)[][] = [];
    $('bTbl').innerHTML = `<thead><tr><th>#</th><th>Borough</th><th class="r">Median</th><th class="r">Median, latest change</th><th class="r hide-s">24 v 23</th><th class="r">Sales, latest change</th></tr></thead><tbody>` +
      rows.map((r, i) => {
        const s = stats.get(r.name) ?? emptyStats();
        const cp = compare(s, 'price', gM.get(r.name));
        const c24 = compare(s, 'price', undefined, [1, 0]);
        const cv = compare(s, 'volume', gN.get(r.name));
        out.push([r.name, r.med, r.n, cp.pct ?? '', cp.label, c24.pct ?? '', cv.pct ?? '', cv.label]);
        return `<tr class="lead${sel === r.name ? ' sel' : ''}" data-d="${esc(r.name)}"><td><span class="rk">${i + 1}</span></td><td><b>${esc(r.name)}</b><span class="spark"><i style="width:${Math.round((r.med / max) * 100)}%;background:${colour(r.med)}"></i></span></td><td class="r">${gbp(r.med)}</td><td class="r">${arrow(cp)}</td><td class="r hide-s">${arrow(c24, false)}</td><td class="r">${arrow(cv)}</td></tr>`;
      }).join('') + '</tbody>';
    tables.boroughs = { columns: ['Borough', 'Median price', 'Sales', 'Median change', 'Median compared', 'Median 2024 v 2023', 'Sales change', 'Sales compared'], rows: out };
    $('bNote').textContent = `${rows.length} boroughs · ${incOut ? 'outliers included' : 'outliers excluded'}`;
    map.setBoroughs(rows.flatMap((r): Point[] => {
      const c = centres.get(r.name);
      if (!c) return [];
      const s = stats.get(r.name) ?? emptyStats();
      const cp = compare(s, 'price', gM.get(r.name));
      const tip = `<b>${esc(r.name)}</b><br>${gbpFull(r.med)} median · ${nf(r.n)} sales<br>Median ${cp.label}: ${cp.pct === undefined ? 'n/a' : `${(cp.pct * 100).toFixed(1)}%`}`;
      return [{ id: r.name, lat: c.lat, lon: c.lon, median: r.med, sales: r.n, tip }];
    }), sel);
  };

  let streetList: { name: string; low: string; med: number; n: number }[] = [];
  let sortKey = 'date';
  let sortDir = -1;
  const refreshStreets = async () => {
    const m = M();
    const list = await runQuery(app, { dimensions: [dim('Street')], calculations: [meas(m.med), meas(m.n)], filters: filters(K.street), limit: 40000 });
    streetList = list.rows.map((r) => ({ name: String(r[0]), low: String(r[0]).toLowerCase(), med: toNumber(r[1]) ?? 0, n: toNumber(r[2]) ?? 0 })).filter((r) => r.n > 0);
    const chosen = valuesOf(K.street)[0];
    const tbl = $('tbl');
    if (chosen) {
      $('resTitle').textContent = `Sales on ${chosen}`;
      const t = await runQuery(app, {
        dimensions: ['Transaction ID', 'Sale Date', 'Flat or Unit', 'House Number or Name', 'Postcode', 'Property Type Label', 'New Build Label', 'Outlier Label', 'Tenure Label'].map((name) => ({ fieldKey: rawKey(name) ?? catalog.dimension(name).key, name })),
        calculations: [rawAgg('Price', 'SUM')],
        filters: filters(K.band),
        limit: 2000,
      });
      const rows = t.rows.map((r) => ({ date: isoDate(r[1]), ad: `${r[2] ?? ''} ${r[3] ?? ''}`.trim(), pc: String(r[4]), ty: String(r[5]), nb: r[6] === 'New build', out: r[7] === 'Flagged outlier', ten: String(r[8]), price: toNumber(r[9]) ?? 0 }));
      rows.sort((a, b) => {
        const x = a[sortKey as keyof typeof a];
        const y = b[sortKey as keyof typeof b];
        return (x > y ? 1 : x < y ? -1 : 0) * sortDir || b.price - a.price;
      });
      tables.streets = { columns: ['Date', 'Address', 'Postcode', 'Type', 'Tenure', 'New build', 'Outlier', 'Price'], rows: rows.map((r) => [r.date, r.ad, r.pc, r.ty, r.ten, r.nb ? 'Y' : 'N', r.out ? 'Y' : 'N', r.price]) };
      $('resNote').textContent = `${rows.length} sales · outliers shown and badged`;
      const th = (k: string, l: string, c = '') => `<th class="${c}" data-k="${k}" tabindex="0">${l}${sortKey === k ? (sortDir > 0 ? ' ▲' : ' ▼') : ''}</th>`;
      tbl.innerHTML = rows.length
        ? `<thead><tr>${th('date', 'Date')}${th('ad', 'Address')}${th('pc', 'Postcode')}${th('ty', 'Type')}${th('price', 'Price', 'r')}</tr></thead><tbody>` +
          rows.slice(0, 400).map((r) => `<tr><td>${esc(r.date)}</td><td>${esc(r.ad)}${r.nb ? ' <span class="badge" style="background:#00625e">new</span>' : ''}${r.out ? '<span class="badge">outlier</span>' : ''}</td><td>${esc(r.pc)}</td><td title="${esc(r.ten)}">${esc(r.ty)}</td><td class="r">${gbpFull(r.price)}</td></tr>`).join('') + '</tbody>'
        : '<tbody><tr><td>No sales match these filters on this street.</td></tr></tbody>';
      return;
    }
    const top = streetList.filter((s) => s.n >= 5).sort((a, b) => b.med - a.med).slice(0, 40);
    $('resTitle').textContent = 'Priciest streets';
    const b = valuesOf(K.borough)[0];
    $('resNote').textContent = `${b ? `${b} · ` : ''}5+ sales · click a row`;
    let stats = new Map<string, YearStats>();
    const gM = new Map<string, number>();
    if (top.length) {
      const only = { fieldKey: K.street, operator: 'inList', values: top.map((s) => ({ dataType: 'string', valueString: s.name })) };
      const years = await runQuery(app, { dimensions: [dim('Street'), dim('Sale Year')], calculations: [meas(m.med), meas(m.n)], filters: [...filters(K.street, K.year), only], limit: 200 });
      stats = statsBy(years);
    }
    const mx = top[0]?.med ?? 1;
    const out: (string | number)[][] = [];
    tbl.innerHTML = top.length
      ? `<thead><tr><th>#</th><th>Street</th><th class="r">Sales</th><th class="r">Median</th><th class="r">Latest change</th></tr></thead><tbody>` +
        top.map((s, i) => {
          const c = compare(stats.get(s.name) ?? emptyStats(), 'price', gM.get(s.name));
          out.push([s.name, s.n, s.med, c.pct ?? '', c.label]);
          return `<tr class="lead" data-s="${esc(s.name)}"><td><span class="rk">${i + 1}</span></td><td><b>${esc(s.name)}</b><span class="spark"><i style="width:${Math.round((s.med / mx) * 100)}%;background:${colour(s.med)}"></i></span></td><td class="r">${nf(s.n)}</td><td class="r">${gbp(s.med)}</td><td class="r">${arrow(c)}</td></tr>`;
        }).join('') + '</tbody>'
      : '<tbody><tr><td>No streets with 5+ matching sales.</td></tr></tbody>';
    tables.streets = { columns: ['Street', 'Sales', 'Median price', 'Median change', 'Compared'], rows: out };
  };
  $('tbl').addEventListener('click', (e) => {
    const r = (e.target as Element).closest<HTMLElement>('tr.lead');
    if (r) return void selectStreet(r.dataset.s!);
    const h = (e.target as Element).closest<HTMLElement>('th[data-k]');
    if (h) {
      const k = h.dataset.k!;
      if (sortKey === k) sortDir *= -1;
      else {
        sortKey = k;
        sortDir = k === 'price' || k === 'date' ? -1 : 1;
      }
      void refreshStreets().catch(fail('Streets'));
    }
  });
  $('tbl').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.target as HTMLElement).dataset.k) (e.target as HTMLElement).click();
  });
  $('bTbl').addEventListener('click', (e) => {
    const r = (e.target as Element).closest<HTMLElement>('tr[data-d]');
    if (r) selectBorough(r.dataset.d!, true);
  });

  /* search over the street list the layer returned */
  const q = $<HTMLInputElement>('q');
  const sugg = $('sugg');
  const suggest = () => {
    const text = q.value.trim().toLowerCase();
    if (text.length < 2) {
      sugg.style.display = 'none';
      return;
    }
    const res = streetList.filter((s) => s.low.includes(text)).sort((a, b) => Number(b.low.startsWith(text)) - Number(a.low.startsWith(text)) || b.n - a.n);
    sugg.innerHTML = res.slice(0, 8).map((s, i) => `<button type="button" role="option" data-s="${esc(s.name)}" class="${i ? '' : 'on'}"><span>${esc(s.name)}</span><small>${nf(s.n)} sales · ${gbp(s.med)}</small></button>`).join('') || '<button type="button" disabled>No street matches</button>';
    sugg.style.display = 'block';
  };
  q.addEventListener('input', suggest);
  q.addEventListener('keydown', (e) => {
    const bs = [...sugg.querySelectorAll<HTMLElement>('button[data-s]')];
    const i = bs.findIndex((x) => x.classList.contains('on'));
    if (e.key === 'Enter' && bs[i]) void selectStreet(bs[i]!.dataset.s!);
    else if (e.key === 'Escape') sugg.style.display = 'none';
    else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && bs.length) {
      e.preventDefault();
      bs.forEach((x) => x.classList.remove('on'));
      bs[(i + (e.key === 'ArrowDown' ? 1 : -1) + bs.length) % bs.length]!.classList.add('on');
    }
  });
  sugg.addEventListener('mousedown', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('button[data-s]');
    if (b) {
      e.preventDefault();
      void selectStreet(b.dataset.s!);
    }
  });
  document.addEventListener('click', (e) => {
    if (!(e.target as Element).closest('.search')) sugg.style.display = 'none';
  });

  const refreshBands = async () => {
    const t = await runQuery(app, { dimensions: [dim('Price Band')], calculations: [meas(M().n)], filters: filters(K.band), limit: 10 });
    const counts = BANDS.map((b) => toNumber(t.rows.find((r) => String(r[0]) === b)?.[1]) ?? 0);
    tables.bands = { columns: ['Price band', 'Sales'], rows: BANDS.map((b, i) => [bandLabel(b), counts[i]!]) };
    const mx = Math.max(1, ...counts);
    const tot = counts.reduce((a, b) => a + b, 0);
    const on = valuesOf(K.band);
    $('bandChart').innerHTML = BANDS.map((b, i) => `<button class="band" type="button" data-b="${esc(b)}" aria-pressed="${!on.length || on.includes(b)}"><span>${esc(bandLabel(b))}</span><i style="width:${Math.round((counts[i]! / mx) * 100)}%"></i><span>${nf(counts[i]!)} (${tot ? ((counts[i]! / tot) * 100).toFixed(0) : 0}%)</span></button>`).join('');
  };

  /* --- object menus: CSV export of what the card shows ---------------------------------------- */
  const exportQuery: Record<string, () => Promise<Table>> = {
    bucket: () => runQuery(app, { dimensions: [dim('Price Bucket (£250k steps)')], calculations: [meas(M().n)], filters: filters(), limit: 50 }),
    trend: () => runQuery(app, { dimensions: [dim('Sale Month')], calculations: [meas(M().med), meas(M().n)], filters: filters(), limit: 100 }),
    cond: async () => tables.kpis ?? { columns: [], rows: [] },
  };
  document.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('button[data-menu]');
    if (!b) return;
    const id = b.dataset.menu!;
    const r = b.getBoundingClientRect();
    const get = async () => (exportQuery[id] ? exportQuery[id]!() : (tables[id] ?? { columns: [], rows: [] }));
    const items: MenuItem[] = [
      { label: 'Export data (CSV)', run: async () => download(`london-house-prices-${id}.csv`, toCsv(await get()), 'text/csv') },
      { label: 'Copy data', run: async () => navigator.clipboard?.writeText(toCsv(await get())) },
      { label: 'Export image', disabled: true, title: 'Image export is not offered in this app' },
    ];
    menu.open({ x: r.left, y: r.bottom + 4 }, items);
  });

  /* --- refresh on every applied change --------------------------------------------------------- */
  const status = $('status');
  const fail = (what: string) => (error: unknown) => {
    console.error(`${what} failed`, error);
  };
  let first = true;
  const refresh = async () => {
    syncControls();
    $('statusP').textContent = 'Querying the semantic layer';
    const jobs = [
      refreshKpis().catch(fail('KPIs')),
      first ? Promise.resolve() : refreshBoroughs().catch(fail('Boroughs')),
      refreshStreets().catch(fail('Streets')),
      refreshBands().catch(fail('Bands')),
      refreshPostcodes().catch(fail('Postcodes')),
    ];
    if (first) {
      // The first borough query doubles as the connection check: retry it once, then say so.
      let ok = await refreshBoroughs().then(() => true, () => false);
      if (!ok) {
        $('statusP').textContent = 'Astrato did not answer; retrying…';
        await new Promise((r) => setTimeout(r, 3000));
        ok = await refreshBoroughs().then(() => true, (e: unknown) => (fail('Boroughs')(e), false));
      }
      if (!ok) {
        $('statusP').textContent = 'Could not reach Astrato. Reload the page to try again.';
        return;
      }
      first = false;
      status.classList.add('gone');
      map.invalidate();
    }
    await Promise.all(jobs);
  };
  bar.onApplied(() => void refresh());
  syncObjects();
  await refresh();
  initNav();
  initReveal();
  // Deep link to a section (?section=boroughs or #boroughs), once the data has drawn.
  const section = new URLSearchParams(location.search).get('section') ?? location.hash.slice(1);
  const target = section ? document.getElementById(section) : null;
  if (target) {
    document.querySelectorAll('.rv').forEach((e) => e.classList.add('in'));
    window.scrollTo({ top: target.getBoundingClientRect().top + scrollY - 50, behavior: 'instant' as ScrollBehavior });
  }
};

function initNav() {
  const links = [...document.querySelectorAll<HTMLAnchorElement>('nav.top a')];
  const secs = links.map((a) => document.querySelector<HTMLElement>(a.getAttribute('href')!)!);
  let last = -1;
  const spy = () => {
    const y = scrollY + 140;
    let i = 0;
    secs.forEach((s, j) => {
      if (s.getBoundingClientRect().top + scrollY <= y) i = j;
    });
    if (innerHeight + scrollY >= document.body.scrollHeight - 4) i = secs.length - 1;
    if (i === last) return;
    last = i;
    links.forEach((a, j) => a.classList.toggle('on', j === i));
    // Only when the strip overflows (phones), and never smooth: a smooth scroll of the strip
    // cancels the page's own smooth scroll in Chrome, which froze the section links.
    const on = links[i]!;
    const strip = on.parentNode as HTMLElement;
    if (strip.scrollWidth > strip.clientWidth) strip.scrollLeft = on.offsetLeft - 40;
  };
  let tick = 0;
  addEventListener('scroll', () => {
    if (!tick) tick = requestAnimationFrame(() => {
      tick = 0;
      spy();
    });
  }, { passive: true });
  spy();
}

function initReveal() {
  const els = document.querySelectorAll('.rv');
  if (REDUCE || !('IntersectionObserver' in window)) {
    els.forEach((e) => e.classList.add('in'));
    return;
  }
  const io = new IntersectionObserver((es) => es.forEach((e) => {
    if (e.isIntersecting) {
      e.target.classList.add('in');
      io.unobserve(e.target);
    }
  }), { rootMargin: '0px 0px -8% 0px' });
  els.forEach((e) => io.observe(e));
}
