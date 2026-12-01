/**
 * The page: header, metric switcher, filter bar, KPI row and the board, all wired to one
 * selection group.
 *
 * Selections are manual: a click only proposes a filter, and the drill menu decides what happens to
 * it. Auto-applying would filter the page on every click before the reader has said whether they
 * meant "keep only this" or "drill into this".
 */

import { createDefaultVSpec } from '@astrato-io/visualizations';
import { applyRuntimeOperations } from '@astrato-io/visualizations/operations';

import { CONFIG, type MeasureChoice } from './config';
import { createCard, createDrillMenu, nextLevel, type Card } from './drill';
import { loadCatalog } from './fields';
import { createKpiRow } from './kpis';
import { createScenarioPanel, exportToExcel } from './workflow';
import { createObject, createRuntime, type Palette } from './objects';
import { columnName, GROUP, selectionKey, type AstratoApp, type SelectionLike } from './runtime';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const THEME_KEY = 'explorer-theme';

const token = (name: string): string => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

const readPalette = (): Palette => {
  const dark = document.documentElement.dataset.theme === 'dark';
  return {
    dark,
    ink: token('--ink'),
    muted: token('--muted'),
    line: token('--line'),
    surface: token('--surface'),
    accent: dark ? CONFIG.accent.dark : CONFIG.accent.light,
  };
};

const initialTheme = (): 'light' | 'dark' => {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Storage can be blocked; the system preference still applies.
  }
  // Light unless chosen: this is shown on shared screens and video calls, where dark compresses badly.
  return 'light';
};

export const runApp = async (app: AstratoApp, report: (status: string) => void): Promise<void> => {
  document.documentElement.dataset.theme = initialTheme();
  document.documentElement.style.setProperty('--accent-light', CONFIG.accent.light);
  document.documentElement.style.setProperty('--accent-dark', CONFIG.accent.dark);
  document.title = `${CONFIG.title} — Astrato App`;
  document.getElementById('boot-mark')!.textContent = CONFIG.title;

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
  let palette = readPalette();

  // ── Header ─────────────────────────────────────────────────────────────────────────────────
  const shell = document.getElementById('shell')!;
  const header = el('header', 'topbar');
  const brand = el('div', 'brand');
  // The published demo shows the NHS logo here. It is not in this repository: the NHS identity is
  // a protected mark, so the public copy shows the title alone.
  const title = el('h1', undefined, 'A&E Performance');
  const heading = el('div', 'brand-row');
  heading.append(title);
  brand.append(heading, el('p', 'subtitle', CONFIG.subtitle));

  const metrics = el('div', 'segmented segmented--metrics');
  metrics.setAttribute('role', 'group');
  metrics.setAttribute('aria-label', 'Metric');
  for (const measure of CONFIG.measures) {
    const button = el('button', undefined, measure.label ?? measure.name);
    button.type = 'button';
    button.dataset.metric = measure.name;
    button.setAttribute('aria-pressed', String(measure === activeMeasure));
    button.addEventListener('click', () => {
      activeMeasure = measure;
      metrics.querySelectorAll('button').forEach((other) => other.setAttribute('aria-pressed', String(other === button)));
      for (const card of cards) {
        if (card.config.type === 'table') continue;
        card.state.measure = measure;
        void card.render(palette);
      }
    });
    metrics.append(button);
  }

  const themeButton = el('button', 'icon-button', '◐');
  themeButton.type = 'button';
  themeButton.title = 'Switch light and dark';
  themeButton.setAttribute('aria-label', 'Switch light and dark');
  themeButton.addEventListener('click', () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // Not remembered; still switched.
    }
    palette = readPalette();
    for (const card of cards) void card.object.restyle(palette).catch((error: unknown) => console.error('Restyle failed', error));
  });
  const exportButton = el('button', 'btn', 'Export to Excel');
  exportButton.type = 'button';
  exportButton.addEventListener('click', () => {
    exportButton.disabled = true;
    void exportToExcel(app, catalog, kpis.applied())
      .catch((error: unknown) => console.error('Export failed', error))
      .finally(() => {
        exportButton.disabled = false;
      });
  });
  const scenarioButton = el('button', 'btn btn--primary', 'Capacity scenario');
  scenarioButton.type = 'button';
  header.append(brand, metrics, exportButton, scenarioButton, themeButton);

  // ── Filter bar ─────────────────────────────────────────────────────────────────────────────
  // The `astrato-app-filter-bar` object mounts here (below, once the board exists): chips for what
  // is applied or pending, editors, Apply, Cancel and Clear all, in the same selection group.
  const filterBar = el('section', 'app-filters');
  filterBar.setAttribute('aria-label', 'Filters');

  // ── KPIs and board ─────────────────────────────────────────────────────────────────────────
  const kpis = createKpiRow(app, catalog, CONFIG.kpis.map((kpi) => (typeof kpi === 'string' ? measureNamed(kpi) : kpi)));
  const board = el('main', 'board');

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

  const cards: Card[] = CONFIG.charts.map((config) => {
    const object = createObject(app, runtime, catalog, config, (config.measures ?? []).map(measureNamed));
    return createCard(config, object, activeMeasure, drillable, {
      back(card, index) {
        removeFrom(card, index);
        void card.render(palette);
      },
      changeDimension(card, dimension) {
        card.state.dimension = dimension;
        void card.render(palette);
      },
      changeGrain(card, grain) {
        card.state.grain = grain;
        void card.render(palette);
      },
    });
  });
  board.append(...cards.map((card) => card.element));
  shell.append(header, filterBar, kpis.element, board);
  const scenario = createScenarioPanel(app, catalog, () => kpis.applied());
  document.body.append(scenario.element);
  scenarioButton.addEventListener('click', () => void scenario.open().catch((error: unknown) => console.error('Scenario failed', error)));

  /*
   * The filter bar joins the board's selection group with the charts' data binding, so a click on a
   * chart shows up in it as a pending chip and anything applied from it filters every chart.
   * Manual, like the group: the drill menu decides what a click means, and a chip's own Apply or
   * Cancel does the same for a filter edited here.
   */
  const filterBarId = 'app-filters';
  runtime.createInstance({
    id: filterBarId,
    type: 'astrato-app-filter-bar' as never,
    groupId: GROUP,
    vSpec: createDefaultVSpec('astrato-app-filter-bar' as never) as never,
    dataBinding: { ...app.dataBinding, fieldMetadata: catalog.metadata } as never,
  });
  await applyRuntimeOperations({
    runtime,
    instanceId: filterBarId,
    operationRequests: [
      { id: 'mode', name: 'setAppFilterBarSelectionMode', payload: 'manual' },
      { id: 'associative', name: 'setAppFilterBarAssociativeFilterEnabled', payload: false },
    ],
  });
  await runtime.mount(filterBar, filterBarId);

  // ── Clicks become drill menus ──────────────────────────────────────────────────────────────
  /*
   * The selection event does not say which object it came from (`sourceInstanceId` is optional and
   * charts leave it unset), so the object is the one the pointer last went down on. Captured on the
   * card, before the chart's own handlers run.
   */
  let lastPointer: { card: Card; x: number; y: number; at: number } | undefined;
  for (const card of cards) {
    card.element.addEventListener(
      'pointerdown',
      (event) => {
        lastPointer = { card, x: event.clientX, y: event.clientY, at: performance.now() };
      },
      true,
    );
  }

  const menu = createDrillMenu();
  let pendingSignature = '';
  let appliedSignature = '';

  const signature = (list: readonly SelectionLike[]) =>
    JSON.stringify(list.map((selection) => [selectionKey(selection), selection.values]));

  /** A breadcrumb whose selection was removed elsewhere (a chip, Reset) is no longer true. */
  const syncPaths = (applied: readonly SelectionLike[]) => {
    const keys = new Set(applied.map(selectionKey));
    for (const card of cards) {
      const broken = card.path.findIndex((step) => !keys.has(step.fieldKey));
      if (broken === -1) continue;
      card.state.dimension = card.path[broken]!.dimension;
      card.path = card.path.slice(0, broken);
      void card.render(palette);
    }
  };

  selections.onActiveSelectionChange(GROUP).subscribe((state: { applied?: SelectionLike[]; pending?: SelectionLike[] }) => {
    const applied = state.applied ?? [];
    const pending = state.pending ?? [];

    const appliedNow = signature(applied);
    if (appliedNow !== appliedSignature) {
      appliedSignature = appliedNow;
      syncPaths(applied);
      void kpis.refresh(applied);
    }

    const pendingNow = signature(pending);
    const grew = pendingNow !== pendingSignature && pending.length > 0;
    pendingSignature = pendingNow;
    if (!grew || !lastPointer || performance.now() - lastPointer.at > 2500) return;

    const newest = pending.at(-1)!;
    const fieldKey = selectionKey(newest);
    if (!fieldKey) return;
    const source = lastPointer.card;
    const values = (newest.values ?? []).map(String);
    const here = source.state.dimension;
    const next = nextLevel(CONFIG, here) ?? nextLevel(CONFIG, columnName(fieldKey));
    const visited = new Set([here, ...source.path.map((step) => step.dimension)]);
    const others = drillable.filter((name) => name !== next && !visited.has(name));

    menu.open({
      x: lastPointer.x,
      y: lastPointer.y,
      selection: { ...newest, fieldKey, values },
      label: here,
      next: next && drillable.includes(next) ? next : undefined,
      others,
      keep: () => selections.applyPendingSelections(GROUP),
      drill(dimension) {
        source.path.push({ dimension: source.state.dimension, fieldKey, values });
        source.state.dimension = dimension;
        // Apply in the same tick as the dimension swap, after the compile: applying first made the
        // drilled chart query twice — once at the old dimension, filtered, then again at the new.
        void source.render(palette, () => selections.applyPendingSelections(GROUP));
      },
      cancel: () => selections.clearPendingSelections(GROUP),
    });
  });

  // ── First paint ────────────────────────────────────────────────────────────────────────────
  // The board shows at once; each chart draws its own loader. Holding the whole page behind
  // the slowest object made a 20-second first query look like a hung app.
  report('Querying…');
  document.getElementById('boot')!.hidden = true;
  await Promise.all([kpis.refresh([]), ...cards.map((card) => card.render(palette))]);
  (window as unknown as { __explorer: unknown }).__explorer = { cards, catalog, app, runtime };
};
