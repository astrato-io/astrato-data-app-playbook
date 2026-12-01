/** Price Slider (dummy data): drag a price, watch demand, revenue, profit and stock-out move, send it through approval. */

import { renderApprovals } from './approvals';
import { renderBoard, type Ctx } from './board';
import { createCharts } from './charts';
import { loadProducts } from './data';
import { createData, loadCatalog, type AstratoApp } from './layer';
import { renderRange } from './range';
import { createStore } from './store';
import { download, el, esc, html, toast } from './ui';
import { toXlsx, type Table } from './xlsx';

type Tab = 'board' | 'range' | 'approvals';
const TABS: [Tab, string][] = [['board', 'Pricing board'], ['range', 'Range'], ['approvals', 'Approvals']];

const PROMPT =
  'Build me a price slider app for a DIY and garden retailer. Pick a product, drag one price slider and watch weekly units, revenue, profit and the stock-out day move on a real demand curve learned from a year of sales with promotions and seasonality. Mark the profit-maximising price. Add guardrails for minimum margin and maximum price move, an 8-week view of today\'s price against mine, and a big Send for approval button that goes propose, approve, go live with a mock write-back to the pricing system, with undo. Every number must come from the semantic layer.';

const SOURCES: [string, string][] = [
  ['Demand and profit curves', 'Grid view: 41 price points per product, from the elasticity fitted on 52 weeks of sales. Weekly Units, Weekly Demand, Weekly Revenue, Weekly Profit.'],
  ['Stock-out day and stock left', 'Grid and Forecast views: weekly demand against stock on hand plus the inbound delivery. Stockout Day, Stock Left After 8 Weeks.'],
  ['Change against today', 'Units, Revenue and Profit Change Pct, Profit Change 8 Weeks: stored measures, not browser maths.'],
  ['Profit-maximising price', 'Best Price: the price point with the highest 8-week profit after the stock limit.'],
  ['Last 4 weeks vs before', 'Revenue PoP, Profit PoP, Units PoP: stored ratio measures.'],
  ['Still in the browser', 'Formatting, animation of numbers, the guardrail pass/fail comparison against the thresholds you type, and the mocked approval trail.'],
];

export const runApp = async (app: AstratoApp, root: HTMLElement): Promise<void> => {
  const catalog = await loadCatalog(app);
  const data = createData(app, catalog);
  const charts = createCharts(app, catalog);
  const products = await loadProducts(data);
  const store = createStore();
  let tab: Tab = 'board';
  let exportTable: (() => Table) | undefined;
  let render = 0;

  root.replaceChildren();
  const header = el('header', 'top');
  const brand = html(
    `<div class="brand"><svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#12263a"/><path d="M6 21 L13 14 L18 18 L26 9" stroke="#f2701d" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/><circle cx="18" cy="18" r="3" fill="#0f8f6f"/></svg><div><span class="name">Price Slider</span><span class="co">Hartwell Home &amp; Garden</span></div></div>`,
  );
  const nav = el('nav', 'tabs');
  const tabButtons = TABS.map(([id, label]) => {
    const b = el('button', 'tab', label);
    b.type = 'button';
    b.addEventListener('click', () => {
      tab = id;
      void draw();
    });
    nav.append(b);
    return [id, b] as const;
  });
  const tools = el('div', 'tools');
  const undoBtn = el('button', 'btn light sm', 'Undo');
  undoBtn.type = 'button';
  const roleSel = el('select', 'role');
  roleSel.setAttribute('aria-label', 'Viewing as');
  for (const [v, l] of [['Analyst', 'As: Analyst'], ['Approver', 'As: Approver']] as const) roleSel.append(Object.assign(el('option'), { value: v, textContent: l }));
  const layerBtn = el('button', 'btn ghost sm', 'Where numbers come from');
  layerBtn.type = 'button';
  const exportBtn = el('button', 'btn light sm', 'Export to Excel');
  exportBtn.type = 'button';
  const tip = html(`<span class="tip" tabindex="0" role="note" aria-label="A prompt that could have built this app"><b>i</b><span class="tip-body"><em>A prompt that could have built this app</em>${esc(PROMPT)}</span></span>`);
  tools.append(roleSel, undoBtn, layerBtn, exportBtn, tip);
  header.append(brand, nav, tools);
  const page = el('main', 'page');
  root.append(header, page);

  const refreshHeader = () => {
    undoBtn.disabled = !store.canUndo();
    undoBtn.title = store.canUndo() ? `Undo: ${store.undoLabel()}` : 'Nothing to undo';
    roleSel.value = store.state.role;
    const pending = store.state.proposals.filter((p) => p.status === 'Proposed' || p.status === 'Approved').length;
    const b = tabButtons.find(([id]) => id === 'approvals')![1];
    b.textContent = pending ? `Approvals (${pending})` : 'Approvals';
  };
  roleSel.addEventListener('change', () => {
    store.state.role = roleSel.value as 'Analyst' | 'Approver';
    store.emit();
    refreshHeader();
    toast(store.state.role === 'Approver' ? 'You are now the Head of Trading' : 'You are now the pricing analyst');
  });
  undoBtn.addEventListener('click', () => {
    const label = store.undo();
    refreshHeader();
    if (label) toast(`Undone: ${label}`);
  });
  exportBtn.addEventListener('click', () => {
    if (!exportTable) return;
    download(`price-slider-${tab}.xlsx`, toXlsx(exportTable()));
    toast('Excel file downloaded');
  });
  layerBtn.addEventListener('click', () => {
    const d = html(`<div class="modal" role="dialog" aria-modal="true" aria-label="Where the numbers come from"><div class="sheet"><div class="sheet-head"><div><span class="eyebrow">Semantic layer</span><h3>Where the numbers come from</h3><p>The app only picks a product and a price point and asks the layer. It never works out revenue, margin or stock-out itself.</p></div><button class="x" data-x="close" aria-label="Close">&times;</button></div><dl class="defs">${SOURCES.map(([n, t]) => `<dt>${esc(n)}</dt><dd>${esc(t)}</dd>`).join('')}</dl></div></div>`);
    d.addEventListener('click', (e) => {
      if (e.target === d || (e.target as HTMLElement).dataset.x === 'close') d.remove();
    });
    document.body.append(d);
  });
  store.onChange(refreshHeader);

  const ctx: Ctx = {
    data, charts, products, store, page,
    setExport: (fn) => {
      exportTable = fn;
    },
    go: (to) => {
      tab = to;
      void draw();
    },
    openProduct: () => undefined,
    refreshHeader,
  };

  const boardCache: { node?: HTMLElement } = {};
  async function draw(): Promise<void> {
    const mine = ++render;
    for (const id of ['board', 'range']) charts.clear(id);
    for (const [id, b] of tabButtons) b.classList.toggle('on', id === tab);
    exportTable = undefined;
    const stage = el('div', 'stage');
    page.replaceChildren(stage);
    const sub: Ctx = { ...ctx, page: stage };
    boardCache.node = stage;
    try {
      if (tab === 'board') {
        await renderBoard(sub);
        ctx.openProduct = sub.openProduct;
      } else if (tab === 'range') await renderRange(sub);
      else renderApprovals(sub);
    } catch (error) {
      console.error(error);
      if (mine === render) page.replaceChildren(el('p', 'chart-error', `This page could not load: ${error instanceof Error ? error.message : String(error)}`));
    }
    refreshHeader();
  }

  await draw();
};
