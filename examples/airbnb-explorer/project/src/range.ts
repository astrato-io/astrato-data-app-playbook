/**
 * A range filter drawn as a visualization: a histogram with a two-handle slider under it, after
 * Airbnb's rheostat (github.com/airbnb/rheostat) and the price filter it powers.
 *
 * The histogram is one app query — the column's values with a count at each — binned here. The
 * bars inside the chosen range take the accent; the rest go grey. Releasing a handle (or typing a
 * value) hands the range to `commit`; the Filters panel keeps it in its draft and applies it as a
 * `between` selection on "Show". Other selections re-count the bars without moving the axis: the
 * domain is fixed by the first, unfiltered read, so a filter shows where its listings sit on the
 * same scale rather than stretching them to fill it.
 */

import type { RangeFilterConfig } from './config';
import type { Catalog } from './fields';
import { cachedGetData } from './cache';
import { calculationFor, formatValue, selectionFilters } from './kpis';
import type { AstratoApp, SelectionLike } from './runtime';

export interface Range {
  readonly from: number;
  readonly to: number;
}

export interface RangeFilter {
  readonly element: HTMLElement;
  readonly fieldKey: string;
  /** Re-count under the other applied selections; `own` is this filter's selection, if any. */
  refresh(others: readonly SelectionLike[], own: SelectionLike | undefined): Promise<void>;
  /** Ask for the unfiltered histogram now, so the first open finds it answered. */
  prefetch(): Promise<unknown>;
  /** How a chip reads this filter's selection. */
  describe(values: readonly unknown[]): string;
}

interface Domain {
  readonly min: number;
  /** The last bar's lower edge is `clip - step`; everything above `clip` lands in it too. */
  readonly clip: number;
  readonly max: number;
  readonly step: number;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const money = (value: number) => formatValue(value, 'integer');
/** No price is this high: a range whose top is at least this has none. */
const OPEN_TOP = 1_000_000;
const niceStep = (raw: number) => {
  const power = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((m) => m * power).find((candidate) => candidate >= raw) ?? raw;
};

export const createRangeFilter = (
  app: AstratoApp,
  catalog: Catalog,
  config: RangeFilterConfig,
  commit: (range: Range | undefined) => void,
): RangeFilter => {
  const field = catalog.dimension(config.field);
  const count = catalog.measure(config.countBy.name);

  // ── Markup ─────────────────────────────────────────────────────────────────────────────────
  // The panel supplies the heading; this is the note, the histogram, the rail and the boxes.
  const element = el('div', 'range');
  const note = el('p', 'range-note', config.subtitle);
  const bars = el('div', 'range-bars');
  bars.setAttribute('aria-hidden', 'true');
  const track = el('div', 'range-track');
  const fill = el('div', 'range-fill');
  const handles = [el('button', 'range-handle'), el('button', 'range-handle')] as const;
  handles.forEach((handle, index) => {
    handle.type = 'button';
    handle.setAttribute('role', 'slider');
    handle.setAttribute('aria-label', index === 0 ? 'Minimum price' : 'Maximum price');
  });
  track.append(fill, ...handles);
  const inputs = el('div', 'range-inputs');
  const box = (label: string) => {
    const wrap = el('label', 'range-box');
    wrap.append(el('span', 'range-box-label', label));
    const line = el('span', 'range-box-value');
    const input = el('input');
    input.inputMode = 'numeric';
    line.append(el('span', undefined, '$'), input);
    wrap.append(line);
    return { wrap, input };
  };
  const minBox = box('Minimum');
  const maxBox = box('Maximum');
  inputs.append(minBox.wrap, el('span', 'range-dash', '–'), maxBox.wrap);
  element.append(note, bars, track, inputs);

  // ── State ──────────────────────────────────────────────────────────────────────────────────
  let domain: Domain | undefined;
  /** Handle positions as bin indexes: `lo` is the first bin in range, `hi` one past the last. */
  let lo = 0;
  let hi = config.bins;
  let counts: number[] = new Array(config.bins).fill(0);
  let latest = 0;

  const valueAt = (edge: number) => (domain ? domain.min + edge * domain.step : 0);
  const isFull = () => lo === 0 && hi === config.bins;
  const toRange = (): Range | undefined =>
    isFull() || !domain ? undefined : { from: valueAt(lo), to: hi === config.bins ? domain.max : valueAt(hi) };

  const paint = () => {
    const tallest = Math.max(1, ...counts);
    bars.replaceChildren(
      ...counts.map((n, index) => {
        const bar = el('span', index >= lo && index < hi ? 'range-bar is-in' : 'range-bar');
        bar.style.height = `${n === 0 ? 0 : Math.max(3, (n / tallest) * 100)}%`;
        return bar;
      }),
    );
    const left = (lo / config.bins) * 100;
    const right = (hi / config.bins) * 100;
    handles[0].style.left = `${left}%`;
    handles[1].style.left = `${right}%`;
    fill.style.left = `${left}%`;
    fill.style.width = `${right - left}%`;
    if (!domain) return;
    const top = hi === config.bins;
    minBox.input.value = money(valueAt(lo));
    maxBox.input.value = `${money(valueAt(hi))}${top ? '+' : ''}`;
    handles[0].setAttribute('aria-valuenow', String(valueAt(lo)));
    handles[0].setAttribute('aria-valuetext', `$${money(valueAt(lo))}`);
    handles[1].setAttribute('aria-valuenow', String(valueAt(hi)));
    handles[1].setAttribute('aria-valuetext', `$${money(valueAt(hi))}${top ? ' or more' : ''}`);
  };

  const send = () => commit(toRange());

  // ── Dragging ───────────────────────────────────────────────────────────────────────────────
  const edgeAt = (clientX: number) => {
    const box = track.getBoundingClientRect();
    return Math.round(Math.min(1, Math.max(0, (clientX - box.left) / box.width)) * config.bins);
  };
  const move = (which: 0 | 1, edge: number) => {
    if (which === 0) lo = Math.min(edge, hi - 1);
    else hi = Math.max(edge, lo + 1);
    paint();
  };
  handles.forEach((handle, which) => {
    handle.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      handle.setPointerCapture(event.pointerId);
      handle.classList.add('is-dragging');
      const onMove = (e: PointerEvent) => move(which as 0 | 1, edgeAt(e.clientX));
      const onUp = () => {
        handle.classList.remove('is-dragging');
        handle.removeEventListener('pointermove', onMove);
        handle.removeEventListener('pointerup', onUp);
        handle.removeEventListener('pointercancel', onUp);
        send();
      };
      handle.addEventListener('pointermove', onMove);
      handle.addEventListener('pointerup', onUp);
      handle.addEventListener('pointercancel', onUp);
    });
    handle.addEventListener('keydown', (event) => {
      const current = which === 0 ? lo : hi;
      const steps: Record<string, number> = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -5, PageUp: 5 };
      let next: number | undefined;
      if (event.key in steps) next = current + steps[event.key]!;
      if (event.key === 'Home') next = 0;
      if (event.key === 'End') next = config.bins;
      if (next === undefined) return;
      event.preventDefault();
      move(which as 0 | 1, Math.min(config.bins, Math.max(0, next)));
    });
    handle.addEventListener('keyup', (event) => {
      if (/^(Arrow|Page|Home|End)/.test(event.key)) send();
    });
  });
  // A click on the track moves the nearer handle there.
  track.addEventListener('pointerdown', (event) => {
    if ((event.target as HTMLElement).closest('.range-handle')) return;
    const edge = edgeAt(event.clientX);
    move(Math.abs(edge - lo) <= Math.abs(edge - hi) ? 0 : 1, edge);
    send();
  });

  // ── Typing ─────────────────────────────────────────────────────────────────────────────────
  const typed = (input: HTMLInputElement, which: 0 | 1) => {
    input.addEventListener('change', () => {
      if (!domain) return;
      const value = Number(input.value.replace(/[^\d.]/g, ''));
      if (!Number.isFinite(value)) return paint();
      const edge = Math.round((Math.min(domain.clip, Math.max(domain.min, value)) - domain.min) / domain.step);
      move(which, which === 1 && value >= domain.clip ? config.bins : edge);
      send();
    });
    input.addEventListener('focus', () => input.select());
  };
  typed(minBox.input, 0);
  typed(maxBox.input, 1);

  // ── Data ───────────────────────────────────────────────────────────────────────────────────
  const read = async (filters: object[]): Promise<{ value: number; n: number }[]> => {
    const result = await cachedGetData(app, {
      dimensions: [{ fieldKey: field.key }],
      calculations: [calculationFor(count, 'n', config.countBy.aggregation)],
      filters,
      limit: 10_000,
    });
    const data = result.response?.data ?? [];
    const rows = (Array.isArray(data) ? data : Object.values(data)) as unknown[][];
    return rows
      .map((row) => ({ value: Number(row[0]), n: Number(row[1]) }))
      .filter((row) => Number.isFinite(row.value) && Number.isFinite(row.n) && row.n > 0);
  };

  const fixDomain = (rows: { value: number; n: number }[]): Domain => {
    const sorted = [...rows].sort((a, b) => a.value - b.value);
    const total = sorted.reduce((sum, row) => sum + row.n, 0);
    let seen = 0;
    let percentile = sorted.at(-1)?.value ?? 1;
    for (const row of sorted) {
      seen += row.n;
      if (seen / total >= config.clipPercentile) {
        percentile = row.value;
        break;
      }
    }
    const min = Math.floor(sorted[0]?.value ?? 0);
    const step = niceStep(Math.max(1, (percentile - min) / config.bins));
    return { min, step, clip: min + step * config.bins, max: sorted.at(-1)?.value ?? percentile };
  };

  const describeAverage = (rows: { value: number; n: number }[]) => {
    const range = toRange();
    const inside = rows.filter((row) => !range || (row.value >= range.from && row.value <= range.to));
    const n = inside.reduce((sum, row) => sum + row.n, 0);
    const average = n ? inside.reduce((sum, row) => sum + row.value * row.n, 0) / n : undefined;
    note.textContent =
      average === undefined
        ? 'No listings in this range'
        : `${formatValue(n, 'integer')} listings · average nightly price $${money(average)}`;
  };

  return {
    element,
    fieldKey: field.key,
    prefetch: () => read([]).catch(() => undefined),
    async refresh(others, own) {
      const request = ++latest;
      element.dataset.state = 'loading';
      try {
        if (!domain) domain = fixDomain(await read([]));
        const rows = await read(selectionFilters(others));
        if (request !== latest || !domain) return;
        const d = domain;
        counts = new Array(config.bins).fill(0);
        for (const row of rows) {
          const index = Math.min(config.bins - 1, Math.max(0, Math.floor((row.value - d.min) / d.step)));
          counts[index]! += row.n;
        }
        // Follow a selection made or cleared elsewhere (a chip, Reset) without writing it back.
        const [from, to] = (own?.values ?? []).map(Number);
        if (own && Number.isFinite(from) && Number.isFinite(to)) {
          lo = Math.max(0, Math.round((from! - d.min) / d.step));
          hi = to! >= d.clip ? config.bins : Math.min(config.bins, Math.max(lo + 1, Math.round((to! - d.min) / d.step)));
        } else {
          lo = 0;
          hi = config.bins;
        }
        paint();
        describeAverage(rows);
        element.dataset.state = 'ready';
      } catch (error) {
        if (request !== latest) return;
        element.dataset.state = 'error';
        note.textContent = 'Prices could not be loaded.';
        console.error('Range filter query failed', error);
      }
    },
    describe(values) {
      const [from, to] = values.map(Number);
      if (!Number.isFinite(from) || !Number.isFinite(to)) return values.join(' – ');
      // An open top (the chat's "$300 and up") reads the same before the histogram has loaded.
      return to! >= (domain?.max ?? OPEN_TOP) ? `$${money(from!)}+` : `$${money(from!)} – $${money(to!)}`;
    },
  };
};
