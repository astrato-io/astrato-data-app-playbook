/**
 * Names in, field keys out. Field keys are opaque engine identifiers, so everything is looked up by
 * the name the live metadata reports; a miss throws at boot and lists what the layer does have.
 */

import { createVisualizationAvailableFields, type VisualizationAvailableField } from '@astrato-io/visualizations/definitions';

import type { AstratoApp } from './runtime';

export type FieldKind = 'dimension' | 'field' | 'measure' | 'calculation';

export interface ResolvedField {
  readonly name: string;
  readonly key: string;
  readonly kind: FieldKind;
}

export interface Catalog {
  readonly metadata: unknown;
  readonly availableFields: readonly VisualizationAvailableField[];
  dimension(name: string): ResolvedField;
  measure(name: string): ResolvedField;
}

const kindOf = (field: VisualizationAvailableField): FieldKind => {
  const kind = 'kind' in field && typeof field.kind === 'string' ? field.kind : 'field';
  return (['dimension', 'measure', 'calculation'].includes(kind) ? kind : 'field') as FieldKind;
};

const list = (fields: readonly VisualizationAvailableField[]): string =>
  [...new Set(fields.map((f) => `${f.name} (${kindOf(f)})`))].sort().join(', ');

export const loadCatalog = async (app: AstratoApp): Promise<Catalog> => {
  const fields = app.client.hostServices.engine.fields;
  if (!fields.getFieldMetadata) throw new Error('This client exposes no field metadata.');
  const metadata = await fields.getFieldMetadata({
    semanticLayerId: app.dataBinding.semanticLayerId,
    datasourceType: app.dataBinding.datasourceType,
  });
  const availableFields = createVisualizationAvailableFields(metadata ?? {});
  if (availableFields.length === 0) throw new Error('The semantic layer returned no fields. Check that it is published.');
  console.info(`[northwind-billing] layer fields: ${list(availableFields)}`);

  const find = (name: string, order: readonly FieldKind[]): ResolvedField | undefined => {
    // `View|Field` picks a column of one view, for names two views share (Plan, Status, Customer Name).
    const [view, field] = name.includes('|') ? (name.split('|') as [string, string]) : [undefined, name];
    const matches = availableFields.filter((f) => f.name === field && (view === undefined || f.fieldKey === `[${view}].[${field}]`));
    for (const kind of order) {
      const match = matches.find((f) => kindOf(f) === kind);
      if (match) return { name: field, key: match.fieldKey, kind };
    }
    return undefined;
  };

  return {
    metadata,
    availableFields,
    dimension(name) {
      const found = find(name, ['dimension', 'field']);
      if (!found) throw new Error(`No dimension or column named ${JSON.stringify(name)}. The layer has: ${list(availableFields)}`);
      return found;
    },
    measure(name) {
      const found = find(name, ['calculation', 'measure', 'field']);
      if (!found) throw new Error(`No measure named ${JSON.stringify(name)}. The layer has: ${list(availableFields)}`);
      return found;
    },
  };
};
