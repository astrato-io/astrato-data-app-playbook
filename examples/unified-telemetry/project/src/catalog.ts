/**
 * The layer's live field list. Every view here shares column names (Platform, Asset, Day…), so a
 * column is always named `View|Field`; a stored measure by its own name. A miss throws at boot and
 * lists what the layer has.
 */

import { createVisualizationAvailableFields, type VisualizationAvailableField } from '@astrato-io/visualizations/definitions';

import type { AstratoApp } from './runtime';

export interface Resolved {
  readonly name: string;
  readonly key: string;
  readonly kind: 'field' | 'measure';
}

export interface Catalog {
  readonly metadata: unknown;
  readonly fields: readonly VisualizationAvailableField[];
  column(name: string): Resolved;
  measure(name: string): Resolved;
}

const kindOf = (f: VisualizationAvailableField): string => ('kind' in f && typeof f.kind === 'string' ? f.kind : 'field');

export const loadCatalog = async (app: AstratoApp): Promise<Catalog> => {
  const api = app.client.hostServices.engine.fields;
  if (!api.getFieldMetadata) throw new Error('This client exposes no field metadata.');
  const metadata = await api.getFieldMetadata({
    semanticLayerId: app.dataBinding.semanticLayerId,
    datasourceType: app.dataBinding.datasourceType,
  });
  const fields = createVisualizationAvailableFields(metadata ?? {});
  if (!fields.length) throw new Error('The semantic layer returned no fields. Is it published?');
  const listing = () => [...new Set(fields.map((f) => `${f.fieldKey} (${kindOf(f)})`))].sort().join(', ');

  return {
    metadata,
    fields,
    column(name) {
      const [view, field] = name.split('|') as [string, string | undefined];
      if (!field) throw new Error(`Name the view for column ${JSON.stringify(name)} as View|Field.`);
      const key = `[${view}].[${field}]`;
      const hit = fields.find((f) => f.fieldKey === key && kindOf(f) === 'field') ?? fields.find((f) => f.fieldKey === key);
      if (!hit) throw new Error(`No column ${key}. The layer has: ${listing()}`);
      return { name: field, key: hit.fieldKey, kind: 'field' };
    },
    measure(name) {
      const hit = fields.find((f) => f.name === name && (kindOf(f) === 'measure' || kindOf(f) === 'calculation'));
      if (!hit) throw new Error(`No measure ${JSON.stringify(name)}. The layer has: ${listing()}`);
      return { name, key: hit.fieldKey, kind: 'measure' };
    },
  };
};
