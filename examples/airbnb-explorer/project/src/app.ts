/**
 * The page: header, metric switcher, tabs, the app filter bar (`astrato-app-filter-bar`: chips,
 * field picker, value editors, Apply / Cancel / Clear all) with the Filters panel beside it, the KPI
 * row, and one board per tab (or the map), all wired to one selection group.
 *
 * Selections are manual: a click only proposes a filter, and the drill menu decides what happens to
 * it. Auto-applying would filter the page on every click before the reader has said whether they
 * meant "keep only this" or "drill into this". The Filters panel's "Show" and a split chart's row
 * are already decisions, so they apply at once.
 */

import { createDefaultVSpec } from '@astrato-io/visualizations';
import { applyRuntimeOperations } from '@astrato-io/visualizations/operations';

import logoUrl from './assets/logo.svg';
import { CONFIG, type MeasureChoice, type TabConfig } from './config';
import { createChat, describeSelections } from './chat';
import { createCard, createDrillMenu, nextLevel, type Card } from './drill';
import { loadCatalog, shown } from './fields';
import { createFilters, type FiltersPanel } from './filters';
import { createIbcsChart, type Pick } from './ibcs';
import { createKpiRow, selectionFilters } from './kpis';
import { createListingMap, type ListingMap } from './map';
import { createReport } from './report';
import { createObject, createRuntime, type Palette } from './objects';
import { columnName, GROUP, selectionKey, type AstratoApp, type SelectionLike } from './runtime';
import { createSplit } from './split';
import { createTabBar } from './tabs';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const TAB_KEY = 'explorer-tab';

const token = (name: string): string => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** Charts do not inherit the page's CSS, so they are handed the design system's colours. */
const readPalette = (): Palette => ({
  ink: token('--ink'),
  muted: token('--muted'),
  line: token('--line'),
  surface: token('--surface'),
  accent: CONFIG.accent,
});

const savedTab = (): string | undefined => {
  try {
    return localStorage.getItem(TAB_KEY) ?? undefined;
  } catch {
    return undefined;
  }
};

export const runApp = async (app: AstratoApp, report: (status: string) => void): Promise<void> => {
  document.title = `Airbnb ${CONFIG.title} — Astrato App`;
  document.getElementById('boot-mark')!.textContent = `Airbnb ${CONFIG.title}`;

  report('Reading the semantic layer…');
  const catalog = await loadCatalog(app);

  // Drop what this layer does not have rather than fail: the pickers list what exists.
  const drillable = CONFIG.drillable.filter((name) => {
    const ok = catalog.hasDimension(name);
    if (!ok) console.warn(`Not offered for drilling, the layer has no ${name}`);
    return ok;
  });
  // Resolve every measure now, so a typo fails at boot with the list of what the layer has.
  CONFIG.measures.forEach((measure) => catalog.measure(measure.name));
  CONFIG.kpis.forEach((kpi) => catalog.measure(typeof kpi === 'string' ? kpi : kpi.name));
  CONFIG.tabs.forEach((tab) => tab.charts.forEach((chart) => chart.measure && catalog.measure(chart.measure.name)));

  const runtime = createRuntime(app);
  const selections = app.client.hostServices.selections;
  selections.setSelectionMode?.('manual', GROUP);

  const measureNamed = (name: string): MeasureChoice =>
    CONFIG.measures.find((measure) => measure.name === name) ??
    (() => {
      console.warn(`${name} is not in measures, so it has no format; showing it as a decimal.`);
      return { name, format: 'decimal1' as const };
    })();
  let activeMeasure = CONFIG.measures[0]!;
  const palette = readPalette();
  let applied: readonly SelectionLike[] = [];

  // ── Header ─────────────────────────────────────────────────────────────────────────────────
  const shell = document.getElementById('shell')!;
  const header = el('header', 'topbar');
  const brand = el('div', 'brand');
  const logo = el('img', 'brand-logo');
  logo.src = logoUrl;
  logo.alt = '';
  const titles = el('div', 'brand-titles');
  titles.append(el('h1', undefined, CONFIG.title), el('p', 'subtitle', CONFIG.subtitle));
  brand.append(logo, el('span', 'brand-rule'), titles);

  // The metric switcher is the design system's search pill: segments split by hairlines.
  const metrics = el('div', 'pill');
  metrics.setAttribute('role', 'group');
  metrics.setAttribute('aria-label', 'Metric');
  for (const measure of CONFIG.measures) {
    const button = el('button', 'pill-segment', measure.label ?? measure.name);
    button.type = 'button';
    button.setAttribute('aria-pressed', String(measure === activeMeasure));
    button.addEventListener('click', () => {
      activeMeasure = measure;
      metrics.querySelectorAll('button').forEach((other) => other.setAttribute('aria-pressed', String(other === button)));
      for (const card of cards) {
        if (card.config.type === 'table' || card.config.measure) continue;
        card.state.measure = measure;
        if (isVisible(card)) void card.render(palette);
        else stale.add(card);
      }
    });
    metrics.append(button);
  }
  header.append(brand, metrics);

  // ── Filter row ─────────────────────────────────────────────────────────────────────────────
  // The app filter bar fills it (mounted after the shell is in the page); the chat and the Filters
  // panel buttons sit at its right. A fixed-height row, so a chip never moves the board.
  const filterBar = el('section', 'filterbar');
  filterBar.setAttribute('aria-label', 'Filters');
  const filterHost = el('div', 'app-filters');
  filterBar.append(filterHost);
  // The panel and chat buttons are appended once they exist, below.

  /** Clear every selection and put every chart back on its own dimension. */
  const clearAll = () => {
    selections.clearAllSelections(GROUP);
    for (const card of cards) {
      card.path = [];
      card.state.dimension = card.config.dimension;
      if (isVisible(card)) void card.render(palette);
      else stale.add(card);
    }
  };

  // ── Value labels, the Filters panel and KPIs ───────────────────────────────────────────────
  const labels = new Map<string, string>();
  const valueLabels = new Map<string, Readonly<Record<string, string>>>();
  for (const [name, map] of Object.entries(CONFIG.valueLabels)) {
    if (!catalog.hasDimension(name)) continue;
    const field = catalog.dimension(name);
    valueLabels.set(field.key, map);
    if (field.column) valueLabels.set(field.column, map);
    labels.set(field.column ?? field.key, shown(name));
  }
  const valueLabel = (fieldKey: string, value: string) => valueLabels.get(fieldKey)?.[value] ?? value;

  /** A selection as the service takes it back: the key both at the top and inside `field`. */
  const asSelection = (selection: SelectionLike) => {
    const fieldKey = selectionKey(selection)!;
    return {
      field: { fieldKey },
      fieldKey,
      kind: 'VALUE',
      values: [...(selection.values ?? [])],
      // Charts copy the operator into their filter; without one the engine rejects the query.
      operator: selection.operator ?? 'inList',
    };
  };

  let filters: FiltersPanel | undefined;
  if (CONFIG.filters) {
    filters = createFilters(app, catalog, CONFIG.filters, CONFIG.rangeFilter, {
      applied: () => applied,
      label: valueLabel,
      apply(owned, next) {
        // One call per field: mounted charts follow `selectValues` and `removeSelection`, but not
        // `setNewSelectionState`, which moved the chips and KPIs and left every chart unfiltered.
        const nextKeys = new Set(next.map((selection) => selectionKey(selection)));
        for (const selection of applied) {
          const fieldKey = selectionKey(selection);
          if (fieldKey && owned.has(fieldKey) && !nextKeys.has(fieldKey)) selections.removeSelection(GROUP, { fieldKey } as never);
        }
        for (const selection of next) selections.selectValues(GROUP, asSelection(selection) as never, { state: 'applied' } as never);
      },
    });
  }
  if (filters) filterBar.append(filters.button);
  // Once the page has drawn, answer what the Filters panel will ask first.
  if (filters) window.setTimeout(() => filters.warm(), 1500);

  // ── Ask your data ──────────────────────────────────────────────────────────────────────────
  /** A selection as its chip reads it, for the chat's model. */
  const chipText = (selection: SelectionLike): string => {
    const fieldKey = selectionKey(selection)!;
    const own = filters?.describe(selection);
    const values = (selection.values ?? []).map(String);
    return `${own?.field ?? labelFor(fieldKey)} = ${own?.text ?? values.map((value) => valueLabel(fieldKey, value)).join(', ')}`;
  };
  const chat = createChat(app, catalog, CONFIG, {
    applied: () => applied,
    label: valueLabel,
    describeApplied: () => describeSelections(applied, chipText),
    select(fieldKey, values, operator) {
      selections.selectValues(GROUP, asSelection({ fieldKey, values, operator }) as never, { state: 'applied' } as never);
    },
    clearField: (fieldKey) => selections.removeSelection(GROUP, { fieldKey } as never),
    clearAll,
  });
  filterBar.insertBefore(chat.button, filters?.button ?? null);
  const kpis = createKpiRow(app, catalog, CONFIG.kpis.map((kpi) => (typeof kpi === 'string' ? measureNamed(kpi) : kpi)));

  // ── Tabs and boards ────────────────────────────────────────────────────────────────────────
  const cards: Card[] = [];
  const boards = new Map<string, HTMLElement>();
  const listingMap: ListingMap | undefined = CONFIG.map ? createListingMap(app, catalog, CONFIG.map) : undefined;
  let mapStale = false;
  const reportMeasures: MeasureChoice[] = [...CONFIG.measures];
  for (const kpi of CONFIG.kpis) {
    const measure = typeof kpi === 'string' ? measureNamed(kpi) : kpi;
    if (!reportMeasures.some((m) => m.name === measure.name)) reportMeasures.push(measure);
  }
  const reportPanel = CONFIG.tabs.some((tab) => tab.kind === 'report')
    ? createReport(app, catalog, {
        runtime,
        palette: () => palette,
        dimensions: CONFIG.drillable.filter((name) => catalog.hasDimension(name)),
        measures: reportMeasures,
        applied: () => applied,
        label: valueLabel,
      })
    : undefined;
  /** Cards whose state changed while their tab was hidden; drawn when it opens. */
  const stale = new Set<Card>();
  let activeTab: TabConfig = CONFIG.tabs[0]!;
  const isVisible = (card: Card) => activeTab.charts.includes(card.config);
  const boardHost = el('div', 'boards');

  const removeFrom = (card: Card, index: number) => {
    // Read the path before removing anything: `removeSelection` notifies synchronously, and
    // `syncPaths` truncates this same path from inside that notification.
    const target = card.path[index];
    const later = card.path.slice(index);
    if (!target) return;
    card.state.dimension = target.dimension;
    card.path = card.path.slice(0, index);
    for (const step of later) selections.removeSelection(GROUP, { fieldKey: step.fieldKey } as never);
  };

  /**
   * How many bars a scrolling chart will draw: the distinct values of its dimension under the
   * applied selections, capped at its top N. The chart itself reports no row count.
   */
  const fitRows = async (card: Card) => {
    // A self-drawn chart counts its own rows as it draws.
    if (!card.scrolls || card.object.selfDrawn) return;
    const topN = card.config.topN ?? 12;
    const dimension = catalog.dimension(card.state.dimension);
    try {
      const result = (await app.client.hostServices.engine.getData({
        semanticLayerId: app.dataBinding.semanticLayerId,
        query: {
          dimensions: [{ fieldKey: dimension.column ?? dimension.key }],
          measures: [],
          filters: selectionFilters(applied),
          limit: topN + 1,
        },
      } as never)) as { response?: { data?: Record<string, unknown[]> | unknown[][] } };
      const data = result.response?.data ?? [];
      const rows = (Array.isArray(data) ? data : Object.values(data)) as unknown[][];
      // The chart hides the null row; so does the count.
      card.setRows(Math.min(topN, rows.filter((row) => row[0] !== null && row[0] !== '').length));
    } catch (error) {
      console.warn(`Could not count rows for ${card.config.id}`, error);
      card.setRows(topN);
    }
  };

  const draw = (card: Card, beforeUpdate?: () => void) => {
    stale.delete(card);
    void fitRows(card);
    return card.render(palette, beforeUpdate);
  };

  const buildBoard = (tab: TabConfig): HTMLElement => {
    const board = el('main', 'board');
    board.dataset.tab = tab.id;
    board.setAttribute('role', 'tabpanel');
    if (tab.kind === 'map' && listingMap) {
      board.classList.add('board--map');
      board.append(listingMap.element);
      void listingMap.refresh(applied);
    }
    if (tab.kind === 'report' && reportPanel) {
      board.classList.add('board--report');
      board.append(reportPanel.element);
    }
    for (const config of tab.charts) {
      const tableMeasures = (config.measures ?? []).map(measureNamed);
      const object =
        tab.notation === 'ibcs' && config.type !== 'split'
          ? createIbcsChart(app, catalog, config, tableMeasures, {
              applied: () => applied,
              label: valueLabel,
              pick: (pick) => openMenu(card, pick),
            })
          : config.type === 'split'
          ? createSplit(app, catalog, {
              applied: () => applied,
              label: valueLabel,
              toggle(fieldKey, value, on) {
                if (on) {
                  selections.selectValues(GROUP, asSelection({ fieldKey, values: [value] }) as never, { state: 'applied' } as never);
                } else {
                  selections.removeSelection(GROUP, { fieldKey } as never);
                }
              },
            })
          : createObject(app, runtime, catalog, config, tableMeasures);
      const card: Card = createCard(config, object, activeMeasure, drillable, {
        back(target, index) {
          removeFrom(target, index);
          void draw(target);
        },
        changeDimension(target, dimension) {
          target.state.dimension = dimension;
          void draw(target);
        },
        changeGrain(target, grain) {
          target.state.grain = grain;
          void target.render(palette);
        },
      }, tab.notation === 'ibcs' ? { entity: CONFIG.entity, tableMeasures } : {});
      cards.push(card);
      board.append(card.element);
      watchPointer(card);
    }
    boardHost.append(board);
    boards.set(tab.id, board);
    return board;
  };

  const tabBar = createTabBar(CONFIG.tabs, (tab) => {
    activeTab = tab;
    try {
      localStorage.setItem(TAB_KEY, tab.id);
    } catch {
      // Not remembered; still switched.
    }
    const fresh = !boards.has(tab.id);
    if (fresh) buildBoard(tab);
    for (const [id, other] of boards) other.hidden = id !== tab.id;
    const tabCards = cards.filter((card) => tab.charts.includes(card.config));
    // A new board is drawn in full; an old one only where something changed while it was hidden.
    for (const card of tabCards) if (fresh || stale.has(card)) void draw(card);
    if (tab.kind === 'report') reportPanel?.show();
    if (tab.kind === 'map' && listingMap) {
      // Leaflet measures its container, which was 0×0 while hidden.
      listingMap.show();
      if (mapStale && !fresh) void listingMap.refresh(applied);
      mapStale = false;
    }
  });

  shell.append(header, tabBar.element, filterBar, kpis.element, boardHost);

  // ── Clicks become drill menus ──────────────────────────────────────────────────────────────
  /*
   * The selection event does not say which object it came from (`sourceInstanceId` is optional and
   * charts leave it unset), so the object is the one the pointer last went down on. Captured on the
   * card, before the chart's own handlers run.
   */
  let lastPointer: { card: Card; x: number; y: number; at: number } | undefined;
  function watchPointer(card: Card) {
    card.element.addEventListener(
      'pointerdown',
      (event) => {
        lastPointer = { card, x: event.clientX, y: event.clientY, at: performance.now() };
      },
      true,
    );
  }

  const menu = createDrillMenu();
  /*
   * What to call a selection. A chart selects on the column behind its dimension, and that column's
   * name can be the source's (`Growth_Group`) rather than the layer's (`Growth Group`), so the
   * label is the dimension the reader clicked on, remembered by field key.
   */
  const labelFor = (fieldKey: string) => labels.get(fieldKey) ?? columnName(fieldKey);
  let pendingSignature = '';
  let appliedSignature = '';

  const signature = (list: readonly SelectionLike[]) =>
    JSON.stringify(list.map((selection) => [selectionKey(selection), selection.values]));

  /** A breadcrumb whose selection was removed elsewhere (a chip, Clear all) is no longer true. */
  const syncPaths = () => {
    const keys = new Set(applied.map(selectionKey));
    for (const card of cards) {
      const broken = card.path.findIndex((step) => !keys.has(step.fieldKey));
      if (broken === -1) continue;
      card.state.dimension = card.path[broken]!.dimension;
      card.path = card.path.slice(0, broken);
      if (isVisible(card)) void draw(card);
      else stale.add(card);
    }
  };

  selections.onActiveSelectionChange(GROUP).subscribe((state: { applied?: SelectionLike[]; pending?: SelectionLike[] }) => {
    const pending = state.pending ?? [];

    const appliedNow = signature(state.applied ?? []);
    if (appliedNow !== appliedSignature) {
      appliedSignature = appliedNow;
      applied = state.applied ?? [];
      syncPaths();
      void kpis.refresh(applied);
      filters?.sync();
      // Mounted charts re-query themselves; what the app draws has to be told.
      for (const card of cards) {
        if (!card.scrolls && !card.object.selfDrawn) continue;
        if (!isVisible(card)) stale.add(card);
        else if (card.object.selfDrawn) void card.render(palette);
        else void fitRows(card);
      }
      if (listingMap && boards.has('map')) {
        if (activeTab.kind === 'map') void listingMap.refresh(applied);
        else mapStale = true;
      }
    }

    const pendingNow = signature(pending);
    const grew = pendingNow !== pendingSignature && pending.length > 0;
    pendingSignature = pendingNow;
    if (!grew || !lastPointer || performance.now() - lastPointer.at > 2500) return;

    const newest = pending.at(-1)!;
    const fieldKey = selectionKey(newest);
    if (!fieldKey) return;
    openMenu(lastPointer.card, {
      x: lastPointer.x,
      y: lastPointer.y,
      fieldKey,
      values: (newest.values ?? []).map(String),
      operator: newest.operator === 'between' ? 'between' : 'inList',
      pending: true,
    });
  });

  /**
   * The drill menu for a clicked value. A mounted chart's click is already a pending selection,
   * which the menu applies or discards; a self-drawn chart's is not, so "Keep" and "Drill" apply it.
   */
  function openMenu(source: Card, pick: Omit<Pick, 'display'> & { display?: readonly string[]; pending?: boolean }) {
    const { fieldKey, values } = pick;
    const here = source.state.dimension;
    labels.set(fieldKey, shown(here));
    const next = nextLevel(CONFIG, here) ?? nextLevel(CONFIG, columnName(fieldKey));
    const visited = new Set([here, ...source.path.map((step) => step.dimension)]);
    const others = drillable.filter((name) => name !== next && !visited.has(name));
    const apply = () =>
      pick.pending
        ? selections.applyPendingSelections(GROUP)
        : selections.selectValues(GROUP, asSelection({ fieldKey, values, operator: pick.operator }) as never, { state: 'applied' } as never);

    menu.open({
      x: pick.x,
      y: pick.y,
      selection: { fieldKey, values },
      ...(pick.display ? { display: pick.display } : {}),
      label: here,
      next: next && drillable.includes(next) ? next : undefined,
      others,
      keep: apply,
      drill(dimension) {
        source.path.push({ dimension: source.state.dimension, fieldKey, values, ...(pick.display ? { display: pick.display } : {}) });
        source.state.dimension = dimension;
        // Apply in the same tick as the dimension swap, after the compile: applying first made the
        // drilled chart query twice — once at the old dimension, filtered, then again at the new.
        void draw(source, apply);
      },
      cancel: () => {
        if (pick.pending) selections.clearPendingSelections(GROUP);
      },
    });
  }

  // ── Filter bar ─────────────────────────────────────────────────────────────────────────────
  /*
   * One object for the page's ordinary filters: a chip for each applied or pending selection, an
   * editor behind it, a field picker for new ones, Apply, Cancel and Clear all. It shares the
   * board's selection group, so a click on a chart shows up as a chip and a filter made here
   * filters the charts. Manual, like the group: the drill menu needs a click to stay pending.
   *
   * New filters are limited to the plain categorical fields. The Filters panel owns the rest,
   * because it does what the bar cannot: price histogram, "at least N" rooms, amenities that must
   * all match (a listing-id selection), and a live count of what Show would return. Its selections
   * still appear here as chips, and can be removed from here.
   */
  const FILTER_FIELDS = [
    'Neighbourhood Cleansed (Listings)',
    'Room Type (Listings)',
    'Property Type (Listings)',
    'Bed Type (Listings)',
    'Accomodates / Beds',
    'Host Response Time (Listings)',
    'Cancellation Policy (Listings)',
  ].filter((name) => catalog.hasDimension(name));
  const filterBarId = 'app-filters';
  runtime.createInstance({
    id: filterBarId,
    type: 'astrato-app-filter-bar',
    groupId: GROUP,
    vSpec: createDefaultVSpec('astrato-app-filter-bar') as never,
    dataBinding: { ...app.dataBinding, fieldMetadata: catalog.metadata } as never,
  });
  await applyRuntimeOperations({
    runtime,
    instanceId: filterBarId,
    operationRequests: [
      { id: 'mode', name: 'setAppFilterBarSelectionMode', payload: 'manual' },
      {
        id: 'fields',
        name: 'setAppFilterBarSelectableFieldKeys',
        payload: FILTER_FIELDS.map((name) => {
          const field = catalog.dimension(name);
          // Charts select on the column behind a stored dimension, so the bar must too.
          return field.column ?? field.key;
        }),
      },
    ],
  });
  // Mounted once and never unmounted: its chips are the only complete list of what filters the page.
  await runtime.mount(filterHost, filterBarId);

  // ── First paint ────────────────────────────────────────────────────────────────────────────
  // The board shows at once; each chart draws its own loader. Holding the whole page behind
  // the slowest object made a 20-second first query look like a hung app.
  report('Querying…');
  document.getElementById('boot')!.hidden = true;
  void kpis.refresh([]);
  filters?.sync();
  tabBar.select(savedTab() ?? CONFIG.tabs[0]!.id);
  (window as unknown as { __explorer: unknown }).__explorer = { cards, catalog, app, runtime, chat };
};
