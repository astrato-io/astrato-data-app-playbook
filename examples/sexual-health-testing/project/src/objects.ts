/**
 * Mounted Astrato objects: definitions, the neural / signal styling as operations, and a lifecycle
 * in which hidden means unmounted.
 *
 * The serialized mount/unmount chain is cut down to the `Panel` of the
 * docs' "Hidden means unmounted".
 */

import { createDefaultVSpec, createVisualizationRuntime, registry } from '@astrato-io/visualizations';
import { compileVisualizationDefinition } from '@astrato-io/visualizations/definitions';
import { getVisualizationMetadata } from '@astrato-io/visualizations/metadata';
import { applyOperations, applyRuntimeOperations } from '@astrato-io/visualizations/operations';

import type { MeasureChoice } from './config';
import type { Catalog } from './fields';
import { GROUP, type AstratoApp } from './runtime';
import { palette, type Palette } from './theme';

export type VizRuntime = ReturnType<typeof createVisualizationRuntime>;
export type VizType = 'bar' | 'table' | 'line' | 'scatter';
export const createRuntime = (app: AstratoApp): VizRuntime => createVisualizationRuntime({ client: app.client, registry });

type Refs = Record<string, { dataItemInternalKey: string; dataItemUniqueSignature: string }>;
interface Op {
  readonly name: string;
  readonly payload: unknown;
}

/** A chart that has not reported by then is marked failed; one hung object must not hang the page. */
const READY_DEADLINE_MS = 25_000;

export const measureEntry = (catalog: Catalog, measure: MeasureChoice, ref: string, extra: Record<string, unknown> = {}) => {
  const field = catalog.measure(measure.name);
  // Stored measures keep the layer's own format, which is why every measure here is stored.
  return {
    ref,
    fieldKey: field.key,
    ...(field.kind === 'field' ? { aggregation: measure.aggregation ?? 'SUM' } : {}),
    ...extra,
  };
};

export const dimensionEntry = (catalog: Catalog, name: string, ref: string, formatType = 'none') => ({
  ref,
  fieldKey: catalog.dimension(name).key,
  showNullValues: false,
  // Years Of Experience is an integer column: format 'none' keeps 12 from printing as 12.00.
  format: { formatType },
});

const supported = (type: VizType): ReadonlySet<string> => {
  try {
    return new Set(getVisualizationMetadata(type).operations.names);
  } catch {
    return new Set();
  }
};

/**
 * The categorical palette: the six category colours, used for bars that are categories (countries,
 * companies), never for an ordered scale (the experience ladder, years), which stays one colour.
 *
 * Persistent colours are off, so the package gives the i-th value of the colour domain palette[i],
 * and the domain is the values present sorted A→Z. No card shows more than six values, so each bar
 * has its own colour; a seventh would repeat the first.
 */
export const statusPalette = (p: Palette): string[] => [...p.categories];

/**
 * The neural / signal style as operations, plus the dark-theme recolouring every type needs because
 * nothing inherits the page's CSS. Filtered to what the type publishes: an unknown operation fails.
 * Colours are hex (8 digits where there is alpha); that is all the operations accept.
 */
export const themeOperations = (type: VizType, p: Palette, options: { series?: boolean } = {}): Op[] => {
  const names = supported(type);
  const ops: Op[] = [];
  const add = (name: string, payload: unknown) => {
    if (names.has(name)) ops.push({ name, payload });
  };
  // Scatter has two measure axes and no category axis; bars and lines the reverse.
  const measureAxes = type === 'scatter' ? (['primaryMeasure', 'secondaryMeasure'] as const) : (['primaryMeasure'] as const);
  const axes = type === 'scatter' ? measureAxes : (['dimension', ...measureAxes] as const);
  for (const axisName of measureAxes) {
    add('setShowAxisLine', { axisName, showAxisLine: type === 'scatter' });
    add('setShowAxisTicks', { axisName, showAxisTicks: false });
  }
  if (type !== 'scatter') {
    add('setShowAxisLine', { axisName: 'dimension', showAxisLine: true });
    add('setAxisLineColor', { axisName: 'dimension', lineColor: p.line });
  } else {
    for (const axisName of measureAxes) add('setAxisLineColor', { axisName, lineColor: p.line });
  }
  for (const axisName of axes) {
    add('setAxisLabelColor', { axisName, labelColor: p.muted });
    // A scatter's axes are unlabelled otherwise: the two measures are the only way to read it.
    add('setShowAxisTitle', { axisName, showAxisName: type === 'scatter' });
    add('setAxisTitleColor', { axisName, titleColor: p.muted });
    add('setAxisTickColor', { axisName, tickColor: p.line });
  }
  // Value labels follow the theme, so a line's numbers stay readable on the dark ground.
  add('setDataLabelIsColored', false);
  add('setDataLabelTextColor', p.ink);
  add('setBarChartBarRadius', 6);
  add('setBarChartBarPadding', 28);
  add('setPointSize', 5);
  add('setMaxPointSize', 16);
  if (options.series) {
    // One colour per value, from one palette in every chart that shows the same dimension. The
    // chart's own legend is off: it lists A→Z, not in bar order, and the axis already names each bar.
    add('setColoringType', 'categorical');
    add('setColoringPersistentColors', false);
    add('setCustomPaletteColors', { colors: statusPalette(p) });
    add('setLegendEnabled', false);
  } else {
    // One measure, one colour; the subtitle names it, so no legend.
    add('setColoringType', 'single');
    add('setColoringColor', p.series);
    add('setLegendEnabled', false);
  }
  // Tables: transparent over the glass card, horizontal dividers only, row highlight on hover.
  add('setTableBackgroundType', 'none');
  add('setTableBackgroundColor', '#00000000');
  add('setTableColumnBorders', 'showHorizontal');
  add('setTableBorderEnabled', false);
  add('setTableColumnBorderColor', p.line);
  add('setTableBorderColor', p.line);
  add('setTableAllColumnsFontColor', p.ink);
  add('setTableBodyFontFamily', 'Figtree, sans-serif');
  add('setTableHeaderFontFamily', 'Figtree, sans-serif');
  add('setTableHeaderFontColor', p.muted);
  add('setTableHeaderFontStyle', { bold: true });
  add('setTableHeaderBackgroundColor', '#00000000');
  add('setTableHighlightMode', 'row');
  add('setTableHighlightBackgroundColor', p.hover);
  add('setTableHighlightTextColor', p.ink);
  return ops;
};

/**
 * Bars and lines start at zero. `createDefaultVSpec` carries no `axisRange`, and no operation or
 * definition field reaches it: a fitted axis would draw a 5,000-dollar gap between two average
 * salaries as a cliff.
 */
const startAtZero = (vSpec: object): object => {
  const spec = vSpec as { axes?: { primaryMeasure?: Record<string, unknown> } };
  const primary = spec.axes?.primaryMeasure;
  if (!primary) return vSpec;
  return { ...spec, axes: { ...spec.axes, primaryMeasure: { ...primary, axisRange: { axisRangeOption: 'auto', startsAtZero: true } } } };
};

/**
 * Category labels wrap onto two lines instead of rotating. No operation sets label rotation or
 * wrap; the bar vSpec schema accepts `axes.dimension.labelWrap` and `labelWrapLines` (1–10), so
 * they are set on the compiled vSpec the way `startAtZero` sets `axisRange`. Remove when an
 * operation exists.
 */
const wrapCategoryLabels = (vSpec: object): object => {
  const spec = vSpec as { axes?: { dimension?: Record<string, unknown> } };
  const dimension = spec.axes?.dimension;
  if (!dimension) return vSpec;
  return { ...spec, axes: { ...spec.axes, dimension: { ...dimension, labelWrap: true, labelWrapLines: 2 } } };
};

export interface ObjectSpec {
  readonly id: string;
  readonly type: VizType;
  definition(): Record<string, unknown>;
  /** Operations that address a compiled data item, such as a column label or a date grain. */
  refOperations?(refs: Refs, host: HTMLElement): Op[];
  readonly series?: boolean;
  /** The selection group the object joins; the board's by default. */
  readonly group?: string;
  /** Vertical bars: wrap the category labels rather than rotate them. */
  readonly wrapLabels?: boolean;
}

export type ObjectState = 'loading' | 'ready' | 'error' | 'timeout';

/**
 * One instance, mounted only while shown. Mount and unmount are asynchronous, so they run through
 * one promise chain per object; otherwise a fast show/hide/show lands a mount after the unmount
 * meant to undo it.
 */
export class MountedObject {
  private queue: Promise<void> = Promise.resolve();
  private created = false;
  private handle: { unmount(): void } | undefined;
  private wanted: HTMLElement | undefined;

  constructor(
    private readonly app: AstratoApp,
    private readonly runtime: VizRuntime,
    private readonly catalog: Catalog,
    readonly spec: ObjectSpec,
    private readonly onState: (state: ObjectState, error?: unknown) => void = () => undefined,
  ) {}

  get mounted(): boolean {
    return this.handle !== undefined;
  }

  private enqueue(work: () => Promise<void>): Promise<void> {
    this.queue = this.queue.then(work).catch((error: unknown) => {
      console.error(`${this.spec.id} failed`, error);
      this.onState('error', error);
    });
    return this.queue;
  }

  private async build(host: HTMLElement): Promise<object> {
    const compilation = await compileVisualizationDefinition({
      definition: this.spec.definition() as never,
      availableFields: [...this.catalog.availableFields],
      baseVSpec: createDefaultVSpec(this.spec.type),
    });
    if (!compilation.success) throw new Error(`${this.spec.id} did not compile: ${JSON.stringify(compilation.issues)}`);
    const refs = compilation.resolvedRefs as Refs;
    const requests = [
      ...themeOperations(this.spec.type, palette(), { series: this.spec.series }),
      ...(this.spec.refOperations?.(refs, host) ?? []),
    ].map((op, index) => ({ id: `op:${index}`, ...op }));
    const applied = await applyOperations({
      instance: { id: this.spec.id, type: this.spec.type, vSpec: compilation.vSpec as never },
      operationRequests: requests,
      registry,
    });
    // A refused operation fails alone and silently, so say so.
    const results = Object.values((applied as { results?: Record<string, { success?: boolean }> }).results ?? {});
    const refused = results.filter((result) => result?.success === false);
    if (refused.length) console.warn(`${this.spec.id}: operations refused`, refused);
    if (this.spec.type !== 'bar' && this.spec.type !== 'line') return applied.vSpec;
    const zeroed = startAtZero(applied.vSpec);
    // Only vertical bars: on horizontal ones the labels have room.
    return this.spec.wrapLabels ? wrapCategoryLabels(zeroed) : zeroed;
  }

  show(host: HTMLElement): Promise<void> {
    this.wanted = host;
    return this.enqueue(async () => {
      if (this.wanted !== host || this.handle) return;
      this.onState('loading');
      const vSpec = await this.build(host);
      if (this.wanted !== host) return;
      if (!this.created) {
        this.runtime.createInstance({
          id: this.spec.id,
          type: this.spec.type,
          groupId: this.spec.group ?? GROUP,
          vSpec: vSpec as never,
          dataBinding: {
            ...this.app.dataBinding,
            // Without the metadata snapshot a chart cannot check the join graph, and drops every
            // selection from another chart without saying so.
            fieldMetadata: this.catalog.metadata,
            queryContext: { objectId: this.spec.id },
          } as never,
        });
        this.created = true;
      } else {
        // Rebuilt at mount so it carries the current theme.
        this.runtime.updateInstance(this.spec.id, { vSpec: vSpec as never });
      }
      const handle = await this.runtime.mount(host, this.spec.id);
      this.handle = handle;
      const ready = (await Promise.race([
        handle.ready,
        new Promise<{ status: 'timeout' }>((resolve) => window.setTimeout(() => resolve({ status: 'timeout' }), READY_DEADLINE_MS)),
      ])) as { status?: string };
      if (this.handle !== handle) return;
      const status = ready.status === 'error' ? 'error' : ready.status === 'timeout' ? 'timeout' : 'ready';
      this.onState(status);
    });
  }

  hide(): Promise<void> {
    this.wanted = undefined;
    return this.enqueue(async () => {
      if (this.wanted) return;
      this.handle?.unmount();
      this.handle = undefined;
    });
  }

  /** Colours only: re-renders the mounted instance without a query. Hidden ones rebuild at mount. */
  restyle(): Promise<void> {
    return this.enqueue(async () => {
      if (!this.handle) return;
      await applyRuntimeOperations({
        runtime: this.runtime,
        instanceId: this.spec.id,
        availableFields: [...this.catalog.availableFields],
        operationRequests: themeOperations(this.spec.type, palette(), { series: this.spec.series }).map((op, index) => ({
          id: `theme:${index}`,
          ...op,
        })),
      } as never);
    });
  }
}
