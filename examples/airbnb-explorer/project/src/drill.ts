/**
 * Drill-down built from what the packages do ship: a click is a pending selection.
 *
 * The visualization runtime has no click event and no drill action — a mark reports a click only as
 * a *pending* selection in its group. That is enough. The page listens for a new pending selection,
 * attributes it to the object the pointer went down on, and opens a menu at the pointer:
 *
 *   Furniture  (Category)
 *   ─ Keep only Furniture          apply the selection, every object filters
 *   ─ Drill into Furniture by …    apply it, AND swap this object's dimension
 *       Sub-Category   next level
 *       Region, Segment, Ship Mode …
 *   ─ Cancel                       discard the pending selection
 *
 * Swapping the dimension is a new definition pushed into the mounted instance (see objects.ts). The
 * path taken is kept per object and drawn as breadcrumbs; stepping back removes the selections the
 * later steps applied and restores the dimension of that step. The engine's own drill-through
 * dimensions are not used: `setGroupedDimensions` changes the level but a mounted chart does not
 * re-query until its vSpec changes, and a picker is more useful than a fixed path anyway.
 */

import type { ChartConfig, ExplorerConfig, MeasureChoice } from './config';
import { shown } from './fields';
import { unitOf } from './ibcs';
import type { MountedObject, ObjectState, Palette } from './objects';
import type { SelectionLike } from './runtime';

export interface PathStep {
  /** The dimension the object showed before this step. */
  readonly dimension: string;
  readonly fieldKey: string;
  readonly values: readonly (string | number)[];
  /** How the values read in a crumb, where the raw values do not (a price bucket's range). */
  readonly display?: readonly string[];
}

export interface Card {
  readonly config: ChartConfig;
  readonly element: HTMLElement;
  readonly object: MountedObject;
  readonly state: ObjectState;
  path: PathStep[];
  /** A long horizontal bar: its body scrolls, and its height follows the row count. */
  readonly scrolls: boolean;
  /** Size the chart for `rows` bars; a scrolling card takes over its body's height from there. */
  setRows(rows: number): void;
  render(palette: Palette, beforeUpdate?: () => void): Promise<void>;
}

/** One bar's pitch in a scrolling chart (at least), and what its axis and padding take on top. */
const ROW_PX = 28;
const AXIS_PX = 44;
/** A scrolling chart never shows more bars than this at once; a tall card makes its bars taller. */
const MAX_VISIBLE_ROWS = 15;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const valuesLabel = (values: readonly string[]): string =>
  values.length <= 2 ? values.join(', ') : `${values.slice(0, 2).join(', ')} +${values.length - 2}`;

export interface CardCallbacks {
  /** Step back to crumb `index` (0 is the starting view). */
  back(card: Card, index: number): void;
  changeDimension(card: Card, dimension: string): void;
  changeGrain(card: Card, grain: 'year' | 'quarter' | 'month'): void;
}

/**
 * With `entity`, the title is an IBCS title: who, what in which unit, and the scope —
 * `Airbnb Boston / Listings in # / by Neighbourhood`.
 */
export interface CardOptions {
  readonly entity?: string;
  /** A table's measures, for its title. */
  readonly tableMeasures?: readonly MeasureChoice[];
}

export const createCard = (
  config: ChartConfig,
  object: MountedObject,
  measure: MeasureChoice,
  drillable: readonly string[],
  callbacks: CardCallbacks,
  options: CardOptions = {},
): Card => {
  const element = el('section', `card card--${config.size}`);
  element.dataset.object = config.id;
  const head = el('header', 'card-head');
  const title = el('h2', 'card-title');
  const crumbs = el('nav', 'crumbs');
  crumbs.setAttribute('aria-label', 'Drill path');
  const tools = el('div', 'card-tools');
  head.append(title, tools, crumbs);
  // Long horizontal bars scroll inside the card instead of squeezing every row into its height.
  const scrolls = config.type === 'bar' && config.horizontal === true && (config.topN ?? 12) > 10;
  const body = el('div', scrolls ? 'card-body card-body--scroll' : 'card-body');
  body.append(object.host);
  element.append(head, body);

  const state: ObjectState = { dimension: config.dimension, grain: config.grains?.[0], measure: config.measure ?? measure };

  // A date object changes grain, not dimension: its breadcrumb is the grain buttons.
  let picker: HTMLSelectElement | undefined;
  if (config.grains) {
    const group = el('div', 'segmented');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', 'Date grain');
    for (const grain of config.grains) {
      const button = el('button', undefined, grain[0]!.toUpperCase() + grain.slice(1));
      button.type = 'button';
      button.dataset.grain = grain;
      button.addEventListener('click', () => callbacks.changeGrain(card, grain));
      group.append(button);
    }
    tools.append(group);
  } else if (config.type !== 'split') {
    const label = el('label', 'by');
    label.append(el('span', undefined, 'By'));
    picker = el('select');
    picker.setAttribute('aria-label', 'Break down by');
    for (const name of drillable) picker.append(new Option(shown(name), name));
    picker.addEventListener('change', () => callbacks.changeDimension(card, picker!.value));
    label.append(picker);
    tools.append(label);
  }

  const tableLabels = options.tableMeasures?.length
    ? options.tableMeasures.map((m, i) => (i === 0 ? (m.label ?? m.name) : (m.label ?? m.name).toLowerCase())).join(', ')
    : undefined;

  const paint = () => {
    const metric = state.measure.label ?? state.measure.name;
    if (options.entity) {
      title.className = 'card-title card-title--ibcs';
      const what = el('span', 'ibcs-what');
      const unit = unitOf(state.measure);
      // A table names its columns in their headers, with units; its title lists them.
      if (config.type === 'table') what.append(el('strong', undefined, tableLabels ?? metric));
      else what.append(el('strong', undefined, metric), unit ? ` in ${unit}` : '');
      const scope = [state.grain ? `by ${state.grain}` : `by ${shown(state.dimension)}`, object.scope]
        .filter(Boolean)
        .join(' · ');
      title.replaceChildren(el('span', 'ibcs-entity', options.entity), what, el('span', 'ibcs-scope', scope));
    } else {
      title.textContent =
        config.type === 'table' || config.type === 'split' ? shown(state.dimension) : `${metric} by ${shown(state.dimension)}`;
    }
    if (picker) {
      if (![...picker.options].some((option) => option.value === state.dimension)) {
        picker.append(new Option(shown(state.dimension), state.dimension));
      }
      picker.value = state.dimension;
    }
    tools.querySelectorAll<HTMLButtonElement>('[data-grain]').forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.grain === state.grain));
    });
    crumbs.replaceChildren();
    crumbs.hidden = card.path.length === 0;
    card.path.forEach((step, index) => {
      const previous = card.path[index - 1];
      const crumb = el('button', 'crumb', index === 0 ? `All ${shown(step.dimension)}` : valuesLabel(previous!.display ?? previous!.values.map(String)));
      crumb.type = 'button';
      crumb.title = `Back to ${shown(step.dimension)}`;
      crumb.addEventListener('click', () => callbacks.back(card, index));
      crumbs.append(crumb, el('span', 'crumb-sep', '›'));
    });
    if (card.path.length) {
      const last = card.path.at(-1)!;
      crumbs.append(el('span', 'crumb crumb--here', valuesLabel(last.display ?? last.values.map(String))));
    }
  };

  const card: Card = {
    config,
    element,
    object,
    state,
    path: [],
    scrolls,
    setRows(rows) {
      if (!scrolls) return;
      // Never shorter than the card: a filter down to three rows fills it like any other chart.
      const n = Math.max(1, rows);
      object.host.style.setProperty(
        '--rows-height',
        `max(${n * ROW_PX + AXIS_PX}px, calc((100% - ${AXIS_PX}px) * ${n / MAX_VISIBLE_ROWS} + ${AXIS_PX}px))`,
      );
    },
    async render(palette, beforeUpdate) {
      paint();
      try {
        await object.render(state, palette, beforeUpdate);
        element.dataset.state = object.host.dataset.status === 'error' ? 'error' : 'ready';
        // A self-drawn chart knows its rows and its span only once it has its data.
        if (object.rows !== undefined) card.setRows(object.rows);
        if (object.selfDrawn) paint();
      } catch (error) {
        element.dataset.state = 'error';
        console.error(error);
      }
    },
  };
  return card;
};

/** The next level after `dimension` in any configured hierarchy. */
export const nextLevel = (config: ExplorerConfig, dimension: string): string | undefined => {
  for (const path of config.hierarchies) {
    const index = path.indexOf(dimension);
    if (index !== -1 && index < path.length - 1) return path[index + 1];
  }
  return undefined;
};

export interface MenuRequest {
  readonly x: number;
  readonly y: number;
  readonly selection: SelectionLike & { fieldKey: string; values: readonly (string | number)[] };
  /** How the values read, where the raw ones do not. */
  readonly display?: readonly string[];
  /** What the clicked values are, as the reader saw it: the object's dimension. */
  readonly label: string;
  readonly next?: string;
  readonly others: readonly string[];
  keep(): void;
  drill(dimension: string): void;
  cancel(): void;
}

/** The menu at the pointer. One on the page; opening it again replaces it. */
export const createDrillMenu = () => {
  const menu = el('div', 'drill-menu');
  menu.setAttribute('role', 'menu');
  menu.hidden = true;
  document.body.append(menu);
  let current: MenuRequest | undefined;

  const close = (cancelled: boolean) => {
    if (menu.hidden) return;
    menu.hidden = true;
    const request = current;
    current = undefined;
    if (cancelled) request?.cancel();
  };

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') close(true);
  });
  document.addEventListener('pointerdown', (event) => {
    if (!menu.hidden && !menu.contains(event.target as Node)) close(true);
  }, true);

  const item = (label: string, hint: string | undefined, run: () => void, className = 'drill-item') => {
    const button = el('button', className);
    button.type = 'button';
    button.setAttribute('role', 'menuitem');
    button.append(el('span', 'drill-item-label', label));
    if (hint) button.append(el('span', 'drill-item-hint', hint));
    button.addEventListener('click', () => {
      current = undefined;
      menu.hidden = true;
      run();
    });
    return button;
  };

  return {
    open(request: MenuRequest) {
      current = request;
      const values = valuesLabel(request.display ?? request.selection.values.map(String));
      const heading = el('div', 'drill-head');
      heading.append(el('strong', undefined, values), el('span', undefined, shown(request.label)));
      const list = el('div', 'drill-list');
      if (request.next) list.append(item(shown(request.next), 'next level', () => request.drill(request.next!), 'drill-item drill-item--next'));
      for (const name of request.others) list.append(item(shown(name), undefined, () => request.drill(name)));
      menu.replaceChildren(
        heading,
        item(`Keep only ${values}`, 'filter the page', () => request.keep()),
        el('p', 'drill-section', `Drill into ${values} by`),
        list,
        item('Cancel', 'Esc', () => request.cancel(), 'drill-item drill-item--quiet'),
      );
      menu.hidden = false;
      // Keep it on screen: measured after it is laid out, then clamped to the viewport.
      const { width, height } = menu.getBoundingClientRect();
      menu.style.left = `${Math.max(8, Math.min(request.x + 8, window.innerWidth - width - 8))}px`;
      menu.style.top = `${Math.max(8, Math.min(request.y + 8, window.innerHeight - height - 8))}px`;
      (menu.querySelector('.drill-item--next, .drill-item') as HTMLElement | null)?.focus();
    },
    close: () => close(true),
  };
};
