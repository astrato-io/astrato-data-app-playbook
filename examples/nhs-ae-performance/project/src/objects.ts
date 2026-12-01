/**
 * One mounted Astrato object whose dimension, measure and date grain can change under it.
 *
 * The visualization package has no operation that swaps a chart's dimension — only a table has
 * `changeColumnField` — so a change is a new definition, compiled against live metadata and pushed
 * into the mounted instance with `updateInstance`. That re-queries once and keeps the instance, its
 * selection group and its place on the page. Rebuilding is cheap: the compile is local, and only
 * the one object that changed goes back to the engine.
 */

import { createDefaultVSpec, createVisualizationRuntime, registry } from '@astrato-io/visualizations';
import { compileVisualizationDefinition } from '@astrato-io/visualizations/definitions';
import { getVisualizationMetadata } from '@astrato-io/visualizations/metadata';
import { applyOperations, applyRuntimeOperations } from '@astrato-io/visualizations/operations';

import type { ChartConfig, MeasureChoice } from './config';
import type { Catalog } from './fields';
import { GROUP, type AstratoApp } from './runtime';

export type VizRuntime = ReturnType<typeof createVisualizationRuntime>;
export const createRuntime = (app: AstratoApp): VizRuntime => createVisualizationRuntime({ client: app.client, registry });

export interface ObjectState {
  dimension: string;
  grain?: 'year' | 'quarter' | 'month';
  measure: MeasureChoice;
}

export interface Palette {
  readonly ink: string;
  readonly muted: string;
  readonly line: string;
  readonly surface: string;
  readonly accent: string;
  readonly dark: boolean;
}

/** A chart or table rejects a query that needs this long; the page must not wait for ever. */
const READY_DEADLINE_MS = 25_000;

const formatFor = (measure: MeasureChoice): Record<string, unknown> | undefined => {
  // Stored items keep the layer's own format. Only an aggregated raw column needs one here.
  if (!measure.aggregation) return undefined;
  switch (measure.format) {
    case 'currency0':
    case 'usdMillions':
      return { formatType: 'abbreviation1Decimal', currency: '$', currencyIsPrefix: true };
    case 'integer':
      return { formatType: 'abbreviationNoDecimal' };
    case 'plain':
      return { formatType: 'none' };
    default:
      // An average of 2.6 miles must not print as 3.
      return { formatType: 'number2Decimal' };
  }
};

const measureEntry = (catalog: Catalog, measure: MeasureChoice, ref: string, extra: Record<string, unknown> = {}) => {
  const field = catalog.measure(measure.name);
  const format = formatFor(measure);
  return {
    ref,
    fieldKey: field.key,
    ...(field.kind === 'field' ? { aggregation: measure.aggregation ?? 'SUM' } : {}),
    ...(format ? { format } : {}),
    ...extra,
  };
};

const definitionFor = (
  config: ChartConfig,
  state: ObjectState,
  catalog: Catalog,
  palette: Palette,
  tableMeasures: readonly MeasureChoice[],
): Record<string, unknown> => {
  const dimension = { ref: 'd', fieldKey: catalog.dimension(state.dimension).key, showNullValues: false };
  if (config.type === 'table') {
    return {
      version: 1,
      type: 'table',
      // A normal table is an ordered list of columns, each with its role — not dimensions/measures.
      data: {
        structure: 'normal',
        columns: [
          { ...dimension, role: 'dimension' },
          ...tableMeasures.map((measure, index) => ({ ...measureEntry(catalog, measure, `m${index}`), role: 'measure' })),
          ...(config.sparklines ?? []).map((measure, index) => ({ ...measureEntry(catalog, measure, `s${index}`), role: 'measure' })),
        ],
      },
      sorting: [{ by: 'm0', direction: 'desc' }],
      limiting: { queryLimit: config.topN ?? 200 },
    };
  }
  if (config.type === 'line') {
    return {
      version: 1,
      type: 'line',
      data: { dimensions: [dimension], measures: [measureEntry(catalog, state.measure, 'm')] },
      sorting: [{ by: 'd', direction: 'asc' }],
      presentation: {
        legend: { visible: false },
        axes: { dimension: { titleVisible: false }, primaryMeasure: { titleVisible: false } },
      },
    };
  }
  return {
    version: 1,
    type: 'bar',
    data: {
      dimensions: [dimension],
      measures: [
        // Values on the bars. Bar and combo have no data-label colour operation, and the package's
        // dark ink vanishes on a dark card, so in dark they are off.
        measureEntry(catalog, state.measure, 'm', { dataLabels: { visible: !palette.dark } }),
      ],
    },
    sorting: [{ by: 'm', direction: 'desc' }],
    limiting: { topN: { by: 'm', count: config.topN ?? 12, direction: 'desc', showOthers: false } },
    presentation: {
      orientation: config.horizontal ? 'horizontal' : 'vertical',
      legend: { visible: false },
      axes: { dimension: { titleVisible: false }, primaryMeasure: { titleVisible: false } },
    },
  };
};

/**
 * Colours for the page's theme. Nothing inherits the page's CSS, so a dark page needs every label
 * recoloured, and the list is filtered to what the type publishes: an unknown operation fails.
 */
const themeOperations = (type: ChartConfig['type'], palette: Palette): { name: string; payload: unknown }[] => {
  let supported: ReadonlySet<string>;
  try {
    supported = new Set(getVisualizationMetadata(type).operations.names);
  } catch {
    supported = new Set();
  }
  const ops: { name: string; payload: unknown }[] = [];
  const add = (name: string, payload: unknown) => {
    if (supported.has(name)) ops.push({ name, payload });
  };
  for (const axisName of ['dimension', 'primaryMeasure', 'secondaryMeasure']) {
    add('setAxisLabelColor', { axisName, labelColor: palette.muted });
    add('setAxisTitleColor', { axisName, titleColor: palette.muted });
    add('setAxisLineColor', { axisName, lineColor: palette.line });
    add('setAxisTickColor', { axisName, tickColor: palette.line });
  }
  add('setLegendItemLabelFill', palette.ink);
  // One measure, one colour: `perEachMeasure` is ignored by a single-measure bar, which stays on
  // the package's salmon. `single` plus the colour is what both bar and line accept.
  add('setColoringType', 'single');
  add('setColoringColor', palette.accent);
  // `presentation.legend.visible: false` in the definition still drew a one-entry legend.
  add('setLegendEnabled', false);
  add('setTableAllColumnsFontColor', palette.ink);
  add('setTableHeaderFontColor', palette.muted);
  add('setTableHeaderBackgroundColor', palette.surface);
  add('setTableBackgroundColor', palette.surface);
  add('setTableBorderColor', palette.line);
  add('setTableColumnBorderColor', palette.line);
  return ops;
};

/**
 * Bars start at zero.
 *
 * `createDefaultVSpec('bar')` carries no `axisRange`, so the axis is fitted to the data. Sales by
 * category put the axis origin near $880k, and Office Supplies ($0.88M) drew as a one-pixel sliver
 * beside Furniture ($0.94M) — a 7% difference shown as a hundredfold one. The Workbook's own bar preset sets `startsAtZero: true`, the vSpec schema
 * accepts it, but no operation or definition field reaches it — so this one field is set on the
 * compiled vSpec. Remove this when an operation exists.
 */
const startAtZero = (vSpec: object): object => {
  const spec = vSpec as { axes?: { primaryMeasure?: Record<string, unknown> } };
  const primary = spec.axes?.primaryMeasure;
  if (!primary) return vSpec;
  return {
    ...spec,
    axes: { ...spec.axes, primaryMeasure: { ...primary, axisRange: { axisRangeOption: 'auto', startsAtZero: true } } },
  };
};

export interface MountedObject {
  readonly host: HTMLElement;
  /**
   * Compile the current state and show it: mounts the first time, updates in place after.
   * `beforeUpdate` runs in the same tick as the update, after the slow compile.
   */
  render(state: ObjectState, palette: Palette, beforeUpdate?: () => void): Promise<void>;
  /** Apply appearance operations in place, without changing the query. */
  restyle(palette: Palette): Promise<void>;
}

export const createObject = (
  app: AstratoApp,
  runtime: VizRuntime,
  catalog: Catalog,
  config: ChartConfig,
  tableMeasures: readonly MeasureChoice[],
): MountedObject => {
  const host = document.createElement('div');
  host.className = 'object-host';
  let mounted = false;

  const build = async (state: ObjectState, palette: Palette): Promise<object> => {
    const compilation = await compileVisualizationDefinition({
      definition: definitionFor(config, state, catalog, palette, tableMeasures) as never,
      availableFields: [...catalog.availableFields],
      baseVSpec: createDefaultVSpec(config.type),
    });
    if (!compilation.success) {
      throw new Error(`${config.id} did not compile: ${JSON.stringify(compilation.issues)}`);
    }
    const requests: { id: string; name: string; payload: unknown }[] = themeOperations(config.type, palette).map(
      (operation, index) => ({ id: `theme:${index}`, ...operation }),
    );
    if (config.type === 'table') {
      // Headers read the config's labels, not the raw column names ("Order ID" for a count of lines).
      tableMeasures.forEach((measure, index) => {
        const ref = compilation.resolvedRefs[`m${index}`];
        if (ref && measure.label) requests.push({ id: `label:${index}`, name: 'setColumnLabel', payload: { ...ref, label: measure.label } });
      });
      // Per-column widths are accepted and ignored; only the all-columns pair takes effect. Share
      // the card's width out, so a 780px card does not show five 90px columns and white space.
      const axis = config.sparkAxis;
      const sparkKey = axis
        ? catalog.availableFields.find(
            (field) =>
              field.name === axis.field && 'view' in field && field.view === axis.view && (!('kind' in field) || field.kind === 'field'),
          )?.fieldKey
        : undefined;
      (config.sparklines ?? []).forEach((measure, index) => {
        const ref = compilation.resolvedRefs[`s${index}`];
        if (!ref || !sparkKey) return;
        requests.push(
          { id: `spark-label:${index}`, name: 'setColumnLabel', payload: { ...ref, label: measure.label ?? measure.name } },
          { id: `spark-rep:${index}`, name: 'setColumnRepresentation', payload: { ...ref, representation: 'line-chart' } },
          { id: `spark-dim:${index}`, name: 'setColumnMiniChartDimension', payload: { ...ref, key: sparkKey } },
          { id: `spark-col:${index}`, name: 'setColumnMiniChartLineColor', payload: { ...ref, lineColor: palette.accent } },
        );
      });
      const columns = 1 + tableMeasures.length + (config.sparklines?.length ?? 0);
      const width = Math.max(110, Math.floor(((host.clientWidth || 760) - 24) / columns));
      requests.push(
        { id: 'responsive', name: 'setTableAllColumnsResponsiveWidth', payload: false },
        { id: 'width', name: 'setTableAllColumnsWidth', payload: width },
      );
    }
    const measureRef = compilation.resolvedRefs['m'];
    if (config.type === 'line' && measureRef) {
      // A label on each of 48 monthly points is unreadable; the tooltip carries the value.
      requests.push({ id: 'labels', name: 'setMeasureDataLabelsShow', payload: { ...measureRef, show: false } });
    }
    const date = compilation.resolvedRefs['d'];
    if (state.grain && date) {
      // `mode: 'level'` keeps buckets year-aware: 2017-03 and 2018-03 stay two points.
      requests.push({
        id: 'grain',
        name: 'setDimensionTemporalGrouping',
        payload: { ...date, mode: 'level', dateLevel: state.grain },
      });
    }
    const applied = await applyOperations({
      instance: { id: config.id, type: config.type, vSpec: compilation.vSpec as never },
      availableFields: [...catalog.availableFields] as never,
      operationRequests: requests,
      registry,
    });
    // Results come back keyed by request id. A refused operation fails alone and silently, so say so.
    const results = Object.values((applied as { results?: Record<string, { success?: boolean }> }).results ?? {});
    const refused = results.filter((result) => result?.success === false);
    if (refused.length) console.warn(`${config.id}: operations refused`, JSON.stringify(refused));
    return config.type === 'bar' ? startAtZero(applied.vSpec) : applied.vSpec;
  };

  return {
    host,
    async restyle(palette) {
      if (!mounted) return;
      await applyRuntimeOperations({
        runtime,
        instanceId: config.id,
        availableFields: [...catalog.availableFields],
        operationRequests: themeOperations(config.type, palette).map((operation, index) => ({ id: `theme:${index}`, ...operation })),
      });
    },
    async render(state, palette, beforeUpdate) {
      const vSpec = await build(state, palette);
      if (mounted) {
        // The chart shows its own loader while it re-queries; nothing to wait for here.
        beforeUpdate?.();
        runtime.updateInstance(config.id, { vSpec: vSpec as never });
        return;
      }
      runtime.createInstance({
        id: config.id,
        type: config.type,
        groupId: GROUP,
        vSpec: vSpec as never,
        dataBinding: {
          ...app.dataBinding,
          // Without the metadata snapshot a chart cannot check the join graph, and drops every
          // selection from another chart without saying so.
          fieldMetadata: catalog.metadata,
          queryContext: { objectId: config.id },
        } as never,
      });
      mounted = true;
      const handle = await runtime.mount(host, config.id);
      const ready = await Promise.race([
        handle.ready,
        new Promise<{ status: 'timeout' }>((resolve) => window.setTimeout(() => resolve({ status: 'timeout' }), READY_DEADLINE_MS)),
      ]);
      host.dataset.status = String((ready as { status?: string }).status ?? 'rendered');
    },
  };
};
