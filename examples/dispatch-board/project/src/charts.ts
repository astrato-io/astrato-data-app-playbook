/**
 * Every chart is an Astrato native visualisation bound to the semantic layer: the job map is a native scatter on
 * longitude and latitude (the SDK ships no map object), the driver timeline a native heat map, the KPI and
 * driver sparklines native lines. `mount` queues a chart in a host; `flush` compiles, themes and mounts the queue.
 * A host gets `data-ready="1"` once the chart has drawn.
 */

import { createDefaultVSpec, createVisualizationRuntime, registry } from '@astrato-io/visualizations';
import { compileVisualizationDefinition } from '@astrato-io/visualizations/definitions';
import { getVisualizationMetadata } from '@astrato-io/visualizations/metadata';
import { applyOperations } from '@astrato-io/visualizations/operations';

import type { AstratoApp, Catalog, Filter, View } from './layer';

export const INK = '#16212b';
export const MUTED = '#6a7683';
export const GRID = '#e3e8ec';
export const TEAL = '#1f9d8a';
export const AMBER = '#f0a02e';
export const RED = '#e5484d';
export const NAVY = '#274c77';
export const SLATE = '#a8b3bd';
export const PAPER = '#ffffff';

export interface Rule {
  readonly measure: number;
  readonly op: 'equals' | 'less' | 'greater' | 'less-equals' | 'greater-equals';
  readonly value: number;
  readonly color: string;
}

export interface ChartSpec {
  readonly type: 'line' | 'scatter' | 'heatMap';
  readonly view: View;
  readonly dims: readonly string[];
  readonly measures: readonly string[];
  readonly filters?: readonly Filter[];
  /** A bare sparkline: no axes or legend. */
  readonly bare?: boolean;
  readonly area?: boolean;
  readonly colour?: string;
  readonly rules?: readonly Rule[];
  /** Shared selection group; charts in one group are filtered together by the app. */
  readonly group?: string;
  readonly pointSize?: readonly [number, number];
  readonly labels?: boolean;
  readonly legend?: boolean;
}

export interface Charts {
  mount(host: HTMLElement, spec: ChartSpec, scope: string): void;
  flush(): void;
  clear(scope: string): void;
}

const pick = (ref?: { dataItemInternalKey: string; dataItemUniqueSignature: string }) => (ref ? { dataItemInternalKey: ref.dataItemInternalKey, dataItemUniqueSignature: ref.dataItemUniqueSignature } : undefined);

export const createCharts = (app: AstratoApp, catalog: Catalog): Charts => {
  const runtime = createVisualizationRuntime({ client: app.client, registry });
  const live = new Map<string, string[]>();
  const generation = new Map<string, number>();
  let counter = 0;
  let queue: { host: HTMLElement; spec: ChartSpec; scope: string; gen: number }[] = [];

  const definition = (spec: ChartSpec): Record<string, unknown> => {
    const dims = spec.dims.map((name, i) => ({ ref: `d${i}`, fieldKey: catalog.dimension(name, spec.view).key, showNullValues: false }));
    const measures = spec.measures.map((name, i) => ({ ref: `m${i}`, fieldKey: catalog.measure(name).key, format: { formatType: 'none' } }));
    const filters = (spec.filters ?? [])
      .filter((f) => f.values.length)
      .map((f) => ({ fieldKey: catalog.dimension(f.field, spec.view).key, operator: 'inList', values: [...f.values] }));
    const base: Record<string, unknown> = { version: 1, type: spec.type, ...(filters.length ? { filterGroup: { filters, operator: 'and' } } : {}) };
    const axes = spec.bare
      ? { dimension: { labelsVisible: false, titleVisible: false }, primaryMeasure: { labelsVisible: false, titleVisible: false } }
      : { dimension: { titleVisible: false }, primaryMeasure: { titleVisible: false } };
    const common = { ...base, data: { dimensions: dims, measures }, presentation: { legend: { visible: spec.legend ?? false }, axes }, limiting: { queryLimit: 1000 } };
    if (spec.type === 'line') return { ...common, sorting: [{ by: 'd0', direction: 'asc' }] };
    if (spec.type === 'heatMap') {
      return { ...common, presentation: { legend: { visible: false }, axes: { dimension: { titleVisible: false, labelsVisible: true }, primaryMeasure: { titleVisible: false }, secondaryDimension: { titleVisible: false, labelsVisible: true } } }, sorting: [{ by: 'd0', direction: 'asc' }, { by: 'd1', direction: 'asc' }] };
    }
    return {
      ...common,
      presentation: { legend: { visible: false }, axes: { primaryMeasure: { titleVisible: false, labelsVisible: false }, secondaryMeasure: { titleVisible: false, labelsVisible: false } } },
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
    for (const axisName of ['dimension', 'primaryMeasure', 'secondaryMeasure', 'secondaryDimension']) {
      add('setAxisLabelColor', { axisName, labelColor: MUTED });
      add('setAxisTitleColor', { axisName, titleColor: MUTED });
      add('setAxisLineColor', { axisName, lineColor: GRID });
      add('setAxisTickColor', { axisName, tickColor: GRID });
      if (spec.bare) {
        add('setShowAxisLabels', { axisName, showLabels: false });
        add('setShowAxisLine', { axisName, showAxisLine: false });
        add('setShowAxisTicks', { axisName, showAxisTicks: false });
      }
    }
    if (spec.type === 'scatter') {
      for (const axisName of ['primaryMeasure', 'secondaryMeasure']) {
        add('setShowAxisLabels', { axisName, showLabels: false });
        add('setShowAxisTitle', { axisName, showAxisName: false });
        add('setShowAxisTicks', { axisName, showAxisTicks: false });
      }
      add('setPointSize', spec.pointSize?.[0] ?? 6);
      add('setMaxPointSize', spec.pointSize?.[1] ?? 16);
      add('setShowDataLabels', !!spec.labels);
    }
    add('setLegendEnabled', spec.legend ?? false);
    add('setColoringType', 'single');
    add('setColoringColor', spec.colour ?? TEAL);
    if (spec.type === 'line' && spec.area) add('setLineChartType', 'area');
    return ops;
  };

  const whenDrawn = (host: HTMLElement): void => {
    const started = Date.now();
    const poll = () => {
      if (host.querySelector('svg, canvas')) {
        host.dataset.ready = '1';
        host.dispatchEvent(new CustomEvent('chart-ready', { bubbles: true }));
      } else if (Date.now() - started < 60000 && host.isConnected) setTimeout(poll, 250);
    };
    poll();
  };

  async function build(host: HTMLElement, spec: ChartSpec, scope: string, gen: number): Promise<void> {
    const id = `chart-${counter++}`;
    const compiled = await compileVisualizationDefinition({
      definition: definition(spec) as never,
      availableFields: [...catalog.availableFields],
      baseVSpec: createDefaultVSpec(spec.type),
    });
    if (!compiled.success) throw new Error(`${spec.type} chart did not compile: ${JSON.stringify(compiled.issues)}`);
    const requests: { id: string; name: string; payload: unknown }[] = theme(spec).map((op, i) => ({ id: `t${i}`, ...op }));
    if (spec.type === 'line') {
      spec.measures.forEach((_, i) => {
        const ref = compiled.resolvedRefs[`m${i}`];
        if (ref) requests.push({ id: `labels${i}`, name: 'setMeasureDataLabelsShow', payload: { ...ref, show: false } });
      });
    }
    if (spec.rules?.length) {
      const rules = spec.rules.map((r) => ({ measure: pick(compiled.resolvedRefs[`m${r.measure}`]), color: r.color, operator: r.op, value: r.value })).filter((r) => r.measure);
      requests.push({ id: 'rules', name: 'setColoringRules', payload: { rules } });
    }
    const applied = await applyOperations({ instance: { id, type: spec.type, vSpec: compiled.vSpec as never }, operationRequests: requests, registry });
    const refused = Object.values((applied as { results?: Record<string, { success?: boolean }> }).results ?? {}).filter((r) => r?.success === false);
    if (refused.length) console.warn(`${spec.type}: operations refused ${JSON.stringify(refused).slice(0, 600)}`);
    if ((generation.get(scope) ?? 0) !== gen) return;
    runtime.createInstance({
      id,
      type: spec.type,
      groupId: spec.group ?? id,
      vSpec: applied.vSpec as never,
      dataBinding: { ...app.dataBinding, fieldMetadata: catalog.metadata, queryContext: { objectId: id } } as never,
    });
    live.set(scope, [...(live.get(scope) ?? []), id]);
    await runtime.mount(host, id);
    whenDrawn(host);
  }

  return {
    clear(scope) {
      generation.set(scope, (generation.get(scope) ?? 0) + 1);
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
      queue.push({ host, spec, scope, gen: generation.get(scope) ?? 0 });
    },
    flush() {
      const jobs = queue;
      queue = [];
      for (const job of jobs) {
        void build(job.host, job.spec, job.scope, job.gen).catch((error: unknown) => {
          console.error(error);
          job.host.replaceChildren(Object.assign(document.createElement('p'), { className: 'chart-error', textContent: 'This chart could not load.' }));
        });
      }
    },
  };
};
