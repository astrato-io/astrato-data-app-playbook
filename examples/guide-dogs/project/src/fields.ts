/**
 * Names in, field keys out. The live metadata is the only source of keys, so every raw column and
 * stored measure is looked up by view and name. A miss throws at boot and lists what the layer holds.
 */

import { createVisualizationAvailableFields, type VisualizationAvailableField } from '@astrato-io/visualizations/definitions';

import type { AstratoApp } from './runtime';

export interface Parameter {
  readonly name: string;
  readonly dataType: string;
  readonly value: number | undefined;
}

export interface Catalog {
  readonly metadata: unknown;
  readonly availableFields: readonly VisualizationAvailableField[];
  /** A raw column of a view, as a chart or query dimension. */
  column(view: string, name: string): string;
  has(view: string, name: string): boolean;
  /** A stored measure by name. */
  measure(name: string): { key: string; view: string };
  parameters(measure: string): readonly Parameter[];
}

const kindOf = (f: VisualizationAvailableField): string => ('kind' in f && typeof f.kind === 'string' ? f.kind : 'field');
const viewOf = (f: VisualizationAvailableField): string => ('view' in f && typeof f.view === 'string' ? f.view : '');

export const loadCatalog = async (app: AstratoApp): Promise<Catalog> => {
  const fields = app.client.hostServices.engine.fields;
  if (!fields.getFieldMetadata) throw new Error('This client exposes no field metadata.');
  const metadata = await fields.getFieldMetadata({ semanticLayerId: app.dataBinding.semanticLayerId, datasourceType: app.dataBinding.datasourceType });
  const availableFields = createVisualizationAvailableFields(metadata ?? {});
  if (availableFields.length === 0) throw new Error('The semantic layer returned no fields. Check that it is published.');
  console.info(`[guide-dogs] layer fields: ${[...new Set(availableFields.map((f) => `${f.name} (${kindOf(f)}, ${viewOf(f)})`))].slice(0, 400).join(', ')}`);

  const raw = (view: string, name: string) => availableFields.find((f) => f.name === name && viewOf(f) === view && kindOf(f) === 'field');
  const measures = (name: string) => availableFields.filter((f) => f.name === name && ['calculation', 'measure'].includes(kindOf(f)));
  const item = (f: VisualizationAvailableField | undefined): Record<string, unknown> | undefined => (f && 'item' in f && f.item && typeof f.item === 'object' ? (f.item as Record<string, unknown>) : undefined);

  return {
    metadata,
    availableFields,
    has: (view, name) => !!raw(view, name),
    column(view, name) {
      const f = raw(view, name);
      if (!f) throw new Error(`No column ${view}.${name}. Fields: ${[...new Set(availableFields.map((x) => `${viewOf(x)}.${x.name}`))].join(', ')}`);
      return f.fieldKey;
    },
    measure(name) {
      const f = measures(name)[0];
      if (!f) throw new Error(`No measure ${name}.`);
      return { key: f.fieldKey, view: viewOf(f) };
    },
    parameters(name) {
      // A measure declares its own parameters, or inherits them from the measures it is built on (an IF over two parameterised measures).
      const found = new Map<string, Parameter>();
      const seen = new Set<string>();
      const visit = (f: VisualizationAvailableField | undefined): void => {
        const it = item(f);
        const key = typeof it?.['key'] === 'string' ? it['key'] : '';
        if (!it || seen.has(key)) return;
        seen.add(key);
        const calc = it['calculation'] as { params?: unknown; conditional?: { params?: unknown; calculations?: { itemKey?: string }[] } } | undefined;
        const lists = [calc?.params, calc?.conditional?.params];
        for (const list of lists) {
          for (const p of Array.isArray(list) ? list : []) {
            const e = p as { name?: unknown; dataType?: unknown; value?: unknown; defaultValue?: unknown };
            if (typeof e.name !== 'string' || found.has(e.name)) continue;
            const r = e.value ?? e.defaultValue;
            const v = typeof r === 'number' ? r : typeof r === 'string' && r.trim() !== '' ? Number(r) : undefined;
            found.set(e.name, { name: e.name, dataType: typeof e.dataType === 'string' ? e.dataType : 'float', value: v !== undefined && Number.isFinite(v) ? v : undefined });
          }
        }
        for (const c of calc?.conditional?.calculations ?? []) {
          const child = availableFields.find((x) => ['calculation', 'measure'].includes(kindOf(x)) && x.fieldKey === c.itemKey) ?? availableFields.find((x) => (item(x)?.['key'] as string | undefined) === c.itemKey);
          visit(child);
        }
      };
      visit(measures(name)[0]);
      return [...found.values()];
    },
  };
};
