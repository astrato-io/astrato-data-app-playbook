/**
 * The KPI row: one query for every total, re-run whenever the applied selections change.
 *
 * Drawn here rather than mounted as `number` objects: four `number`s are four queries, and they
 * render in the package's own palette, which no operation makes match a dark page.
 *
 * The totals follow the drill. A chart turns applied selections into filters when it builds its own
 * query; this query is not a chart, so it has to do the same, or the headline numbers keep showing
 * everything while every chart below them shows Furniture.
 */

import type { MeasureChoice, ValueFormat } from './config';
import type { Catalog, ResolvedField } from './fields';
import { GROUP, selectionKey, type AstratoApp, type SelectionLike } from './runtime';

const formatters: Record<ValueFormat, Intl.NumberFormat> = {
  // Values the layer already stores in millions of dollars.
  usdMillions: new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', notation: 'compact', maximumFractionDigits: 1 }),
  currency0: new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', notation: 'compact', maximumFractionDigits: 1 }),
  // Counts read exactly (1,354, not 1.4K); compact only once they no longer fit a card.
  integer: new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 }),
  decimal1: new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1, minimumFractionDigits: 1 }),
  // Years and codes: no thousands separator (1975, not 1,975).
  plain: new Intl.NumberFormat('en-GB', { useGrouping: false, maximumFractionDigits: 1 }),
  percentNumber: new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 }),
  percent1: new Intl.NumberFormat('en-GB', { style: 'percent', maximumFractionDigits: 1, minimumFractionDigits: 1 }),
};

const compactInteger = new Intl.NumberFormat('en-GB', { notation: 'compact', maximumFractionDigits: 1 });

export const formatValue = (value: number | undefined, format: ValueFormat): string => {
  if (value === undefined) return '—';
  if (format === 'integer' && Math.abs(value) >= 1_000_000) return compactInteger.format(value);
  if (format === 'percentNumber') return `${formatters.decimal1.format(value)}%`;
  if (format === 'usdMillions') return formatters.usdMillions.format(value * 1_000_000);
  return formatters[format].format(value);
};

/**
 * A measure in a query the app builds itself. Every measure goes in `calculations`: a stored one by
 * `itemKey`, a raw column as a one-operand calculation. See the Queries page of the docs.
 */
export const calculationFor = (field: ResolvedField, label: string, aggregation?: string): object =>
  field.kind === 'field'
    ? { label, calculation: '{m1}', measures: [{ fieldKeys: [field.key], aggregation: aggregation ?? 'SUM' }] }
    : { itemKey: field.key, label };

/** Applied selections as query filters. Charts do this themselves; an app query has to. */
export const selectionFilters = (applied: readonly SelectionLike[]): object[] =>
  applied.flatMap((selection) => {
    const fieldKey = selectionKey(selection);
    if (!fieldKey) return [];
    const values = (selection.values ?? []).flatMap((value): object[] =>
      typeof value === 'string'
        ? [{ dataType: 'string', valueString: value }]
        : typeof value === 'number'
          ? [{ dataType: 'float', valueFloat: value }]
          : [],
    );
    return values.length ? [{ fieldKey, operator: 'inList', values }] : [];
  });

interface EngineResponse {
  readonly fields?: readonly { readonly name?: unknown }[];
  readonly data?: Record<string, readonly unknown[]> | readonly (readonly unknown[])[];
}

export const dimensionFor = (field: ResolvedField, name: string): object =>
  field.kind === 'dimension' ? { itemKey: field.key } : { fieldKey: field.key, name };

/** Rows of a query as plain arrays, columns read by position. */
export const runTable = async (app: AstratoApp, query: object): Promise<{ columns: string[]; rows: unknown[][] }> => {
  const result = (await app.client.hostServices.engine.getData({
    semanticLayerId: app.dataBinding.semanticLayerId,
    query,
  } as never)) as { response?: EngineResponse };
  const response = result.response ?? {};
  const columns = (response.fields ?? []).map((field) => (typeof field.name === 'string' ? field.name : ''));
  const rows = (Array.isArray(response.data) ? response.data : Object.values(response.data ?? {})) as unknown[][];
  return { columns, rows };
};

const sparkline = (values: readonly number[]): string => {
  if (values.length < 2) return '';
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const points = values.map((v, i) => `${((i / (values.length - 1)) * 100).toFixed(2)},${(26 - ((v - min) / span) * 22).toFixed(2)}`);
  return `<svg viewBox="0 0 100 30" preserveAspectRatio="none" aria-hidden="true"><polygon points="0,30 ${points.join(' ')} 100,30" class="spark-area"/><polyline points="${points.join(' ')}" class="spark-line" vector-effect="non-scaling-stroke"/></svg>`;
};

export interface KpiRow {
  readonly element: HTMLElement;
  /** The selections the row last drew for. */
  applied(): readonly SelectionLike[];
  refresh(applied: readonly SelectionLike[]): Promise<void>;
}

export const createKpiRow = (app: AstratoApp, catalog: Catalog, choices: readonly MeasureChoice[]): KpiRow => {
  const element = document.createElement('section');
  element.className = 'kpis';
  element.setAttribute('aria-label', 'Headline numbers');

  const cards = choices.map((choice, index) => {
    const card = document.createElement('article');
    card.className = 'kpi';
    const label = document.createElement('p');
    label.className = 'kpi-label';
    label.textContent = choice.label ?? choice.name;
    const value = document.createElement('p');
    value.className = 'kpi-value';
    value.textContent = '—';
    const spark = document.createElement('div');
    spark.className = 'kpi-spark';
    card.append(label, value, spark);
    element.append(card);
    return { choice, value, spark, label: `k${index}`, field: catalog.measure(choice.name) };
  });

  // Stepping back two levels removes two selections, which starts two refreshes; the older one can
  // answer last. Only the newest request may paint.
  let latest = 0;
  let lastApplied: readonly SelectionLike[] = [];

  const drawTrends = async (applied: readonly SelectionLike[], request: number) => {
    await Promise.all(
      cards.map(async (card) => {
        try {
          const axis = catalog.dimension(card.choice.trend ?? 'Month');
          const { rows } = await runTable(app, {
            dimensions: [dimensionFor(axis, 'Month')],
            calculations: [calculationFor(card.field, 'v', card.choice.aggregation)],
            filters: selectionFilters(applied),
          });
          if (request !== latest) return;
          const series = rows
            .map((r) => [String(r[0]), Number(r[1])] as const)
            .filter(([, v]) => Number.isFinite(v))
            .sort((a, b) => a[0].localeCompare(b[0]))
            .map(([, v]) => v);
          card.spark.innerHTML = sparkline(series);
        } catch (error) {
          console.warn('KPI trend failed', card.choice.name, error);
        }
      }),
    );
  };

  return {
    element,
    applied: () => lastApplied,
    async refresh(applied) {
      const request = ++latest;
      lastApplied = applied;
      void drawTrends(applied, request);
      element.dataset.state = 'loading';
      const query = {
        dimensions: [],
        calculations: cards.map((card) => calculationFor(card.field, card.label, card.choice.aggregation)),
        filters: selectionFilters(applied),
      };
      try {
        const result = (await app.client.hostServices.engine.getData({
          semanticLayerId: app.dataBinding.semanticLayerId,
          query,
        } as never)) as { response?: EngineResponse };
        if (request !== latest) return;
        const response = result.response ?? {};
        const columns = (response.fields ?? []).map((field) => (typeof field.name === 'string' ? field.name : ''));
        const rows = Array.isArray(response.data) ? response.data : Object.values(response.data ?? {});
        const row = rows[0] ?? [];
        for (const card of cards) {
          const index = columns.indexOf(card.label);
          const raw = index === -1 ? undefined : row[index];
          const number = raw === null || raw === undefined || raw === '' ? undefined : Number(raw);
          card.value.textContent = formatValue(Number.isFinite(number) ? number : undefined, card.choice.format);
        }
        element.dataset.state = 'ready';
      } catch (error) {
        if (request !== latest) return;
        element.dataset.state = 'error';
        console.error('KPI query failed', error, JSON.stringify(query));
        for (const card of cards) card.value.textContent = '—';
      }
    },
  };
};

export { GROUP };
