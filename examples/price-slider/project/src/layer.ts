/** Semantic layer access for Price Slider: field lookup per view, and one-shot engine queries that return plain rows. */

import type { createAstratoApp } from '@astrato-io/app-runtime';
import { createVisualizationAvailableFields, type VisualizationAvailableField } from '@astrato-io/visualizations/definitions';

export type AstratoApp = Awaited<ReturnType<typeof createAstratoApp>>;
export type View = 'Products' | 'Sales' | 'Grid' | 'Forecast';
export type Row = Record<string, string | number>;

/** A chart filter: either a list of values, or an inclusive numeric range on one field. */
export interface Filter {
  readonly field: string;
  readonly values?: readonly string[];
  readonly from?: number;
  readonly to?: number;
}

type Kind = 'dimension' | 'field' | 'measure' | 'calculation';
interface Resolved {
  readonly key: string;
  readonly kind: Kind;
}
export interface Catalog {
  readonly metadata: unknown;
  readonly availableFields: readonly VisualizationAvailableField[];
  dimension(name: string, view: View): Resolved;
  measure(name: string): Resolved;
}

const kindOf = (f: VisualizationAvailableField): Kind => {
  const kind = 'kind' in f && typeof f.kind === 'string' ? f.kind : 'field';
  return (['dimension', 'measure', 'calculation'].includes(kind) ? kind : 'field') as Kind;
};
const viewOf = (f: VisualizationAvailableField): string | undefined => ('view' in f && typeof f.view === 'string' ? f.view : undefined);

export const loadCatalog = async (app: AstratoApp): Promise<Catalog> => {
  const fields = app.client.hostServices.engine.fields;
  if (!fields.getFieldMetadata) throw new Error('This client exposes no field metadata.');
  const metadata = await fields.getFieldMetadata({ semanticLayerId: app.dataBinding.semanticLayerId, datasourceType: app.dataBinding.datasourceType });
  const availableFields = createVisualizationAvailableFields(metadata ?? {});
  if (availableFields.length === 0) throw new Error('The semantic layer returned no fields. Check that it is published.');
  console.info(`[price-slider] fields: ${availableFields.map((f) => `${f.name} (${kindOf(f)}, ${viewOf(f) ?? '-'})`).join(', ')}`);

  const find = (name: string, order: readonly Kind[], view?: View): Resolved => {
    const matches = availableFields.filter((f) => f.name === name && (view === undefined || viewOf(f) === view || viewOf(f) === undefined));
    for (const kind of order) {
      const m = matches.find((f) => kindOf(f) === kind);
      if (m) return { key: m.fieldKey, kind };
    }
    throw new Error(`No field named ${JSON.stringify(name)}${view ? ` in ${view}` : ''}.`);
  };
  return {
    metadata,
    availableFields,
    dimension: (name, view) => find(name, ['dimension', 'field'], view),
    measure: (name) => find(name, ['calculation', 'measure']),
  };
};

interface EngineResponse {
  readonly fields?: readonly { readonly name?: unknown }[];
  readonly data?: Record<string, readonly unknown[]> | readonly (readonly unknown[])[];
}

export const createData = (app: AstratoApp, catalog: Catalog) => {
  /** One query inside one view. The engine answers row by row; dimensions come back as text, measures as numbers. */
  const query = async (view: View, dims: string[], measures: string[], filters: { field: string; values: string[] }[] = []): Promise<Row[]> => {
    const result = (await app.client.hostServices.engine.getData({
      semanticLayerId: app.dataBinding.semanticLayerId,
      query: {
        limit: 5000,
        dimensions: dims.map((d) => {
          const f = catalog.dimension(d, view);
          return f.kind === 'dimension' ? { itemKey: f.key } : { fieldKey: f.key, name: d };
        }),
        calculations: measures.map((m) => ({ itemKey: catalog.measure(m).key, label: m })),
        filters: filters.map((f) => ({ fieldKey: catalog.dimension(f.field, view).key, operator: 'inList', values: f.values.map((v) => ({ dataType: 'string', valueString: v })) })),
      },
    } as never)) as { response?: EngineResponse };
    const response = result.response ?? {};
    const names = (response.fields ?? []).map((f) => (typeof f.name === 'string' ? f.name.replace(/^[^.]+\./, '') : ''));
    const rows = (Array.isArray(response.data) ? response.data : Object.values(response.data ?? {})) as unknown[][];
    return rows.map((r) => {
      const out: Row = {};
      names.forEach((n, i) => {
        out[n] = measures.includes(n) ? Number(r[i] ?? 0) : String(r[i] ?? '');
      });
      return out;
    });
  };
  return { query };
};
export type Data = ReturnType<typeof createData>;
