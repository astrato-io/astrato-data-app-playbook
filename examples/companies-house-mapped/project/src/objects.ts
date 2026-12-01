/**
 * Copied from customer-segments/src/objects.ts (sort target, year grain and a blue palette added).
 *
 * Real Astrato charts and a table, mounted into cards, all in the one selection group.
 *
 * They are what proves the associative filter is not an app-side trick: the app writes one
 * selection into the group, and each object's own query builder turns it into
 * `associativeListFilter` — but only when the vSpec has a `staticFilters` key
 * (`query-builder.ts`, `'staticFilters' in vSpec`). `createDefaultVSpec` leaves it out for bar,
 * line and table, and without it a chart ignores the segment without a word. It is set here on
 * every compiled vSpec. The builder also drops the rule when the object has no field connected to
 * the target key; each object here counts a measure that joins to `Customers`.
 */

import { createDefaultVSpec, createVisualizationRuntime, registry } from '@astrato-io/visualizations';
import { compileVisualizationDefinition } from '@astrato-io/visualizations/definitions';
import { getVisualizationMetadata } from '@astrato-io/visualizations/metadata';
import { applyOperations } from '@astrato-io/visualizations/operations';

import type { Catalog, ResolvedField } from './fields';
import { GROUP, type AstratoApp } from './runtime';

export type VizRuntime = ReturnType<typeof createVisualizationRuntime>;
export const createRuntime = (app: AstratoApp): VizRuntime => createVisualizationRuntime({ client: app.client, registry });

export interface Palette {
  readonly ink: string;
  readonly muted: string;
  readonly line: string;
  readonly surface: string;
  readonly accent: string;
  readonly dark: boolean;
}

export interface ChartSpec {
  readonly id: string;
  readonly type: 'bar' | 'line' | 'table';
  readonly title: string;
  /** Bar and line: one dimension. Table: every column that is not a measure. */
  readonly dimensions: readonly ResolvedField[];
  readonly measures: readonly ResolvedField[];
  readonly sort?: 'dimension' | 'measure';
  readonly horizontal?: boolean;
  readonly topN?: number;
  readonly grain?: 'year' | 'month' | 'week';
  /** Table sort: a ref (d0, d1, m0) and direction. */
  readonly sortBy?: { readonly by: string; readonly direction: 'asc' | 'desc' };
}

const READY_DEADLINE_MS = 25_000;

const definitionFor = (spec: ChartSpec, palette: Palette): Record<string, unknown> => {
  const dims = spec.dimensions.map((field, index) => ({ ref: `d${index}`, fieldKey: field.key, showNullValues: false }));
  const measures = spec.measures.map((field, index) => ({ ref: `m${index}`, fieldKey: field.key }));
  if (spec.type === 'table') {
    return {
      version: 1,
      type: 'table',
      data: {
        structure: 'normal',
        columns: [...dims.map((d) => ({ ...d, role: 'dimension' })), ...measures.map((m) => ({ ...m, role: 'measure' }))],
      },
      sorting: [spec.sortBy ?? { by: 'm0', direction: 'desc' }],
      limiting: { queryLimit: spec.topN ?? 200 },
    };
  }
  const bySort = spec.sort === 'dimension' ? 'd0' : 'm0';
  const common = {
    version: 1,
    type: spec.type,
    data: {
      dimensions: [dims[0]],
      // Bar and combo have no data-label colour operation, and the package's dark ink vanishes on a
      // dark card, so in dark the labels are off.
      measures: [{ ...measures[0], ...(spec.type === 'bar' ? { dataLabels: { visible: !palette.dark && !spec.horizontal } } : {}) }],
    },
    sorting: [{ by: bySort, direction: spec.sort === 'dimension' ? 'asc' : 'desc' }],
    presentation: {
      legend: { visible: false },
      axes: { dimension: { titleVisible: false }, primaryMeasure: { titleVisible: false } },
      ...(spec.type === 'bar' ? { orientation: spec.horizontal ? 'horizontal' : 'vertical' } : {}),
    },
  };
  return spec.topN && spec.type === 'bar'
    ? { ...common, limiting: { topN: { by: 'm0', count: spec.topN, direction: 'desc', showOthers: false } } }
    : common;
};

const themeOperations = (type: ChartSpec['type'], palette: Palette): { name: string; payload: unknown }[] => {
  let supported: ReadonlySet<string>;
  try {
    supported = new Set(getVisualizationMetadata(type).operations.names);
  } catch {
    supported = new Set();
  }
  const ops: { name: string; payload: unknown }[] = [];
  const add = (name: string, payload: unknown) => {
    if (supported.has(name)) ops.push({ name, payload });
  };
  for (const axisName of ['dimension', 'primaryMeasure']) {
    add('setAxisLabelColor', { axisName, labelColor: palette.muted });
    add('setAxisLineColor', { axisName, lineColor: palette.line });
    add('setAxisTickColor', { axisName, tickColor: palette.line });
  }
  add('setColoringType', 'single');
  add('setColoringColor', palette.accent);
  add('setLegendEnabled', false);
  add('setTableAllColumnsFontColor', palette.ink);
  add('setTableHeaderFontColor', palette.muted);
  add('setTableHeaderBackgroundColor', palette.surface);
  add('setTableBackgroundColor', palette.surface);
  add('setTableBorderColor', palette.line);
  add('setTableColumnBorderColor', palette.line);
  return ops;
};

/**
 * Bars start at zero: `createDefaultVSpec('bar')` has no `axisRange`, and customers by region drew
 * 1,300 against 1,500 as a sliver against a full bar. No operation reaches the field.
 */
const startAtZero = (vSpec: Record<string, unknown>): Record<string, unknown> => {
  const axes = vSpec.axes as { primaryMeasure?: Record<string, unknown> } | undefined;
  if (!axes?.primaryMeasure) return vSpec;
  return { ...vSpec, axes: { ...axes, primaryMeasure: { ...axes.primaryMeasure, axisRange: { axisRangeOption: 'auto', startsAtZero: true } } } };
};

/**
 * Category labels wrap instead of rotating. No operation sets wrap; the bar and line vSpec schemas
 * accept `axes.dimension.labelWrap` and `labelWrapLines`, so they are set on the compiled vSpec as
 * in level2-network. At 380px a card rotated the seven weekday names to 45°.
 */
const wrapLabels = (vSpec: Record<string, unknown>): Record<string, unknown> => {
  const axes = vSpec.axes as { dimension?: Record<string, unknown> } | undefined;
  if (!axes?.dimension) return vSpec;
  return { ...vSpec, axes: { ...axes, dimension: { ...axes.dimension, labelWrap: true, labelWrapLines: 2 } } };
};

export interface MountedObject {
  readonly spec: ChartSpec;
  readonly host: HTMLElement;
  /** Recompile (a theme change) and push it into the instance, mounted or not. */
  render(palette: Palette): Promise<void>;
  /** Mount into `host`. Only while its tab is showing: hidden means unmounted, and no query. */
  show(palette: Palette): void;
  hide(): void;
}

type MountHandle = Awaited<ReturnType<VizRuntime['mount']>>;

export const createObject = (app: AstratoApp, runtime: VizRuntime, catalog: Catalog, spec: ChartSpec): MountedObject => {
  const host = document.createElement('div');
  host.className = 'object-host';
  let created = false;
  const build = async (palette: Palette): Promise<object> => {
    const compilation = await compileVisualizationDefinition({
      definition: definitionFor(spec, palette) as never,
      availableFields: [...catalog.availableFields],
      baseVSpec: createDefaultVSpec(spec.type),
    });
    if (!compilation.success) throw new Error(`${spec.id} did not compile: ${JSON.stringify(compilation.issues)}`);
    const requests: { id: string; name: string; payload: unknown }[] = themeOperations(spec.type, palette).map((op, index) => ({
      id: `theme:${index}`,
      ...op,
    }));
    const date = compilation.resolvedRefs['d0'];
    if (spec.grain && date) {
      requests.push({ id: 'grain', name: 'setDimensionTemporalGrouping', payload: { ...date, mode: 'level', dateLevel: spec.grain } });
    }
    const measure = compilation.resolvedRefs['m0'];
    if (spec.type === 'line' && measure) {
      requests.push({ id: 'labels', name: 'setMeasureDataLabelsShow', payload: { ...measure, show: false } });
    }
    if (spec.type === 'table') {
      // Only the all-columns width takes effect; share the card out between the columns.
      const columns = spec.dimensions.length + spec.measures.length;
      const width = Math.max(96, Math.floor(((host.clientWidth || 900) - 24) / columns));
      requests.push(
        { id: 'responsive', name: 'setTableAllColumnsResponsiveWidth', payload: false },
        { id: 'width', name: 'setTableAllColumnsWidth', payload: width },
      );
    }
    const applied = await applyOperations({
      instance: { id: spec.id, type: spec.type, vSpec: compilation.vSpec as never },
      operationRequests: requests,
      registry,
    });
    const refused = Object.values((applied as { results?: Record<string, { success?: boolean }> }).results ?? {}).filter(
      (result) => result?.success === false,
    );
    if (refused.length) console.warn(`${spec.id}: operations refused`, refused);
    let vSpec = applied.vSpec as unknown as Record<string, unknown>;
    // Without this key the chart never applies the segment rule. See the header.
    vSpec = { ...vSpec, staticFilters: (vSpec.staticFilters as object | undefined) ?? {} };
    if (spec.type === 'bar') vSpec = startAtZero(vSpec);
    if (spec.type !== 'table' && !spec.horizontal) vSpec = wrapLabels(vSpec);
    return vSpec;
  };

  const create = async (palette: Palette) => {
    const vSpec = await build(palette);
    if (created) {
      runtime.updateInstance(spec.id, { vSpec: vSpec as never });
      return;
    }
    runtime.createInstance({
      id: spec.id,
      type: spec.type,
      groupId: GROUP,
      vSpec: vSpec as never,
      dataBinding: {
        ...app.dataBinding,
        // Without the metadata snapshot a chart cannot check the join graph, and drops every
        // selection — the associative one included — without saying so.
        fieldMetadata: catalog.metadata,
        queryContext: { objectId: spec.id },
      } as never,
    });
    created = true;
  };

  // Show and hide are serialized through one chain, so a quick tab-away-and-back cannot land a
  // mount after the unmount meant to undo it (level1-pulse, docs: app-objects).
  let lifecycle: Promise<void> = Promise.resolve();
  let handle: MountHandle | undefined;
  let generation = 0;

  return {
    spec,
    host,
    async render(palette) {
      lifecycle = lifecycle.catch(() => undefined).then(() => create(palette));
      await lifecycle;
    },
    show(palette) {
      const mine = ++generation;
      host.dataset.status = 'loading';
      lifecycle = lifecycle
        .catch(() => undefined)
        .then(async () => {
          if (mine !== generation || handle) return;
          if (!created) await create(palette);
          if (mine !== generation) return;
          handle = await runtime.mount(host, spec.id);
          const ready = await Promise.race([
            handle.ready,
            new Promise<{ status: 'timeout' }>((resolve) => window.setTimeout(() => resolve({ status: 'timeout' }), READY_DEADLINE_MS)),
          ]);
          const status = String((ready as { status?: string }).status ?? 'rendered');
          if (status !== 'ready' && status !== 'rendered') console.warn(`${spec.id}: ${status}`, JSON.stringify(ready).slice(0, 600));
          if (mine === generation) host.dataset.status = status;
        });
    },
    hide() {
      generation++;
      lifecycle = lifecycle
        .catch(() => undefined)
        .then(() => {
          handle?.unmount();
          handle = undefined;
          host.dataset.status = 'unmounted';
        });
    },
  };
};
