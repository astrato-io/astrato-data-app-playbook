/**
 * The queries this app builds itself: the KPI totals, the quick-filter values and the rows behind
 * "Show as table" and the exports. Adapted from funnel-io/src/queries.ts and
 * network-explorer/src/kpis.ts.
 *
 * Every measure goes in `calculations`: a stored one by `itemKey`, a raw column as a one-operand
 * calculation. A stored dimension is `itemKey`, a raw column `fieldKey`. Columns come back in the
 * order requested and are read by position.
 */

import type { MeasureChoice } from './objects';
import type { Catalog, ResolvedField } from './fields';
import { selectionKey, type AstratoApp, type SelectionLike } from './runtime';

export interface Table {
  readonly columns: readonly string[];
  readonly rows: readonly (readonly unknown[])[];
}

export const calculationFor = (field: ResolvedField, label: string, aggregation?: string): object =>
  field.kind === 'field'
    ? { label, calculation: '{m1}', measures: [{ fieldKeys: [field.key], aggregation: aggregation ?? 'SUM' }] }
    : { itemKey: field.key, label };

/**
 * A stored dimension is `{ itemKey }` and nothing else: adding `name` beside it makes the engine
 * reject the whole query ("Astrato rejected the runtime request", measured 2026-09-28). A raw
 * column takes `fieldKey` and `name`.
 */
export const dimensionFor = (field: ResolvedField, name: string): object =>
  field.kind === 'dimension' ? { itemKey: field.key } : { fieldKey: field.key, name };

export const measureQuery = (catalog: Catalog, measure: MeasureChoice): object =>
  calculationFor(catalog.measure(measure.name), measure.label, measure.aggregation);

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
          : // Already typed, such as the day picker's { dataType: 'date', valueDate }.
            value && typeof value === 'object' && 'dataType' in value
            ? [value as object]
            : [],
    );
    return values.length ? [{ fieldKey, operator: 'inList', values }] : [];
  });

interface EngineResponse {
  readonly fields?: readonly { readonly name?: unknown }[];
  readonly data?: Record<string, readonly unknown[]> | readonly (readonly unknown[])[];
}

export const runQuery = async (app: AstratoApp, query: Record<string, unknown>): Promise<Table> => {
  try {
    const result = (await app.client.hostServices.engine.getData({
      semanticLayerId: app.dataBinding.semanticLayerId,
      query,
    } as never)) as { response?: EngineResponse };
    const response = result?.response;
    if (!response) throw new Error(`The engine returned no response: ${JSON.stringify(result).slice(0, 400)}`);
    const columns = (response.fields ?? []).map((field) => (typeof field.name === 'string' ? field.name : ''));
    const rows = Array.isArray(response.data) ? response.data : Object.values(response.data ?? {});
    return { columns, rows: rows.filter(Array.isArray) };
  } catch (error) {
    // A malformed query is a bare HTTP 400; the query has to travel with the error.
    const detail = (error as { response?: { error?: unknown } })?.response?.error;
    const reason = `${error instanceof Error ? error.message : String(error)}${detail ? ` ${JSON.stringify(detail).slice(0, 600)}` : ''}`;
    throw new Error(`${reason}\nQuery: ${JSON.stringify(query)}`, { cause: error });
  }
};

export const toNumber = (raw: unknown): number | undefined => {
  if (raw === null || raw === undefined || raw === '') return undefined;
  const value = typeof raw === 'number' ? raw : Number(raw);
  return Number.isFinite(value) ? value : undefined;
};

const csvCell = (value: unknown): string => {
  const text = value === null || value === undefined ? '' : String(value);
  return /["\n\r,;]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

/** From funnel-io/src/object-data.ts: `sep=;` and a BOM so Excel opens it in any locale. */
export const toCsv = (table: Table): string =>
  `sep=;\r\n${[table.columns.map(csvCell).join(';'), ...table.rows.map((row) => row.map(csvCell).join(';'))].join('\r\n')}\r\n`;

export const download = (filename: string, content: Blob | string, mime?: string): void => {
  const blob =
    typeof content === 'string' ? new Blob([`﻿${content}`], { type: `${mime ?? 'text/plain'};charset=utf-8` }) : content;
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  requestAnimationFrame(() => URL.revokeObjectURL(url));
};
