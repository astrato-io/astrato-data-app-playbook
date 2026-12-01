/** Shared types and small UI helpers for Pick Rush. */

import type { Charts, ChartSpec } from './charts';
import type { Data, Filter, Row } from './layer';
import type { Table } from './xlsx';

export const TODAY = '2026-10-16';
export const TOMORROW = '2026-10-17';
export const SCENARIOS = [
  { name: 'Baseline', pct: 0 },
  { name: '+10% volume', pct: 10 },
  { name: '+20% volume', pct: 20 },
  { name: '+30% volume', pct: 30 },
] as const;
export const ZONES = ['Ambient Fast', 'Ambient Bulk', 'Chilled', 'Frozen', 'Small Parts', 'Heavy & Bulky'] as const;
export const SHIFTS = ['Early', 'Late', 'Night'] as const;

export interface Picker {
  readonly name: string;
  readonly shift: string;
  readonly lead: string;
  readonly zone: string;
}

export interface Ctx {
  readonly data: Data;
  readonly charts: Charts;
  readonly page: HTMLElement;
  readonly pickers: readonly Picker[];
  readonly me: Picker;
  readonly state: { shift: 'All' | (typeof SHIFTS)[number]; scenario: number; zone: string };
  setExport(fn: (() => Promise<Table>) | undefined): void;
  go(tab: string): void;
  redraw(): void;
  stale(): boolean;
}

export const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const nf = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 });
export const num = (r: Row | undefined, k: string): number => Number(r?.[k] ?? 0);
export const count = (v: number): string => nf.format(v);
export const dec = (v: number, d = 1): string => v.toFixed(d);
export const pct = (v: number, d = 1): string => `${v.toFixed(d)}%`;
export const signed = (v: number, d = 1): string => `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(d)}`;
export const firstName = (n: string): string => n.split(' ')[0] ?? n;
export const prettyDate = (iso: string): string => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
export const addDays = (iso: string, days: number): string => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
export const lastDates = (end: string, n: number): string[] => Array.from({ length: n }, (_, i) => addDays(end, -(n - 1 - i)));
export const by = <T,>(rows: readonly T[], key: (r: T) => string): T[] => [...rows].sort((a, b) => key(a).localeCompare(key(b)));

export const download = (name: string, blob: Blob): void => {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export const toast = (text: string): void => {
  const t = el('div', 'toast', text);
  document.body.append(t);
  setTimeout(() => t.remove(), 3200);
};

/** Counts a figure up from zero so numbers land rather than appear. Respects reduced motion. */
export const countUp = (node: HTMLElement, to: number, format: (v: number) => string): void => {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !Number.isFinite(to)) {
    node.textContent = format(to);
    return;
  }
  const start = performance.now();
  const tick = (now: number): void => {
    const t = Math.min(1, (now - start) / 700);
    node.textContent = format(to * (1 - Math.pow(1 - t, 3)));
    if (t < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
};

export const card = (title: string, sub?: string, cls = ''): { box: HTMLElement; host: HTMLElement; head: HTMLElement } => {
  const box = el('section', `card ${cls}`.trim());
  const head = el('div', 'card-head');
  const text = el('div');
  text.append(el('h3', undefined, title));
  if (sub) text.append(el('p', undefined, sub));
  head.append(text);
  const host = el('div', 'chart');
  box.append(head, host);
  return { box, host, head };
};

export const select = (label: string, options: readonly string[], value: string, onChange: (v: string) => void): HTMLElement => {
  const wrap = el('label', 'field');
  wrap.append(el('span', undefined, label));
  const s = el('select', 'select');
  for (const o of options) s.append(Object.assign(el('option'), { value: o, textContent: o }));
  s.value = value;
  s.addEventListener('change', () => onChange(s.value));
  wrap.append(s);
  return wrap;
};

export const chip = (text: string, active: boolean, onClick: () => void): HTMLButtonElement => {
  const b = el('button', `chip${active ? ' on' : ''}`, text);
  b.addEventListener('click', onClick);
  return b;
};

export interface Kpi {
  readonly label: string;
  readonly value: number;
  readonly format: (v: number) => string;
  /** Period-over-period change, as a percentage; undefined hides the pill. */
  readonly delta?: number;
  readonly deltaLabel?: string;
  /** An absolute change (for small counts, where a percentage misleads); replaces the percentage pill. */
  readonly absDelta?: number;
  /** Whether a rise is good (default) or bad. */
  readonly lowerIsBetter?: boolean;
  readonly sub?: string;
  readonly spark: ChartSpec;
}

/** A KPI card: the headline figure, its change against the previous period, and a bare native chart as the mini trend. */
export const kpiRow = (ctx: Ctx, scope: string, kpis: readonly Kpi[]): HTMLElement => {
  const row = el('div', 'kpis');
  for (const k of kpis) {
    const box = el('div', 'kpi');
    const value = el('strong', 'kpi-value');
    countUp(value, k.value, k.format);
    box.append(el('span', 'kpi-label', k.label), value);
    if (k.absDelta !== undefined) {
      const good = k.lowerIsBetter ? k.absDelta <= 0 : k.absDelta >= 0;
      box.append(el('span', `delta ${k.absDelta === 0 ? 'flat' : good ? 'up' : 'down'}`, `${k.absDelta >= 0 ? '▲' : '▼'} ${Math.abs(Math.round(k.absDelta)).toLocaleString('en-GB')} ${k.deltaLabel ?? 'vs baseline'}`));
    } else if (k.delta !== undefined && Number.isFinite(k.delta)) {
      const good = k.lowerIsBetter ? k.delta <= 0 : k.delta >= 0;
      const flat = Math.abs(k.delta) < 0.05;
      box.append(el('span', `delta ${flat ? 'flat' : good ? 'up' : 'down'}`, `${k.delta >= 0 ? '▲' : '▼'} ${Math.abs(k.delta).toFixed(1)}% ${k.deltaLabel ?? 'vs last week'}`));
    } else box.append(el('span', 'delta flat', k.deltaLabel ?? ''));
    if (k.sub) box.append(el('span', 'kpi-sub', k.sub));
    const spark = el('div', 'spark');
    box.append(spark);
    row.append(box);
    ctx.charts.mount(spark, k.spark, scope);
  }
  return row;
};

export const shiftFilter = (ctx: Ctx): Filter[] => (ctx.state.shift === 'All' ? [] : [{ field: 'Shift', values: [ctx.state.shift] }]);
export const pct0 = (a: number, b: number): number => (b ? ((a - b) / b) * 100 : 0);
