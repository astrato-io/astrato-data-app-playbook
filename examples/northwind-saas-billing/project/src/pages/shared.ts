/** Page building blocks: cards, native chart cards and the KPI strip with its sparklines. */

import type { SpecSource } from '../charts';
import type { Ctx, Series } from '../ctx';
import { el, monthName } from '../ui';

export const card = (title: string, sub?: string, className = ''): { root: HTMLElement; body: HTMLElement } => {
  const root = el('section', `card ${className}`.trim());
  const head = el('header', 'card-head');
  head.append(el('h3', undefined, title));
  if (sub) head.append(el('p', undefined, sub));
  const body = el('div', 'card-body');
  root.append(head, body);
  return { root, body };
};

/** `sub` and `spec` may be functions: they are re-read when a filter changes, and the chart updates in place. */
export const chartCard = (ctx: Ctx, title: string, sub: string | (() => string), spec: SpecSource, className = '', height = 290): HTMLElement => {
  const { root, body } = card(title, typeof sub === 'string' ? sub : sub(), className);
  if (typeof sub === 'function') {
    const line = root.querySelector('.card-head p');
    ctx.onRefresh(() => {
      if (line) line.textContent = sub();
    });
  }
  const host = el('div', 'chart');
  host.style.height = `${height}px`;
  body.append(host);
  ctx.charts.mount(host, spec);
  return root;
};

export const grid = (className: string, ...children: HTMLElement[]): HTMLElement => {
  const g = el('div', `grid ${className}`);
  g.append(...children);
  return g;
};

export interface KpiDef {
  readonly label: string;
  readonly measure: string;
  readonly format: (n: number) => string;
  /** `pts` for a rate (shown as a change in percentage points); `pct` for a count or amount. */
  readonly delta: 'pct' | 'pts';
  readonly goodWhenUp: boolean;
  readonly hint: string;
  readonly spark?: boolean;
}

const chip = (def: KpiDef, now: number | undefined, before: number | undefined): HTMLElement => {
  const node = el('span', 'delta');
  if (now === undefined || before === undefined || (def.delta === 'pct' && before === 0)) {
    node.textContent = '—';
    node.classList.add('flat');
    return node;
  }
  const change = def.delta === 'pct' ? (now - before) / Math.abs(before) : now - before;
  const up = change > 0;
  const tiny = Math.abs(change) < (def.delta === 'pct' ? 0.0005 : 0.00005);
  const text = def.delta === 'pct' ? `${(Math.abs(change) * 100).toFixed(1)}%` : `${(Math.abs(change) * 100).toFixed(2)} pts`;
  node.textContent = `${tiny ? '' : up ? '▲ ' : '▼ '}${text}`;
  node.classList.add(tiny ? 'flat' : up === def.goodWhenUp ? 'good' : 'bad');
  return node;
};

export const kpiStrip = (ctx: Ctx, defs: readonly KpiDef[], series: Series): HTMLElement => {
  const strip = el('div', 'kpis');
  const paints: ((series: Series) => void)[] = [];
  for (const def of defs) {
    const box = el('article', 'kpi');
    box.title = def.hint;
    const top = el('div', 'kpi-top');
    const delta = el('span', 'delta');
    top.append(el('span', 'kpi-label', def.label), delta);
    const value = el('div', 'kpi-value');
    const foot = el('div', 'kpi-foot');
    box.append(top, value, foot);
    paints.push((data) => {
      const month = ctx.state.month;
      const prev = ctx.previousMonth();
      const now = data.get(month)?.[def.measure];
      const before = prev ? data.get(prev)?.[def.measure] : undefined;
      value.textContent = now === undefined ? '—' : def.format(now);
      foot.textContent = prev ? `vs ${monthName(prev, true)}` : 'first month';
      const next = chip(def, now, before);
      delta.className = next.className;
      delta.textContent = next.textContent;
    });
    if (def.spark !== false) {
      const host = el('div', 'spark');
      box.append(host);
      ctx.charts.mount(host, () => ({ type: 'line', dims: ['Month'], measures: [{ name: def.measure }], filters: ctx.f(), bare: true, area: true }));
    }
    strip.append(box);
  }
  const paint = (data: Series) => paints.forEach((fn) => fn(data));
  paint(series);
  ctx.onRefresh(async () => paint(await ctx.series()));
  return strip;
};

/** A compact stat with no chart. */
export const statStrip = (ctx: Ctx, defs: readonly KpiDef[], series: Series): HTMLElement => kpiStrip(ctx, defs.map((d) => ({ ...d, spark: false })), series);
