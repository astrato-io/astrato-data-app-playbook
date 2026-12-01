/** The range view: every product at a glance, with trend sparklines in the table and the size of each pricing prize. */

import { GREEN, INK, ORANGE, type ChartSpec } from './charts';
import type { Ctx } from './board';
import { loadPortfolio } from './data';
import { arrowPct, card, el, esc, gbp, html, int, signedGbp, tween } from './ui';

export const renderRange = async (ctx: Ctx): Promise<void> => {
  const { charts, products, page, data } = ctx;
  const wrap = el('div', 'range');
  page.append(wrap);

  const top = products.slice(0, 6);
  const opp = el('section', 'card opps');
  opp.innerHTML = '<div class="card-head"><div><h3>Biggest pricing prizes</h3><p>Open any product on the pricing board.</p></div></div>';
  const row = el('div', 'opp-row');
  for (const p of top) {
    const b = el('button', 'opp');
    b.type = 'button';
    b.innerHTML = `<span class="opp-n">${esc(p.name)}</span><span class="opp-v">${signedGbp(p.upside)}</span><span class="opp-s">${gbp(p.price, 2)} to ${gbp(p.best, 2)}</span>`;
    b.addEventListener('click', () => {
      ctx.store.state.product = p.name;
      ctx.go('board');
    });
    row.append(b);
  }
  opp.append(row);

  const kpis = el('div', 'kpis four');
  const defs: { label: string; note: string; spec: ChartSpec }[] = [
    { label: 'Revenue, last 4 weeks', note: 'vs the 4 weeks before', spec: { type: 'line', view: 'Sales', dims: ['Week Label'], measures: [{ name: 'Hist Revenue' }], bare: true, area: true, colour: INK } },
    { label: 'Profit, last 4 weeks', note: 'vs the 4 weeks before', spec: { type: 'line', view: 'Sales', dims: ['Week Label'], measures: [{ name: 'Hist Profit' }], bare: true, area: true, colour: GREEN } },
    { label: 'Units, last 4 weeks', note: 'vs the 4 weeks before', spec: { type: 'line', view: 'Sales', dims: ['Week Label'], measures: [{ name: 'Hist Units' }], bare: true, area: true, colour: '#4a7fb5' } },
    { label: 'Profit available at best prices', note: '8 weeks, across the range', spec: { type: 'bar', view: 'Products', dims: ['Product'], measures: [{ name: 'Upside 8 Weeks' }], bare: true, sort: 'measure', colour: ORANGE } },
  ];
  const nodes = defs.map((d) => {
    const n = html(`<article class="kpi"><span class="kpi-label">${d.label}</span><strong class="kpi-value">&nbsp;</strong><span class="kpi-delta"></span><span class="kpi-note">${d.note}</span><div class="spark"></div></article>`);
    kpis.append(n);
    charts.mount(n.querySelector<HTMLElement>('.spark')!, d.spec, 'range');
    return n;
  });

  const tableCard = card('All 30 products', 'Price, margin and the trend behind them, 52 weeks. Everything here is a layer measure.', 'tall');
  charts.mount(tableCard.host, {
    type: 'table', view: 'Sales', dims: ['Product', 'Category'],
    measures: [
      { name: 'Range Upside', label: 'Profit upside' }, { name: 'Range Price', label: 'Price' }, { name: 'Range Best Price', label: 'Best price' },
      { name: 'Range Margin Pct', label: 'Margin %' }, { name: 'Range Elasticity', label: 'Elasticity' }, { name: 'Range Stockout Day', label: 'Stock-out day' },
    ],
    sparks: [{ name: 'Hist Units', label: 'Sales trend', colour: INK }, { name: 'Hist Profit', label: 'Profit trend', colour: GREEN }],
    sparkAxis: 'Sales Week', sort: 'measure', rows: 40,
  }, 'range');
  const prize = card('Profit upside by product', 'Extra gross profit over 8 weeks if each product moved to its best price.', 'tall');
  charts.mount(prize.host, { type: 'bar', view: 'Products', dims: ['Product'], measures: [{ name: 'Upside 8 Weeks' }], horizontal: true, sort: 'measure', colour: ORANGE, rows: 30 }, 'range');
  const g = el('div', 'grid');
  g.append(tableCard.box, prize.box);
  wrap.append(opp, kpis, g);
  charts.flush();

  ctx.setExport(() => ({
    columns: ['Product', 'Category', 'Today price', 'Best price', 'Profit upside over 8 weeks', 'Upside %', 'Margin % today', 'Elasticity', 'Stock-out day', 'Stock on hand', 'Stance'],
    rows: products.map((p) => [p.name, p.category, p.price, p.best, p.upside, p.upsidePct, p.margin, p.elasticity, p.stockout >= 57 ? 'none in 8 weeks' : p.stockout, p.stock, p.stance]),
  }));

  const pf = await loadPortfolio(data);
  const set = (i: number, v: number, f: (v: number) => string, pop?: number) => {
    const n = nodes[i]!;
    tween(n.querySelector<HTMLElement>('.kpi-value')!, v, f);
    if (pop !== undefined) {
      const d = n.querySelector<HTMLElement>('.kpi-delta')!;
      d.textContent = arrowPct(pop);
      d.className = `kpi-delta ${pop >= 0 ? 'good' : 'bad'}`;
    }
  };
  set(0, pf.revenue4, (v) => gbp(v), pf.revenuePop);
  set(1, pf.profit4, (v) => gbp(v), pf.profitPop);
  set(2, pf.units4, (v) => int(v), pf.unitsPop);
  set(3, pf.upside, (v) => gbp(v));
  const d3 = nodes[3]!.querySelector<HTMLElement>('.kpi-delta')!;
  d3.textContent = `${gbp(pf.profitBest)} vs ${gbp(pf.profitNow)} today`;
  d3.className = 'kpi-delta good';
};
