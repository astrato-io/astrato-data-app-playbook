/**
 * Sexual Health Testing: a remote testing service, on synthetic data.
 *
 * Page brief (docs: app-compose.md)
 *   Page:        How remote sexual health testing is used, and whether it is working
 *   Question:    Who orders kits and why, do the kits come back, is the lab quality good, is access
 *                fair across places, and who is being served?
 *   Layout:      a hero over six KPI cards and four tabs of card grids (3 -> 2 -> 1 across)
 *   Style:       teal, mint and deep green on white, Figtree; a deep-green hero with a slow
 *                mint mesh; dark theme on request
 *   Components:  hero (title, applied filters, theme toggle), kpi-card x6 as selectable cards = the
 *                metric switcher, tabs, cards, an area table, object states, object menu, toasts
 *   Objects:     bars (rankings and breakdowns), lines (monthly trends), a table
 *   Measures:    Kits Ordered, Return Rate, Rejection Rate, Positivity Rate, Avg Days To Return and Avg
 *                Turnaround Days as headlines; five more on the cards and the table
 *   Group:       'board' for every object, so one click filters the whole page
 *
 * Cards that follow a KPI re-rank when it is pressed; cards that name their own measure ("Return rate
 * by channel") do not. Both obey every filter.
 */

import {
  CARDS,
  AREA,
  AREA_MEASURES,
  ALL_MEASURES,
  MEASURES,
  SOURCE,
  TABS,
  type CardConfig,
  type MeasureChoice,
  type TabId,
} from './config';
import { createContextMenu, type MenuItem } from './context-menu';
import type { Catalog } from './fields';
import { createKpiRow } from './kpis';
import { createConstellation, reveal } from './motion';
import { createRuntime, dimensionEntry, measureEntry, MountedObject, type ObjectSpec, type ObjectState } from './objects';
import { dimensionFor, download, measureQuery, runQuery, selectionFilters, toCsv, type Table } from './queries';
import { columnName, type AstratoApp, type SelectionLike } from './runtime';
import { createSelectionBar } from './selections';
import { createThemeToggle } from './theme';
import { toXlsx } from './xlsx';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const ICON = {
  moon: '<svg class="icon-moon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M20 15.3A8.5 8.5 0 0 1 8.7 4a8.5 8.5 0 1 0 11.3 11.3Z"/></svg>',
  sun: '<svg class="icon-sun" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="4.5" fill="currentColor"/><g stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></g></svg>',
  dots: '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><circle cx="3" cy="8" r="1.5" fill="currentColor"/><circle cx="8" cy="8" r="1.5" fill="currentColor"/><circle cx="13" cy="8" r="1.5" fill="currentColor"/></svg>',
  bar: '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M2 14V8h3v6H2Zm4.5 0V3h3v11h-3ZM11 14V6h3v8h-3Z"/></svg>',
  table: '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.4" d="M2 3h12v10H2zM2 6.5h12M2 10h12M6.5 3v10"/></svg>',
  mark: '<svg viewBox="0 0 32 32" width="28" height="28" aria-hidden="true"><defs><linearGradient id="mark" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9be3c9"/><stop offset="1" stop-color="#ffffff"/></linearGradient></defs><g fill="none" stroke="url(#mark)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4h8M13.5 4v17a2.5 2.5 0 0 0 5 0V4"/></g><path d="M13.5 15h5v6a2.5 2.5 0 0 1-5 0z" fill="#9be3c9"/></svg>',
};

/* -------------------------------------------------------------------------------- toasts */

const createToasts = () => {
  const region = el('div', 'toasts');
  region.setAttribute('role', 'status');
  region.setAttribute('aria-live', 'polite');
  const show = (message: string, kind: 'info' | 'error' = 'info') => {
    const toast = el('div', 'toast', message);
    toast.dataset.kind = kind;
    region.append(toast);
    window.setTimeout(() => toast.remove(), kind === 'error' ? 8000 : 4000);
  };
  return { region, show };
};

/* -------------------------------------------------------------------------------- cards */

interface Card {
  readonly config: CardConfig;
  readonly element: HTMLElement;
  readonly title: HTMLElement;
  readonly subtitle: HTMLElement;
  readonly hostArea: HTMLElement;
  view: 'chart' | 'table';
}

const setState = (card: HTMLElement, state: ObjectState | 'empty', message = '') => {
  card.dataset.state = state;
  card.setAttribute('aria-busy', String(state === 'loading'));
  const text = card.querySelector('.chart-state__message');
  if (text) text.textContent = message;
};

const frame = (id: string, withSwitch: boolean, index: number): Omit<Card, 'config' | 'view'> => {
  const element = el('figure', 'chart glass');
  element.dataset.objectId = id;
  element.style.setProperty('--i', String(index));
  const caption = el('figcaption');
  const title = el('h2', 'chart-title');
  const subtitle = el('p', 'chart-subtitle');
  caption.append(title, subtitle);
  const tools = el('div', 'chart-tools');
  if (withSwitch) {
    const group = el('div', 'chart-switch');
    group.setAttribute('role', 'group');
    group.innerHTML = `
      <button type="button" aria-pressed="true" data-view="chart">${ICON.bar}<span class="visually-hidden">Bar chart</span></button>
      <button type="button" aria-pressed="false" data-view="table">${ICON.table}<span class="visually-hidden">Table</span></button>`;
    tools.append(group);
  }
  const menu = el('button', 'chart-menu');
  menu.type = 'button';
  menu.setAttribute('aria-haspopup', 'dialog');
  menu.innerHTML = ICON.dots;
  tools.append(menu);
  const hostArea = el('div', 'chart-hosts');
  const state = el('div', 'chart-state');
  state.append(el('span', 'chart-state__pulse'), el('p', 'chart-state__message'));
  const note = el('p', 'chart-note', SOURCE);
  element.append(caption, tools, hostArea, state, note);
  return { element, title, subtitle, hostArea };
};

/* -------------------------------------------------------------------------------- the page */

export const runApp = async (app: AstratoApp, catalog: Catalog): Promise<void> => {
  // Charts draw their text on canvas in Roboto; one drawn before the web font arrives keeps the
  // serif fallback. Wait for it, briefly.
  await Promise.race([document.fonts.load('400 12px Roboto'), new Promise((resolve) => setTimeout(resolve, 3000))]).catch(() => undefined);
  const runtime = createRuntime(app);
  const selections = app.client.hostServices.selections;
  const toasts = createToasts();
  // Fail at boot, loudly, if the layer lacks a name this page uses.
  for (const measure of ALL_MEASURES) catalog.measure(measure.name);
  for (const card of CARDS) catalog.dimension(card.dimension);

  let measure: MeasureChoice = MEASURES[0]!;
  let tab: TabId = 'overview';

  /* --- shell ------------------------------------------------------------------------- */
  const root = el('div', 'app');
  const hero = el('header', 'hero');
  const mesh = el('div', 'hero__mesh');
  mesh.setAttribute('aria-hidden', 'true');
  mesh.append(el('span', 'blob blob--1'), el('span', 'blob blob--2'), el('span', 'blob blob--3'));
  const canvas = el('canvas', 'hero__canvas');
  canvas.setAttribute('aria-hidden', 'true');

  const bar = el('div', 'hero__bar');
  const brand = el('div', 'brand');
  brand.innerHTML = ICON.mark;
  brand.append(el('span', undefined, 'Sexual Health Testing'));
  const themeButton = el('button', 'theme-toggle');
  themeButton.type = 'button';
  themeButton.setAttribute('aria-pressed', 'true');
  themeButton.innerHTML = `${ICON.moon}${ICON.sun}<span class="control__label">Theme</span>`;
  // No filter row: a chart click is the only filter. Its selections show here, only while there are
  // some, so nothing below moves.
  const selectionBar = createSelectionBar(app);
  bar.append(brand, selectionBar.element, themeButton);

  const body = el('div', 'hero__body');
  const scope = el('p', 'hero__scope', 'Every kit');
  scope.id = 'page-scope';
  scope.setAttribute('aria-live', 'polite');
  body.append(
    el('p', 'eyebrow', 'Remote testing, Jan 2025 to Sep 2026'),
    el('h1', undefined, 'Testing that reaches everyone'),
    el('p', 'hero__lede', 'Who orders a kit, why, whether it comes back and how well the lab reads it, across every area we serve. Click any bar to filter the whole page.'),
    scope,
  );
  hero.append(mesh, canvas, bar, body);

  const main = el('main', 'app-main');
  const tabs = el('div', 'tabs');
  tabs.setAttribute('role', 'tablist');
  tabs.setAttribute('aria-label', 'Views');
  const tabButtons = TABS.map(({ id, label }) => {
    const button = el('button', 'tab', label);
    button.type = 'button';
    button.id = `tab-${id}`;
    button.setAttribute('role', 'tab');
    button.setAttribute('aria-controls', `panel-${id}`);
    button.setAttribute('aria-selected', String(id === tab));
    button.tabIndex = id === tab ? 0 : -1;
    button.dataset.tab = id;
    tabs.append(button);
    return button;
  });
  const panels = Object.fromEntries(
    TABS.map(({ id }) => {
      const panel = el('section', `tab-panel tab-panel--${id}`);
      panel.id = `panel-${id}`;
      panel.setAttribute('role', 'tabpanel');
      panel.setAttribute('aria-labelledby', `tab-${id}`);
      panel.hidden = id !== tab;
      const board = el('div', `board board--${id}`);
      board.dataset.group = 'Charts';
      panel.append(board);
      return [id, { panel, board }];
    }),
  ) as unknown as Record<TabId, { panel: HTMLElement; board: HTMLElement }>;

  /* --- KPI cards = metric switcher ------------------------------------------------------ */
  const kpis = createKpiRow(app, catalog, MEASURES, (next) => selectMeasure(next));
  const hint = el('p', 'switch-hint', 'Pick a measure to re-rank the breakdowns that follow it. Cards that name their own measure stay put.');
  const tabsBar = el('div', 'tabs-bar');
  tabsBar.append(tabs);
  main.append(kpis.element, hint, tabsBar, ...TABS.map(({ id }) => panels[id].panel));

  const menu = createContextMenu();
  const dataDialog = el('dialog', 'data-dialog');
  document.body.append(menu.element, dataDialog);
  root.append(hero, main, toasts.region);
  document.getElementById('app')!.replaceChildren(root);

  const constellation = createConstellation(canvas);

  const onObjectState = (card: HTMLElement, label: string) => (state: ObjectState, error?: unknown) => {
    if (state === 'error') {
      setState(card, 'error', 'This object could not load.');
      toasts.show(`${label} could not load.`, 'error');
      if (error) console.error(label, error);
    } else if (state === 'timeout') setState(card, 'timeout', 'Still loading…');
    else {
      setState(card, state, state === 'loading' ? 'Loading…' : '');
      if (state === 'ready') reveal(card.querySelector('.chart-hosts'));
    }
  };

  /* --- the cards ---------------------------------------------------------------------------- */
  const cards: Card[] = CARDS.map((config, index) => {
    const parts = frame(config.id, config.switchable === true, index);
    parts.element.dataset.orient = config.horizontal || config.kind !== 'bar' ? 'x' : 'y';
    if (config.wide) parts.element.classList.add('chart--wide');
    panels[config.tab].board.append(parts.element);
    return { config, ...parts, view: 'chart' };
  });

  /** The measures a card draws: its own, or the pressed KPI. */
  const measuresOf = (c: CardConfig, pressed: MeasureChoice): readonly MeasureChoice[] => c.fixed ?? [pressed];

  const titleFor = (c: CardConfig, pressed: MeasureChoice): { title: string; subtitle: string } =>
    c.fixed
      ? { title: c.title ?? `${c.fixed[0]!.label} by ${c.label}`, subtitle: c.note ?? c.fixed[0]!.unit }
      : { title: `${pressed.label} by ${c.label}`, subtitle: `${pressed.unit}${c.top ? ` · top ${c.top}` : ''}` };

  const cardSpec = (card: Card, m: MeasureChoice, view: 'chart' | 'table'): ObjectSpec => {
    const c = card.config;
    const id = `${c.id}--${m.name.replaceAll(/[^A-Za-z0-9]+/g, '-')}--${view}`;
    const direction = c.order === 'measure-asc' || c.order === 'dimension-asc' ? 'asc' : 'desc';
    if (view === 'table') {
      return {
        id,
        type: 'table',
        definition: () => ({
          version: 1,
          type: 'table',
          data: {
            structure: 'normal',
            columns: [
              { ...dimensionEntry(catalog, c.dimension, 'd'), role: 'dimension' },
              { ...measureEntry(catalog, m, 'm'), role: 'measure' },
            ],
          },
          sorting: [{ by: 'm', direction }],
          limiting: { queryLimit: 250 },
        }),
        refOperations: (refs, host) => [
          ...(refs['m'] ? [{ name: 'setColumnLabel', payload: { ...refs['m'], label: m.label } }] : []),
          // Per-column widths are accepted and ignored; share the card's width out instead.
          { name: 'setTableAllColumnsResponsiveWidth', payload: false },
          { name: 'setTableAllColumnsWidth', payload: Math.max(110, Math.floor(((host.clientWidth || 400) - 8) / 2)) },
        ],
      };
    }
    if (c.kind === 'line') {
      return {
        id,
        type: 'line',
        definition: () => ({
          version: 1,
          type: 'line',
          data: {
            dimensions: [dimensionEntry(catalog, c.dimension, 'd', 'inherit')],
            measures: [measureEntry(catalog, m, 'm', { axis: 'primary', dataPointShape: 'circle' })],
          },
          // Years read left to right.
          sorting: [{ by: 'd', direction: 'asc' }],
          presentation: {
            legend: { visible: false },
            axes: { dimension: { titleVisible: false }, primaryMeasure: { titleVisible: false } },
          },
        }),
      };
    }
    return {
      id,
      type: 'bar',
      // A category gets one palette colour per bar; an ordered scale stays one colour.
      series: !c.single,
      wrapLabels: !c.horizontal,
      definition: () => ({
        version: 1,
        type: 'bar',
        data: {
          dimensions: [dimensionEntry(catalog, c.dimension, 'd')],
          measures: [measureEntry(catalog, m, 'm')],
        },
        sorting: [{ by: c.order === 'dimension-asc' ? 'd' : 'm', direction }],
        ...(c.top ? { limiting: { topN: { by: 'm', count: c.top, direction: 'desc', showOthers: false } } } : {}),
        presentation: {
          orientation: c.horizontal ? 'horizontal' : 'vertical',
          legend: { visible: false },
          axes: { dimension: { titleVisible: false }, primaryMeasure: { titleVisible: false } },
        },
      }),
    };
  };

  /** Every instance the page has made, keyed by instance id; created on first show. */
  const objects = new Map<string, { object: MountedObject; host: HTMLElement }>();

  const instanceFor = (card: Card, m: MeasureChoice, view: 'chart' | 'table') => {
    const spec = cardSpec(card, m, view);
    let entry = objects.get(spec.id);
    if (!entry) {
      const host = el('div', 'chart-host');
      host.hidden = true;
      card.hostArea.append(host);
      entry = { object: new MountedObject(app, runtime, catalog, spec, onObjectState(card.element, titleFor(card.config, m).title)), host };
      objects.set(spec.id, entry);
    }
    return entry;
  };

  /** Mount exactly the pressed measure's instance of each card's current view, for the shown tab only. */
  const syncCards = () => {
    for (const card of cards) {
      const { title, subtitle } = titleFor(card.config, measure);
      card.title.textContent = title;
      card.subtitle.textContent = subtitle;
      card.element.querySelector('.chart-menu')?.setAttribute('aria-label', `Options for ${title}`);
      card.element.querySelector('.chart-switch')?.setAttribute('aria-label', `Show ${title.toLowerCase()} as`);
      const wanted = card.config.tab === tab ? instanceFor(card, measuresOf(card.config, measure)[0]!, card.view) : undefined;
      for (const entry of objects.values()) {
        if (entry.host.parentElement !== card.hostArea) continue;
        if (entry === wanted) continue;
        entry.host.hidden = true;
        void entry.object.hide();
      }
      if (wanted) {
        wanted.host.hidden = false; // unhidden before mounting, so the host has a size
        void wanted.object.show(wanted.host);
      }
    }
  };

  const selectMeasure = (next: MeasureChoice) => {
    if (next === measure) return;
    measure = next;
    kpis.press(measure);
    syncCards();
  };
  kpis.press(measure);

  // Chart switcher: one object per view; only the shown one mounted.
  document.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest<HTMLButtonElement>('.chart-switch button[data-view]');
    if (!button) return;
    const card = cards.find((c) => c.element.contains(button));
    const view = button.dataset.view === 'table' ? 'table' : 'chart';
    if (!card || card.view === view) return;
    card.view = view;
    for (const b of card.element.querySelectorAll<HTMLButtonElement>('.chart-switch button')) {
      b.setAttribute('aria-pressed', String(b.dataset.view === view));
    }
    syncCards();
  });

  /* --- the company table (Roles & Companies) ------------------------------------------------- */
  const tableCard = frame('areas-table', false, 4);
  tableCard.element.classList.add('chart--wide', 'chart--table');
  tableCard.title.textContent = 'Every area';
  tableCard.subtitle.textContent = 'One row per local authority area · access, returns, quality and results';
  tableCard.element.querySelector('.chart-menu')?.setAttribute('aria-label', 'Options for Every area');
  panels.access.board.append(tableCard.element);
  const tableHost = el('div', 'chart-host');
  tableCard.hostArea.append(tableHost);
  const areaTable = new MountedObject(
    app,
    runtime,
    catalog,
    {
      id: 'areas-table',
      type: 'table',
      definition: () => ({
        version: 1,
        type: 'table',
        data: {
          structure: 'normal',
          columns: [
            { ...dimensionEntry(catalog, AREA, 'd0'), role: 'dimension' },
            ...AREA_MEASURES.map((m, i) => ({ ...measureEntry(catalog, m, `m${i}`), role: 'measure' })),
          ],
        },
        sorting: [{ by: 'm0', direction: 'desc' }],
        limiting: { queryLimit: 100 },
      }),
      refOperations: (refs, host) => [
        ...AREA_MEASURES.flatMap((m, i) =>
          refs[`m${i}`] ? [{ name: 'setColumnLabel', payload: { ...refs[`m${i}`], label: m.label } }] : [],
        ),
        { name: 'setTableAllColumnsResponsiveWidth', payload: false },
        {
          name: 'setTableAllColumnsWidth',
          payload: Math.max(96, Math.floor(((host.clientWidth || 800) - 8) / (AREA_MEASURES.length + 1))),
        },
      ],
    },
    onObjectState(tableCard.element, 'The area table'),
  );

  /* --- tabs ------------------------------------------------------------------------------------ */
  const selectTab = (next: TabId) => {
    if (next === tab) return;
    tab = next;
    for (const button of tabButtons) {
      const on = button.dataset.tab === next;
      button.setAttribute('aria-selected', String(on));
      button.tabIndex = on ? 0 : -1;
    }
    for (const { id } of TABS) panels[id].panel.hidden = id !== next;
    syncCards();
    if (next === 'access') void areaTable.show(tableHost);
    else void areaTable.hide();
  };
  tabs.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) return;
    const id = event.target.closest<HTMLButtonElement>('[role="tab"]')?.dataset.tab;
    const found = TABS.find((t) => t.id === id);
    if (found) selectTab(found.id);
  });
  tabs.addEventListener('keydown', (event) => {
    const index = tabButtons.findIndex((t) => t === document.activeElement);
    if (index < 0) return;
    const target =
      event.key === 'ArrowRight' ? tabButtons[(index + 1) % tabButtons.length]
      : event.key === 'ArrowLeft' ? tabButtons[(index - 1 + tabButtons.length) % tabButtons.length]
      : event.key === 'Home' ? tabButtons[0]
      : event.key === 'End' ? tabButtons[tabButtons.length - 1]
      : undefined;
    if (!target) return;
    event.preventDefault();
    target.focus();
  });

  /* --- applied selections: scope line, KPIs ------------------------------------------------- */
  const describeScope = (applied: readonly SelectionLike[]): string => {
    const parts = applied.flatMap((selection) => {
      const key = (selection.field?.fieldKey ?? selection.fieldKey) as string | undefined;
      const values = (selection.values ?? []).map(String);
      if (!key || values.length === 0) return [];
      const shown = values.length > 2 ? `${values.slice(0, 2).join(', ')} +${values.length - 2}` : values.join(', ');
      return [`${columnName(key)}: ${shown}`];
    });
    return parts.length ? parts.join(' · ') : 'Every kit';
  };
  const visibleAreas = () => [...document.querySelectorAll<HTMLElement>('.tab-panel:not([hidden]) .chart-hosts')];
  const onApplied = () => {
    const applied = selectionBar.applied() as SelectionLike[];
    scope.textContent = describeScope(applied);
    syncCards();
    kpis.refresh(applied).catch(() => toasts.show('Headline numbers could not load.', 'error'));
    // The charts re-query on their own; replay the wipe once the new bars are likely in.
    window.setTimeout(() => visibleAreas().forEach(reveal), 450);
  };
  selectionBar.onApplied(onApplied);
  onApplied();

  /* --- theme -------------------------------------------------------------------------------------- */
  createThemeToggle(themeButton, async () => {
    // Mounted objects are restyled in place (no query); hidden ones rebuild with the theme at mount.
    constellation.restyle();
    await Promise.all([...[...objects.values()].map((e) => e.object.restyle()), areaTable.restyle()]);
  });

  /* --- object menu -------------------------------------------------------------------------------- */
  const objectQuery = (id: string): { title: string; query: () => Promise<Table> } | undefined => {
    const filtersNow = () => selectionFilters(selectionBar.applied() as SelectionLike[]);
    if (id === 'areas-table') {
      return {
        title: 'Every area',
        query: () =>
          runQuery(app, {
            dimensions: [dimensionFor(catalog.dimension(AREA), AREA)],
            calculations: AREA_MEASURES.map((m) => measureQuery(catalog, m)),
            filters: filtersNow(),
            limit: 300,
          }),
      };
    }
    const card = cards.find((c) => c.config.id === id);
    if (!card) return undefined;
    const c = card.config;
    return {
      title: titleFor(c, measure).title,
      query: () =>
        runQuery(app, {
          dimensions: [dimensionFor(catalog.dimension(c.dimension), c.dimension)],
          calculations: measuresOf(c, measure).map((m) => measureQuery(catalog, m)),
          filters: filtersNow(),
          limit: 1000,
        }),
    };
  };

  const slug = (text: string) => text.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

  const showTable = async (title: string, query: () => Promise<Table>) => {
    dataDialog.replaceChildren();
    const head = el('div', 'data-dialog__head');
    head.append(el('h2', undefined, title));
    const close = el('button', 'data-dialog__close', 'Close');
    close.type = 'button';
    close.addEventListener('click', () => dataDialog.close());
    head.append(close);
    const body = el('div', 'data-dialog__body', 'Loading…');
    dataDialog.append(head, body);
    dataDialog.showModal();
    try {
      const table = await query();
      const t = el('table');
      const tr = el('tr');
      for (const column of table.columns) tr.append(el('th', undefined, columnName(column.replace(/^.*\./, ''))));
      t.append(el('thead'));
      t.tHead!.append(tr);
      const tbody = el('tbody');
      for (const row of table.rows) {
        const r = el('tr');
        for (const value of row) r.append(el('td', typeof value === 'number' ? 'num' : undefined, value === null ? '' : String(value)));
        tbody.append(r);
      }
      t.append(tbody);
      body.replaceChildren(t);
    } catch (error) {
      console.error(error);
      body.textContent = 'The data could not be loaded.';
    }
  };

  const openMenu = (x: number, y: number, host: HTMLElement, cell: Element | null) => {
    const id = host.dataset.objectId;
    if (!id) return;
    const items: MenuItem[] = [];
    if (cell) {
      const text = cell.textContent?.trim() ?? '';
      items.push({ label: 'Copy cell value', run: () => navigator.clipboard.writeText(text).then(() => toasts.show('Copied')) });
    }
    const data = objectQuery(id);
    if (data) {
      items.push(
        { label: 'Show as table', run: () => showTable(data.title, data.query) },
        {
          label: 'Export data as CSV',
          run: async () => {
            download(`${slug(data.title)}.csv`, toCsv(await data.query()), 'text/csv');
            toasts.show('CSV exported');
          },
        },
        {
          label: 'Export data as Excel',
          run: async () => {
            download(`${slug(data.title)}.xlsx`, toXlsx((await data.query()) as never));
            toasts.show('Excel file exported');
          },
        },
      );
    }
    items.push({ label: 'Export image of this card', disabled: true, title: 'Not available in this App yet' });
    menu.open({ x, y }, items);
  };

  document.addEventListener('contextmenu', (event) => {
    if (!(event.target instanceof Element)) return;
    const host = event.target.closest<HTMLElement>('[data-object-id]');
    if (!host || host.classList.contains('kpi')) return;
    event.preventDefault();
    openMenu(event.clientX, event.clientY, host, event.target.closest('[role="gridcell"]'));
  });
  document.addEventListener('click', (event) => {
    if (!(event.target instanceof Element)) return;
    const trigger = event.target.closest<HTMLButtonElement>('.chart-menu');
    const host = trigger?.closest<HTMLElement>('[data-object-id]');
    if (!trigger || !host) return;
    const box = trigger.getBoundingClientRect();
    openMenu(box.left, box.bottom, host, null);
  });

  syncCards();
  // For proving the page in a browser: which objects are mounted.
  (window as unknown as { __sexualHealthTesting: unknown }).__sexualHealthTesting = {
    mounted: () => [...objects.entries()].filter(([, e]) => e.object.mounted).map(([id]) => id),
    selections,
    query: (q: Record<string, unknown>) => runQuery(app, q),
    key: (name: string) => catalog.dimension(name).key,
  };
};
