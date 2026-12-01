/**
 * Every chart in Time Machine is an Astrato native visualisation bound to the semantic layer.
 * `mount` queues a chart in a host element and returns a handle; `flush` compiles, themes and mounts the queue.
 * `handle.update(filters)` swaps the chart's filters in place, which is how the replay scrubber moves every chart.
 */

import { createDefaultVSpec, createVisualizationRuntime, registry } from '@astrato-io/visualizations';
import { compileVisualizationDefinition } from '@astrato-io/visualizations/definitions';
import { getVisualizationMetadata } from '@astrato-io/visualizations/metadata';
import { applyOperations } from '@astrato-io/visualizations/operations';

import type { AstratoApp, Catalog, Filter, View } from './layer';

export const INK = '#12263a';
export const ORANGE = '#f2701d';
export const GREEN = '#0f8f6f';
export const RED = '#c8402f';
export const GREY = '#9aa4b0';
export const MUTED = '#5d6b7a';
export const LINE = '#e3e8ee';
export const PALETTE = [INK, ORANGE, GREEN, RED, '#4a7fb5', GREY];
const FONT = 'Inter, Arial, sans-serif';

export interface Band {
  readonly start: number;
  readonly end: number;
  readonly color?: string;
}

export interface ChartSpec {
  readonly type: 'bar' | 'line' | 'table' | 'heatMap';
  readonly view: View;
  readonly dims: readonly string[];
  readonly measures: readonly { readonly name: string; readonly label?: string; readonly format?: string }[];
  readonly filters?: readonly Filter[];
  readonly horizontal?: boolean;
  readonly stacked?: boolean;
  readonly sort?: 'measure' | 'dimension' | 'measureAsc' | 'dimensionDesc';
  readonly area?: boolean;
  /** A bare sparkline: no axes or legend. */
  readonly bare?: boolean;
  readonly colours?: readonly string[];
  readonly valueColours?: Readonly<Record<string, string>>;
  readonly legend?: boolean;
  readonly rows?: number;
  readonly bands?: readonly Band[];
  readonly labels?: boolean;
  /** Table only: columns drawn as in-cell native sparklines over `sparkAxis`. */
  readonly sparks?: readonly { readonly name: string; readonly label?: string; readonly colour?: string }[];
  readonly sparkAxis?: string;
  readonly gradient?: readonly string[];
  readonly gradientMax?: number;
  readonly colour?: string;
}

export interface Chart {
  update(filters: readonly Filter[], patch?: Partial<ChartSpec>): void;
}

export interface Charts {
  mount(host: HTMLElement, spec: ChartSpec, scope: string): Chart;
  flush(): void;
  clear(scope: string): void;
}

export const createCharts = (app: AstratoApp, catalog: Catalog): Charts => {
  const runtime = createVisualizationRuntime({ client: app.client, registry });
  const live = new Map<string, string[]>();
  let counter = 0;
  let queue: { host: HTMLElement; spec: ChartSpec; scope: string; chart: Internal }[] = [];
  const owned = new Map<string, Internal[]>();

  interface Internal extends Chart {
    id?: string;
    filters: readonly Filter[];
    spec: ChartSpec;
    built: boolean;
    busy: boolean;
    dirty: boolean;
    dead?: boolean;
    refresh?: () => void;
  }

  const filterDefs = (filters: readonly Filter[], view: View) => {
    const out: Record<string, unknown>[] = [];
    for (const f of filters) {
      const key = catalog.dimension(f.field, view).key;
      if (f.values?.length) out.push({ fieldKey: key, operator: 'inList', values: [...f.values] });
      else if (f.from !== undefined && f.to !== undefined) out.push({ fieldKey: key, operator: 'isBetween', valueFrom: String(f.from), valueTo: String(f.to) });
    }
    return out;
  };

  const definition = (spec: ChartSpec, filters: readonly Filter[]): Record<string, unknown> => {
    const dims = spec.dims.map((name, i) => ({ ref: `d${i}`, fieldKey: catalog.dimension(name, spec.view).key, showNullValues: false }));
    const measures = spec.measures.map((m, i) => ({ ref: `m${i}`, fieldKey: catalog.measure(m.name).key, format: { formatType: m.format ?? 'inherit' } }));
    const fs = filterDefs(filters, spec.view);
    const base: Record<string, unknown> = { version: 1, type: spec.type, ...(fs.length ? { filterGroup: { filters: fs, operator: 'and' } } : {}) };
    if (spec.type === 'table') {
      const sparks = (spec.sparks ?? []).map((m, i) => ({ ref: `s${i}`, fieldKey: catalog.measure(m.name).key, role: 'measure' }));
      return {
        ...base,
        data: { structure: 'normal', columns: [...dims.map((d) => ({ ...d, role: 'dimension' })), ...measures.map((m) => ({ ...m, role: 'measure' })), ...sparks] },
        sorting: spec.sort === 'dimension' ? [{ by: 'd0', direction: 'asc' }] : spec.sort === 'dimensionDesc' ? [{ by: 'd0', direction: 'desc' }] : spec.measures.length ? [{ by: 'm0', direction: spec.sort === 'measureAsc' ? 'asc' : 'desc' }] : [{ by: 'd0', direction: 'asc' }],
        limiting: { queryLimit: spec.rows ?? 50 },
      };
    }
    const bands = spec.bands?.length ? { bands: spec.bands.map((b) => ({ start: b.start, end: b.end, color: b.color ?? '#c4472f33' })) } : {};
    const axes = spec.bare
      ? { dimension: { labelsVisible: false, titleVisible: false }, primaryMeasure: { labelsVisible: false, titleVisible: false } }
      : { dimension: { titleVisible: false }, primaryMeasure: { titleVisible: false, ...bands } };
    const common = { ...base, data: { dimensions: dims, measures }, presentation: { legend: { visible: spec.legend ?? false }, axes } };
    if (spec.type === 'line') return { ...common, sorting: [{ by: 'd0', direction: 'asc' }], limiting: { queryLimit: spec.rows ?? 400 } };
    if (spec.type === 'heatMap') return { ...common, sorting: [{ by: 'd0', direction: 'asc' }, { by: 'd1', direction: 'desc' }], limiting: { queryLimit: spec.rows ?? 1000 } };
    const sorting = spec.sort === 'dimension' ? [{ by: 'd0', direction: 'asc' }] : spec.sort === 'dimensionDesc' ? [{ by: 'd0', direction: 'desc' }] : [{ by: 'm0', direction: spec.sort === 'measureAsc' ? 'asc' : 'desc' }];
    return {
      ...common,
      sorting,
      limiting: { queryLimit: spec.rows ?? 400 },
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
    for (const axisName of ['dimension', 'primaryMeasure', 'secondaryMeasure', 'secondaryDimension']) {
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
    if (spec.type === 'heatMap') {
      add('setColoringType', 'gradient');
      add('setCustomGradientColors', { colors: [...(spec.gradient ?? ['#f4efe2', '#e9c27a', '#d9803a', '#c4472f', '#7a1f17'])] });
      add('setColoringGradientMin', 0);
      add('setColoringGradientMax', spec.gradientMax ?? 30);
    } else if (spec.type !== 'table') {
      const multi = spec.dims.length > 1 || spec.measures.length > 1;
      if (spec.colours || multi || spec.valueColours) {
        add('setColoringType', 'categorical');
        add('setCustomPaletteColors', { colors: [...(spec.colours ?? (spec.valueColours ? [spec.colour ?? INK] : PALETTE))] });
        add('setLegendEnabled', spec.legend ?? false);
      } else {
        add('setColoringType', 'single');
        add('setColoringColor', spec.colour ?? INK);
        add('setLegendEnabled', false);
      }
      if (spec.valueColours) add('setColoringOverwrites', { overwrites: Object.entries(spec.valueColours).map(([value, color]) => ({ value, color })) });
      if (spec.type === 'bar') add('setBarChartLayout', spec.stacked ? 'stacked' : multi && spec.dims.length === 1 ? 'groups' : spec.stacked === false ? 'groups' : 'bars');
    }
    if (spec.type === 'line' && spec.area) add('setLineChartType', 'area');
    add('setBarChartBarRadius', spec.stacked && spec.horizontal ? 0 : 2);
    add('setBarChartBarPadding', 0.18);
    add('setTableAllColumnsFontColor', INK);
    add('setTableHeaderFontColor', MUTED);
    add('setTableHeaderBackgroundColor', '#f4f7fa');
    add('setTableBackgroundColor', '#ffffff');
    add('setTableBorderColor', LINE);
    add('setTableColumnBorderColor', '#ffffff');
    add('setTableBodyFontFamily', FONT);
    add('setTableHeaderFontFamily', FONT);
    add('setTableBodyFontSize', 12);
    add('setTableHeaderFontSize', 11);
    return ops;
  };

  async function compile(host: HTMLElement, spec: ChartSpec, filters: readonly Filter[], id: string): Promise<unknown> {
    const compiled = await compileVisualizationDefinition({
      definition: definition(spec, filters) as never,
      availableFields: [...catalog.availableFields],
      baseVSpec: createDefaultVSpec(spec.type),
    });
    if (!compiled.success) throw new Error(`${spec.type} chart did not compile: ${JSON.stringify(compiled.issues)}`);
    const requests: { id: string; name: string; payload: unknown }[] = theme(spec).map((op, i) => ({ id: `t${i}`, ...op }));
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
      const axis = spec.sparkAxis ? catalog.dimension(spec.sparkAxis, spec.view).key : undefined;
      (spec.sparks ?? []).forEach((m, i) => {
        const ref = compiled.resolvedRefs[`s${i}`];
        if (!ref || !axis) return;
        requests.push(
          { id: `sl${i}`, name: 'setColumnLabel', payload: { ...ref, label: m.label ?? m.name } },
          { id: `sr${i}`, name: 'setColumnRepresentation', payload: { ...ref, representation: 'line-chart' } },
          { id: `sd${i}`, name: 'setColumnMiniChartDimension', payload: { ...ref, key: axis } },
          { id: `sc${i}`, name: 'setColumnMiniChartLineColor', payload: { ...ref, lineColor: m.colour ?? ORANGE } },
        );
      });
      const n = spec.dims.length + spec.measures.length + (spec.sparks?.length ?? 0);
      const total = (host.clientWidth || 700) - 16;
      const first = Math.floor(total * (n > 4 ? 0.3 : 0.38));
      const width = Math.max(70, Math.floor((total - first) / Math.max(n - 1, 1)));
      requests.push({ id: 'responsive', name: 'setTableAllColumnsResponsiveWidth', payload: false }, { id: 'width', name: 'setTableAllColumnsWidth', payload: width });
      const d0 = compiled.resolvedRefs['d0'];
      if (d0) requests.push({ id: 'firstw', name: 'setColumnWidth', payload: { ...d0, width: `${first}px` } });
    }
    const applied = await applyOperations({ instance: { id, type: spec.type, vSpec: compiled.vSpec as never }, operationRequests: requests, availableFields: [...catalog.availableFields] as never, registry });
    const refused = Object.values((applied as { results?: Record<string, { success?: boolean }> }).results ?? {}).filter((r) => r?.success === false);
    if (refused.length && spec.type === 'table') console.info(`[chart table] operations refused`, JSON.stringify(refused).slice(0, 600));
    return applied.vSpec;
  }

  async function build(host: HTMLElement, spec: ChartSpec, scope: string, chart: Internal): Promise<void> {
    const id = `ps-${counter++}`;
    chart.id = id;
    const vSpec = await compile(host, chart.spec, chart.filters, id);
    runtime.createInstance({
      id,
      type: spec.type,
      groupId: id,
      vSpec: vSpec as never,
      dataBinding: { ...app.dataBinding, fieldMetadata: catalog.metadata, queryContext: { objectId: id } } as never,
    });
    live.set(scope, [...(live.get(scope) ?? []), id]);
    await runtime.mount(host, id);
    chart.built = true;
    chart.refresh = () => {
      if (chart.dead) return;
      if (chart.busy) {
        chart.dirty = true;
        return;
      }
      chart.busy = true;
      void (async () => {
        try {
          do {
            chart.dirty = false;
            const next = await compile(host, chart.spec, chart.filters, id);
            if (chart.dead) return;
            runtime.updateInstance(id, { vSpec: next as never });
          } while (chart.dirty);
        } catch (error) {
          console.error(error);
        } finally {
          chart.busy = false;
        }
      })();
    };
    if (chart.dirty) chart.refresh();
  }

  return {
    clear(scope) {
      for (const ch of owned.get(scope) ?? []) ch.dead = true;
      owned.delete(scope);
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
      const chart: Internal = {
        filters: spec.filters ?? [],
        spec,
        built: false,
        busy: false,
        dirty: false,
        update(filters, patch) {
          chart.filters = filters;
          if (patch) chart.spec = { ...chart.spec, ...patch };
          if (chart.built && chart.refresh) chart.refresh();
          else chart.dirty = true;
        },
      };
      owned.set(scope, [...(owned.get(scope) ?? []), chart]);
      queue.push({ host, spec, scope, chart });
      return chart;
    },
    flush() {
      const jobs = queue;
      queue = [];
      for (const job of jobs) {
        void build(job.host, job.spec, job.scope, job.chart).catch((error: unknown) => {
          console.error(error);
          job.host.replaceChildren(Object.assign(document.createElement('p'), { className: 'chart-error', textContent: 'This chart could not load.' }));
        });
      }
    },
  };
};
