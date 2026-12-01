/**
 * The one query helper every loader goes through (World Bank Economics/src/queries.ts, cut down).
 *
 * A stored measure is `{ itemKey }`, a raw column as a measure is a one-operand calculation, and a
 * dimension is a `fieldKey` plus a `name`. Columns come back in the order requested and are read
 * by position. The layer has no stored dimensions, so every dimension here is a raw column.
 */

import type { Catalog } from './fields';
import { selectionKey, type AstratoApp, type SelectionLike } from './runtime';

export interface Table {
  readonly columns: readonly string[];
  readonly rows: readonly (readonly unknown[])[];
}

export type Row = readonly unknown[];

interface EngineResponse {
  readonly fields?: readonly { readonly name?: unknown }[];
  readonly data?: Record<string, readonly unknown[]> | readonly (readonly unknown[])[];
}

/** A raw column as a dimension. `view` is the view name in the layer, `field` the column. */
export const dimension = (catalog: Catalog, view: string, field: string): object => {
  const match = catalog.availableFields.find((f) => f.name === field && 'view' in f && f.view === view);
  if (!match) throw new Error(`No field ${JSON.stringify(field)} in view ${JSON.stringify(view)}.`);
  return { fieldKey: match.fieldKey, name: `${view}.${field}` };
};

export const fieldKey = (catalog: Catalog, view: string, field: string): string =>
  (dimension(catalog, view, field) as { fieldKey: string }).fieldKey;

/** A stored measure, looked up by name so a mistyped one fails with the layer's own list. */
export const measure = (catalog: Catalog, name: string): object => ({ itemKey: catalog.measure(name).key, label: name });

/** An aggregated raw column. */
export const aggregate = (catalog: Catalog, view: string, field: string, aggregation: string, label: string): object => ({
  label,
  calculation: '{m1}',
  measures: [{ fieldKeys: [fieldKey(catalog, view, field)], aggregation }],
});

export const inList = (key: string, values: readonly (string | number)[]): object => ({
  fieldKey: key,
  operator: 'inList',
  values: values.map((value) =>
    typeof value === 'string' ? { dataType: 'string', valueString: value } : { dataType: 'float', valueFloat: value },
  ),
});

/** On or after a day, `YYYY-MM-DD`. The engine's operator is `gte`; `greaterThanOrEqual` is refused. */
export const since = (key: string, day: string): object => ({
  fieldKey: key,
  operator: 'gte',
  values: [{ dataType: 'date', valueDate: day }],
});

/** Applied selections as query filters. Charts do this themselves; an app query has to. */
export const selectionFilters = (applied: readonly SelectionLike[]): object[] =>
  applied.flatMap((selection) => {
    const key = selectionKey(selection);
    const values = (selection.values ?? []).filter((v): v is string | number => typeof v === 'string' || typeof v === 'number');
    return key && values.length ? [inList(key, values)] : [];
  });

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
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`${reason}\nQuery: ${JSON.stringify(query)}`, { cause: error });
  }
};

export const toNumber = (raw: unknown): number | undefined => {
  if (raw === null || raw === undefined || raw === '') return undefined;
  const value = typeof raw === 'number' ? raw : Number(raw);
  return Number.isFinite(value) ? value : undefined;
};

export const toText = (raw: unknown): string => (raw === null || raw === undefined ? '' : String(raw));
