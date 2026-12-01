/**
 * The Report tab: self-service. A field rail on the left lists every dimension and measure; ticking
 * one adds it to the report as a pill on the bar above. The report is drawn as a table, scatter,
 * bar or line (a mounted Astrato object, so it follows the dashboard's filters), and the same
 * fields can be downloaded as Excel or CSV.
 *
 * Every field offered comes from `config.ts`. Measure order matters for a scatter: the first
 * measure is the horizontal axis, the second the vertical, an optional third the point size.
 */

import { createDefaultVSpec, registry } from '@astrato-io/visualizations';
import { compileVisualizationDefinition } from '@astrato-io/visualizations/definitions';
import { applyOperations } from '@astrato-io/visualizations/operations';

import type { MeasureChoice } from './config';
import type { Catalog } from './fields';
import { shown } from './fields';
import { calculationFor, selectionFilters } from './kpis';
import { measureEntry, READY_DEADLINE_MS, startAtZero, themeOperations, type Palette, type VizRuntime } from './objects';
import { GROUP, type AstratoApp, type SelectionLike } from './runtime';
import { toXlsx, type Table } from './xlsx';

export interface ReportHooks {
  readonly runtime: VizRuntime;
  readonly dimensions: readonly string[];
  readonly measures: readonly MeasureChoice[];
  readonly applied: () => readonly SelectionLike[];
  readonly label: (fieldKey: string, value: string) => string;
  readonly palette: () => Palette;
}

export interface ReportPanel {
  readonly element: HTMLElement;
  /** Called when the tab opens: charts cannot be sized while hidden. */
  show(): void;
}

type Kind = 'table' | 'scatter' | 'bar' | 'line';

/** How many of each a type draws. Picking past a maximum drops the oldest pick instead of refusing. */
const LIMITS: Record<Kind, { readonly dims: readonly [number, number]; readonly measures: readonly [number, number] }> = {
  table: { dims: [0, Infinity], measures: [0, Infinity] },
  // Measure order is the role: x, y, then an optional size.
  scatter: { dims: [1, 2], measures: [2, 3] },
  // One measure: two on one axis would stack units that do not add up.
  bar: { dims: [1, 2], measures: [1, 1] },
  line: { dims: [1, 2], measures: [1, 1] },
};

const KINDS: readonly { readonly id: Kind; readonly label: string }[] = [
  { id: 'table', label: 'Table' },
  { id: 'scatter', label: 'Scatter' },
  { id: 'bar', label: 'Bar' },
  { id: 'line', label: 'Line' },
];

const ROW_LIMIT = 1000;
const EXPORT_LIMIT = 50000;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

/** Semicolons for Excel in comma-decimal locales; text a spreadsheet would run as a formula is defused. */
const csvField = (value: unknown): string => {
  if (typeof value === 'number') return String(value);
  let text = value == null ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[;"\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

const toCsv = (table: Table): string =>
  ['sep=;', table.columns.map(csvField).join(';'), ...table.rows.map((row) => row.map(csvField).join(';'))].join('\r\n') + '\r\n';

const download = (filename: string, blob: Blob): void => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  requestAnimationFrame(() => URL.revokeObjectURL(url));
};

const CHECK = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3.5 8.5 3 3 6-7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';

export const createReport = (app: AstratoApp, catalog: Catalog, hooks: ReportHooks): ReportPanel => {
  const element = el('section', 'report');
  const measureLabel = (measure: MeasureChoice) => measure.label ?? measure.name;

  // ── State ────────────────────────────────────────────────────────────────────────────────
  let kind: Kind = 'table';
  const dims: string[] = [hooks.dimensions[0]!].filter(Boolean);
  const meas: MeasureChoice[] = hooks.measures.slice(0, 2);
  let visible = false;
  let drawn = '';
  let generation = 0;
  let instanceId: string | undefined;

  // ── Top bar: chart type, field pills, actions ────────────────────────────────────────────
  const bar = el('div', 'rp-bar');
  const kindGroup = el('div', 'rp-kinds');
  kindGroup.setAttribute('role', 'tablist');
  kindGroup.setAttribute('aria-label', 'Report type');
  const kindButtons = new Map<Kind, HTMLButtonElement>();
  for (const option of KINDS) {
    const button = el('button', 'rp-kind', option.label);
    button.type = 'button';
    button.setAttribute('role', 'tab');
    button.addEventListener('click', () => {
      kind = option.id;
      fit();
      update();
    });
    kindGroup.append(button);
    kindButtons.set(option.id, button);
  }
  const pills = el('div', 'rp-pills');
  const actions = el('div', 'rp-actions');
  const clear = el('button', 'rp-btn', 'Clear');
  const xlsx = el('button', 'rp-btn rp-btn--primary', 'Export to Excel');
  const csv = el('button', 'rp-btn', 'Export CSV');
  clear.type = xlsx.type = csv.type = 'button';
  actions.append(clear, xlsx, csv);
  bar.append(kindGroup, pills, actions);

  // ── Left rail: searchable dimension and measure lists ────────────────────────────────────
  const rail = el('aside', 'rp-rail');
  const section = (title: string, names: readonly string[], isOn: (name: string) => boolean, toggle: (name: string) => void, text: (name: string) => string) => {
    const box = el('div', 'rp-section');
    const head = el('div', 'rp-section-head');
    const heading = el('h3');
    const search = el('input', 'rp-search');
    search.type = 'search';
    search.placeholder = `Search ${title.toLowerCase()}`;
    search.setAttribute('aria-label', `Search ${title.toLowerCase()}`);
    head.append(heading, search);
    const list = el('ul', 'rp-list');
    const rows = names.map((name) => {
      const item = el('li');
      const button = el('button', 'rp-item');
      button.type = 'button';
      button.append(el('span', 'rp-item-text', text(name)), el('span', 'rp-tick'));
      button.addEventListener('click', () => toggle(name));
      item.append(button);
      list.append(item);
      return { name, item, button };
    });
    const filter = () => {
      const q = search.value.trim().toLowerCase();
      for (const row of rows) row.item.hidden = q !== '' && !text(row.name).toLowerCase().includes(q);
    };
    search.addEventListener('input', filter);
    box.append(head, list);
    return {
      box,
      sync() {
        let on = 0;
        for (const row of rows) {
          const selected = isOn(row.name);
          if (selected) on += 1;
          row.button.setAttribute('aria-pressed', String(selected));
          row.button.querySelector('.rp-tick')!.innerHTML = selected ? CHECK : '';
        }
        heading.textContent = `${title} (${on}/${rows.length})`;
      },
    };
  };
  const dimSection = section(
    'Dimensions',
    hooks.dimensions,
    (name) => dims.includes(name),
    (name) => {
      const at = dims.indexOf(name);
      if (at === -1) {
        dims.push(name);
        while (dims.length > LIMITS[kind].dims[1]) dims.shift();
      } else dims.splice(at, 1);
      update();
    },
    shown,
  );
  const measSection = section(
    'Measures',
    hooks.measures.map((m) => m.name),
    (name) => meas.some((m) => m.name === name),
    (name) => {
      const at = meas.findIndex((m) => m.name === name);
      if (at === -1) {
        meas.push(hooks.measures.find((m) => m.name === name)!);
        while (meas.length > LIMITS[kind].measures[1]) meas.shift();
      } else meas.splice(at, 1);
      update();
    },
    (name) => measureLabel(hooks.measures.find((m) => m.name === name)!),
  );
  rail.append(dimSection.box, measSection.box);

  // ── Main: title and the object ───────────────────────────────────────────────────────────
  const main = el('div', 'rp-main');
  const title = el('h2', 'rp-title');
  const note = el('p', 'rp-note');
  note.setAttribute('role', 'status');
  const stage = el('div', 'rp-stage');
  main.append(title, note, stage);

  element.append(bar, el('div', 'rp-body'));
  element.querySelector('.rp-body')!.append(rail, main);

  // ── The object ───────────────────────────────────────────────────────────────────────────
  const definition = (): Record<string, unknown> => {
    const dimEntries = dims.map((name, index) => ({ ref: `d${index}`, fieldKey: catalog.dimension(name).key, showNullValues: false }));
    const measEntries = meas.map((measure, index) => measureEntry(catalog, measure, `m${index}`));
    const first = measEntries[0]?.ref;
    if (kind === 'table') {
      return {
        version: 1,
        type: 'table',
        data: {
          structure: 'normal',
          columns: [
            ...dimEntries.map((entry) => ({ ...entry, role: 'dimension' })),
            ...measEntries.map((entry) => ({ ...entry, role: 'measure' })),
          ],
        },
        ...(first ? { sorting: [{ by: first, direction: 'desc' }] } : {}),
        limiting: { queryLimit: ROW_LIMIT },
      };
    }
    const base = {
      version: 1,
      type: kind,
      data: { dimensions: dimEntries, measures: measEntries },
      limiting: { queryLimit: kind === 'bar' ? 50 : ROW_LIMIT },
    };
    if (kind === 'line') return { ...base, sorting: [{ by: 'd0', direction: 'asc' }], presentation: { legend: { visible: false } } };
    if (kind === 'bar') {
      return {
        ...base,
        sorting: first ? [{ by: first, direction: 'desc' }] : [],
        presentation: { legend: { visible: false }, orientation: 'vertical' },
      };
    }
    return { ...base, presentation: { legend: { visible: false } } };
  };

  const tearDown = () => {
    if (instanceId) {
      try {
        hooks.runtime.removeInstance(instanceId);
      } catch (error) {
        console.warn('Could not remove the report object', error);
      }
      instanceId = undefined;
    }
    stage.replaceChildren();
  };

  const labelOf = (name: string) => shown(name);

  const draw = async () => {
    const request = ++generation;
    const limit = LIMITS[kind];
    const problem =
      dims.length < limit.dims[0] || meas.length < limit.measures[0]
        ? `Add ${dims.length < limit.dims[0] ? 'a dimension' : 'a measure'} to draw this ${kind}.`
        : dims.length + meas.length === 0
          ? 'Pick fields from the lists to build a report.'
          : undefined;
    if (problem) {
      tearDown();
      drawn = '';
      note.textContent = problem;
      return;
    }
    const signature = JSON.stringify([kind, dims, meas.map((m) => m.name)]);
    if (signature === drawn) return;
    note.textContent = '';
    try {
      const compilation = await compileVisualizationDefinition({
        definition: definition() as never,
        availableFields: [...catalog.availableFields],
        baseVSpec: createDefaultVSpec(kind),
      });
      if (request !== generation) return;
      if (!compilation.success) throw new Error(JSON.stringify(compilation.issues));
      const requests = themeOperations(kind, hooks.palette()).map((operation, index) => ({ id: `theme:${index}`, ...operation }));
      if (kind === 'table') {
        dims.forEach((name, index) => {
          const ref = compilation.resolvedRefs[`d${index}`];
          if (ref) requests.push({ id: `label:d${index}`, name: 'setColumnLabel', payload: { ...ref, label: labelOf(name) } });
        });
        meas.forEach((measure, index) => {
          const ref = compilation.resolvedRefs[`m${index}`];
          if (ref) requests.push({ id: `label:m${index}`, name: 'setColumnLabel', payload: { ...ref, label: measureLabel(measure) } });
        });
        const width = Math.max(120, Math.floor(((stage.clientWidth || 900) - 24) / (dims.length + meas.length)));
        requests.push(
          { id: 'responsive', name: 'setTableAllColumnsResponsiveWidth', payload: false },
          { id: 'width', name: 'setTableAllColumnsWidth', payload: width },
        );
      }
      const applied = await applyOperations({
        instance: { id: 'report', type: kind, vSpec: compilation.vSpec as never },
        operationRequests: requests,
        registry,
      });
      if (request !== generation) return;
      const vSpec = kind === 'bar' ? startAtZero(applied.vSpec) : applied.vSpec;

      tearDown();
      instanceId = `report-${kind}-${request}`;
      const host = el('div', 'object-host');
      stage.append(host);
      hooks.runtime.createInstance({
        id: instanceId,
        type: kind,
        groupId: GROUP,
        vSpec: vSpec as never,
        dataBinding: { ...app.dataBinding, fieldMetadata: catalog.metadata, queryContext: { objectId: instanceId } } as never,
      } as never);
      const handle = await hooks.runtime.mount(host, instanceId);
      drawn = signature;
      await Promise.race([handle.ready, new Promise((resolve) => window.setTimeout(resolve, READY_DEADLINE_MS))]);
    } catch (error) {
      console.error('Report failed', error);
      if (request === generation) note.textContent = 'The report could not be drawn. Try different fields.';
    }
  };

  /** On a change of type: drop what it cannot draw (oldest first), and add what it needs. */
  const fit = () => {
    const limit = LIMITS[kind];
    while (dims.length > limit.dims[1]) dims.shift();
    while (meas.length > limit.measures[1]) meas.shift();
    for (const name of hooks.dimensions) {
      if (dims.length >= limit.dims[0]) break;
      if (!dims.includes(name)) dims.push(name);
    }
    for (const measure of hooks.measures) {
      if (meas.length >= limit.measures[0]) break;
      if (!meas.some((m) => m.name === measure.name)) meas.push(measure);
    }
  };

  // ── Pills, chips, title ──────────────────────────────────────────────────────────────────
  const pill = (text: string, className: string, remove: () => void, hint?: string) => {
    const node = el('span', `rp-pill ${className}`);
    node.append(el('span', 'rp-pill-text', text));
    if (hint) node.append(el('span', 'rp-pill-hint', hint));
    const x = el('button', 'rp-pill-x', '×');
    x.type = 'button';
    x.setAttribute('aria-label', `Remove ${text}`);
    x.addEventListener('click', remove);
    node.append(x);
    return node;
  };

  const AXES = ['X', 'Y', 'Size'];
  const update = () => {
    pills.replaceChildren(
      ...dims.map((name) => pill(labelOf(name), 'rp-pill--dim', () => (dims.splice(dims.indexOf(name), 1), update()))),
      ...meas.map((measure, index) =>
        pill(measureLabel(measure), 'rp-pill--measure', () => (meas.splice(index, 1), update()), kind === 'scatter' ? AXES[index] : undefined),
      ),
    );
    for (const option of KINDS) {
      const button = kindButtons.get(option.id)!;
      button.setAttribute('aria-selected', String(option.id === kind));
    }
    dimSection.sync();
    measSection.sync();
    const empty = dims.length + meas.length === 0;
    xlsx.disabled = csv.disabled = empty || dims.length === 0 || meas.length === 0;
    clear.disabled = empty;
    title.textContent = empty
      ? 'Pick fields from the lists to build a report'
      : `${meas.map(measureLabel).join(', ') || 'Report'}${dims.length ? ` by ${dims.map(labelOf).join(', ')}` : ''}`;
    if (visible) void draw();
  };

  clear.addEventListener('click', () => {
    dims.length = 0;
    meas.length = 0;
    update();
  });

  // ── Export: the same fields as one engine query ──────────────────────────────────────────
  const fetchTable = async (): Promise<Table> => {
    const fields = dims.map((name) => catalog.dimension(name));
    const result = (await app.client.hostServices.engine.getData({
      semanticLayerId: app.dataBinding.semanticLayerId,
      query: {
        dimensions: fields.map((field) => (field.bucketing ? { itemKey: field.key } : { fieldKey: field.column ?? field.key })),
        calculations: meas.map((measure, index) => calculationFor(catalog.measure(measure.name), `m${index}`, measure.aggregation)),
        filters: selectionFilters(hooks.applied()),
        orders: [{ columnIdx: fields.length, direction: 'desc' }],
        limit: EXPORT_LIMIT,
      },
    } as never)) as { response?: { data?: Record<string, unknown[]> | unknown[][] } };
    const data = result.response?.data ?? [];
    const raw = (Array.isArray(data) ? data : Object.values(data)).filter(Array.isArray) as unknown[][];
    return {
      columns: [...dims.map(labelOf), ...meas.map(measureLabel)],
      rows: raw.map((row) =>
        row.map((cell, index) => {
          if (index < fields.length) {
            const field = fields[index]!;
            return hooks.label(field.column ?? field.key, cell == null ? '' : String(cell));
          }
          const n = cell === null || cell === undefined || cell === '' ? NaN : Number(cell);
          return Number.isFinite(n) ? n : null;
        }),
      ),
    };
  };

  const exportAs = async (format: 'xlsx' | 'csv') => {
    note.textContent = 'Preparing the file…';
    try {
      const table = await fetchTable();
      const name = `airbnb-report-${new Date().toISOString().slice(0, 10)}`;
      if (format === 'xlsx') download(`${name}.xlsx`, toXlsx(table));
      else download(`${name}.csv`, new Blob([`﻿${toCsv(table)}`], { type: 'text/csv;charset=utf-8' }));
      note.textContent = `Downloaded ${table.rows.length.toLocaleString('en-US')} rows.`;
    } catch (error) {
      console.error('Export failed', error);
      note.textContent = 'The export failed. Try fewer fields.';
    }
  };
  xlsx.addEventListener('click', () => void exportAs('xlsx'));
  csv.addEventListener('click', () => void exportAs('csv'));

  update();
  return {
    element,
    show() {
      visible = true;
      void draw();
    },
  };
};
