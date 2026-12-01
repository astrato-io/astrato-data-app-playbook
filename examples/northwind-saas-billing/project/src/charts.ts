/**
 * Every chart is an Astrato native visualisation (@astrato-io/visualizations) bound to the semantic
 * layer. A page describes one with a small `ChartSpec`; `mount` queues it, `flush` compiles it,
 * restyles it in the app palette and mounts it in its host.
 */

import { createDefaultVSpec, createVisualizationRuntime, registry } from '@astrato-io/visualizations';
import { compileVisualizationDefinition } from '@astrato-io/visualizations/definitions';
import { getVisualizationMetadata } from '@astrato-io/visualizations/metadata';
import { applyOperations } from '@astrato-io/visualizations/operations';

import type { Catalog } from './fields';
import type { AstratoApp } from './runtime';

export type ChartType = 'bar' | 'line' | 'pie' | 'table' | 'combo' | 'waterfall' | 'heatMap';

export interface MeasureSpec {
  readonly name: string;
  readonly label?: string;
  readonly series?: 'bar' | 'line';
  readonly axis?: 'secondary';
  readonly colour?: string;
}

export interface ChartSpec {
  readonly type: ChartType;
  readonly dims: readonly string[];
  readonly measures: readonly MeasureSpec[];
  readonly filters?: readonly { readonly field: string; readonly values: readonly string[]; readonly int?: boolean }[];
  readonly horizontal?: boolean;
  readonly topN?: number;
  readonly sort?: 'measure' | 'dimension';
  readonly area?: boolean;
  readonly donut?: boolean;
  /** A sparkline: no axes, no labels. */
  readonly bare?: boolean;
  readonly colour?: string;
  readonly stacked?: boolean;
  /** One colour per value of the colouring dimension. */
  readonly overwrites?: readonly { readonly value: string; readonly color: string }[];
  readonly rows?: number;
  readonly labels?: boolean;
  readonly ramp?: 'violet' | 'orange';
  readonly sortKey?: string;
  readonly sortDir?: 'asc' | 'desc';
}

/** A spec, or a function that makes one: a function is re-read by `update`, so a chart follows the filters in place. */
export type SpecSource = ChartSpec | (() => ChartSpec);

export interface Charts {
  mount(host: HTMLElement, spec: SpecSource): void;
  flush(): void;
  clear(): void;
  /** Re-read every mounted chart's spec and push the new filters into the live chart: no unmount, no redraw. `force` re-queries even when the filters are unchanged (after a write); `hosts` limits it to some charts. */
  update(options?: { force?: boolean; hosts?: readonly HTMLElement[] }): Promise<void>;
}

export const INK = '#061B31';
export const SLATE = '#64748D';
export const LINE = '#E5EDF5';
export const PAPER = '#FFFFFF';
export const VIOLET = '#635BFF';
export const PALETTE = ['#635BFF', '#FF6118', '#00D4FF', '#EE30FB', '#00D66F', '#FFD601'];
const PIE_PALETTE = ['#635BFF', '#061B31', '#FF6118', '#00D4FF', '#EE30FB', '#B4D8FF'];
const FONT = "'Inter', system-ui, sans-serif";

type Ref = { dataItemInternalKey: string; dataItemUniqueSignature: string };

export const createCharts = (app: AstratoApp, catalog: Catalog): Charts => {
  const runtime = createVisualizationRuntime({ client: app.client, registry });
  let live: string[] = [];
  let counter = 0;
  let queue: { host: HTMLElement; source: SpecSource }[] = [];
  const retried = new WeakMap<HTMLElement, number>();

  const definition = (spec: ChartSpec): Record<string, unknown> => {
    const dims = spec.dims.map((name, i) => ({ ref: `d${i}`, fieldKey: catalog.dimension(name).key, showNullValues: false }));
    const measures = spec.measures.map((m, i) => ({
      ref: `m${i}`,
      fieldKey: catalog.measure(m.name).key,
      ...(/Rate|Retention|Churn Rate|Conversion/.test(m.name) || spec.type === 'table' ? {} : { format: { formatType: 'abbreviationAuto' } }),
      ...(spec.type === 'combo' ? { seriesType: m.series ?? 'line' } : {}),
      ...(m.axis ? { axis: m.axis } : {}),
    }));
    // A whole-number column needs `equals` with a string value: `inList` silently never loads.
    const filters = (spec.filters ?? [])
      .filter((f) => f.values.length)
      .map((f) => (f.int ? { fieldKey: f.field, operator: 'equals', value: f.values[0] } : { fieldKey: f.field, operator: 'inList', values: [...f.values] }));
    const base: Record<string, unknown> = { version: 1, type: spec.type, ...(filters.length ? { filterGroup: { filters, operator: 'and' } } : {}) };

    if (spec.type === 'table') {
      return {
        ...base,
        data: { structure: 'normal', columns: [...dims.map((d) => ({ ...d, role: 'dimension' })), ...measures.map((m) => ({ ...m, role: 'measure' }))] },
        sorting: [{ by: spec.sortKey ?? 'm0', direction: spec.sortDir ?? 'desc' }],
        limiting: { queryLimit: spec.rows ?? 50 },
      };
    }
    if (spec.type === 'waterfall') {
      return { ...base, data: { measures }, presentation: { axes: { dimension: { titleVisible: false }, primaryMeasure: { titleVisible: false } }, dataLabels: { visible: true }, orientation: 'vertical' } };
    }
    if (spec.type === 'heatMap') {
      return { ...base, data: { dimensions: dims, measures }, sorting: [{ by: 'd0', direction: 'asc' }], limiting: { queryLimit: 400 } };
    }
    const axes = spec.bare
      ? { dimension: { labelsVisible: false, titleVisible: false }, primaryMeasure: { labelsVisible: false, titleVisible: false } }
      : { dimension: { titleVisible: false }, primaryMeasure: { titleVisible: false } };
    const colourByDimension = spec.dims.length > 1;
    const legend = { visible: spec.type === 'pie' || colourByDimension || spec.measures.length > 1 };
    const common = { ...base, data: { dimensions: dims, measures }, presentation: { legend, axes } };
    if (spec.type === 'line' || spec.type === 'combo') return { ...common, sorting: [{ by: 'd0', direction: 'asc' }] };
    if (spec.type === 'pie') return { ...common, sorting: [{ by: 'm0', direction: 'desc' }], presentation: { legend: { visible: true, position: 'bottom' } } };
    return {
      ...common,
      sorting: spec.sort === 'dimension' ? [{ by: 'd0', direction: 'asc' }] : [{ by: 'm0', direction: 'desc' }],
      ...(spec.topN ? { limiting: { topN: { by: 'm0', count: spec.topN, direction: 'desc', showOthers: false } } } : {}),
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
      add('setAxisLabelColor', { axisName, labelColor: SLATE });
      add('setAxisTitleColor', { axisName, titleColor: SLATE });
      add('setAxisLineColor', { axisName, lineColor: LINE });
      add('setAxisTickColor', { axisName, tickColor: LINE });
      if (spec.bare) {
        add('setShowAxisLabels', { axisName, showLabels: false });
        add('setShowAxisLine', { axisName, showAxisLine: false });
      }
    }
    add('setLegendItemLabelFill', INK);
    const multi = spec.dims.length > 1 || spec.measures.length > 1;
    if (spec.type === 'heatMap') {
      add('setColoringType', 'gradient');
      add('setCustomGradientColors', { colors: spec.ramp === 'orange' ? ['#FFF1E8', '#FFB27F', '#E5470C'] : ['#F1F0FF', '#9D98FF', '#2E1FB8'] });
    } else if (spec.type === 'pie') {
      add('setPieChartType', spec.donut ? 'donut' : 'pie');
      add('setColoringType', 'categorical');
      add('setCustomPaletteColors', { colors: PIE_PALETTE });
    } else if (multi && spec.type !== 'table' && spec.type !== 'waterfall') {
      add('setCustomPaletteColors', { colors: PALETTE });
      add('setColoringType', 'categorical');
      add('setLegendEnabled', true);
      if (spec.overwrites?.length) add('setColoringOverwrites', { overwrites: spec.overwrites });
    } else if (spec.type !== 'table' && spec.type !== 'waterfall') {
      add('setColoringType', 'single');
      add('setColoringColor', spec.colour ?? VIOLET);
      add('setLegendEnabled', false);
    }
    if (spec.type === 'line' && spec.area) add('setLineChartType', 'area');
    if (spec.stacked) add('setBarChartLayout', 'stacked');
    else if (spec.type === 'bar' && spec.measures.length > 1) add('setBarChartLayout', 'groups');
    if (spec.type === 'waterfall') {
      add('setWaterfallTotalDataLabelShow', true);
      add('setWaterfallTotalDataLabelFontSize', 12);
    }
    add('setBarChartBarRadius', 3);
    add('setTableAllColumnsFontColor', INK);
    add('setTableHeaderFontColor', SLATE);
    add('setTableHeaderBackgroundColor', PAPER);
    add('setTableBackgroundColor', PAPER);
    add('setTableBorderColor', LINE);
    add('setTableColumnBorderColor', PAPER);
    add('setTableBodyFontFamily', FONT);
    add('setTableHeaderFontFamily', FONT);
    add('setTableBodyFontSize', 13);
    add('setTableHeaderFontSize', 11);
    return ops;
  };

  /** Compile a spec, apply the theme and per-measure operations, and return the finished vSpec. */
  async function compose(id: string, host: HTMLElement, spec: ChartSpec): Promise<unknown> {
    const compiled = await compileVisualizationDefinition({
      definition: definition(spec) as never,
      availableFields: [...catalog.availableFields],
      baseVSpec: createDefaultVSpec(spec.type),
    });
    if (!compiled.success) throw new Error(`${spec.type} chart did not compile: ${JSON.stringify(compiled.issues)}`);
    const refs = compiled.resolvedRefs as Record<string, Ref>;
    const requests: { id: string; name: string; payload: unknown }[] = theme(spec).map((op, i) => ({ id: `t${i}`, ...op }));

    spec.measures.forEach((m, i) => {
      const ref = refs[`m${i}`];
      if (!ref) return;
      const key = { dataItemInternalKey: ref.dataItemInternalKey, dataItemUniqueSignature: ref.dataItemUniqueSignature };
      if (m.colour && spec.type !== 'pie') requests.push({ id: `colour${i}`, name: 'setMeasureGraphColor', payload: { ...key, graphColor: m.colour } });
      if (m.label && spec.type === 'table') requests.push({ id: `label${i}`, name: 'setColumnLabel', payload: { ...key, label: m.label } });
    });
    const wantLabels = (spec.type === 'bar' || spec.type === 'combo' || spec.type === 'waterfall') && !spec.bare && spec.labels !== false;
    const labelled = spec.type === 'bar' || spec.type === 'combo' || spec.type === 'waterfall' || spec.type === 'line';
    spec.measures.forEach((m, i) => {
      const ref = refs[`m${i}`];
      if (!ref || !labelled) return;
      const on = wantLabels && (spec.type !== 'combo' || m.series === 'bar') && !spec.stacked;
      requests.push({ id: `labels${i}`, name: 'setMeasureDataLabelsShow', payload: { dataItemInternalKey: ref.dataItemInternalKey, dataItemUniqueSignature: ref.dataItemUniqueSignature, show: on } });
      if (on) requests.push({ id: `labelsize${i}`, name: 'setMeasureDataLabelFontSize', payload: { dataItemInternalKey: ref.dataItemInternalKey, dataItemUniqueSignature: ref.dataItemUniqueSignature, fontSize: 11 } });
    });
    if (spec.type === 'table') {
      const width = Math.max(90, Math.floor((host.clientWidth - 16) / (spec.dims.length + spec.measures.length)));
      requests.push({ id: 'responsive', name: 'setTableAllColumnsResponsiveWidth', payload: false }, { id: 'width', name: 'setTableAllColumnsWidth', payload: width });
    }
    const applied = await applyOperations({ instance: { id, type: spec.type, vSpec: compiled.vSpec as never }, operationRequests: requests, registry });
    const refused = Object.entries((applied as { results?: Record<string, { success?: boolean }> }).results ?? {}).filter(([, r]) => r?.success === false);
    if (refused.length) console.info(`[chart ${spec.type}] operations refused`, JSON.stringify(refused).slice(0, 500));
    return applied.vSpec;
  }

  const sigOf = (spec: ChartSpec): string => JSON.stringify(spec.filters ?? []);
  const resolve = (source: SpecSource): ChartSpec => (typeof source === 'function' ? source() : source);

  interface Built {
    readonly id: string;
    readonly host: HTMLElement;
    readonly source: SpecSource;
    sig: string;
  }
  const built = new Map<string, Built>();

  async function build(host: HTMLElement, source: SpecSource): Promise<void> {
    const id = `chart-${counter++}`;
    const spec = resolve(source);
    const vSpec = await compose(id, host, spec);
    runtime.createInstance({
      id,
      type: spec.type,
      groupId: id,
      vSpec: vSpec as never,
      dataBinding: { ...app.dataBinding, fieldMetadata: catalog.metadata, queryContext: { objectId: id } } as never,
    });
    live.push(id);
    built.set(id, { id, host, source, sig: sigOf(spec) });
    host.classList.add('native');
    await runtime.mount(host, id);
    // The tenant sometimes drops a request, which leaves an empty state: rebuild the chart up to twice.
    const tries = (retried.get(host) ?? 0) + 1;
    retried.set(host, tries);
    if (tries <= 3) {
      window.setTimeout(() => {
        if (host.isConnected && live.includes(id) && /no data to display/i.test(host.textContent ?? '')) {
          try {
            runtime.removeInstance(id);
          } catch {
            // Already gone.
          }
          live = live.filter((x) => x !== id);
          built.delete(id);
          host.replaceChildren();
          void build(host, source).catch(() => undefined);
        }
      }, 9000);
    }
  }

  return {
    clear() {
      queue = [];
      built.clear();
      for (const id of live) {
        try {
          runtime.removeInstance(id);
        } catch {
          // Already gone.
        }
      }
      live = [];
    },
    mount(host, source) {
      queue.push({ host, source });
    },
    flush() {
      const jobs = queue;
      queue = [];
      for (const job of jobs) {
        void build(job.host, job.source).catch((error: unknown) => {
          console.error(error);
          job.host.append(Object.assign(document.createElement('p'), { className: 'chart-error', textContent: 'This chart could not load.' }));
        });
      }
    },
    async update(options = {}) {
      await Promise.all(
        [...built.values()].map(async (entry) => {
          if (options.hosts && !options.hosts.includes(entry.host)) return;
          const spec = resolve(entry.source);
          const sig = sigOf(spec);
          if (sig === entry.sig && !options.force) return;
          entry.sig = sig;
          try {
            const vSpec = await compose(entry.id, entry.host, spec);
            runtime.updateInstance(entry.id, { vSpec: vSpec as never });
          } catch (error) {
            console.error('chart update failed', error);
          }
        }),
      );
    },
  };
};
