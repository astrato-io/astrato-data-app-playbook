/**
 * Every chart is an Astrato native visualisation bound to the semantic layer, including the Gantt
 * (a stacked horizontal bar: a transparent "offset" series, then done and remaining days).
 * `mount` queues a chart in a host element; `flush` compiles, themes (Pick Rush palette) and mounts the queue.
 */

import { createDefaultVSpec, createVisualizationRuntime, registry } from '@astrato-io/visualizations';
import { compileVisualizationDefinition } from '@astrato-io/visualizations/definitions';
import { getVisualizationMetadata } from '@astrato-io/visualizations/metadata';
import { applyOperations } from '@astrato-io/visualizations/operations';

import type { AstratoApp, Catalog, Filter, View } from './layer';

export const INK = '#12202f';
export const ORANGE = '#f25c1f';
export const TEAL = '#0fa38f';
export const BLUE = '#2f6fed';
export const AMBER = '#f2a61d';
export const ROSE = '#d6343c';
export const SAND = '#cfc6b8';
export const MUTED = '#66727f';
export const LINE = '#e9e3d9';
export const PALETTE = [ORANGE, INK, TEAL, AMBER, BLUE, ROSE, SAND];
const FONT = 'Barlow, Arial, sans-serif';

export interface Band {
  readonly start: number;
  readonly end: number;
  readonly label?: string;
  readonly color?: string;
}

export interface ChartSpec {
  readonly type: 'bar' | 'line' | 'table';
  readonly view: View;
  readonly dims: readonly string[];
  readonly measures: readonly { readonly name: string; readonly label?: string }[];
  readonly filters?: readonly Filter[];
  readonly horizontal?: boolean;
  readonly stacked?: boolean;
  readonly topN?: number;
  readonly sort?: 'measure' | 'dimension' | 'measureAsc' | 'dimensionDesc';
  readonly area?: boolean;
  /** A bare sparkline or mini bar: no axes or legend. */
  readonly bare?: boolean;
  readonly colours?: readonly string[];
  /** Colour for particular dimension values, taking priority over the palette. */
  readonly valueColours?: Readonly<Record<string, string>>;
  readonly legend?: boolean;
  readonly rows?: number;
  readonly bands?: readonly Band[];
  readonly measureTitle?: string;
  readonly labels?: boolean;
}

export interface Charts {
  mount(host: HTMLElement, spec: ChartSpec, scope: string): void;
  flush(): void;
  clear(scope: string): void;
}

export const createCharts = (app: AstratoApp, catalog: Catalog): Charts => {
  const runtime = createVisualizationRuntime({ client: app.client, registry });
  const live = new Map<string, string[]>();
  let counter = 0;
  let queue: { host: HTMLElement; spec: ChartSpec; scope: string }[] = [];

  const definition = (spec: ChartSpec): Record<string, unknown> => {
    const dims = spec.dims.map((name, i) => ({ ref: `d${i}`, fieldKey: catalog.dimension(name, spec.view).key, showNullValues: false }));
    const measures = spec.measures.map((m, i) => ({ ref: `m${i}`, fieldKey: catalog.measure(m.name).key, format: { formatType: spec.type === 'table' ? 'numberNoDecimal' : 'abbreviationAuto' } }));
    const filters = (spec.filters ?? [])
      .filter((f) => f.values.length)
      .map((f) => ({ fieldKey: catalog.dimension(f.field, spec.view).key, operator: 'inList', values: [...f.values] }));
    const base: Record<string, unknown> = { version: 1, type: spec.type, ...(filters.length ? { filterGroup: { filters, operator: 'and' } } : {}) };
    if (spec.type === 'table') {
      return {
        ...base,
        data: { structure: 'normal', columns: [...dims.map((d) => ({ ...d, role: 'dimension' })), ...measures.map((m) => ({ ...m, role: 'measure' }))] },
        sorting: spec.sort === 'dimension' ? [{ by: 'd0', direction: 'asc' }] : spec.measures.length ? [{ by: 'm0', direction: spec.sort === 'measureAsc' ? 'asc' : 'desc' }] : [{ by: 'd0', direction: 'asc' }],
        limiting: { queryLimit: spec.rows ?? 50 },
      };
    }
    const bands = spec.bands?.length ? { bands: spec.bands.map((b) => ({ start: b.start, end: b.end, color: b.color ?? '#f0a93b55', ...(b.label ? { label: b.label } : {}) })) } : {};
    const axes = spec.bare
      ? { dimension: { labelsVisible: false, titleVisible: false }, primaryMeasure: { labelsVisible: false, titleVisible: false } }
      : {
          dimension: { titleVisible: false },
          primaryMeasure: { titleVisible: !!spec.measureTitle, ...(spec.measureTitle ? { title: spec.measureTitle } : {}), ...bands },
        };
    const common = { ...base, data: { dimensions: dims, measures }, presentation: { legend: { visible: spec.legend ?? false }, axes } };
    if (spec.type === 'line') return { ...common, sorting: [{ by: 'd0', direction: 'asc' }] };
    const sorting =
      spec.sort === 'dimension' ? [{ by: 'd0', direction: 'asc' }] : spec.sort === 'dimensionDesc' ? [{ by: 'd0', direction: 'desc' }] : [{ by: 'm0', direction: spec.sort === 'measureAsc' ? 'asc' : 'desc' }];
    return {
      ...common,
      sorting,
      limiting: { queryLimit: spec.rows ?? 200, ...(spec.topN ? { topN: { by: 'm0', count: spec.topN, direction: spec.sort === 'measureAsc' ? 'asc' : 'desc', showOthers: false } } : {}) },
      presentation: { ...common.presentation, orientation: spec.horizontal ? 'horizontal' : 'vertical' },
    };
  };

  const theme = (spec: ChartSpec): { name: string; payload: unknown }[] => {
    let supported: ReadonlySet<string>;
    try {
      supported = new Set(getVisualizationMetadata(spec.type).operations.names);
    } catch {
      supported = new Set();
    }
    const ops: { name: string; payload: unknown }[] = [];
    const add = (name: string, payload: unknown) => {
      if (supported.has(name)) ops.push({ name, payload });
    };
    for (const axisName of ['dimension', 'primaryMeasure', 'secondaryMeasure']) {
      add('setAxisLabelColor', { axisName, labelColor: MUTED });
      add('setAxisTitleColor', { axisName, titleColor: MUTED });
      add('setAxisLineColor', { axisName, lineColor: LINE });
      add('setAxisTickColor', { axisName, tickColor: LINE });
      if (spec.bare) {
        add('setShowAxisLabels', { axisName, showLabels: false });
        add('setShowAxisLine', { axisName, showAxisLine: false });
      }
    }
    add('setLegendItemLabelFill', INK);
    if (spec.type !== 'table') {
      const multi = spec.dims.length > 1 || spec.measures.length > 1;
      if (spec.colours || multi) {
        add('setColoringType', 'categorical');
        add('setCustomPaletteColors', { colors: [...(spec.colours ?? PALETTE)] });
        add('setLegendEnabled', spec.legend ?? false);
      } else {
        add('setColoringType', 'single');
        add('setColoringColor', ORANGE);
        add('setLegendEnabled', false);
      }
      if (spec.valueColours) add('setColoringOverwrites', { overwrites: Object.entries(spec.valueColours).map(([value, color]) => ({ value, color })) });
      if (spec.type === 'bar') add('setBarChartLayout', spec.stacked ? 'stacked' : multi ? 'groups' : 'bars');
    }
    if (spec.type === 'line' && spec.area) add('setLineChartType', 'area');
    add('setBarChartBarRadius', spec.stacked && spec.horizontal ? 0 : 3);
    add('setBarChartBarPadding', spec.stacked && spec.horizontal ? 0.28 : 0.2);
    add('setTableAllColumnsFontColor', INK);
    add('setTableHeaderFontColor', ORANGE);
    add('setTableHeaderBackgroundColor', '#fff4ec');
    add('setTableBackgroundColor', '#ffffff');
    add('setTableBorderColor', LINE);
    add('setTableColumnBorderColor', '#ffffff');
    add('setTableBodyFontFamily', FONT);
    add('setTableHeaderFontFamily', FONT);
    add('setTableBodyFontSize', 12);
    add('setTableHeaderFontSize', 11);
    return ops;
  };

  async function build(host: HTMLElement, spec: ChartSpec, scope: string): Promise<void> {
    const id = `chart-${counter++}`;
    const compiled = await compileVisualizationDefinition({
      definition: definition(spec) as never,
      availableFields: [...catalog.availableFields],
      baseVSpec: createDefaultVSpec(spec.type),
    });
    if (!compiled.success) throw new Error(`${spec.type} chart did not compile: ${JSON.stringify(compiled.issues)}`);
    const requests = theme(spec).map((op, i) => ({ id: `t${i}`, ...op }));
    if (spec.type === 'bar' || spec.type === 'line') {
      spec.measures.forEach((_, i) => {
        const ref = compiled.resolvedRefs[`m${i}`];
        if (ref) requests.push({ id: `labels${i}`, name: 'setMeasureDataLabelsShow', payload: { ...ref, show: !!spec.labels } });
      });
    }
    if (spec.type === 'table') {
      spec.measures.forEach((m, i) => {
        const ref = compiled.resolvedRefs[`m${i}`];
        if (ref && m.label) requests.push({ id: `label${i}`, name: 'setColumnLabel', payload: { ...ref, label: m.label } });
      });
      const width = Math.max(90, Math.floor((host.clientWidth - 16) / (spec.dims.length + spec.measures.length)));
      requests.push({ id: 'responsive', name: 'setTableAllColumnsResponsiveWidth', payload: false }, { id: 'width', name: 'setTableAllColumnsWidth', payload: width });
    }
    const applied = await applyOperations({ instance: { id, type: spec.type, vSpec: compiled.vSpec as never }, operationRequests: requests, registry });
    runtime.createInstance({
      id,
      type: spec.type,
      groupId: id,
      vSpec: applied.vSpec as never,
      dataBinding: { ...app.dataBinding, fieldMetadata: catalog.metadata, queryContext: { objectId: id } } as never,
    });
    live.set(scope, [...(live.get(scope) ?? []), id]);
    await runtime.mount(host, id);
  }

  return {
    clear(scope) {
      queue = queue.filter((q) => q.scope !== scope);
      for (const id of live.get(scope) ?? []) {
        try {
          runtime.removeInstance(id);
        } catch {
          // already gone
        }
      }
      live.delete(scope);
    },
    mount(host, spec, scope) {
      queue.push({ host, spec, scope });
    },
    flush() {
      const jobs = queue;
      queue = [];
      for (const job of jobs) {
        void build(job.host, job.spec, job.scope).catch((error: unknown) => {
          console.error(error);
          job.host.replaceChildren(Object.assign(document.createElement('p'), { className: 'chart-error', textContent: 'This chart could not load.' }));
        });
      }
    },
  };
};
