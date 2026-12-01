import type { Ctx } from '../app';
import type { ChartSpec } from '../charts';
import { countUp, el } from '../ui';

export interface Delta {
  readonly label: string;
  readonly text: string;
  readonly good: boolean;
}

export interface Kpi {
  readonly label: string;
  readonly hint?: string;
  readonly value: number;
  readonly format: (v: number) => string;
  readonly deltas: readonly (Delta | undefined)[];
  /** A native sparkline over every month. */
  readonly spark: ChartSpec;
}

/** A row of KPI cards: counted-up figure, comparison chips, native sparkline. */
export const kpiRow = (ctx: Ctx, kpis: readonly Kpi[]): HTMLElement => {
  const row = el('section', 'kpis');
  kpis.forEach((k, i) => {
    const c = el('article', 'kpi reveal');
    c.style.setProperty('--i', String(i));
    const value = el('p', 'kpi-value');
    countUp(value, k.value, k.format);
    const foot = el('div', 'kpi-foot');
    for (const d of k.deltas) {
      if (!d) continue;
      const chip = el('span', 'chip');
      chip.append(el('b', `delta ${d.good ? 'is-good' : 'is-bad'}`, d.text), el('em', undefined, d.label));
      foot.append(chip);
    }
    const spark = el('div', 'kpi-spark');
    const label = el('p', 'kpi-label', k.label);
    if (k.hint) label.title = k.hint;
    c.append(label, value, foot, spark);
    ctx.charts.mount(spark, k.spark);
    row.append(c);
  });
  return row;
};

/** A card with a native chart in it. */
export const chartCard = (ctx: Ctx, title: string, subtitle: string, spec: ChartSpec, height: number, span: string, extra?: Node): HTMLElement => {
  const c = el('section', `card reveal ${span}`);
  const head = el('header', 'card-head');
  const text = el('div');
  text.append(el('h3', undefined, title), el('p', undefined, subtitle));
  head.append(text);
  if (extra) head.append(extra);
  const host = el('div', 'chart-host');
  host.style.height = `${height}px`;
  c.append(head, host);
  ctx.charts.mount(host, spec);
  return c;
};

export const tiles = (items: readonly { k: string; v: string; s: string }[]): HTMLElement => {
  const row = el('section', 'highlights');
  items.forEach((t, i) => {
    const a = el('article', 'tile reveal');
    a.style.setProperty('--i', String(i + 6));
    a.append(el('p', 'tile-k', t.k), el('p', 'tile-v', t.v), el('p', 'tile-s', t.s));
    row.append(a);
  });
  return row;
};

export const stagger = (host: HTMLElement): void => {
  host.querySelectorAll<HTMLElement>('.reveal').forEach((node, i) => {
    if (!node.style.getPropertyValue('--i')) node.style.setProperty('--i', String(i));
  });
};

/** `▲ 4.2%` against a base; `upIsGood` says which direction is welcome. */
export const versus = (now: number, base: number, label: string, upIsGood = true): Delta | undefined => {
  if (!Number.isFinite(now) || !Number.isFinite(base) || base === 0) return undefined;
  const c = (now - base) / Math.abs(base);
  return { label, text: `${c >= 0 ? '▲' : '▼'} ${Math.abs(c * 100).toFixed(1)}%`, good: upIsGood ? c >= 0 : c <= 0 };
};

/** Percentage-point difference between two ratios. */
export const versusPp = (now: number, base: number, label: string, upIsGood = true, digits = 2): Delta | undefined => {
  if (!Number.isFinite(now) || !Number.isFinite(base)) return undefined;
  const d = (now - base) * 100;
  return { label, text: `${d >= 0 ? '▲' : '▼'} ${Math.abs(d).toFixed(digits)} pp`, good: upIsGood ? d >= 0 : d <= 0 };
};

export const section = (title: string, note?: string): HTMLElement => {
  const h = el('div', 'section-head');
  h.append(el('h2', undefined, title));
  if (note) h.append(el('p', undefined, note));
  return h;
};
