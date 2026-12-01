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
  /** The raw column behind a stored dimension: an app query groups by columns, not items. */
  readonly column?: string;
  /** A stored dimension that bins its column: values come back as each bucket's lower edge. */
  readonly bucketing?: Bucketing;
}

export interface Bucketing {
  readonly minValue: number;
  readonly maxValue: number;
  readonly buckets: number;
  /** Values below `minValue` and above `maxValue` get a bucket each. */
  readonly outerBuckets: boolean;
  /** The layer's number pattern ("$#,##0.0"): a leading `$` makes the labels money. */
  readonly pattern?: string;
}

const bucketingOf = (dimension: { bucketing?: Partial<Bucketing>; format?: { pattern?: unknown } } | undefined): Bucketing | undefined => {
  const b = dimension?.bucketing;
  if (!b || typeof b.minValue !== 'number' || typeof b.maxValue !== 'number' || typeof b.buckets !== 'number') return undefined;
  const pattern = typeof dimension.format?.pattern === 'string' ? dimension.format.pattern : undefined;
  return { minValue: b.minValue, maxValue: b.maxValue, buckets: b.buckets, outerBuckets: b.outerBuckets === true, ...(pattern ? { pattern } : {}) };
};

/** `Room Type (Listings)` names a column of one view in config.ts; on screen it is just `Room Type`. */
export const shown = (name: string): string => name.replace(/ \((Listings|Reviews|Scores By Category)\)$/, '');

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

/**
 * A raw column whose view reports no schema fails `createVisualizationAvailableFields` for the
 * whole layer, and every chart re-validates the same snapshot. Drop such columns (and say which)
 * rather than refuse to start. Stored dimensions and measures carry no schema and are kept.
 */
const withoutSchemalessColumns = (metadata: unknown): unknown => {
  const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);
  const dropped: string[] = [];
  const keep = (entry: unknown): boolean => {
    if (!isRecord(entry) || 'dimension' in entry || 'measure' in entry || 'calculation' in entry) return true;
    if (typeof entry.schema === 'string' && entry.schema.trim() !== '') return true;
    dropped.push(`${String(entry.name)} (${String(entry.view)})`);
    return false;
  };
  let result = metadata;
  if (Array.isArray(metadata)) result = metadata.filter(keep);
  else if (isRecord(metadata) && Array.isArray(metadata.fields)) result = { ...metadata, fields: metadata.fields.filter(keep) };
  if (dropped.length > 0) console.warn(`[explorer] skipped columns with no schema: ${dropped.join(', ')}`);
  return result;
};

export const loadCatalog = async (app: AstratoApp): Promise<Catalog> => {
  const fields = app.client.hostServices.engine.fields;
  if (!fields.getFieldMetadata) throw new Error('This client exposes no field metadata.');
  const metadata = withoutSchemalessColumns(
    await fields.getFieldMetadata({
      semanticLayerId: app.dataBinding.semanticLayerId,
      datasourceType: app.dataBinding.datasourceType,
    }),
  );
  const availableFields = createVisualizationAvailableFields(metadata ?? {});
  if (availableFields.length === 0) {
    throw new Error('The semantic layer returned no fields. Check that it is published.');
  }

  // Everything the layer exposes, by name and kind. Boot with any config and read this from the
  // console to write a new one: it is the same list a failed lookup throws.
  console.info(`[explorer] layer fields: ${list(availableFields)}`);

  // `Date (Reviews)` picks a column from one view when several views share its name. An exact name
  // wins first, so a stored item whose own name ends in parentheses still resolves as itself.
  const viewOf = (field: VisualizationAvailableField): string | undefined =>
    'view' in field && typeof field.view === 'string' ? field.view : undefined;
  const byName = (name: string): readonly VisualizationAvailableField[] => {
    const exact = availableFields.filter((field) => field.name === name);
    if (exact.length > 0) return exact;
    const qualified = /^(.+) \((.+)\)$/.exec(name);
    if (!qualified) return [];
    const [, column, view] = qualified;
    return availableFields.filter((field) => field.name === column && viewOf(field) === view);
  };

  const find = (name: string, order: readonly FieldKind[]): ResolvedField | undefined => {
    const matches = byName(name);
    for (const kind of order) {
      const match = matches.find((field) => kindOf(field) === kind);
      if (match) {
        const item = 'item' in match ? (match.item as { dimension?: { fieldKey?: unknown } & Parameters<typeof bucketingOf>[0] }) : undefined;
        const column = typeof item?.dimension?.fieldKey === 'string' ? item.dimension.fieldKey : undefined;
        const bucketing = bucketingOf(item?.dimension);
        return { name, key: match.fieldKey, kind, ...(column ? { column } : {}), ...(bucketing ? { bucketing } : {}) };
      }
    }
    return undefined;
  };

  const DIMENSION_ORDER: readonly FieldKind[] = ['dimension', 'field'];
  const MEASURE_ORDER: readonly FieldKind[] = ['calculation', 'measure', 'field'];

  return {
    metadata,
    availableFields,
    hasDimension: (name) => find(name, DIMENSION_ORDER) !== undefined,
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
