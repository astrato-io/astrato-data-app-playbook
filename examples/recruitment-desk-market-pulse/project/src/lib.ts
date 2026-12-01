/**
 * Runtime plumbing: the field catalog, a cached query helper, and the chart factory. Every chart is a native Astrato
 * visualisation bound to the semantic layer; a page queues a small ChartSpec and `flush` compiles, themes and mounts it.
 */
import type { createAstratoApp } from '@astrato-io/app-runtime';
import { createDefaultVSpec, createVisualizationRuntime, registry } from '@astrato-io/visualizations';
import { compileVisualizationDefinition, createVisualizationAvailableFields, type VisualizationAvailableField } from '@astrato-io/visualizations/definitions';
import { getVisualizationMetadata } from '@astrato-io/visualizations/metadata';
import { applyOperations } from '@astrato-io/visualizations/operations';

export type AstratoApp = Awaited<ReturnType<typeof createAstratoApp>>;
export const GROUP = 'desk';

export const INK = '#092952';
export const MUTED = '#6b7488';
export const LINE = '#e3e8f1';
export const NAVY = '#092952';
export const ACCENT = '#1fb8a9';
export const VIOLET = '#5d4fff';
export const ORANGE = '#ff6900';
export const SLATE = '#8d97ab';
export const SERIES = [NAVY, ACCENT, VIOLET, ORANGE, SLATE, '#4aeadc'];

export const COL = { month: '[Market].[Month Label]' } as const;

export interface Filter {
  readonly field: string;
  readonly values: readonly string[];
}
export type Row = Record<string, string | number>;

export interface SelectionLike {
  readonly fieldKey?: unknown;
  readonly field?: { readonly fieldKey?: unknown };
  readonly values?: readonly unknown[];
}
export const selectionKey = (s: SelectionLike): string | undefined =>
  typeof s.fieldKey === 'string' ? s.fieldKey : typeof s.field?.fieldKey === 'string' ? s.field.fieldKey : undefined;
export const columnName = (key: string): string => /\[([^\]]+)\]$/.exec(key)?.[1] ?? key;

// ── Catalog ──
const kindOf = (f: VisualizationAvailableField): string => ('kind' in f && typeof f.kind === 'string' ? f.kind : 'field');
export interface Catalog {
  readonly metadata: unknown;
  readonly availableFields: readonly VisualizationAvailableField[];
  dimension(name: string): string;
  queryDimension(name: string): object;
  measure(name: string): string;
}
export const loadCatalog = async (app: AstratoApp): Promise<Catalog> => {
  const api = app.client.hostServices.engine.fields;
  if (!api.getFieldMetadata) throw new Error('This client exposes no field metadata.');
  const metadata = await api.getFieldMetadata({ semanticLayerId: app.dataBinding.semanticLayerId, datasourceType: app.dataBinding.datasourceType });
  const availableFields = createVisualizationAvailableFields(metadata ?? {});
  if (!availableFields.length) throw new Error('The semantic layer returned no fields. Is it published?');
  const find = (name: string, order: readonly string[]): string => {
    const hits = availableFields.filter((f) => f.name === name);
    for (const kind of order) {
      const hit = hits.find((f) => kindOf(f) === kind);
      if (hit) return hit.fieldKey;
    }
    throw new Error(`The layer has no ${JSON.stringify(name)}. It has: ${[...new Set(availableFields.map((f) => `${f.name} (${kindOf(f)})`))].join(', ')}`);
  };
  return {
    metadata,
    availableFields,
    dimension: (n) => find(n, ['dimension', 'field']),
    measure: (n) => find(n, ['calculation', 'measure', 'field']),
    queryDimension(name) {
      const hit = availableFields.find((f) => f.name === name && kindOf(f) === 'dimension');
      return hit ? { itemKey: hit.fieldKey } : { fieldKey: find(name, ['field']), name };
    },
  };
};

// ── Data ──
export interface Data {
  run(dims: readonly string[], measures: readonly string[], filters?: readonly Filter[]): Promise<Row[]>;
  months(): Promise<string[]>;
}
export const createData = (app: AstratoApp, catalog: Catalog): Data => {
  const cache = new Map<string, Promise<Row[]>>();
  const execute = async (dims: readonly string[], measures: readonly string[], filters: readonly Filter[]): Promise<Row[]> => {
    const query = {
      dimensions: dims.map((n) => catalog.queryDimension(n)),
      calculations: measures.map((n, i) => ({ itemKey: catalog.measure(n), label: `m${i}` })),
      filters: filters.filter((f) => f.values.length).map((f) => ({ fieldKey: f.field, operator: 'inList', values: f.values.map((v) => ({ dataType: 'string', valueString: v })) })),
    };
    const res = (await app.client.hostServices.engine.getData({ semanticLayerId: app.dataBinding.semanticLayerId, query } as never)) as { response?: { data?: unknown } };
    const data = res.response?.data;
    const raw = (Array.isArray(data) ? data : Object.values((data ?? {}) as Record<string, unknown>)) as unknown[][];
    return raw.map((r) => {
      const row: Row = {};
      dims.forEach((n, i) => (row[n] = r[i] == null ? '' : String(r[i])));
      measures.forEach((n, i) => (row[n] = Number(r[dims.length + i]) || 0));
      return row;
    });
  };
  return {
    run(dims, measures, filters = []) {
      const key = JSON.stringify([dims, measures, filters]);
      let hit = cache.get(key);
      if (!hit) {
        hit = execute(dims, measures, filters);
        cache.set(key, hit);
        hit.catch(() => cache.delete(key));
      }
      return hit;
    },
    async months() {
      return (await this.run(['Month Label'], ['Joiners'])).map((r) => String(r['Month Label'])).sort();
    },
  };
};

// ── Charts ──
export interface ChartSpec {
  readonly type: 'bar' | 'line' | 'pie' | 'table';
  readonly dims: readonly string[];
  readonly measures: readonly { readonly name: string; readonly label?: string }[];
  readonly filters?: readonly Filter[];
  readonly horizontal?: boolean;
  readonly topN?: number;
  readonly sort?: 'measure' | 'dimension';
  readonly area?: boolean;
  readonly donut?: boolean;
  readonly bare?: boolean;
  readonly colour?: string;
  readonly stacked?: boolean;
  readonly rows?: number;
  readonly spark?: { readonly measure: string; readonly axis: string; readonly label?: string; readonly colour?: string };
}
export interface Charts {
  mount(host: HTMLElement, spec: ChartSpec): void;
  flush(): void;
  clear(): void;
}

export const createCharts = (app: AstratoApp, catalog: Catalog): Charts => {
  const runtime = createVisualizationRuntime({ client: app.client, registry });
  let live: string[] = [];
  let counter = 0;
  let queue: { host: HTMLElement; spec: ChartSpec }[] = [];

  const definition = (s: ChartSpec): Record<string, unknown> => {
    const dims = s.dims.map((n, i) => ({ ref: `d${i}`, fieldKey: catalog.dimension(n), showNullValues: false }));
    const measures = s.measures.map((m, i) => ({ ref: `m${i}`, fieldKey: catalog.measure(m.name) }));
    const filters = (s.filters ?? []).filter((f) => f.values.length).map((f) => ({ fieldKey: f.field, operator: 'inList', values: [...f.values] }));
    const base: Record<string, unknown> = { version: 1, type: s.type, ...(filters.length ? { filterGroup: { filters, operator: 'and' } } : {}) };
    if (s.type === 'table') {
      const spark = s.spark ? [{ ref: 'spark', fieldKey: catalog.measure(s.spark.measure), role: 'measure' }] : [];
      return {
        ...base,
        data: { structure: 'normal', columns: [...dims.map((d) => ({ ...d, role: 'dimension' })), ...measures.map((m) => ({ ...m, role: 'measure' })), ...spark] },
        sorting: [{ by: 'm0', direction: 'desc' }],
        limiting: { queryLimit: s.rows ?? 50 },
      };
    }
    const axes = s.bare
      ? { dimension: { labelsVisible: false, titleVisible: false }, primaryMeasure: { labelsVisible: false, titleVisible: false } }
      : { dimension: { titleVisible: false }, primaryMeasure: { titleVisible: false } };
    const multi = s.dims.length > 1 || s.measures.length > 1;
    const common = { ...base, data: { dimensions: dims, measures }, presentation: { legend: s.type === 'pie' || multi ? { visible: true, position: 'bottom' } : { visible: false }, axes } };
    if (s.type === 'line') return { ...common, sorting: [{ by: 'd0', direction: 'asc' }] };
    if (s.type === 'pie') return { ...common, sorting: [{ by: 'm0', direction: 'desc' }], presentation: { legend: { visible: true, position: 'bottom' } } };
    return {
      ...common,
      sorting: s.sort === 'dimension' ? [{ by: 'd0', direction: 'asc' }] : [{ by: 'm0', direction: 'desc' }],
      ...(s.topN ? { limiting: { topN: { by: 'm0', count: s.topN, direction: 'desc', showOthers: false } } } : {}),
      presentation: { ...common.presentation, orientation: s.horizontal ? 'horizontal' : 'vertical' },
    };
  };

  const theme = (s: ChartSpec): { name: string; payload: unknown }[] => {
    let ok: ReadonlySet<string>;
    try {
      ok = new Set(getVisualizationMetadata(s.type).operations.names);
    } catch {
      ok = new Set();
    }
    const ops: { name: string; payload: unknown }[] = [];
    const add = (name: string, payload: unknown) => {
      if (ok.has(name)) ops.push({ name, payload });
    };
    for (const axisName of ['dimension', 'primaryMeasure', 'secondaryMeasure']) {
      add('setAxisLabelColor', { axisName, labelColor: MUTED });
      add('setAxisTitleColor', { axisName, titleColor: MUTED });
      add('setAxisLineColor', { axisName, lineColor: LINE });
      add('setAxisTickColor', { axisName, tickColor: LINE });
      if (s.bare) {
        add('setShowAxisLabels', { axisName, showLabels: false });
        add('setShowAxisLine', { axisName, showAxisLine: false });
      }
    }
    add('setLegendItemLabelFill', INK);
    const multi = s.dims.length > 1 || s.measures.length > 1;
    if (s.type === 'pie') {
      add('setPieChartType', s.donut ? 'donut' : 'pie');
      add('setCustomPaletteColors', { colors: SERIES });
      add('setColoringType', 'categorical');
    } else if (s.type !== 'table' && multi) {
      add('setCustomPaletteColors', { colors: SERIES });
      add('setColoringType', 'categorical');
      add('setLegendEnabled', true);
      if (s.type === 'bar') add('setBarChartLayout', s.stacked === false ? 'grouped' : 'stacked');
    } else if (s.type !== 'table') {
      add('setColoringType', 'single');
      add('setColoringColor', s.colour ?? NAVY);
      add('setLegendEnabled', false);
    }
    if (s.type === 'line' && s.area) add('setLineChartType', 'area');
    add('setBarChartBarRadius', 4);
    add('setTableAllColumnsFontColor', INK);
    add('setTableHeaderFontColor', MUTED);
    add('setTableHeaderBackgroundColor', '#ffffff');
    add('setTableBackgroundColor', '#ffffff');
    add('setTableBorderColor', '#ffffff');
    add('setTableColumnBorderColor', '#ffffff');
    add('setTableBodyFontFamily', 'Lato, system-ui, sans-serif');
    add('setTableHeaderFontFamily', 'Lato, system-ui, sans-serif');
    add('setTableBodyFontSize', 13);
    add('setTableHeaderFontSize', 11);
    return ops;
  };

  async function build(host: HTMLElement, s: ChartSpec): Promise<void> {
    const id = `chart-${counter++}`;
    const compiled = await compileVisualizationDefinition({ definition: definition(s) as never, availableFields: [...catalog.availableFields], baseVSpec: createDefaultVSpec(s.type) });
    if (!compiled.success) throw new Error(`${s.type} did not compile: ${JSON.stringify(compiled.issues)}`);
    const reqs = theme(s).map((op, i) => ({ id: `t${i}`, ...op }));
    const ref0 = compiled.resolvedRefs['m0'];
    if (ref0 && (s.type === 'bar' || s.type === 'line')) reqs.push({ id: 'labels', name: 'setMeasureDataLabelsShow', payload: { ...ref0, show: false } });
    if (s.type === 'table') {
      s.measures.forEach((m, i) => {
        const ref = compiled.resolvedRefs[`m${i}`];
        if (ref && m.label) reqs.push({ id: `label${i}`, name: 'setColumnLabel', payload: { ...ref, label: m.label } });
      });
      const sref = s.spark ? compiled.resolvedRefs['spark'] : undefined;
      if (s.spark && sref) {
        reqs.push(
          { id: 'sp1', name: 'setColumnLabel', payload: { ...sref, label: s.spark.label ?? 'Trend' } },
          { id: 'sp2', name: 'setColumnRepresentation', payload: { ...sref, representation: 'line-chart' } },
          { id: 'sp3', name: 'setColumnMiniChartDimension', payload: { ...sref, key: catalog.dimension(s.spark.axis) } },
          { id: 'sp4', name: 'setColumnMiniChartDataLimit', payload: { ...sref, dataLimit: 20000 } },
          { id: 'sp5', name: 'setColumnMiniChartLineColor', payload: { ...sref, lineColor: s.spark.colour ?? ACCENT } },
          { id: 'sp6', name: 'setColumnMiniChartLineStrokeWidth', payload: { ...sref, strokeWidth: 2 } },
          { id: 'sp7', name: 'setColumnMiniChartShowDataPoints', payload: { ...sref, showDataPoints: false } },
        );
      }
      const cols = s.dims.length + s.measures.length + (s.spark ? 1 : 0);
      reqs.push({ id: 'responsive', name: 'setTableAllColumnsResponsiveWidth', payload: false }, { id: 'width', name: 'setTableAllColumnsWidth', payload: Math.max(90, Math.floor((host.clientWidth - 16) / cols)) });
    }
    const applied = await applyOperations({ instance: { id, type: s.type, vSpec: compiled.vSpec as never }, availableFields: [...catalog.availableFields] as never, operationRequests: reqs, registry });
    let vSpec = applied.vSpec as { axes?: { primaryMeasure?: Record<string, unknown> } };
    if (s.type === 'bar' && vSpec.axes?.primaryMeasure) {
      vSpec = { ...vSpec, axes: { ...vSpec.axes, primaryMeasure: { ...vSpec.axes.primaryMeasure, axisRange: { axisRangeOption: 'auto', startsAtZero: true } } } };
    }
    runtime.createInstance({
      id,
      type: s.type,
      groupId: GROUP,
      vSpec: vSpec as never,
      dataBinding: { ...app.dataBinding, fieldMetadata: catalog.metadata, queryContext: { objectId: id } } as never,
    });
    live.push(id);
    await runtime.mount(host, id);
  }

  return {
    clear() {
      queue = [];
      for (const id of live) {
        try {
          runtime.removeInstance(id);
        } catch {
          /* already gone */
        }
      }
      live = [];
    },
    mount(host, spec) {
      queue.push({ host, spec });
    },
    flush() {
      const jobs = queue;
      queue = [];
      for (const j of jobs) {
        void build(j.host, j.spec).catch((e: unknown) => {
          console.error(e);
          j.host.append(Object.assign(document.createElement('p'), { className: 'chart-error', textContent: 'This chart could not load.' }));
        });
      }
    },
  };
};
