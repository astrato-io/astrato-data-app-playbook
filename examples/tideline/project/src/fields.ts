/**
 * Names in, field keys out.
 *
 * Field keys are opaque engine identifiers, so everything is looked up by the name the live
 * metadata reports. A miss throws at boot and lists what the layer does expose: a mistyped name
 * otherwise surfaces later as an empty chart, which looks exactly like a filter with no data.
 */

import {
  createVisualizationAvailableFields,
  type VisualizationAvailableField,
} from '@astrato-io/visualizations/definitions';

import type { AstratoApp } from './runtime';

export type FieldKind = 'dimension' | 'field' | 'measure' | 'calculation';

export interface ResolvedField {
  readonly name: string;
  readonly key: string;
  readonly kind: FieldKind;
}

export interface Catalog {
  /** The engine's metadata snapshot, unmodified. Every chart's data binding carries it. */
  readonly metadata: unknown;
  readonly availableFields: readonly VisualizationAvailableField[];
  /** A stored dimension first, then a raw column of that name. */
  dimension(name: string): ResolvedField;
  /** A stored calculation or measure first, then a raw column (which then needs an aggregation). */
  measure(name: string): ResolvedField;
  /** Whether a name resolves as a dimension, for pruning a config against a layer. */
  hasDimension(name: string): boolean;
  /** A raw column of one view: several views here share column names (Lat, Lon, County). */
  column(view: string, name: string): ResolvedField;
}

const kindOf = (field: VisualizationAvailableField): FieldKind => {
  const kind = 'kind' in field && typeof field.kind === 'string' ? field.kind : 'field';
  return (['dimension', 'measure', 'calculation'].includes(kind) ? kind : 'field') as FieldKind;
};

/** `Name (kind, View)`: two unjoined views can share a layer, and only fields of one view combine. */
const list = (fields: readonly VisualizationAvailableField[]): string =>
  [
    ...new Set(
      fields.map((field) => {
        const view = 'view' in field && typeof field.view === 'string' ? `, ${field.view}` : '';
        return `${field.name} (${kindOf(field)}${view})`;
      }),
    ),
  ]
    .sort()
    .join(', ');

export const loadCatalog = async (app: AstratoApp): Promise<Catalog> => {
  const fields = app.client.hostServices.engine.fields;
  if (!fields.getFieldMetadata) throw new Error('This client exposes no field metadata.');
  const metadata = await fields.getFieldMetadata({
    semanticLayerId: app.dataBinding.semanticLayerId,
    datasourceType: app.dataBinding.datasourceType,
  });
  // Columns of a SQL-backed view ("Station Days") arrive without a `schema`, which
  // createVisualizationAvailableFields refuses ("expected string, received undefined", measured
  // 2026-10-06 with @astrato/visualizations 0.6.0). Give them a placeholder (it must be non-empty); nothing reads it.
  const fix = (list: unknown): unknown =>
    Array.isArray(list)
      ? list.map((field: Record<string, unknown>) =>
          field && typeof field === 'object' && !('type' in field && field.type !== 'field') && field.schema === undefined
            ? { ...field, schema: 'SQL' }
            : field,
        )
      : list;
  const raw = (metadata ?? {}) as Record<string, unknown> | unknown[];
  const patched = Array.isArray(raw)
    ? fix(raw)
    : Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, ['fields', 'dimensions', 'measures'].includes(k) ? fix(v) : v]));
  const availableFields = createVisualizationAvailableFields(patched as never);
  if (availableFields.length === 0) {
    throw new Error('The semantic layer returned no fields. Check that it is published.');
  }

  // Everything the layer exposes, by name and kind. Boot with any config and read this from the
  // console to write a new one: it is the same list a failed lookup throws.
  console.info(`[tideline] layer fields: ${list(availableFields)}`);

  const find = (name: string, order: readonly FieldKind[]): ResolvedField | undefined => {
    const matches = availableFields.filter((field) => field.name === name);
    for (const kind of order) {
      const match = matches.find((field) => kindOf(field) === kind);
      if (match) return { name, key: match.fieldKey, kind };
    }
    return undefined;
  };

  const DIMENSION_ORDER: readonly FieldKind[] = ['dimension', 'field'];
  const MEASURE_ORDER: readonly FieldKind[] = ['calculation', 'measure', 'field'];

  return {
    metadata,
    availableFields,
    hasDimension: (name) => find(name, DIMENSION_ORDER) !== undefined,
    column(view, name) {
      const match = availableFields.find(
        (field) =>
          kindOf(field) === 'field' &&
          field.name === name &&
          (('view' in field && field.view === view) || field.fieldKey === `[${view}].[${name}]`),
      );
      if (!match) throw new Error(`No column ${view}.${name}. The layer has: ${list(availableFields)}`);
      return { name, key: match.fieldKey, kind: 'field' };
    },
    dimension(name) {
      const found = find(name, DIMENSION_ORDER);
      if (!found) throw new Error(`No dimension or column named ${JSON.stringify(name)}. The layer has: ${list(availableFields)}`);
      return found;
    },
    measure(name) {
      const found = find(name, MEASURE_ORDER);
      if (!found) throw new Error(`No measure or column named ${JSON.stringify(name)}. The layer has: ${list(availableFields)}`);
      return found;
    },
  };
};
