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
  /** A raw column of one view: two views here share the name `Site Code`. */
  field(view: string, name: string): ResolvedField;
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
 * The package's parser refuses the whole list when one entry does not fit its schema (measured
 * 2026-10-06: every column of the SQL-backed "Daily Readings" view arrives without a `schema`).
 * Parse entry by entry, give a SQL column a placeholder schema, and leave out only what is still refused.
 */
/** Entries the chart parser refused, by name: still usable in runtime queries by key. */
const skipped = new Map<string, string>();

const toAvailableFields = (metadata: unknown): VisualizationAvailableField[] => {
  try {
    return createVisualizationAvailableFields((metadata ?? {}) as never);
  } catch {
    const input = (metadata ?? {}) as Record<string, unknown>;
    const lists = Array.isArray(input) ? { fields: input } : input;
    const out: VisualizationAvailableField[] = [];
    for (const [section, entries] of Object.entries(lists)) {
      if (!Array.isArray(entries)) continue;
      for (const entry of entries) {
        try {
          out.push(...createVisualizationAvailableFields({ [section]: [entry] } as never));
          continue;
        } catch {
          // A column of a SQL-backed view has no `schema`; the parser insists on one.
        }
        try {
          out.push(...createVisualizationAvailableFields({ [section]: [{ schema: 'sql', ...(entry as object) }] } as never));
        } catch (error) {
          if (skipped.size === 0) console.info('[air] parser said', String(error).replace(/\s+/g, ' ').slice(0, 1500), JSON.stringify(entry).slice(0, 1500));
          const e = entry as { name?: unknown; key?: unknown; fieldKey?: unknown; id?: unknown };
          const k = [e.fieldKey, e.key, e.id].find((x) => typeof x === 'string') as string | undefined;
          if (typeof e.name === 'string' && k) skipped.set(e.name, k);
          console.info(`[air] field metadata entry not usable by charts, skipped: ${section} ${JSON.stringify(entry).slice(0, 160)}`);
        }
      }
    }
    return out;
  }
};

export const loadCatalog = async (app: AstratoApp): Promise<Catalog> => {
  const fields = app.client.hostServices.engine.fields;
  if (!fields.getFieldMetadata) throw new Error('This client exposes no field metadata.');
  const metadata = await fields.getFieldMetadata({
    semanticLayerId: app.dataBinding.semanticLayerId,
    datasourceType: app.dataBinding.datasourceType,
  });
  const availableFields = toAvailableFields(metadata);
  if (availableFields.length === 0) {
    throw new Error('The semantic layer returned no fields. Check that it is published.');
  }

  // Everything the layer exposes, by name and kind. Boot with any config and read this from the
  // console to write a new one: it is the same list a failed lookup throws.
  console.info(`[explorer] layer fields: ${list(availableFields)}`);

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
    field(view, name) {
      const wanted = `[${view}].[${name}]`;
      const match = availableFields.find(
        (field) =>
          kindOf(field) === 'field' &&
          (field.fieldKey === wanted || (field.name === name && 'view' in field && field.view === view)),
      );
      if (!match) throw new Error(`No column ${wanted}. The layer has: ${list(availableFields)}`);
      return { name, key: match.fieldKey, kind: 'field' };
    },
    dimension(name) {
      const found = find(name, DIMENSION_ORDER) ?? (skipped.has(name) ? { name, key: skipped.get(name)!, kind: 'dimension' as const } : undefined);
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
