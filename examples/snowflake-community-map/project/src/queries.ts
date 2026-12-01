/**
 * The one query this app makes: every row of a view's columns, no measures. Adapted from
 * uk-air-quality/src/queries.ts. A raw column is `{ fieldKey, name }`; a stored dimension is
 * `{ itemKey }` and nothing else, or the engine rejects the whole query. Columns come back in the
 * order requested and are read by position.
 */

import type { ResolvedField } from './fields';
import type { AstratoApp } from './runtime';

export interface Table {
  readonly columns: readonly string[];
  readonly rows: readonly (readonly unknown[])[];
}

const dimensionFor = (field: ResolvedField): object =>
  field.kind === 'dimension' ? { itemKey: field.key } : { fieldKey: field.key, name: field.name };

interface EngineResponse {
  readonly fields?: readonly { readonly name?: unknown }[];
  readonly data?: Record<string, readonly unknown[]> | readonly (readonly unknown[])[];
}

export const readRows = async (app: AstratoApp, fields: readonly ResolvedField[], limit = 10000): Promise<Table> => {
  const query = { dimensions: fields.map(dimensionFor), calculations: [], filters: [], limit };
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

export const toText = (raw: unknown): string => (raw === null || raw === undefined ? '' : String(raw).trim());
