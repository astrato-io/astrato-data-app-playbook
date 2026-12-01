/** The pricing board: product rail, the price slider, live outcome tiles and the native charts that respond to it. */

import { GREEN, GREY, INK, ORANGE, RED, type Chart, type Charts, type ChartSpec } from './charts';
import { loadGrid, loadStanding, type PriceRow, type ProductRow, type Standing } from './data';
import type { Data, Filter } from './layer';
import { submitProposal } from './approvals';
import type { Store } from './store';
import { arrowPct, card, el, esc, gbp, html, int, signedGbp, signedPct, tween } from './ui';
import type { Table } from './xlsx';

export interface Ctx {
  readonly data: Data;
  readonly charts: Charts;
  readonly products: readonly ProductRow[];
  readonly store: Store;
  readonly page: HTMLElement;
  setExport(fn: (() => Table) | undefined): void;
  go(tab: 'board' | 'range' | 'approvals'): void;
  openProduct: (name: string) => void;
  refreshHeader(): void;
}

const SOFT = '#c7d2df';
const METRICS = [
  { id: 'profit', label: 'Profit', measure: 'Forecast Profit' },
  { id: 'revenue', label: 'Revenue', measure: 'Forecast Revenue' },
  { id: 'units', label: 'Units', measure: 'Forecast Units' },
  { id: 'stock', label: 'Stock left', measure: 'Forecast Stock' },
] as const;

export const renderBoard = async (ctx: Ctx): Promise<void> => {
  const { data, charts, products, store, page } = ctx;
  const st = store.state;
  const byName = new Map(products.map((p) => [p.name, p]));
  if (!st.product || !byName.has(st.product)) st.product = products[0]!.name;
  let first = true;

  let grid: PriceRow[] = [];
  let standing: Standing | undefined;
  let todayIdx = 20;
  let bestIdx = 20;
  let idx = 20;
  let metric: (typeof METRICS)[number]['id'] = 'profit';
  let timer = 0;
  let token = 0;
  let animating = 0;

  // ------------------------------------------------------------------ layout
  const wrap = el('div', 'board');
  const rail = el('aside', 'rail');
  const main = el('div', 'mainpane');
  wrap.append(rail, main);
  page.append(wrap);

  const railHead = html('<div class="rail-head"><b>Range</b><span>Sorted by profit upside</span></div>');
  const railList = el('div', 'rail-list');
  rail.append(railHead, railList);
  const select = el('select', 'picker');
  select.setAttribute('aria-label', 'Choose a product');
  for (const p of products) select.append(Object.assign(el('option'), { value: p.name, textContent: `${p.name}  (${signedGbp(p.upside)})` }));
  select.addEventListener('change', () => void choose(select.value));

  const railItems = new Map<string, HTMLButtonElement>();
  for (const p of products) {
    const b = el('button', 'rail-item');
    b.type = 'button';
    b.innerHTML = `<span class="dot ${p.stance === 'Under-priced' ? 'up' : p.stance === 'Over-priced' ? 'down' : 'flat'}"></span><span class="ri-main"><span class="ri-name">${esc(p.name)}</span><span class="ri-meta">${esc(p.category)} &middot; ${gbp(p.price, 2)}</span></span><span class="ri-up">${signedGbp(p.upside)}</span>`;
    b.addEventListener('click', () => void choose(p.name));
    railItems.set(p.name, b);
    railList.append(b);
  }

  const hero = el('section', 'card hero');
  hero.innerHTML = `
    <div class="hero-head">
      <div><span class="eyebrow" data-k="cat"></span><h1 data-k="name"></h1><p class="hero-sub" data-k="sub"></p></div>
      <span class="stance" data-k="stance"></span>
    </div>
    <div class="readout">
      <div class="ro"><span class="ro-l">Today</span><strong class="ro-v muted" data-k="today"></strong></div>
      <div class="ro-arrow" aria-hidden="true">&rarr;</div>
      <div class="ro big"><span class="ro-l">New price</span><strong class="ro-v new" data-k="new"></strong></div>
      <div class="ro"><span class="ro-l">Change</span><strong class="ro-v" data-k="chg"></strong></div>
    </div>
    <div class="slider" data-k="slider">
      <div class="track-wrap">
        <input type="range" min="0" max="40" step="1" value="20" aria-label="New price" data-k="range" />
        <div class="tick today" data-k="ttoday"><i></i><span>Today</span></div>
        <div class="tick best" data-k="tbest"><i></i><span data-k="tbestl">Profit-maximising</span></div>
      </div>
      <div class="ends"><span data-k="min"></span><span class="hint" data-k="hint">Drag to try a price</span><span data-k="max"></span></div>
    </div>
    <div class="verdict">
      <div class="verdict-text"><span class="ro-l">Gross profit over the next 8 weeks, against today's price</span><strong class="big-delta" data-k="vd"></strong><span class="verdict-sub" data-k="vs"></span></div>
      <div class="verdict-actions">
        <button class="btn ghost" data-k="bestbtn" type="button">Jump to profit-maximising price</button>
        <button class="btn cta" data-k="send" type="button"><span data-k="sendl">Send for approval</span><small data-k="sends"></small></button>
      </div>
    </div>`;
  const $ = <T extends HTMLElement = HTMLElement>(k: string, root: ParentNode = hero): T => root.querySelector<T>(`[data-k="${k}"]`)!;
  const range = $<HTMLInputElement>('range');

  const standingRow = el('div', 'kpis three standing');
  const standingDefs = [
    { label: 'Revenue, last 4 weeks', measure: 'Hist Revenue', colour: INK, key: 'revenue' },
    { label: 'Profit, last 4 weeks', measure: 'Hist Profit', colour: GREEN, key: 'profit' },
    { label: 'Units, last 4 weeks', measure: 'Hist Units', colour: '#4a7fb5', key: 'units' },
  ] as const;
  const standingNodes = standingDefs.map((d) => {
    const n = html(`<article class="kpi quiet"><span class="kpi-label">${d.label}</span><strong class="kpi-value" data-v=""></strong><span class="kpi-delta"></span><span class="kpi-note">vs the 4 weeks before</span><div class="spark"></div></article>`);
    standingRow.append(n);
    return n;
  });

  const tiles = el('div', 'kpis four');
  const tileDefs = [
    { label: 'Units a week', measure: 'Forecast Units', colour: INK },
    { label: 'Revenue a week', measure: 'Forecast Revenue', colour: '#4a7fb5' },
    { label: 'Profit a week', measure: 'Forecast Profit', colour: GREEN },
    { label: 'Stock-out day', measure: 'Forecast Stock', colour: RED },
  ] as const;
  const tileNodes = tileDefs.map((d) => {
    const n = html(`<article class="kpi live"><span class="kpi-label">${d.label}</span><strong class="kpi-value"></strong><span class="kpi-delta"></span><span class="kpi-note"></span><div class="spark"></div></article>`);
    tiles.append(n);
    return n;
  });

  const demandCard = card('Demand curve', 'Weekly demand at every price we could set. Grey is today, orange is your price, green is the profit-maximiser.');
  const profitCard = card('Profit curve', 'Gross profit a week. The green bar is the best price: after it, every extra pound loses more volume than it earns.');
  const whatifCard = card('Next 8 weeks: today\'s price against yours', 'Black Friday lands in week 7. Stock is what the shelf has plus the next delivery.');
  const histCard = card('A year of sales', 'The 52 weeks the elasticity was learned from. Orange weeks ran a promotion.');
  const chips = el('div', 'chips');
  for (const m of METRICS) {
    const b = el('button', `chip${m.id === metric ? ' on' : ''}`, m.label);
    b.type = 'button';
    b.addEventListener('click', () => {
      metric = m.id;
      chips.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c === b));
      scheduleCharts(0);
    });
    chips.append(b);
  }
  whatifCard.head.append(chips);

  const guard = el('section', 'card guard');
  guard.innerHTML = `
    <div class="card-head"><div><h3>Guardrails</h3><p>Set by pricing policy. Breaking one sends the change as an exception.</p></div></div>
    <div class="guard-grid">
      <label>Minimum margin <span><input type="number" min="0" max="90" step="1" data-k="gmin" />%</span></label>
      <label>Largest price move <span><input type="number" min="1" max="30" step="1" data-k="gmax" />%</span></label>
    </div>
    <div class="guard-status" data-k="gstat"></div>
    <div class="stockplan" data-k="stockplan"></div>`;
  const gmin = $<HTMLInputElement>('gmin', guard);
  const gmax = $<HTMLInputElement>('gmax', guard);
  gmin.value = String(st.guard.minMargin);
  gmax.value = String(st.guard.maxChange);
  const onGuard = () => {
    st.guard = { minMargin: Number(gmin.value) || 0, maxChange: Number(gmax.value) || 0 };
    store.emit();
    paint();
  };
  gmin.addEventListener('input', onGuard);
  gmax.addEventListener('input', onGuard);

  const g1 = el('div', 'grid two');
  g1.append(demandCard.box, profitCard.box);
  const g2 = el('div', 'grid wide');
  g2.append(whatifCard.box, guard);
  main.append(el('div', 'mobile-pick', ''), hero, standingRow, tiles, g1, g2, histCard.box);
  main.querySelector('.mobile-pick')!.append(select);

  // ------------------------------------------------------------------ charts
  const live: { chart: Chart; filters: () => Filter[]; patch?: () => Partial<ChartSpec> }[] = [];
  const mountChart = (host: HTMLElement, spec: ChartSpec, filters: () => Filter[], patch?: () => Partial<ChartSpec>) => {
    const chart = charts.mount(host, { ...spec, filters: filters(), ...(patch ? patch() : {}) }, 'board');
    live.push({ chart, filters, patch });
  };
  const row = () => grid[idx]!;
  const todayRow = () => grid[todayIdx]!;
  const bestRow = () => grid[bestIdx]!;
  const prodF = (): Filter => ({ field: 'Product', values: [st.product] });
  const labelsF = (): Filter => ({ field: 'Price Label', values: grid.length ? [...new Set([todayRow().label, row().label])] : [] });
  const colours = (): Record<string, string> => {
    if (!grid.length) return {};
    const o: Record<string, string> = {};
    o[todayRow().label] = GREY;
    o[row().label] = ORANGE;
    o[bestRow().label] = GREEN;
    return o;
  };
  const curveSpec = (measure: string): ChartSpec => ({ type: 'bar', view: 'Grid', dims: ['Price Label'], measures: [{ name: measure }], sort: 'dimension', colour: SOFT, valueColours: {} });
  mountChart(demandCard.host, curveSpec('Weekly Demand'), () => [prodF()], () => ({ valueColours: colours() }));
  mountChart(profitCard.host, curveSpec('Weekly Profit'), () => [prodF()], () => ({ valueColours: colours() }));
  mountChart(
    whatifCard.host,
    { type: 'line', view: 'Forecast', dims: ['Week Label', 'Price Label'], measures: [{ name: 'Forecast Profit' }], legend: true, valueColours: {} },
    () => [prodF(), labelsF()],
    () => {
      const m = METRICS.find((x) => x.id === metric)!;
      const c: Record<string, string> = {};
      if (grid.length) {
        c[todayRow().label] = GREY;
        c[row().label] = ORANGE;
      }
      return { measures: [{ name: m.measure }], valueColours: c };
    },
  );
  mountChart(histCard.host, { type: 'bar', view: 'Sales', dims: ['Week Label', 'Promo'], measures: [{ name: 'Hist Units' }], stacked: true, sort: 'dimension', legend: true, valueColours: { Promotion: ORANGE, Regular: '#7d93ab' } }, () => [prodF()]);
  tileDefs.forEach((d, i) => mountChart(tileNodes[i]!.querySelector<HTMLElement>('.spark')!, { type: 'line', view: 'Forecast', dims: ['Week Label'], measures: [{ name: d.measure }], bare: true, area: true, colour: d.colour }, () => [prodF(), { field: 'Price Label', values: grid.length ? [row().label] : [] }]));
  standingDefs.forEach((d, i) => mountChart(standingNodes[i]!.querySelector<HTMLElement>('.spark')!, { type: 'line', view: 'Sales', dims: ['Week Label'], measures: [{ name: d.measure }], bare: true, area: true, colour: d.colour }, () => [prodF()]));
  charts.flush();

  const pushCharts = () => {
    for (const l of live) l.chart.update(l.filters(), l.patch?.());
  };
  const scheduleCharts = (ms = 170) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(pushCharts, ms);
  };

  // ------------------------------------------------------------------ painting (everything read from layer rows)
  const stockText = (r: PriceRow): string => (r.stockout >= 57 ? 'None in 8 wks' : `Day ${int(r.stockout)}`);
  const evalGuard = (r: PriceRow) => {
    const marginOk = r.marginPct >= st.guard.minMargin;
    const moveOk = Math.abs(r.changePct) <= st.guard.maxChange;
    return { marginOk, moveOk, ok: marginOk && moveOk };
  };
  const paint = () => {
    if (!grid.length) return;
    const r = row();
    const t = todayRow();
    const p = byName.get(st.product)!;
    const dir = r.dProfit8 > 0.5 ? 'good' : r.dProfit8 < -0.5 ? 'bad' : 'flat';
    tween($('new'), r.price, (v) => gbp(v, 2));
    $('today').textContent = gbp(t.price, 2);
    $('chg').textContent = Math.abs(r.changePct) < 0.05 ? 'no change' : signedPct(r.changePct);
    $('chg').className = `ro-v ${r.changePct > 0.05 ? 'up' : r.changePct < -0.05 ? 'down' : ''}`;
    $('vd').textContent = Math.abs(r.dProfit8) < 0.5 ? 'No change' : `${signedGbp(r.dProfit8)} (${signedPct(r.dProfit)})`;
    $('vd').className = `big-delta ${dir}`;
    $('vs').textContent = idx === bestIdx ? 'This is the profit-maximising price.' : `The profit-maximising price is ${gbp(bestRow().price, 2)}, worth ${signedGbp(bestRow().dProfit8)}.`;
    const g = evalGuard(r);
    const changed = idx !== todayIdx;
    const send = $<HTMLButtonElement>('send');
    send.disabled = !changed;
    $('sendl').textContent = changed ? (g.ok ? 'Send for approval' : 'Send as exception') : 'Drag the slider to propose a price';
    $('sends').textContent = changed ? `${gbp(t.price, 2)} to ${gbp(r.price, 2)}` : '';
    send.classList.toggle('warn', changed && !g.ok);
    $('hint').textContent = changed ? `${Math.abs(idx - todayIdx)} step${Math.abs(idx - todayIdx) === 1 ? '' : 's'} ${idx > todayIdx ? 'up' : 'down'} from today` : 'Drag to try a price';
    $('ttoday').style.left = pos(todayIdx);
    $('tbest').style.left = pos(bestIdx);
    $('tbest').classList.toggle('near', idx === bestIdx);
    hero.style.setProperty('--fill', `${(idx / 40) * 100}%`);
    hero.classList.toggle('breach', changed && !g.ok);
    // tiles
    const set = (i: number, value: string, deltaText: string, good: boolean | null, note: string, numeric?: { v: number; f: (v: number) => string }) => {
      const n = tileNodes[i]!;
      const v = n.querySelector<HTMLElement>('.kpi-value')!;
      if (numeric) tween(v, numeric.v, numeric.f);
      else v.textContent = value;
      const d = n.querySelector<HTMLElement>('.kpi-delta')!;
      d.textContent = deltaText;
      d.className = `kpi-delta ${good === null ? 'flat' : good ? 'good' : 'bad'}`;
      n.querySelector('.kpi-note')!.textContent = note;
    };
    set(0, '', arrowPct(r.dUnits), r.dUnits === 0 ? null : r.dUnits > 0, `${int(t.units)} today`, { v: r.units, f: (x) => int(x) });
    set(1, '', arrowPct(r.dRevenue), r.dRevenue === 0 ? null : r.dRevenue > 0, `${gbp(t.revenue)} today`, { v: r.revenue, f: (x) => gbp(x) });
    set(2, '', arrowPct(r.dProfit), r.dProfit === 0 ? null : r.dProfit > 0, `${gbp(t.profit)} today &middot; margin ${r.marginPct.toFixed(1)}%`.replace('&middot;', '·'), { v: r.profit, f: (x) => gbp(x) });
    const shift = r.stockoutShift;
    set(3, stockText(r), shift === 0 ? 'same as today' : `${shift > 0 ? '▲' : '▼'} ${Math.abs(shift)} day${Math.abs(shift) === 1 ? '' : 's'} ${shift > 0 ? 'later' : 'sooner'}`, shift === 0 ? null : shift > 0, `${stockText(t)} today · ${int(p.stock)} on hand, ${int(p.inbound)} inbound`);
    $('stockplan', guard).innerHTML = `<span class="eyebrow">Stock plan</span><div><b>${int(p.stock)}</b> on hand today<br><b>${int(p.inbound)}</b> inbound on the next delivery<br>Elasticity <b>${p.elasticity.toFixed(2)}</b>, learned from 52 weeks</div>`;
    // guardrail status
    $('gstat', guard).innerHTML = changed
      ? `<span class="pill ${g.marginOk ? 'ok' : 'no'}">Margin ${r.marginPct.toFixed(1)}% ${g.marginOk ? 'meets' : 'is below'} the ${st.guard.minMargin}% minimum</span><span class="pill ${g.moveOk ? 'ok' : 'no'}">Move of ${signedPct(r.changePct)} ${g.moveOk ? 'is within' : 'exceeds'} ±${st.guard.maxChange}%</span>`
      : '<span class="pill idle">Move the slider to check the guardrails</span>';
    const liveP = st.live[st.product];
    $('stance').innerHTML = liveP ? `<span class="liveflag">Live at ${gbp(liveP, 2)}</span>` : esc(p.stance);
    $('stance').className = `stance ${liveP ? 'live' : p.stance === 'Under-priced' ? 'up' : p.stance === 'Over-priced' ? 'down' : 'flat'}`;
  };
  const pos = (i: number): string => `calc(${(i / 40) * 100}% + ${(0.5 - i / 40) * 22}px)`;

  const paintStatic = () => {
    const p = byName.get(st.product)!;
    $('cat').textContent = p.category;
    $('name').textContent = p.name;
    $('sub').textContent = `Elasticity ${p.elasticity.toFixed(2)}: at today's price, a 1% rise loses about ${Math.abs(p.elasticity).toFixed(1)}% of units. Margin today ${p.margin.toFixed(1)}%.`;
    $('min').textContent = gbp(p.minPrice, 2);
    $('max').textContent = gbp(p.maxPrice, 2);
    $('tbestl').textContent = `Profit-maximising ${gbp(p.best, 2)}`;
    for (const [n, b] of railItems) b.classList.toggle('on', n === st.product);
    select.value = st.product;
    railItems.get(st.product)?.scrollIntoView({ block: 'nearest' });
    if (standing) {
      const vals = [
        [standing.revenue4, standing.revenuePop, gbp],
        [standing.profit4, standing.profitPop, gbp],
        [standing.units4, standing.unitsPop, (v: number) => int(v)],
      ] as const;
      vals.forEach(([v, pop, f], i) => {
        const n = standingNodes[i]!;
        tween(n.querySelector<HTMLElement>('.kpi-value')!, v, (x) => f(x));
        const d = n.querySelector<HTMLElement>('.kpi-delta')!;
        d.textContent = arrowPct(pop);
        d.className = `kpi-delta ${pop >= 0 ? 'good' : 'bad'}`;
      });
    }
  };

  // ------------------------------------------------------------------ interactions
  const setIdx = (i: number, commit: boolean) => {
    idx = Math.max(0, Math.min(grid.length - 1, i));
    range.value = String(idx);
    st.idx[st.product] = idx;
    paint();
    scheduleCharts(commit ? 0 : 170);
  };
  range.addEventListener('pointerdown', () => {
    cancelAnimationFrame(animating);
    store.checkpoint(`Price change on ${st.product}`);
  });
  range.addEventListener('input', () => {
    cancelAnimationFrame(animating);
    setIdx(Number(range.value), false);
  });
  range.addEventListener('change', () => scheduleCharts(0));
  range.addEventListener('keydown', () => store.checkpoint(`Price change on ${st.product}`));
  $('bestbtn').addEventListener('click', () => {
    store.checkpoint(`Jump to best price on ${st.product}`);
    glide(bestIdx);
  });
  $('send').addEventListener('click', () => {
    const r = row();
    const t = todayRow();
    const g = evalGuard(r);
    submitProposal(ctx, { product: st.product, from: t.price, to: r.price, changePct: r.changePct, profitDelta8: r.dProfit8, marginPct: r.marginPct, stockout: r.stockout, exception: !g.ok, why: g.ok ? '' : `${!g.marginOk ? `margin ${r.marginPct.toFixed(1)}% is below the ${st.guard.minMargin}% minimum` : ''}${!g.marginOk && !g.moveOk ? '; ' : ''}${!g.moveOk ? `move ${signedPct(r.changePct)} exceeds ±${st.guard.maxChange}%` : ''}` });
    paint();
  });

  const glide = (target: number) => {
    cancelAnimationFrame(animating);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return setIdx(target, true);
    const from = idx;
    const t0 = performance.now();
    const dur = Math.min(1300, 260 + Math.abs(target - from) * 55);
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / dur);
      setIdx(Math.round(from + (target - from) * (1 - Math.pow(1 - p, 3))), p >= 1);
      if (p < 1) animating = requestAnimationFrame(step);
    };
    animating = requestAnimationFrame(step);
  };

  async function choose(name: string): Promise<void> {
    if (name === st.product && grid.length) return;
    const mine = ++token;
    st.product = name;
    paintStatic();
    wrap.classList.add('loading');
    try {
      const [g, s] = await Promise.all([loadGrid(data, name), loadStanding(data, name)]);
      if (mine !== token) return;
      grid = g;
      standing = s;
      const p = byName.get(name)!;
      todayIdx = Math.max(0, grid.findIndex((x) => Math.abs(x.changePct) < 0.01));
      bestIdx = Math.max(0, grid.findIndex((x) => Math.abs(x.price - p.best) < 0.005));
      idx = st.idx[name] ?? todayIdx;
      range.value = String(idx);
      paintStatic();
      paint();
      pushCharts();
      ctx.setExport(() => ({
        columns: ['Price', 'Change %', 'Units a week', 'Revenue a week', 'Profit a week', 'Margin %', 'Profit over 8 weeks', 'Profit change over 8 weeks', 'Stock-out day', 'Marker'],
        rows: grid.map((x) => [x.price, x.changePct, x.units, x.revenue, x.profit, x.marginPct, x.profit8, x.dProfit8, x.stockout >= 57 ? 'none in 8 weeks' : x.stockout, x.idx === bestIdx ? 'Profit-maximising price' : x.idx === todayIdx ? 'Today' : '']),
      }));
      if (first && idx === todayIdx) {
        first = false;
        window.setTimeout(() => {
          if (idx === todayIdx && token === mine) glide(bestIdx);
        }, 1700);
      }
      first = false;
    } catch (error) {
      console.error(error);
      main.prepend(el('p', 'chart-error', `Could not load ${name}: ${error instanceof Error ? error.message : String(error)}`));
    } finally {
      if (mine === token) wrap.classList.remove('loading');
    }
  }

  ctx.openProduct = (name) => void choose(name);
  store.onChange(() => {
    if (!wrap.isConnected) return;
    if (grid.length) {
      idx = st.idx[st.product] ?? todayIdx;
      range.value = String(idx);
      paint();
      scheduleCharts(0);
    }
  });
  await choose(st.product);
};
