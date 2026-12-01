/**
 * "Ask your data": a chat with an OpenAI model that answers from the semantic layer.
 *
 * The model is called from the browser through the official OpenAI client, pointed at the dev
 * server's `/_openai` route (vite.config.ts), which adds the API key; the key never reaches the
 * page. The model cannot see the data itself. It calls tools, and the tools run here, through the Astrato SDK's
 * engine, with the dashboard's applied selections as filters:
 *
 *   query_data             one app query: dimensions × measures, filtered, sorted, limited
 *   distinct_values        a field's values with a listing count, to filter by exact values
 *   set_dashboard_filter   select values on the page (every chart, KPI and the map follow)
 *   clear_dashboard_filters
 *
 * A query can ask to be shown: its result is drawn in the chat as an IBCS bar chart or a table.
 * The fields on offer are the config's, not the whole layer's, so every name the model sees is one the
 * app has already checked resolves and joins.
 */

import OpenAI from 'openai';
import type {
  ChatCompletionFunctionTool,
  ChatCompletionMessageFunctionToolCall,
  ChatCompletionMessageParam,
} from 'openai/resources/chat/completions';

import type { ExplorerConfig, MeasureChoice } from './config';
import { shown, type Catalog, type ResolvedField } from './fields';
import { bucketOf, number, periodLabel, unitOf } from './ibcs';
import { calculationFor, selectionFilters } from './kpis';
import { selectionKey, type AstratoApp, type SelectionLike } from './runtime';

/** Override with VITE_OPENAI_MODEL in .env.local. */
const MODEL = import.meta.env.VITE_OPENAI_MODEL || 'gpt-5.5';
const MAX_ROWS = 200;
/** Tool calls per question before the chat stops and says so. */
const MAX_STEPS = 12;

export interface ChatHooks {
  applied(): readonly SelectionLike[];
  label(fieldKey: string, value: string): string;
  /** How the applied selections read, as the filter chips say it. */
  describeApplied(): string;
  select(fieldKey: string, values: readonly (string | number)[], operator: 'inList' | 'between'): void;
  clearField(fieldKey: string): void;
  clearAll(): void;
}

export interface Chat {
  readonly button: HTMLButtonElement;
  /** Run one tool as the model would, from the console: `__explorer.chat.run('query_data', {...})`. */
  run(name: string, input: Record<string, unknown>): Promise<string>;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const SPARKLE =
  'M12 3l1.8 4.9L18.7 9.7l-4.9 1.8L12 16.4l-1.8-4.9L5.3 9.7l4.9-1.8L12 3zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15z';
const icon = (path: string, className: string) => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', className);
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', path);
  svg.append(p);
  return svg;
};

/** Just enough Markdown for an answer: paragraphs, bullets, bold and code. Text is never HTML. */
const renderMarkdown = (text: string): HTMLElement => {
  const root = el('div', 'chat-md');
  const inline = (line: string, into: HTMLElement) => {
    for (const part of line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g)) {
      if (!part) continue;
      if (part.startsWith('**') && part.endsWith('**')) into.append(el('strong', undefined, part.slice(2, -2)));
      else if (part.startsWith('`') && part.endsWith('`')) into.append(el('code', undefined, part.slice(1, -1)));
      else into.append(part);
    }
  };
  let list: HTMLElement | undefined;
  for (const raw of text.split('\n')) {
    const line = raw.trimEnd();
    const bullet = /^\s*(?:[-*]|\d+\.)\s+(.*)$/.exec(line);
    if (bullet) {
      if (!list) root.append((list = el(/^\s*\d/.test(line) ? 'ol' : 'ul')));
      const item = el('li');
      inline(bullet[1]!, item);
      list.append(item);
      continue;
    }
    list = undefined;
    if (!line.trim()) continue;
    const heading = /^#{1,4}\s+(.*)$/.exec(line);
    const p = el(heading ? 'h4' : 'p');
    inline(heading ? heading[1]! : line, p);
    root.append(p);
  }
  return root;
};

// ── What the model may ask for ───────────────────────────────────────────────────────────────────
interface Filter {
  field: string;
  values?: string[];
  min?: number;
  max?: number;
}
interface QueryInput {
  dimensions?: string[];
  measures: string[];
  date_grain?: 'year' | 'quarter' | 'month';
  filters?: Filter[];
  sort?: 'desc' | 'asc' | 'dimension';
  limit?: number;
  ignore_dashboard_filters?: boolean;
  show?: 'bar' | 'table' | 'none';
  title?: string;
}

const filterSchema = {
  type: 'object',
  properties: {
    field: { type: 'string', description: 'A dimension name from the field list.' },
    values: { type: 'array', items: { type: 'string' }, description: 'Keep rows with any of these exact values.' },
    min: { type: 'number', description: 'Numeric fields: lowest value kept (inclusive).' },
    max: { type: 'number', description: 'Numeric fields: highest value kept (inclusive).' },
  },
  required: ['field'],
  additionalProperties: false,
} as const;

const TOOL_SPECS: { name: string; description: string; parameters: Record<string, unknown> }[] = [
  {
    name: 'query_data',
    description:
      'Run one aggregate query on the Airbnb semantic layer and get the rows back. Group by up to two dimensions (or none, for totals) and compute one to four measures. The dashboard\'s current filters apply unless ignore_dashboard_filters is true. Use show="bar" or "table" to draw the result for the user in the chat; draw the one result that answers the question, not every intermediate query.',
    parameters: {
      type: 'object',
      properties: {
        dimensions: { type: 'array', items: { type: 'string' }, maxItems: 2, description: 'Dimension names from the field list. Empty or omitted for grand totals.' },
        measures: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 4, description: 'Measure names from the field list.' },
        date_grain: { type: 'string', enum: ['year', 'quarter', 'month'], description: 'Required when grouping by a date dimension.' },
        filters: { type: 'array', items: filterSchema, description: 'Extra filters for this query only; they do not change the dashboard.' },
        sort: { type: 'string', enum: ['desc', 'asc', 'dimension'], description: 'By the first measure (desc, the default, or asc), or by the first dimension (dimension; use it for dates and ordered buckets).' },
        limit: { type: 'integer', minimum: 1, maximum: MAX_ROWS, description: 'Rows to return (default 25).' },
        ignore_dashboard_filters: { type: 'boolean', description: 'Query all listings, not only those the dashboard is filtered to.' },
        show: { type: 'string', enum: ['bar', 'table', 'none'], description: 'Draw the result in the chat: bar for one dimension ranked by a measure, table for several measures or two dimensions.' },
        title: { type: 'string', description: 'The chart or table title when shown, e.g. "Avg price by room type".' },
      },
      required: ['measures'],
      additionalProperties: false,
    },
  },
  {
    name: 'distinct_values',
    description: 'List the values of a dimension, most listings first, with the listing count of each. Use it to find the exact spelling before filtering, or to see what a field holds.',
    parameters: {
      type: 'object',
      properties: {
        field: { type: 'string', description: 'A dimension name from the field list.' },
        contains: { type: 'string', description: 'Only values containing this text (case-insensitive).' },
        limit: { type: 'integer', minimum: 1, maximum: MAX_ROWS, description: 'Values to return (default 50).' },
      },
      required: ['field'],
      additionalProperties: false,
    },
  },
  {
    name: 'set_dashboard_filter',
    description:
      'Filter the whole dashboard (every chart, the KPIs and the map) on one field, replacing any filter already on that field. Only when the user asks to filter, show or focus the dashboard on something; answering a question never needs it.',
    parameters: filterSchema,
  },
  {
    name: 'clear_dashboard_filters',
    description: 'Remove the dashboard filter on one field, or every dashboard filter when no field is given.',
    parameters: {
      type: 'object',
      properties: { field: { type: 'string', description: 'The field whose filter to remove. Omit to remove all.' } },
      additionalProperties: false,
    },
  },
];

const TOOLS: ChatCompletionFunctionTool[] = TOOL_SPECS.map((spec) => ({ type: 'function', function: spec }));

export const createChat = (app: AstratoApp, catalog: Catalog, config: ExplorerConfig, hooks: ChatHooks): Chat => {
  // ── The fields on offer ──────────────────────────────────────────────────────────────────────
  const measures = new Map<string, MeasureChoice>();
  const offerMeasure = (m: MeasureChoice) => {
    if (!measures.has(m.label ?? m.name)) measures.set(m.label ?? m.name, m);
  };
  config.measures.forEach(offerMeasure);
  config.kpis.forEach((kpi) => typeof kpi !== 'string' && offerMeasure(kpi));
  config.tabs.forEach((tab) => tab.charts.forEach((chart) => chart.measure && offerMeasure(chart.measure)));

  const dateFields = new Set(config.tabs.flatMap((tab) => tab.charts.filter((chart) => chart.grains).map((chart) => chart.dimension)));
  const dimensionNames = [
    ...new Set([
      ...config.drillable,
      ...dateFields,
      ...(config.filters ? [config.filters.roomType, ...config.filters.rooms.map((room) => room.field), ...config.filters.booking.map((option) => option.field)] : []),
      ...(config.rangeFilter ? [config.rangeFilter.field] : []),
      ...Object.keys(config.valueLabels),
    ]),
  ].filter((name) => catalog.hasDimension(name));
  /** What the model calls a dimension (`Room Type`) and what config.ts does (`Room Type (Listings)`). */
  const dimensionByShown = new Map(dimensionNames.map((name) => [shown(name).toLowerCase(), name]));
  const resolveDimension = (name: string): { name: string; field: ResolvedField } => {
    const configName = dimensionByShown.get(name.trim().toLowerCase()) ?? dimensionNames.find((candidate) => candidate === name);
    if (!configName) throw new Error(`Unknown dimension "${name}". Use one of: ${dimensionNames.map(shown).join(', ')}.`);
    return { name: configName, field: catalog.dimension(configName) };
  };
  const resolveMeasure = (name: string): MeasureChoice => {
    const wanted = name.trim().toLowerCase();
    const found = [...measures.entries()].find(([label, m]) => label.toLowerCase() === wanted || m.name.toLowerCase() === wanted)?.[1];
    if (!found) throw new Error(`Unknown measure "${name}". Use one of: ${[...measures.keys()].join(', ')}.`);
    return found;
  };

  const fieldList = [
    'Dimensions (group by and filter on these):',
    ...dimensionNames.map((name) => {
      const field = catalog.dimension(name);
      const notes = [
        dateFields.has(name) ? 'date; needs date_grain' : '',
        field.bucketing ? `price buckets of ${field.bucketing.buckets} from ${field.bucketing.minValue} to ${field.bucketing.maxValue}; filter on "${shown(config.rangeFilter?.field ?? name)}" with min/max instead` : '',
        config.valueLabels[name] ? `values ${Object.entries(config.valueLabels[name]!).map(([raw, label]) => `"${raw}" = ${label}`).join(', ')}` : '',
        name === config.rangeFilter?.field ? 'nightly price in $, numeric; filter with min/max' : '',
      ].filter(Boolean);
      return `- ${shown(name)}${notes.length ? ` (${notes.join('; ')})` : ''}`;
    }),
    'Measures:',
    ...[...measures.entries()].map(([label, m]) => `- ${label} (unit: ${unitOf(m) || 'none'}${m.aggregation ? `, ${m.aggregation.toLowerCase()} per listing` : ''})`),
  ].join('\n');

  const system = [
    `You are the data assistant inside "${config.entity} ${config.title}", a dashboard of Airbnb listings in Boston (listings, prices, guest ratings, availability and reviews, 2009–2016).`,
    'Answer questions about this data. You cannot see the data directly: every number you state must come from a tool result in this conversation. Never estimate or invent figures; if a question cannot be answered from these fields, say so and suggest the nearest question that can.',
    '',
    fieldList,
    '',
    'How to work:',
    '- The dashboard\'s current filters arrive with each question in <dashboard_filters>. Queries respect them by default; say when an answer is filtered, and use ignore_dashboard_filters only when the user asks about all listings.',
    '- "# Listings" counts distinct listings. Avg price, Rating and Nights free are per-listing averages; Reviews counts reviews.',
    '- Check exact values with distinct_values before filtering on text you are unsure of.',
    '- Draw the result that answers the question (show="bar" or "table"), then give the answer in two to four short sentences or a few bullets: lead with the finding, name the unit, and point out what stands out (the largest, the smallest, a gap). No preamble.',
    '- Only change the dashboard (set_dashboard_filter, clear_dashboard_filters) when the user asks to filter or focus it.',
  ].join('\n');

  // Browser client: the dev server's /_openai route holds the real key (vite.config.ts).
  const client = new OpenAI({
    baseURL: `${location.origin}/_openai/v1`,
    apiKey: 'held-by-the-dev-server',
    dangerouslyAllowBrowser: true,
    maxRetries: 1,
  });
  const history: ChatCompletionMessageParam[] = [{ role: 'system', content: system }];

  // ── Running the tools ────────────────────────────────────────────────────────────────────────
  const getData = async (query: object): Promise<unknown[][]> => {
    const result = (await app.client.hostServices.engine.getData({
      semanticLayerId: app.dataBinding.semanticLayerId,
      query,
    } as never)) as { response?: { data?: Record<string, unknown[]> | unknown[][] } };
    const data = result.response?.data ?? [];
    return (Array.isArray(data) ? data : Object.values(data)) as unknown[][];
  };

  /** A dimension as a query groups by it: a binned one by its item, the rest by their column. */
  const groupBy = (name: string, field: ResolvedField, grain: QueryInput['date_grain']) => {
    if (field.bucketing) return { itemKey: field.key };
    const isDate = dateFields.has(name);
    if (isDate && !grain) throw new Error(`${shown(name)} is a date: give date_grain (year, quarter or month).`);
    return { fieldKey: field.column ?? field.key, ...(isDate && grain ? { dateLevel: grain } : {}) };
  };

  /** A filter as a selection: exact values of the column, or a range of a numeric one. */
  const asSelection = (filter: Filter): { fieldKey: string; values: (string | number)[]; operator: 'inList' | 'between' } => {
    const { field } = resolveDimension(filter.field);
    const fieldKey = field.column ?? field.key;
    if (field.bucketing) throw new Error(`Filter prices with "${shown(config.rangeFilter?.field ?? filter.field)}" and min/max, not the buckets.`);
    if (filter.min !== undefined || filter.max !== undefined) {
      // Open ends: the numeric fields on offer (prices, counts) start at zero; the top reads as "$150+".
      return { fieldKey, values: [filter.min ?? 0, filter.max ?? 1_000_000_000], operator: 'between' };
    }
    if (!filter.values?.length) throw new Error(`Filter on ${filter.field} needs values, or min and/or max.`);
    return { fieldKey, values: filter.values.map(String), operator: 'inList' };
  };

  interface Result {
    columns: { label: string; unit?: string; measure?: MeasureChoice }[];
    rows: (string | number | null)[][];
    truncated: boolean;
  }

  const runQuery = async (input: QueryInput): Promise<Result> => {
    const dims = (input.dimensions ?? []).map(resolveDimension);
    const ms = input.measures.map(resolveMeasure);
    const extra = (input.filters ?? []).map(asSelection);
    const applied = input.ignore_dashboard_filters ? [] : hooks.applied();
    const limit = Math.min(input.limit ?? 25, MAX_ROWS);
    const sort = input.sort ?? (dims.some((d) => dateFields.has(d.name) || d.field.bucketing) ? 'dimension' : 'desc');
    const raw = await getData({
      dimensions: dims.map((d) => groupBy(d.name, d.field, input.date_grain)),
      calculations: ms.map((m, i) => calculationFor(catalog.measure(m.name), `m${i}`, m.aggregation)),
      filters: selectionFilters([...applied, ...extra]),
      ...(dims.length ? { orders: [sort === 'dimension' ? { columnIdx: 0, direction: 'asc' } : { columnIdx: dims.length, direction: sort }] } : {}),
      limit: limit + 1,
    });
    const rows = raw.slice(0, limit).map((row) => [
      ...dims.map((d, i) => {
        const value = row[i];
        if (value === null || value === undefined || value === '') return '(none)';
        if (d.field.bucketing) return bucketOf(d.field.bucketing, Number(value)).label;
        if (dateFields.has(d.name) && input.date_grain) return periodLabel(Number(value), input.date_grain);
        return hooks.label(d.field.column ?? d.field.key, String(value));
      }),
      ...ms.map((_, i) => {
        const value = row[dims.length + i];
        const n = value === null || value === undefined || value === '' ? NaN : Number(value);
        return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
      }),
    ]);
    return {
      columns: [...dims.map((d) => ({ label: shown(d.name) })), ...ms.map((m) => ({ label: m.label ?? m.name, unit: unitOf(m), measure: m }))],
      rows,
      truncated: raw.length > limit,
    };
  };

  const runTool = async (name: string, input: Record<string, unknown>, answer: HTMLElement, status: (text: string) => void): Promise<string> => {
    switch (name) {
      case 'query_data': {
        const q = input as unknown as QueryInput;
        if (!Array.isArray(q.measures) || q.measures.length === 0) throw new Error('measures is required.');
        status(`Querying ${q.measures.join(', ')}${q.dimensions?.length ? ` by ${q.dimensions.join(' and ')}` : ''}…`);
        const result = await runQuery(q);
        if (q.show && q.show !== 'none' && result.rows.length) answer.append(drawResult(result, q));
        return JSON.stringify({
          columns: result.columns.map((c) => (c.unit ? `${c.label} (${c.unit})` : c.label)),
          rows: result.rows,
          row_count: result.rows.length,
          truncated: result.truncated,
          dashboard_filters: q.ignore_dashboard_filters ? 'ignored' : hooks.describeApplied(),
        });
      }
      case 'distinct_values': {
        const field = String(input.field ?? '');
        status(`Looking up ${field} values…`);
        const { name, field: resolved } = resolveDimension(field);
        const listings = [...measures.values()].find((m) => m.name === config.filters?.countBy.name) ?? [...measures.values()][0]!;
        const raw = await getData({
          dimensions: [groupBy(name, resolved, dateFields.has(name) ? 'year' : undefined)],
          calculations: [calculationFor(catalog.measure(listings.name), 'n', listings.aggregation)],
          orders: [{ columnIdx: 1, direction: 'desc' }],
          limit: 2000,
        });
        const contains = typeof input.contains === 'string' ? input.contains.toLowerCase() : '';
        const values = raw
          .filter((row) => row[0] !== null && row[0] !== '')
          .map((row) => ({ value: String(row[0]), listings: Number(row[1]) || 0 }))
          .filter((row) => !contains || row.value.toLowerCase().includes(contains))
          .slice(0, Math.min(Number(input.limit) || 50, MAX_ROWS));
        return JSON.stringify({ field: shown(name), values });
      }
      case 'set_dashboard_filter': {
        const selection = asSelection(input as unknown as Filter);
        status(`Filtering the dashboard on ${String(input.field)}…`);
        hooks.select(selection.fieldKey, selection.values, selection.operator);
        return JSON.stringify({ ok: true, dashboard_filters: hooks.describeApplied() });
      }
      case 'clear_dashboard_filters': {
        if (typeof input.field === 'string' && input.field) {
          const { field } = resolveDimension(input.field);
          hooks.clearField(field.column ?? field.key);
        } else hooks.clearAll();
        return JSON.stringify({ ok: true, dashboard_filters: hooks.describeApplied() });
      }
      default:
        throw new Error(`No tool named ${name}.`);
    }
  };

  // ── Drawing a result: IBCS, on brand, as the Overview charts are ─────────────────────────────
  const drawResult = (result: Result, q: QueryInput): HTMLElement => {
    const figure = el('figure', 'chat-figure ib');
    const measure = result.columns.find((c) => c.measure);
    const dims = result.columns.filter((c) => !c.measure);
    const caption = el('figcaption', 'chat-figure-title');
    caption.append(el('strong', undefined, q.title ?? `${measure?.label ?? ''}${dims.length ? ` by ${dims.map((d) => d.label.toLowerCase()).join(' and ')}` : ''}`));
    if (measure?.unit && (q.show === 'bar' || result.columns.length === 2)) caption.append(` in ${measure.unit}`);
    figure.append(caption);
    const barable = q.show === 'bar' && dims.length === 1 && measure;
    if (barable) {
      const index = result.columns.indexOf(measure);
      const values = result.rows.map((row) => (typeof row[index] === 'number' ? (row[index] as number) : null));
      const max = Math.max(0, ...values.map((v) => v ?? 0)) || 1;
      const list = el('div', 'ib-rows chat-rows');
      result.rows.forEach((row, i) => {
        const item = el('div', 'ib-row');
        const track = el('span', 'ib-track');
        const bar = el('span', 'ib-bar');
        const width = ((values[i] ?? 0) / max) * 80;
        bar.style.width = `${width}%`;
        const value = el('span', 'ib-value', number(values[i] ?? null, measure.measure!.format));
        value.style.left = `${width}%`;
        track.append(bar, value);
        item.append(el('span', 'ib-label', String(row[0])), track);
        list.append(item);
      });
      figure.append(list);
    } else {
      const wrap = el('div', 'chat-table-wrap');
      const table = el('table', 'ib-table');
      const head = el('tr');
      for (const column of result.columns) {
        const th = el('th', column.measure ? 'ib-th-num' : 'ib-th-dim');
        th.append(el('span', undefined, column.label));
        if (column.unit) th.append(el('span', 'ib-unit', `in ${column.unit}`));
        head.append(th);
      }
      const thead = el('thead');
      thead.append(head);
      const tbody = el('tbody');
      for (const row of result.rows) {
        const tr = el('tr');
        row.forEach((cell, i) => {
          const column = result.columns[i]!;
          tr.append(el('td', column.measure ? 'ib-td-num' : 'ib-td-dim', column.measure ? number(cell as number | null, column.measure.format) : String(cell)));
        });
        tbody.append(tr);
      }
      table.append(thead, tbody);
      wrap.append(table);
      figure.append(wrap);
    }
    if (result.truncated) figure.append(el('p', 'chat-note', `First ${result.rows.length} rows.`));
    return figure;
  };

  // ── The panel ────────────────────────────────────────────────────────────────────────────────
  const button = el('button', 'filters-button chat-button');
  button.type = 'button';
  button.append(icon(SPARKLE, 'chat-button-icon'), el('span', undefined, 'Ask'));

  const panel = el('aside', 'chat');
  panel.setAttribute('aria-label', 'Ask your data');
  panel.hidden = true;
  const head = el('header', 'chat-head');
  const titleBox = el('div');
  titleBox.append(el('h2', 'chat-title', 'Ask your data'), el('p', 'chat-sub', `AI answers from ${config.entity}'s semantic layer, within your filters`));
  const close = el('button', 'modal-close chat-close');
  close.type = 'button';
  close.setAttribute('aria-label', 'Close');
  close.textContent = '×';
  head.append(titleBox, close);
  const log = el('div', 'chat-log');
  log.setAttribute('role', 'log');
  log.setAttribute('aria-live', 'polite');
  const suggestions = el('div', 'chat-suggestions');
  for (const prompt of [
    'Which neighbourhoods are the most expensive?',
    'How do ratings compare between superhosts and other hosts?',
    'How has the number of reviews grown each year?',
    'Show only entire homes under $150',
  ]) {
    const chip = el('button', 'chat-suggestion', prompt);
    chip.type = 'button';
    chip.addEventListener('click', () => void ask(prompt));
    suggestions.append(chip);
  }
  const form = el('form', 'chat-form');
  const input = el('textarea', 'chat-input');
  input.rows = 1;
  input.placeholder = 'Ask about listings, prices, ratings…';
  input.setAttribute('aria-label', 'Your question');
  const send = el('button', 'chat-send');
  send.type = 'submit';
  send.setAttribute('aria-label', 'Send');
  send.textContent = '↑';
  form.append(input, send);
  panel.append(head, log, suggestions, form);
  document.body.append(panel);

  const toggle = (open: boolean) => {
    panel.hidden = !open;
    button.classList.toggle('is-active', open);
    document.documentElement.classList.toggle('has-chat', open);
    if (open) input.focus();
  };
  button.addEventListener('click', () => toggle(panel.hidden));
  close.addEventListener('click', () => toggle(false));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !panel.hidden && panel.contains(document.activeElement)) toggle(false);
  });
  input.addEventListener('input', () => {
    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight, 140)}px`;
  });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      form.requestSubmit();
    }
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const text = input.value.trim();
    if (text) void ask(text);
  });

  const scroll = () => (log.scrollTop = log.scrollHeight);
  let busy = false;

  const failure = (error: unknown): string => {
    if (error instanceof OpenAI.APIError) {
      if (error.code === 'no_api_key') return 'Add OPENAI_API_KEY to airbnb-explorer/.env.local and restart astrato dev.';
      if (error.status === 404) return 'The chat needs the astrato dev server: it holds the OpenAI API key, and a published app has no server.';
      if (error instanceof OpenAI.AuthenticationError) return 'The API key in .env.local was rejected. Check OPENAI_API_KEY.';
      if (error instanceof OpenAI.RateLimitError) return 'OpenAI is rate limited or out of quota right now. Try again in a moment.';
      return `The model could not answer (${error.status ?? 'network'}): ${error.message}`;
    }
    return `Something went wrong: ${error instanceof Error ? error.message : String(error)}`;
  };

  async function ask(question: string) {
    if (busy) return;
    busy = true;
    send.disabled = true;
    suggestions.hidden = true;
    input.value = '';
    input.style.height = 'auto';
    log.append(el('div', 'chat-msg chat-msg--user', question));
    const answer = el('div', 'chat-msg chat-msg--assistant');
    const status = el('p', 'chat-status', 'Thinking…');
    answer.append(status);
    log.append(answer);
    scroll();
    const setStatus = (text: string) => {
      status.textContent = text;
      scroll();
    };

    // The filters ride along with the question, so the system prompt never changes.
    const turnStart = history.length;
    history.push({ role: 'user', content: `${question}\n\n<dashboard_filters>${hooks.describeApplied()}</dashboard_filters>` });
    try {
      for (let step = 0; ; step++) {
        const completion = await client.chat.completions.create({
          model: MODEL,
          messages: history,
          tools: TOOLS,
          max_completion_tokens: 16000,
        });
        const choice = completion.choices[0];
        if (!choice) throw new Error('The model returned no answer.');
        const message = choice.message;
        if (message.refusal) {
          answer.append(el('p', 'chat-error', message.refusal));
          history.length = turnStart;
          break;
        }
        history.push(message);
        if (message.content?.trim()) answer.append(renderMarkdown(message.content));
        if (choice.finish_reason === 'length') {
          answer.append(el('p', 'chat-note', 'The answer was cut short.'));
          break;
        }
        if (choice.finish_reason === 'content_filter') {
          answer.append(el('p', 'chat-error', 'The answer was withheld by the content filter. Try rephrasing the question.'));
          history.length = turnStart;
          break;
        }
        const calls = (message.tool_calls ?? []).filter((call): call is ChatCompletionMessageFunctionToolCall => call.type === 'function');
        if (calls.length === 0) break;
        if (step >= MAX_STEPS) {
          // An unanswered tool call cannot stay in the history; this question is dropped from it.
          history.length = turnStart;
          answer.append(el('p', 'chat-note', 'Stopped after too many steps. Try a narrower question.'));
          break;
        }
        // Every call gets its result, errors included, so the model can correct itself.
        const results = await Promise.all(
          calls.map(async (call): Promise<ChatCompletionMessageParam> => {
            try {
              const args = JSON.parse(call.function.arguments || '{}') as Record<string, unknown>;
              return { role: 'tool', tool_call_id: call.id, content: await runTool(call.function.name, args, answer, setStatus) };
            } catch (error) {
              return { role: 'tool', tool_call_id: call.id, content: `Error: ${error instanceof Error ? error.message : String(error)}` };
            }
          }),
        );
        history.push(...results);
        setStatus('Thinking…');
      }
    } catch (error) {
      console.error('Chat failed', error);
      answer.append(el('p', 'chat-error', failure(error)));
      history.length = turnStart;
    } finally {
      status.remove();
      busy = false;
      send.disabled = false;
      scroll();
      input.focus();
    }
  }

  return {
    button,
    run: (name, toolInput) =>
      runTool(name, toolInput, el('div'), () => undefined),
  };
};

/** The applied selections as one line, for the model: `Room Type = Private room; Price 50–150`. */
export const describeSelections = (applied: readonly SelectionLike[], describe: (selection: SelectionLike) => string): string =>
  applied.length === 0 ? 'none (all listings)' : applied.filter((selection) => selectionKey(selection)).map(describe).join('; ');
