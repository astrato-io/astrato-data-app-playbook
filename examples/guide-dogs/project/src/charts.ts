/**
 * Every chart is an Astrato native visualisation (@astrato-io/visualizations) bound to the semantic
 * layer. A page describes one with a small `ChartSpec`; `mount` compiles it, restyles it in the
 * Guide Dogs palette and mounts it in its host once the page is in the document. Parameterised
 * measures are re-priced in place by `reparam`: the instance stays mounted and only re-queries.
 */

import { createDefaultVSpec, createVisualizationRuntime, registry } from '@astrato-io/visualizations';
import { compileVisualizationDefinition } from '@astrato-io/visualizations/definitions';
import { getVisualizationMetadata } from '@astrato-io/visualizations/metadata';
import { applyOperations } from '@astrato-io/visualizations/operations';

import { scopeFilters, type Params, type Scope } from './data';
import type { Catalog } from './fields';
import type { AstratoApp } from './runtime';

export type ChartType = 'bar' | 'line' | 'pie' | 'table' | 'combo' | 'waterfall';

export interface MeasureSpec {
  readonly name: string;
  readonly label?: string;
  /** Combo only. */
  readonly series?: 'bar' | 'line';
  readonly colour?: string;
}

export interface ChartSpec {
  readonly type: ChartType;
  /** The view whose raw columns are the dimensions and whose columns the scope filters. */
  readonly view: string;
  readonly dims: readonly string[];
  readonly measures: readonly MeasureSpec[];
  readonly scope?: Scope;
  readonly horizontal?: boolean;
  readonly topN?: number;
  readonly sort?: 'measure' | 'dimension' | 'dimension-desc';
  readonly area?: boolean;
  readonly donut?: boolean;
  /** A sparkline: no axes. */
  readonly bare?: boolean;
  readonly colour?: string;
  /** Several series, one colour each from the palette. */
  readonly multi?: boolean;
  readonly rows?: number;
  readonly labels?: boolean;
  readonly params?: Params;
  readonly stacked?: boolean;
  /** Colour per value of the last dimension (or per measure of a multi chart). */
  readonly colours?: readonly { value: string; color: string }[];
  readonly noLegend?: boolean;
}

export interface Charts {
  reparam(params: Params): void;
  mount(host: HTMLElement, spec: ChartSpec): void;
  flush(): Promise<void>;
  clear(): void;
}

export const NAVY = '#002b5b';
export const GOLD = '#f5b800';
export const SKY = '#7cd2ff';
export const BLUE = '#3860be';
export const INK = '#13294b';
export const MUTED = '#5d6f8a';
export const LINE = '#dbe6f1';
export const PAPER = '#ffffff';
/** Fixed colours for the categories the pages split by, so a stream or a role keeps its colour on every chart. */
export const CATEGORY_COLOURS: readonly { value: string; color: string }[] = [
  { value: 'Legacies', color: '#002b5b' }, { value: 'Regular giving', color: '#f5b800' }, { value: 'Appeals and one-off gifts', color: '#7cd2ff' }, { value: 'Community and events', color: '#3860be' },
  { value: 'Retail and trading', color: '#8fb3a5' }, { value: 'Major donors and trusts', color: '#e58f65' }, { value: 'Corporate partnerships', color: '#9a7fd1' },
  { value: 'Puppy raiser', color: '#f5b800' }, { value: 'Community fundraiser', color: '#7cd2ff' }, { value: 'Charity shop and retail', color: '#3860be' }, { value: 'Speaker and ambassador', color: '#8fb3a5' },
  { value: 'Breeding and boarding host', color: '#e58f65' }, { value: 'Campaigner', color: '#002b5b' },
  { value: 'Regular giver', color: '#f5b800' }, { value: 'One-off donor', color: '#3860be' }, { value: 'Legacy pledger', color: '#002b5b' },
  { value: 'Guide dog partnerships (aftercare)', color: '#002b5b' }, { value: 'Mobility lessons', color: '#f5b800' }, { value: 'Children and young people', color: '#7cd2ff' }, { value: 'Habilitation and family support', color: '#8fb3a5' },
];

export const PALETTE = ['#002b5b', '#f5b800', '#7cd2ff', '#3860be', '#8fb3a5', '#e58f65', '#9a7fd1'];
const FONT = "'Trebuchet MS', 'Segoe UI', 'Helvetica Neue', Arial, sans-serif";

type Ref = { dataItemInternalKey: string; dataItemUniqueSignature: string };

export const createCharts = (app: AstratoApp, catalog: Catalog): Charts => {
  const runtime = createVisualizationRuntime({ client: app.client, registry });
  let live: string[] = [];
  let counter = 0;
  let queue: { host: HTMLElement; spec: ChartSpec }[] = [];
  const built = new Map<string, { spec: ChartSpec; refs: Record<string, Ref>; vSpec: unknown }>();

  const paramRequests = (spec: ChartSpec, refs: Record<string, Ref>, params: Params | undefined) => {
    const requests: { id: string; name: string; payload: unknown }[] = [];
    spec.measures.forEach((m, i) => {
      const ref = refs[`m${i}`];
      if (!ref) return;
      for (const p of catalog.parameters(m.name)) {
        const value = params?.[p.name];
        if (value !== undefined) requests.push({ id: `param:${i}:${p.name}`, name: 'setMeasureDefinedParameter', payload: { dataItemInternalKey: ref.dataItemInternalKey, dataItemUniqueSignature: ref.dataItemUniqueSignature, parameterName: p.name, value: { type: 'static', value } } });
      }
    });
    return requests;
  };

  const definition = (spec: ChartSpec): Record<string, unknown> => {
    const dims = spec.dims.map((name, i) => ({ ref: `d${i}`, fieldKey: catalog.column(spec.view, name), showNullValues: false }));
    const measures = spec.measures.map((m, i) => ({
      ref: `m${i}`,
      fieldKey: catalog.measure(m.name).key,
      ...(/\(%\)|per Pound|^Months/.test(m.name) ? {} : { format: { formatType: /Income|Cost|Spend|Gap|Overhead|Hours|Responses|Gifts|Supporters|Sessions/.test(m.name) ? 'abbreviationAuto' : 'numberNoDecimal' } }),
      ...(spec.type === 'combo' ? { seriesType: m.series ?? 'line' } : {}),
    }));
    const filters = scopeFilters(catalog, spec.view, spec.scope).map((f) => ({ fieldKey: f.fieldKey, operator: 'inList', values: f.values }));
    const base: Record<string, unknown> = { version: 1, type: spec.type, ...(filters.length ? { filterGroup: { filters, operator: 'and' } } : {}) };

    if (spec.type === 'table') {
      return {
        ...base,
        data: { structure: 'normal', columns: [...dims.map((d) => ({ ...d, role: 'dimension' })), ...measures.map((m) => ({ ...m, role: 'measure' }))] },
        sorting: [{ by: spec.sort === 'dimension' ? 'd0' : 'm0', direction: spec.sort === 'dimension' ? 'asc' : 'desc' }],
        limiting: { queryLimit: spec.rows ?? 50 },
      };
    }
    if (spec.type === 'waterfall') {
      return { ...base, data: { measures }, presentation: { axes: { dimension: { titleVisible: false }, primaryMeasure: { titleVisible: false } }, dataLabels: { visible: true }, orientation: 'vertical' } };
    }
    const axes = spec.bare
      ? { dimension: { labelsVisible: false, titleVisible: false }, primaryMeasure: { labelsVisible: false, titleVisible: false } }
      : { dimension: { titleVisible: false }, primaryMeasure: { titleVisible: false } };
    const legend = spec.type === 'pie' || !!spec.multi || spec.type === 'combo' || spec.dims.length > 1;
    const common = { ...base, data: { dimensions: dims, measures }, presentation: { legend: { visible: legend && !spec.noLegend }, axes } };
    if (spec.type === 'line' || spec.type === 'combo') return { ...common, sorting: [{ by: 'd0', direction: 'asc' }] };
    if (spec.type === 'pie') return { ...common, sorting: [{ by: 'm0', direction: 'desc' }], presentation: { legend: { visible: true } } };
    const sorting = spec.sort === 'dimension' ? [{ by: 'd0', direction: 'asc' }] : spec.sort === 'dimension-desc' ? [{ by: 'd0', direction: 'desc' }] : [{ by: 'm0', direction: 'desc' }];
    return {
      ...common,
      sorting,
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
    const split = spec.dims.length > 1;
    if (spec.type === 'pie') {
      add('setPieChartType', spec.donut ? 'donut' : 'pie');
      add('setColoringType', 'categorical');
      add('setCustomPaletteColors', { colors: PALETTE });
    } else if (spec.multi || spec.type === 'combo' || split) {
      add('setCustomPaletteColors', { colors: PALETTE });
      add('setColoringType', 'categorical');
      add('setLegendEnabled', !spec.noLegend);
      add('setColoringOverwrites', { overwrites: (spec.colours?.length ? spec.colours : CATEGORY_COLOURS).map((c) => ({ value: c.value, color: c.color })) });
    } else if (spec.type !== 'table' && spec.type !== 'waterfall') {
      add('setColoringType', 'single');
      add('setColoringColor', spec.colour ?? NAVY);
      add('setLegendEnabled', false);
    }
    if (spec.type === 'line' && spec.area) add('setLineChartType', 'area');
    if (spec.stacked || split) add('setBarChartLayout', 'stacked');
    else if (spec.type === 'bar' && spec.measures.length > 1) add('setBarChartLayout', 'groups');
    add('setBarChartBarRadius', 4);
    add('setTableAllColumnsFontColor', INK);
    add('setTableHeaderFontColor', MUTED);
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

  async function build(host: HTMLElement, spec: ChartSpec): Promise<void> {
    const id = `chart-${counter++}`;
    const compiled = await compileVisualizationDefinition({ definition: definition(spec) as never, availableFields: [...catalog.availableFields], baseVSpec: createDefaultVSpec(spec.type) });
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
    requests.push(...paramRequests(spec, refs, spec.params));
    if ((spec.type === 'bar' || spec.type === 'combo' || spec.type === 'waterfall') && !spec.bare && spec.labels !== false) {
      spec.measures.forEach((m, i) => {
        const ref = refs[`m${i}`];
        if (!ref) return;
        if (spec.type === 'combo' && m.series !== 'bar') return;
        const key = { dataItemInternalKey: ref.dataItemInternalKey, dataItemUniqueSignature: ref.dataItemUniqueSignature };
        requests.push({ id: `labels${i}`, name: 'setMeasureDataLabelsShow', payload: { ...key, show: true } });
        requests.push({ id: `labelsize${i}`, name: 'setMeasureDataLabelFontSize', payload: { ...key, fontSize: 11 } });
      });
    }
    if (spec.type === 'table') {
      const width = Math.max(90, Math.floor((host.clientWidth - 16) / (spec.dims.length + spec.measures.length)));
      requests.push({ id: 'responsive', name: 'setTableAllColumnsResponsiveWidth', payload: false }, { id: 'width', name: 'setTableAllColumnsWidth', payload: width });
    }
    const applied = await applyOperations({ instance: { id, type: spec.type, vSpec: compiled.vSpec as never }, operationRequests: requests, registry });
    const refused = Object.entries((applied as { results?: Record<string, { success?: boolean }> }).results ?? {}).filter(([, r]) => r?.success === false);
    if (refused.length) console.info(`[chart ${spec.type}] operations refused`, JSON.stringify(refused).slice(0, 500));
    runtime.createInstance({ id, type: spec.type, groupId: id, vSpec: applied.vSpec as never, dataBinding: { ...app.dataBinding, fieldMetadata: catalog.metadata, queryContext: { objectId: id } } as never });
    live.push(id);
    built.set(id, { spec, refs, vSpec: applied.vSpec });
    host.classList.add('native');
    await runtime.mount(host, id);
  }

  return {
    reparam(params) {
      for (const [id, entry] of built) {
        const requests = paramRequests(entry.spec, entry.refs, params);
        if (!requests.length) continue;
        void applyOperations({ instance: { id, type: entry.spec.type, vSpec: entry.vSpec as never }, operationRequests: requests, registry })
          .then((applied) => {
            entry.vSpec = applied.vSpec;
            runtime.updateInstance(id, { vSpec: applied.vSpec as never });
          })
          .catch((error: unknown) => console.error('reparam failed', error));
      }
    },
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
    mount(host, spec) {
      queue.push({ host, spec });
    },
    async flush() {
      const jobs = queue;
      queue = [];
      await Promise.allSettled(
        jobs.map((job) =>
          build(job.host, job.spec).catch((error: unknown) => {
            console.error(error);
            job.host.append(Object.assign(document.createElement('p'), { className: 'chart-error', textContent: 'This chart could not load.' }));
          }),
        ),
      );
    },
  };
};
