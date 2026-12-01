/**
 * Charts drawn by the app in IBCS notation (International Business Communication Standards),
 * for a tab whose `notation` is `ibcs`. Nothing here is the visualization package's.
 *
 * What the notation asks for, and where it is done:
 * - Say: the card title reads entity / measure in unit / scope (drill.ts), so labels carry no unit.
 * - Unify: actuals are one solid colour everywhere, the brand's primary; nothing else is coloured.
 * - Structure: categories run down as horizontal bars, ranked; buckets keep their order.
 * - Time runs across as columns, oldest first, on a solid baseline.
 * - Simplify: no gridlines, no value axis, no legend; values sit on the bars.
 * - Condense: one row per value, ranked tables with an integrated bar.
 * - Check: every bar starts at zero, on one scale per chart; `Ø` marks the average.
 * - Highlight: a value kept by a selection stays dark and the rest turn pale.
 *
 * Each chart is one app query. Its own dimension's selection does not filter it, so the other
 * values stay visible to click back to; every other applied selection does.
 */

import type { ChartConfig, MeasureChoice, ValueFormat } from './config';
import type { Bucketing, Catalog, ResolvedField } from './fields';
import { calculationFor, selectionFilters } from './kpis';
import type { MountedObject, ObjectState } from './objects';
import { selectionKey, type AstratoApp, type SelectionLike } from './runtime';

/** A click on a value: the app decides what it becomes (the drill menu). */
export interface Pick {
  readonly x: number;
  readonly y: number;
  readonly fieldKey: string;
  readonly values: readonly (string | number)[];
  readonly operator: 'inList' | 'between';
  /** How the values read on screen: a bucket's `$10–71`, a relabelled `Yes`. */
  readonly display: readonly string[];
}

export interface IbcsHooks {
  applied(): readonly SelectionLike[];
  label(fieldKey: string, value: string): string;
  pick(pick: Pick): void;
}

/** A unit for a measure the config names none for. */
export const unitOf = (measure: MeasureChoice): string => {
  if (measure.unit) return measure.unit;
  const units: Partial<Record<ValueFormat, string>> = { currency0: '$', usdMillions: 'm$', integer: '#', percent1: '%', percentNumber: '%' };
  return units[measure.format] ?? '';
};

/** Numbers without units: the title names the unit once. */
const numberFormats: Record<ValueFormat, Intl.NumberFormat> = {
  currency0: new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }),
  usdMillions: new Intl.NumberFormat('en-US', { maximumFractionDigits: 1, minimumFractionDigits: 1 }),
  integer: new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }),
  decimal1: new Intl.NumberFormat('en-US', { maximumFractionDigits: 1, minimumFractionDigits: 1 }),
  plain: new Intl.NumberFormat('en-US', { useGrouping: false, maximumFractionDigits: 1 }),
  percent1: new Intl.NumberFormat('en-US', { maximumFractionDigits: 1, minimumFractionDigits: 1 }),
  percentNumber: new Intl.NumberFormat('en-US', { maximumFractionDigits: 1, minimumFractionDigits: 1 }),
};
/** A missing value reads as a dash, never as a zero it is not. */
export const number = (value: number | null, format: ValueFormat) =>
  value === null ? '–' : numberFormats[format].format(format === 'percent1' ? value * 100 : value);
/** A bar's length: nothing is drawn for a missing value. */
const size = (value: number | null) => Math.max(0, value ?? 0);

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

interface Row {
  /** The raw value: a category, a bucket's lower edge, a period's epoch milliseconds. */
  readonly raw: string | number;
  readonly label: string;
  /** One per measure; `null` where the engine has none (a listing nobody has rated). */
  readonly values: readonly (number | null)[];
  /** What a click selects; absent where a value cannot be selected (periods). */
  readonly select?: { readonly values: readonly (string | number)[]; readonly operator: 'inList' | 'between' };
}

// ── Buckets ────────────────────────────────────────────────────────────────────────────────────
const whole = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const bucketText = (b: Bucketing) => {
  const money = b.pattern?.trim().startsWith('$') ? '$' : '';
  return (value: number) => `${money}${whole.format(value)}`;
};

/** A bucket's label and the range a click selects on the binned column. */
export const bucketOf = (b: Bucketing, lower: number): { label: string; from: number; to: number } => {
  const width = (b.maxValue - b.minValue) / b.buckets;
  const text = bucketText(b);
  if (lower >= b.maxValue) return { label: `${text(b.maxValue)}+`, from: b.maxValue, to: Number.MAX_SAFE_INTEGER };
  if (lower < b.minValue) return { label: `< ${text(b.minValue)}`, from: -Number.MAX_SAFE_INTEGER, to: b.minValue - 0.01 };
  const upper = lower + width;
  // Edges belong to the upper bucket, so a range stops a cent short of the next one.
  return { label: `${text(lower)}–${whole.format(upper)}`, from: lower, to: upper - 0.01 };
};

// ── Periods ────────────────────────────────────────────────────────────────────────────────────
export const periodLabel = (ms: number, grain: NonNullable<ObjectState['grain']>) => {
  const date = new Date(ms);
  const year = date.getUTCFullYear();
  if (grain === 'year') return String(year);
  if (grain === 'quarter') return `Q${Math.floor(date.getUTCMonth() / 3) + 1} ${year}`;
  return date.toLocaleString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
};

export const createIbcsChart = (
  app: AstratoApp,
  catalog: Catalog,
  config: ChartConfig,
  tableMeasures: readonly MeasureChoice[],
  hooks: IbcsHooks,
): MountedObject => {
  const host = el('div', 'object-host ib');
  let latest = 0;
  let rowCount: number | undefined;
  let scope: string | undefined;

  const query = async (q: object): Promise<unknown[][]> => {
    const result = (await app.client.hostServices.engine.getData({
      semanticLayerId: app.dataBinding.semanticLayerId,
      query: q,
    } as never)) as { response?: { data?: Record<string, unknown[]> | unknown[][] } };
    const data = result.response?.data ?? [];
    return (Array.isArray(data) ? data : Object.values(data)) as unknown[][];
  };

  /** The dimension as a query takes it: a binned one by its item, the rest by their column. */
  const dimensionQuery = (field: ResolvedField, grain: ObjectState['grain']) =>
    field.bucketing ? { itemKey: field.key } : { fieldKey: field.column ?? field.key, ...(grain ? { dateLevel: grain } : {}) };

  /** Every query is answered in turn; a newer render makes an older answer stale. */
  class Stale extends Error {}

  const read = async (state: ObjectState, measures: readonly MeasureChoice[]) => {
    const request = latest;
    const field = catalog.dimension(state.dimension);
    // A chart selects on the column; a binned dimension selects a range of it.
    const selectKey = field.column ?? field.key;
    const applied = hooks.applied();
    const own = state.grain ? undefined : applied.find((selection) => selectionKey(selection) === selectKey);
    const ordinal = Boolean(state.grain || field.bucketing);
    const raw = await query({
      dimensions: [dimensionQuery(field, state.grain)],
      calculations: measures.map((measure, index) => calculationFor(catalog.measure(measure.name), `m${index}`, measure.aggregation)),
      filters: selectionFilters(applied.filter((selection) => selection !== own)),
      // Categories rank by the first measure and stop at top N; buckets and periods keep order.
      orders: [ordinal ? { columnIdx: 0, direction: 'asc' } : { columnIdx: 1, direction: 'desc' }],
      limit: ordinal ? 3000 : (config.topN ?? 12),
    });
    if (request !== latest) throw new Stale();
    const rows: Row[] = raw
      .filter((row) => row[0] !== null && row[0] !== '' && row[0] !== undefined)
      .map((row) => {
        const values = measures.map((_, index) => {
          const cell = row[index + 1];
          const n = cell === null || cell === undefined || cell === '' ? NaN : Number(cell);
          return Number.isFinite(n) ? n : null;
        });
        const value = row[0] as string | number;
        if (state.grain) return { raw: Number(value), label: periodLabel(Number(value), state.grain), values };
        if (field.bucketing) {
          const bucket = bucketOf(field.bucketing, Number(value));
          return { raw: Number(value), label: bucket.label, values, select: { values: [bucket.from, bucket.to], operator: 'between' as const } };
        }
        const text = String(value);
        return { raw: text, label: hooks.label(selectKey, text), values, select: { values: [text], operator: 'inList' as const } };
      });
    if (ordinal) rows.sort((a, b) => Number(a.raw) - Number(b.raw));
    return { field, selectKey, own, rows };
  };

  /** Whether a row is inside its own dimension's selection. */
  const kept = (row: Row, own: SelectionLike | undefined): boolean => {
    if (!own || !row.select) return false;
    const chosen = (own.values ?? []).map((value) => (typeof value === 'number' ? value : String(value)));
    if (own.operator === 'between') {
      const [from, to] = chosen.map(Number);
      const [lo, hi] = row.select.values.map(Number);
      return lo! <= to! && hi! >= from!;
    }
    return chosen.includes(String(row.raw));
  };

  const pickable = (node: HTMLElement, row: Row, selectKey: string) => {
    if (!row.select) return;
    node.addEventListener('click', (event) => {
      hooks.pick({
        x: event.clientX,
        y: event.clientY,
        fieldKey: selectKey,
        values: row.select!.values,
        operator: row.select!.operator,
        display: [row.label],
      });
    });
  };

  const empty = () => host.replaceChildren(el('p', 'ib-empty', 'No data for this selection.'));
  /** The layer has the rows but no value on them: the measure does not split by this dimension. */
  const unsplit = (state: ObjectState) =>
    host.replaceChildren(
      el('p', 'ib-empty', `${state.measure.label ?? state.measure.name} has no values by ${state.grain ? 'date' : state.dimension.replace(/ \(.+\)$/, '')} in this layer.`),
    );

  // ── Bars: a category down, ranked, labelled at the end ───────────────────────────────────────
  const drawBars = async (state: ObjectState) => {
    const { selectKey, own, rows } = await read(state, [state.measure]);
    const format = state.measure.format;
    rowCount = rows.length;
    scope = own ? `${rows.filter((row) => kept(row, own)).length} of ${rows.length} highlighted` : undefined;
    if (!rows.length) return empty();
    if (rows.every((row) => row.values[0] === null)) return unsplit(state);
    const max = Math.max(...rows.map((row) => size(row.values[0]!)), 0) || 1;
    // The longest bar leaves room for its label; every bar shares that one scale from zero.
    const x = (value: number | null) => (size(value) / max) * 84;
    const known = rows.filter((row) => row.values[0] !== null);
    const average = known.reduce((sum, row) => sum + row.values[0]!, 0) / (known.length || 1);
    const showAverage = known.length >= 3;

    const chart = el('div', 'ib-bars');
    if (showAverage) {
      const head = el('div', 'ib-bars-head');
      const ref = el('span', 'ib-ref', `Ø ${number(average, format)}`);
      ref.style.left = `${x(average)}%`;
      const track = el('span', 'ib-head-track');
      track.append(ref);
      head.append(el('span'), track);
      chart.append(head);
    }
    const list = el('div', 'ib-rows');
    for (const row of rows) {
      const on = kept(row, own);
      const item = el('button', `ib-row${on ? ' is-on' : ''}${own && !on ? ' is-off' : ''}`);
      item.type = 'button';
      item.title = `${row.label}: ${number(row.values[0]!, format)} ${unitOf(state.measure)}`.trim();
      const track = el('span', 'ib-track');
      const bar = el('span', 'ib-bar');
      bar.style.width = `${x(row.values[0]!)}%`;
      const value = el('span', 'ib-value', number(row.values[0]!, format));
      value.style.left = `${x(row.values[0]!)}%`;
      track.append(bar, value);
      if (showAverage) {
        const tick = el('span', 'ib-avg');
        tick.style.left = `${x(average)}%`;
        track.append(tick);
      }
      item.append(el('span', 'ib-label', row.label), track);
      pickable(item, row, selectKey);
      list.append(item);
    }
    chart.append(list);
    host.replaceChildren(chart);
  };

  // ── Columns: time across, oldest first, on a baseline ────────────────────────────────────────
  const drawColumns = async (state: ObjectState) => {
    const { rows } = await read(state, [state.measure]);
    const format = state.measure.format;
    rowCount = undefined;
    if (!rows.length) {
      scope = undefined;
      return empty();
    }
    if (rows.every((row) => row.values[0] === null)) {
      scope = undefined;
      return unsplit(state);
    }
    const years = rows.map((row) => new Date(Number(row.raw)).getUTCFullYear());
    scope = years[0] === years.at(-1) ? String(years[0]) : `${years[0]}–${years.at(-1)}`;
    const max = Math.max(...rows.map((row) => size(row.values[0]!)), 0) || 1;
    // A label on each of 90 months is noise: every one when they fit, else the last and the peak.
    const labelAll = rows.length <= 16;
    const peak = rows.reduce((best, row, index) => (size(row.values[0]!) > size(rows[best]!.values[0]!) ? index : best), 0);

    const chart = el('div', `ib-cols${labelAll ? '' : ' ib-cols--dense'}`);
    const plot = el('div', 'ib-plot');
    const axis = el('div', 'ib-axis');
    rows.forEach((row, index) => {
      const col = el('span', 'ib-col');
      col.title = `${row.label}: ${number(row.values[0]!, format)} ${unitOf(state.measure)}`.trim();
      if (labelAll || index === peak || index === rows.length - 1) col.append(el('span', 'ib-col-value', number(row.values[0]!, format)));
      const bar = el('span', 'ib-col-bar');
      bar.style.height = `${(size(row.values[0]!) / max) * 82}%`;
      col.append(bar);
      plot.append(col);
      // Years name every column; finer grains name the first period of each year.
      const tick = el('span', 'ib-tick');
      if (state.grain === 'year') tick.textContent = row.label;
      else if (index === 0 || years[index] !== years[index - 1]) {
        tick.textContent = String(years[index]);
        tick.classList.add('is-year');
      }
      axis.append(tick);
    });
    chart.append(plot, axis);
    host.replaceChildren(chart);
  };

  // ── Table: ranked rows, units in the header, an integrated bar on the ranking column ─────────
  const drawTable = async (state: ObjectState) => {
    const { selectKey, own, rows } = await read(state, tableMeasures);
    rowCount = undefined;
    scope = `top ${rows.length} by ${(tableMeasures[0]?.label ?? tableMeasures[0]?.name ?? '').toLowerCase()}`;
    if (!rows.length) return empty();
    const max = Math.max(...rows.map((row) => size(row.values[0]!)), 0) || 1;
    const wrap = el('div', 'ib-table-wrap');
    const table = el('table', 'ib-table');
    const head = el('tr');
    const first = el('th', 'ib-th-dim', state.dimension.replace(/ \(.+\)$/, ''));
    head.append(first);
    tableMeasures.forEach((measure, index) => {
      const th = el('th', 'ib-th-num');
      th.append(el('span', undefined, measure.label ?? measure.name));
      const unit = unitOf(measure);
      if (unit) th.append(el('span', 'ib-unit', `in ${unit}`));
      head.append(th);
      if (index === 0) head.append(el('th', 'ib-th-bar'));
    });
    const thead = el('thead');
    thead.append(head);
    const tbody = el('tbody');
    for (const row of rows) {
      const on = kept(row, own);
      const tr = el('tr', `ib-tr${on ? ' is-on' : ''}${own && !on ? ' is-off' : ''}`);
      tr.tabIndex = 0;
      tr.append(el('td', 'ib-td-dim', row.label));
      tableMeasures.forEach((measure, index) => {
        tr.append(el('td', 'ib-td-num', number(row.values[index]!, measure.format)));
        if (index === 0) {
          const cell = el('td', 'ib-td-bar');
          const bar = el('span', 'ib-cell-bar');
          bar.style.width = `${(size(row.values[0]!) / max) * 100}%`;
          cell.append(bar);
          tr.append(cell);
        }
      });
      pickable(tr, row, selectKey);
      tr.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') (event.currentTarget as HTMLElement).click();
      });
      tbody.append(tr);
    }
    table.append(thead, tbody);
    wrap.append(table);
    host.replaceChildren(wrap);
  };

  return {
    host,
    selfDrawn: true,
    get rows() {
      return rowCount;
    },
    get scope() {
      return scope;
    },
    async render(state, _palette, beforeUpdate) {
      // A drill applies its selection here; the page redraws this chart again once it lands.
      beforeUpdate?.();
      const request = ++latest;
      host.dataset.status = 'loading';
      try {
        const draw = config.type === 'table' ? drawTable : state.grain ? drawColumns : drawBars;
        await draw(state);
        host.dataset.status = 'rendered';
      } catch (error) {
        if (error instanceof Stale || request !== latest) return;
        host.dataset.status = 'error';
        throw error;
      }
    },
  };
};
