/**
 * Mounted Astrato objects (@astrato-io/visualizations): definition, the page's editorial styling as
 * operations, and a serialized mount/unmount lifecycle. Cut down from World Bank Economics/src/objects.ts.
 */

import { createDefaultVSpec, createVisualizationRuntime, registry } from '@astrato-io/visualizations';
import { compileVisualizationDefinition } from '@astrato-io/visualizations/definitions';
import { getVisualizationMetadata } from '@astrato-io/visualizations/metadata';
import { applyOperations } from '@astrato-io/visualizations/operations';

import type { Catalog } from './fields';
import { GROUP, type AstratoApp } from './runtime';

export type VizRuntime = ReturnType<typeof createVisualizationRuntime>;
export type VizType = 'bar' | 'table' | 'line';
export const createRuntime = (app: AstratoApp): VizRuntime => createVisualizationRuntime({ client: app.client, registry });

type Refs = Record<string, { dataItemInternalKey: string; dataItemUniqueSignature: string }>;
interface Op {
  readonly name: string;
  readonly payload: unknown;
}

const INK = '#1d1d1b';
const MUTED = '#5f5b54';
const LINE = '#dcd7cd';
const PAPER = '#ffffff';
const ACCENT = '#1d4e89';

const READY_DEADLINE_MS = 25_000;

const supported = (type: VizType): ReadonlySet<string> => {
  try {
    return new Set(getVisualizationMetadata(type).operations.names);
  } catch {
    return new Set();
  }
};

/** Restrained editorial chart style: no value-axis line, muted labels, square bars, hairline tables. */
const styleOperations = (type: VizType, colours?: readonly string[]): Op[] => {
  const names = supported(type);
  const ops: Op[] = [];
  const add = (name: string, payload: unknown) => {
    if (names.has(name)) ops.push({ name, payload });
  };
  add('setShowAxisLine', { axisName: 'primaryMeasure', showAxisLine: false });
  add('setShowAxisTicks', { axisName: 'primaryMeasure', showAxisTicks: false });
  add('setShowAxisLine', { axisName: 'dimension', showAxisLine: true });
  add('setAxisLineColor', { axisName: 'dimension', lineColor: INK });
  for (const axisName of ['dimension', 'primaryMeasure'] as const) {
    add('setAxisLabelColor', { axisName, labelColor: MUTED });
    add('setShowAxisTitle', { axisName, showAxisName: false });
    add('setAxisTickColor', { axisName, tickColor: LINE });
  }
  add('setBarChartBarRadius', 0);
  if (colours) {
    add('setColoringType', 'categorical');
    add('setColoringPersistentColors', false);
    add('setCustomPaletteColors', { colors: [...colours] });
  } else {
    add('setColoringType', 'single');
    add('setColoringColor', ACCENT);
  }
  add('setLegendEnabled', false);
  add('setTableColumnBorders', 'showHorizontal');
  add('setTableBorderEnabled', false);
  add('setTableColumnBorderColor', LINE);
  add('setTableAllColumnsFontColor', INK);
  add('setTableHeaderFontColor', INK);
  add('setTableHeaderFontStyle', { bold: true });
  add('setTableHeaderBackgroundColor', PAPER);
  add('setTableBackgroundColor', PAPER);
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
  definition(): Record<string, unknown>;
  refOperations?(refs: Refs, host: HTMLElement): Op[];
  /** Categorical colours in A→Z order of the colour domain. */
  readonly colours?: readonly string[];
  readonly group?: string;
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
    const requests = [...styleOperations(this.spec.type, this.spec.colours), ...(this.spec.refOperations?.(refs, host) ?? [])].map(
      (op, index) => ({ id: `op:${index}`, ...op }),
    );
    const applied = await applyOperations({
      instance: { id: this.spec.id, type: this.spec.type, vSpec: compilation.vSpec as never },
      operationRequests: requests,
      registry,
    });
    const results = Object.values((applied as { results?: Record<string, { success?: boolean }> }).results ?? {});
    const refused = results.filter((result) => result?.success === false);
    if (refused.length) console.warn(`${this.spec.id}: operations refused`, refused);
    return this.spec.type === 'bar' ? startAtZero(applied.vSpec) : applied.vSpec;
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
            fieldMetadata: this.catalog.metadata,
            queryContext: { objectId: this.spec.id },
          } as never,
        });
        this.created = true;
      } else {
        this.runtime.updateInstance(this.spec.id, { vSpec: vSpec as never });
      }
      const handle = await this.runtime.mount(host, this.spec.id);
      this.handle = handle;
      const ready = (await Promise.race([
        handle.ready,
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
