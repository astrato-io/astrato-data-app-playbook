/**
 * Mounted Astrato objects (from World Bank Economics/src/objects.ts, cut down): a definition
 * compiled against the layer, styled with operations, mounted only while wanted, one serialized
 * mount/unmount chain per object.
 */

import { createDefaultVSpec, createVisualizationRuntime, registry } from '@astrato-io/visualizations';
import { compileVisualizationDefinition } from '@astrato-io/visualizations/definitions';
import { getVisualizationMetadata } from '@astrato-io/visualizations/metadata';
import { applyOperations } from '@astrato-io/visualizations/operations';

import type { Catalog } from './fields';
import { GROUP, type AstratoApp } from './runtime';

export type VizRuntime = ReturnType<typeof createVisualizationRuntime>;
export type VizType = 'bar' | 'line' | 'table';
export const createRuntime = (app: AstratoApp): VizRuntime => createVisualizationRuntime({ client: app.client, registry });

interface Op {
  readonly name: string;
  readonly payload: unknown;
}

const READY_DEADLINE_MS = 25_000;
const INK = '#0f1e1d';
const MUTED = '#5b6b6a';
const LINE = '#e3e8e7';
export const TEAL = '#00625e';

export const measureEntry = (catalog: Catalog, name: string, ref: string) => ({ ref, fieldKey: catalog.measure(name).key });
export const dimensionEntry = (catalog: Catalog, name: string, ref: string, formatType = 'none') => ({
  ref,
  fieldKey: catalog.dimension(name).key,
  showNullValues: false,
  format: { formatType },
});

const supported = (type: VizType): ReadonlySet<string> => {
  try {
    return new Set(getVisualizationMetadata(type).operations.names);
  } catch {
    return new Set();
  }
};

/** The page's look as operations: muted axes, no titles, one teal series. */
const themeOperations = (type: VizType, colour: string): Op[] => {
  const names = supported(type);
  const ops: Op[] = [];
  const add = (name: string, payload: unknown) => {
    if (names.has(name)) ops.push({ name, payload });
  };
  add('setShowAxisLine', { axisName: 'primaryMeasure', showAxisLine: false });
  add('setShowAxisTicks', { axisName: 'primaryMeasure', showAxisTicks: false });
  add('setShowAxisLine', { axisName: 'dimension', showAxisLine: true });
  add('setAxisLineColor', { axisName: 'dimension', lineColor: LINE });
  for (const axisName of ['dimension', 'primaryMeasure'] as const) {
    add('setAxisLabelColor', { axisName, labelColor: MUTED });
    add('setShowAxisTitle', { axisName, showAxisName: false });
    add('setAxisTickColor', { axisName, tickColor: LINE });
  }
  add('setBarChartBarRadius', 6);
  add('setColoringType', 'single');
  add('setColoringColor', colour);
  add('setLegendEnabled', false);
  add('setTableColumnBorders', 'showHorizontal');
  add('setTableBorderEnabled', false);
  add('setTableColumnBorderColor', LINE);
  add('setTableAllColumnsFontColor', INK);
  add('setTableHeaderFontColor', MUTED);
  add('setTableHeaderFontStyle', { bold: true });
  return ops;
};

const startAtZero = (vSpec: object): object => {
  const spec = vSpec as { axes?: { primaryMeasure?: Record<string, unknown> } };
  const primary = spec.axes?.primaryMeasure;
  if (!primary) return vSpec;
  return { ...spec, axes: { ...spec.axes, primaryMeasure: { ...primary, axisRange: { axisRangeOption: 'auto', startsAtZero: true } } } };
};

export interface ObjectSpec {
  readonly id: string;
  readonly type: VizType;
  readonly colour?: string;
  readonly zero?: boolean;
  definition(): Record<string, unknown>;
}

export type ObjectState = 'loading' | 'ready' | 'error' | 'timeout';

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

  private enqueue(work: () => Promise<void>): Promise<void> {
    this.queue = this.queue.then(work).catch((error: unknown) => {
      console.error(`${this.spec.id} failed`, error);
      this.onState('error', error);
    });
    return this.queue;
  }

  private async build(): Promise<object> {
    const compilation = await compileVisualizationDefinition({
      definition: this.spec.definition() as never,
      availableFields: [...this.catalog.availableFields],
      baseVSpec: createDefaultVSpec(this.spec.type),
    });
    if (!compilation.success) throw new Error(`${this.spec.id} did not compile: ${JSON.stringify(compilation.issues)}`);
    const applied = await applyOperations({
      instance: { id: this.spec.id, type: this.spec.type, vSpec: compilation.vSpec as never },
      operationRequests: themeOperations(this.spec.type, this.spec.colour ?? TEAL).map((op, index) => ({ id: `op:${index}`, ...op })),
      registry,
    });
    const results = Object.values((applied as { results?: Record<string, { success?: boolean }> }).results ?? {});
    const refused = results.filter((result) => result?.success === false);
    if (refused.length) console.warn(`${this.spec.id}: operations refused`, refused);
    return this.spec.zero ? startAtZero(applied.vSpec) : applied.vSpec;
  }

  show(host: HTMLElement): Promise<void> {
    this.wanted = host;
    return this.enqueue(async () => {
      if (this.wanted !== host || this.handle) return;
      this.onState('loading');
      const vSpec = await this.build();
      if (this.wanted !== host) return;
      if (!this.created) {
        this.runtime.createInstance({
          id: this.spec.id,
          type: this.spec.type,
          groupId: GROUP,
          vSpec: vSpec as never,
          dataBinding: {
            ...this.app.dataBinding,
            fieldMetadata: this.catalog.metadata,
            queryContext: { objectId: this.spec.id },
          } as never,
        });
        this.created = true;
      }
      const handle = await this.runtime.mount(host, this.spec.id);
      this.handle = handle;
      const ready = (await Promise.race([
        (handle as unknown as { ready: Promise<unknown> }).ready,
        new Promise<{ status: 'timeout' }>((resolve) => window.setTimeout(() => resolve({ status: 'timeout' }), READY_DEADLINE_MS)),
      ])) as { status?: string };
      if (this.handle !== handle) return;
      this.onState(ready.status === 'error' ? 'error' : ready.status === 'timeout' ? 'timeout' : 'ready');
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
}
