/**
 * Every chart is a native Astrato visualisation bound to the layer. A page describes one with a
 * `Spec`; `place` queues it and `flush` compiles, themes (dark, Astrato palette) and mounts it.
 * A spec given as a function is re-read by `refresh`, so charts follow the filter bar in place.
 */

import { createDefaultVSpec, createVisualizationRuntime, registry } from '@astrato-io/visualizations';
import { compileVisualizationDefinition } from '@astrato-io/visualizations/definitions';
import { getVisualizationMetadata } from '@astrato-io/visualizations/metadata';
import { applyOperations } from '@astrato-io/visualizations/operations';

import type { Catalog } from './catalog';
import type { Filter } from './query';
import type { AstratoApp } from './runtime';
import { colour, tone } from './theme';

export type Kind = 'bar' | 'line' | 'pie' | 'table' | 'heatMap';

export interface Spec {
  readonly type: Kind;
  /** Columns as `View|Field`. */
  readonly dims: readonly string[];
  readonly measures: readonly string[];
  readonly filters?: readonly Filter[];
  readonly horizontal?: boolean;
  readonly stacked?: boolean;
  readonly topN?: number;
  readonly sortBy?: 'measure' | 'dimension';
  readonly sortDir?: 'asc' | 'desc';
  readonly sparkline?: boolean;
  readonly colour?: string;
  readonly area?: boolean;
  readonly donut?: boolean;
  readonly rows?: number;
  /** One colour per value of the colouring dimension. */
  readonly palette?: Readonly<Record<string, string>>;
  readonly labels?: readonly string[];
}

export type Source = Spec | (() => Spec);

export interface Charts {
  place(host: HTMLElement, source: Source): void;
  flush(): void;
  clear(): void;
  refresh(): Promise<void>;
}

/** Named colours resolve per theme; see theme.ts. */
export const ACCENT = 'accent';
const FONT = "'Inter', system-ui, sans-serif";

type Ref = { dataItemInternalKey: string; dataItemUniqueSignature: string };

export const createCharts = (app: AstratoApp, catalog: Catalog): Charts => {
  const runtime = createVisualizationRuntime({ client: app.client, registry });
  let seq = 0;
  let queue: { host: HTMLElement; source: Source }[] = [];
  const live = new Map<string, { host: HTMLElement; source: Source; sig: string }>();
  const read = (s: Source): Spec => (typeof s === 'function' ? s() : s);
  const sigOf = (s: Spec) => JSON.stringify(s.filters ?? []);

  const definition = (s: Spec): Record<string, unknown> => {
    const dims = s.dims.map((d, i) => ({ ref: `d${i}`, fieldKey: catalog.column(d).key, showNullValues: false }));
    const measures = s.measures.map((m, i) => ({ ref: `m${i}`, fieldKey: catalog.measure(m).key }));
    const filters = (s.filters ?? []).filter((f) => f.values.length).map((f) => ({ fieldKey: f.field, operator: 'inList', values: [...f.values] }));
    const base: Record<string, unknown> = { version: 1, type: s.type, ...(filters.length ? { filterGroup: { filters, operator: 'and' } } : {}) };
    const sorting = [{ by: s.sortBy === 'dimension' ? 'd0' : 'm0', direction: s.sortDir ?? (s.sortBy === 'dimension' ? 'asc' : 'desc') }];

    if (s.type === 'table') {
      return {
        ...base,
        data: { structure: 'normal', columns: [...dims.map((d) => ({ ...d, role: 'dimension' })), ...measures.map((m) => ({ ...m, role: 'measure' }))] },
        sorting: [{ by: s.sortBy === 'dimension' ? 'd0' : `m${0}`, direction: s.sortDir ?? 'desc' }],
        limiting: { queryLimit: s.rows ?? 25 },
      };
    }
    if (s.type === 'heatMap') return { ...base, data: { dimensions: dims, measures }, sorting: [{ by: 'd0', direction: 'asc' }], limiting: { queryLimit: 400 } };
    const axes = s.sparkline
      ? { dimension: { labelsVisible: false, titleVisible: false }, primaryMeasure: { labelsVisible: false, titleVisible: false } }
      : { dimension: { titleVisible: false }, primaryMeasure: { titleVisible: false } };
    const legend = { visible: s.type === 'pie' || s.dims.length > 1 || s.measures.length > 1 };
    if (s.type === 'pie') return { ...base, data: { dimensions: dims, measures }, sorting, presentation: { legend: { visible: true, position: 'bottom' } } };
    const common = { ...base, data: { dimensions: dims, measures }, presentation: { legend, axes } };
    if (s.type === 'line') return { ...common, sorting: [{ by: 'd0', direction: 'asc' }] };
    return {
      ...common,
      sorting,
      ...(s.topN ? { limiting: { topN: { by: 'm0', count: s.topN, direction: 'desc', showOthers: false } } } : {}),
      presentation: { ...common.presentation, orientation: s.horizontal ? 'horizontal' : 'vertical' },
    };
  };

  const theme = (s: Spec): { name: string; payload: unknown }[] => {
    const t = tone();
    const INK = t.ink;
    const MUTED = t.muted;
    const HAIR = t.hair;
    const CARD = t.card;
    let supported: ReadonlySet<string> = new Set();
    try {
      supported = new Set(getVisualizationMetadata(s.type).operations.names);
    } catch {
      // Unknown type: no operations.
    }
    const ops: { name: string; payload: unknown }[] = [];
    const add = (name: string, payload: unknown) => supported.has(name) && ops.push({ name, payload });
    for (const axisName of ['dimension', 'primaryMeasure', 'secondaryMeasure']) {
      add('setAxisLabelColor', { axisName, labelColor: MUTED });
      add('setAxisTitleColor', { axisName, titleColor: MUTED });
      add('setAxisLineColor', { axisName, lineColor: HAIR });
      add('setAxisTickColor', { axisName, tickColor: HAIR });
      if (s.sparkline) {
        add('setShowAxisLabels', { axisName, showLabels: false });
        add('setShowAxisLine', { axisName, showAxisLine: false });
      }
    }
    add('setLegendItemLabelFill', INK);
    const byValue = s.palette ? Object.entries(s.palette).map(([value, c]) => ({ value, color: colour(c) })) : [];
    if (s.type === 'heatMap') {
      add('setColoringType', 'gradient');
      add('setCustomGradientColors', { colors: [...t.heat] });
    } else if (s.type === 'pie') {
      add('setPieChartType', s.donut === false ? 'pie' : 'donut');
      add('setColoringType', 'categorical');
      add('setCustomPaletteColors', { colors: [...t.series] });
      if (byValue.length) add('setColoringOverwrites', { overwrites: byValue });
    } else if (s.type !== 'table' && (s.dims.length > 1 || s.measures.length > 1 || byValue.length)) {
      add('setColoringType', 'categorical');
      add('setCustomPaletteColors', { colors: [...t.series] });
      add('setLegendEnabled', s.dims.length > 1 || s.measures.length > 1);
      if (byValue.length) add('setColoringOverwrites', { overwrites: byValue });
    } else if (s.type !== 'table') {
      add('setColoringType', 'single');
      add('setColoringColor', colour(s.colour ?? ACCENT));
      add('setLegendEnabled', false);
    }
    if (s.type === 'line' && s.area) add('setLineChartType', 'area');
    if (s.type === 'line') add('setDataGapsHandling', 'join');
    if (s.stacked) add('setBarChartLayout', 'stacked');
    else if (s.type === 'bar' && s.measures.length > 1) add('setBarChartLayout', 'groups');
    add('setBarChartBarRadius', 2);
    add('setTableAllColumnsFontColor', INK);
    add('setTableHeaderFontColor', MUTED);
    add('setTableHeaderBackgroundColor', CARD);
    add('setTableBackgroundColor', CARD);
    add('setTableBorderColor', HAIR);
    add('setTableColumnBorderColor', CARD);
    add('setTableBodyFontFamily', FONT);
    add('setTableHeaderFontFamily', FONT);
    add('setTableBodyFontSize', 12);
    add('setTableHeaderFontSize', 11);
    return ops;
  };

  async function compose(id: string, host: HTMLElement, s: Spec): Promise<unknown> {
    const compiled = await compileVisualizationDefinition({
      definition: definition(s) as never,
      availableFields: [...catalog.fields],
      baseVSpec: createDefaultVSpec(s.type),
    });
    if (!compiled.success) throw new Error(`${s.type} did not compile: ${JSON.stringify(compiled.issues)}`);
    const refs = compiled.resolvedRefs as Record<string, Ref>;
    const requests: { id: string; name: string; payload: unknown }[] = theme(s).map((op, i) => ({ id: `t${i}`, ...op }));
    s.measures.forEach((_, i) => {
      const ref = refs[`m${i}`];
      if (!ref) return;
      const key = { dataItemInternalKey: ref.dataItemInternalKey, dataItemUniqueSignature: ref.dataItemUniqueSignature };
      if (s.type === 'table' && s.labels?.[s.dims.length + i]) requests.push({ id: `ml${i}`, name: 'setColumnLabel', payload: { ...key, label: s.labels[s.dims.length + i] } });
      if (s.type === 'bar' && !s.sparkline && !s.stacked && s.dims.length === 1) {
        requests.push({ id: `dl${i}`, name: 'setMeasureDataLabelsShow', payload: { ...key, show: true } });
        requests.push({ id: `dc${i}`, name: 'setMeasureDataLabelFontSize', payload: { ...key, fontSize: 10 } });
      }
      // Any label that shows gets a backdrop in the card colour, so it reads over bars, lines and gridlines.
      if ((s.type === 'bar' || s.type === 'line') && !s.sparkline) {
        requests.push({ id: `db${i}`, name: 'setMeasureDataLabelShowBackdrop', payload: { ...key, showBackdrop: true } });
        requests.push({ id: `dk${i}`, name: 'setMeasureDataLabelBackdropColor', payload: { ...key, backdropColor: tone().labelBg } });
      }
    });
    s.dims.forEach((_, i) => {
      const ref = refs[`d${i}`];
      if (ref && s.type === 'table' && s.labels?.[i]) {
        requests.push({ id: `dlab${i}`, name: 'setColumnLabel', payload: { dataItemInternalKey: ref.dataItemInternalKey, dataItemUniqueSignature: ref.dataItemUniqueSignature, label: s.labels[i] } });
      }
    });
    if (s.type === 'table') {
      const cols = s.dims.length + s.measures.length;
      const width = Math.max(84, Math.floor((host.clientWidth - 12) / cols));
      requests.push({ id: 'rw', name: 'setTableAllColumnsResponsiveWidth', payload: false }, { id: 'w', name: 'setTableAllColumnsWidth', payload: width });
    }
    const applied = await applyOperations({ instance: { id, type: s.type, vSpec: compiled.vSpec as never }, operationRequests: requests, registry });
    const refused = Object.entries((applied as { results?: Record<string, { success?: boolean }> }).results ?? {}).filter(([, r]) => r?.success === false);
    if (refused.length) console.info(`[chart ${s.type}] refused`, JSON.stringify(refused).slice(0, 400));
    return applied.vSpec;
  }

  const waitForSize = (host: HTMLElement) =>
    new Promise<void>((resolve) => {
      if (host.clientWidth > 0 && host.clientHeight > 0) return resolve();
      const ro = new ResizeObserver(() => {
        if (host.clientWidth > 0 && host.clientHeight > 0) {
          ro.disconnect();
          resolve();
        }
      });
      ro.observe(host);
    });

  async function build(host: HTMLElement, source: Source, attempt = 0): Promise<void> {
    await waitForSize(host);
    const id = `viz-${seq++}`;
    const spec = read(source);
    const vSpec = await compose(id, host, spec);
    runtime.createInstance({
      id,
      type: spec.type,
      groupId: id,
      vSpec: vSpec as never,
      dataBinding: { ...app.dataBinding, fieldMetadata: catalog.metadata, queryContext: { objectId: id } } as never,
    });
    live.set(id, { host, source, sig: sigOf(spec) });
    await runtime.mount(host, id);
    // A dropped request leaves an empty chart: rebuild it, at most twice.
    if (attempt < 2) {
      window.setTimeout(() => {
        if (host.isConnected && live.has(id) && /no data to display/i.test(host.textContent ?? '')) {
          drop(id);
          host.replaceChildren();
          void build(host, source, attempt + 1).catch(() => undefined);
        }
      }, 9000);
    }
  }

  const drop = (id: string) => {
    try {
      runtime.removeInstance(id);
    } catch {
      // Already gone.
    }
    live.delete(id);
  };

  return {
    place(host, source) {
      queue.push({ host, source });
    },
    flush() {
      const jobs = queue;
      queue = [];
      for (const j of jobs) {
        void build(j.host, j.source).catch((e: unknown) => {
          console.error(e);
          j.host.append(Object.assign(document.createElement('p'), { className: 'chart-error', textContent: 'This chart could not load.' }));
        });
      }
    },
    clear() {
      queue = [];
      for (const id of [...live.keys()]) drop(id);
    },
    async refresh() {
      await Promise.all(
        [...live.entries()].map(async ([id, entry]) => {
          const spec = read(entry.source);
          const sig = sigOf(spec);
          if (sig === entry.sig) return;
          entry.sig = sig;
          try {
            runtime.updateInstance(id, { vSpec: (await compose(id, entry.host, spec)) as never });
          } catch (e) {
            console.error('chart refresh failed', e);
          }
        }),
      );
    },
  };
};
