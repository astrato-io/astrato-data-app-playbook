/** KPI tiles: a governed number, its last-7-days change, and a native sparkline by day. */

import type { Ctx, View } from './ctx';
import { ACCENT } from './charts';
import { el, pct } from './ui';

export interface Kpi {
  readonly label: string;
  readonly measure: string;
  readonly view: View;
  readonly format: (v: number) => string;
  /** Which direction is good news, for the delta colour. */
  readonly better: 'up' | 'down' | 'none';
  readonly colour?: string;
  readonly hint?: string;
}

export const kpiRow = (ctx: Ctx, host: HTMLElement, kpis: readonly Kpi[]): void => {
  const row = el('div', 'kpis');
  host.append(row);
  const tiles = kpis.map((k) => {
    const tile = el('article', 'kpi');
    const label = el('h2', 'kpi-label', k.label);
    if (k.hint) label.title = k.hint;
    const value = el('p', 'kpi-value', '…');
    const delta = el('p', 'kpi-delta', '');
    const spark = el('div', 'kpi-spark');
    tile.append(label, value, delta, spark);
    row.append(tile);
    ctx.charts.place(spark, () => ({
      type: 'line',
      dims: [`${k.view}|Day`],
      measures: [k.measure],
      filters: ctx.f(k.view),
      sparkline: true,
      area: true,
      colour: k.colour ?? ACCENT,
    }));
    return { k, value, delta };
  });

  const paint = async () => {
    const days = ctx.daysInScope();
    const last = days.slice(-7);
    const prev = days.slice(-14, -7);
    const byView = new Map<View, typeof tiles>();
    for (const t of tiles) byView.set(t.k.view, [...(byView.get(t.k.view) ?? []), t]);
    await Promise.all(
      [...byView.entries()].map(async ([view, group]) => {
        const measures = group.map((t) => t.k.measure);
        try {
          const [total, a, b] = await Promise.all([
            ctx.q([], measures, ctx.f(view)),
            ctx.q([], measures, ctx.f(view, [{ col: 'Day', values: last }])),
            prev.length ? ctx.q([], measures, ctx.f(view, [{ col: 'Day', values: prev }])) : Promise.resolve([]),
          ]);
          for (const t of group) {
            const v = Number(total[0]?.[t.k.measure] ?? NaN);
            t.value.textContent = total.length ? t.k.format(v) : '–';
            const now = Number(a[0]?.[t.k.measure] ?? NaN);
            const before = Number(b[0]?.[t.k.measure] ?? NaN);
            if (!Number.isFinite(now) || !Number.isFinite(before) || before === 0) {
              t.delta.textContent = 'No prior week to compare';
              t.delta.className = 'kpi-delta';
              continue;
            }
            const change = now / before - 1;
            const good = t.k.better === 'none' ? 0 : (change > 0) === (t.k.better === 'up') ? 1 : -1;
            t.delta.textContent = `${change >= 0 ? '▲' : '▼'} ${pct(Math.abs(change))} last 7 days vs the 7 before`;
            t.delta.className = `kpi-delta ${Math.abs(change) < 0.005 ? '' : good > 0 ? 'is-good' : good < 0 ? 'is-bad' : ''}`;
          }
        } catch (e) {
          console.error(e);
          for (const t of group) t.value.textContent = '–';
        }
      }),
    );
  };
  ctx.onRefresh(paint);
  void paint();
};
