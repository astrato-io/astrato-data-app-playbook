/**
 * The Filters panel, after Airbnb's: a button beside the app filter bar opens a dialog of type of place,
 * price range, rooms and beds, amenities and booking options. Nothing applies while it is open —
 * it edits a draft, and the footer counts what that draft would show ("Show 1,234 listings"). The
 * count and the price histogram are queried under the page's other selections plus the draft, so
 * they answer "what would I see", not "what exists".
 *
 * "Show" replaces every selection the panel owns (the host's `apply` hook: one selection call per
 * field), and closing any other way discards the draft. The panel stays beside the app filter bar
 * because the bar cannot express what it does: the price histogram, "at least N" rooms, amenities
 * that must all match, and the live count. The bar shows and clears the resulting selections.
 *
 * Amenities match *all* chosen amenities, as Airbnb's do. A selection on a list column can only
 * mean "any of", so the panel matches each listing's amenities itself and selects the listing ids
 * that have every one.
 */

import { cachedGetData } from './cache';
import type { FiltersConfig, RangeFilterConfig } from './config';
import type { Catalog } from './fields';
import { calculationFor, formatValue, selectionFilters } from './kpis';
import { createRangeFilter, type Range } from './range';
import { selectionKey, type AstratoApp, type SelectionLike } from './runtime';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const svg = (paths: string, className: string): SVGSVGElement => {
  const node = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  node.setAttribute('viewBox', '0 0 24 24');
  node.setAttribute('aria-hidden', 'true');
  node.classList.add(className);
  node.innerHTML = paths;
  return node;
};

/** Line icons in the design system's weight, for the amenity chips. */
const AMENITY_ICONS: Record<string, string> = {
  wifi: '<path d="M2.5 9a14 14 0 0 1 19 0M5.5 12.5a9.5 9.5 0 0 1 13 0M8.6 16a5 5 0 0 1 6.8 0"/><circle cx="12" cy="19.2" r="1"/>',
  parking: '<circle cx="12" cy="12" r="9"/><path d="M10 17V7h3a3 3 0 0 1 0 6h-3"/>',
  snow: '<path d="M12 2.5v19M3.8 7.2l16.4 9.6M3.8 16.8l16.4-9.6M9.5 4l2.5 2 2.5-2M9.5 20l2.5-2 2.5 2"/>',
  heat: '<path d="M10 14.2V5a2 2 0 0 1 4 0v9.2a4 4 0 1 1-4 0z"/><path d="M12 10v6"/>',
  tv: '<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8.5 21h7M12 17v4"/>',
  kitchen: '<path d="M7 3v8M5 3v4a2 2 0 0 0 4 0V3M7 11v10M17 3c-2 1.5-3 4-3 7h3v11"/>',
  washer: '<rect x="4" y="3" width="16" height="18" rx="2"/><circle cx="12" cy="13" r="4.5"/><path d="M7.5 6.5h.01M10.5 6.5h.01"/>',
  dryer: '<rect x="4" y="3" width="16" height="18" rx="2"/><circle cx="12" cy="13" r="4.5"/><path d="M10 12c1-1 3 1 4 0M10 14.5c1-1 3 1 4 0"/>',
  laptop: '<rect x="5" y="5" width="14" height="10" rx="1.5"/><path d="M2.5 19h19"/>',
  paw: '<circle cx="7" cy="10" r="1.8"/><circle cx="17" cy="10" r="1.8"/><circle cx="10" cy="6" r="1.8"/><circle cx="14" cy="6" r="1.8"/><path d="M12 12.5c-3 0-5 3.5-4 5.5s5.5 1 8 0 1-5.5-4-5.5z"/>',
};

const SLIDERS = '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>';
const CLOSE = '<path d="m6 6 12 12M18 6 6 18"/>';

const MAX_ROOMS = 8;

interface Draft {
  roomType?: string;
  price?: Range;
  rooms: Map<string, number>;
  amenities: Set<string>;
  booking: Set<string>;
}

export interface FiltersHooks {
  applied(): readonly SelectionLike[];
  /** Replace the selections on `owned` fields with `next`, in one state change. */
  apply(owned: ReadonlySet<string>, next: readonly SelectionLike[]): void;
  label(fieldKey: string, value: string): string;
}

export interface FiltersPanel {
  readonly button: HTMLButtonElement;
  /** How a chip reads one of the panel's selections, or undefined for someone else's. */
  describe(selection: SelectionLike): { field: string; text: string } | undefined;
  /** Repaint the button's badge from the applied selections. */
  sync(): void;
  /** Ask the engine now for what the first open needs. */
  warm(): void;
}

/** `{TV,"Wireless Internet",Kitchen}` → the set of names. */
const parseAmenities = (raw: unknown): Set<string> =>
  new Set([...String(raw ?? '').matchAll(/"([^"]*)"|([^,{}"]+)/g)].map((match) => (match[1] ?? match[2] ?? '').trim()).filter(Boolean));

export const createFilters = (
  app: AstratoApp,
  catalog: Catalog,
  config: FiltersConfig,
  rangeConfig: RangeFilterConfig | undefined,
  hooks: FiltersHooks,
): FiltersPanel => {
  const keys = {
    roomType: catalog.dimension(config.roomType).key,
    rooms: config.rooms.map((room) => ({ ...room, key: catalog.dimension(room.field).key })),
    id: catalog.dimension(config.amenities.idField).key,
    amenities: catalog.dimension(config.amenities.listField).key,
    booking: config.booking.map((option) => ({ ...option, key: catalog.dimension(option.field).key })),
  };
  const count = catalog.measure(config.countBy.name);

  const query = async (body: object) => {
    const result = await cachedGetData(app, body);
    const data = result.response?.data ?? [];
    return (Array.isArray(data) ? data : Object.values(data)) as unknown[][];
  };

  // ── Reference data ───────────────────────────────────────────────────────────────────────
  // The type and room lists are small and the dialog needs them to draw. The amenity list is a row
  // per listing and only matters once an amenity is picked, so it loads beside the dialog, not
  // before it; `warm` starts both shortly after the page loads.
  let roomTypes: string[] = [];
  const roomValues = new Map<string, string[]>();
  let amenityIndex: { id: number; amenities: Set<string> }[] | undefined;
  let loaded: Promise<void> | undefined;
  let amenitiesLoaded: Promise<void> | undefined;
  const load = () =>
    (loaded ??= (async () => {
      const distinct = (fieldKey: string) => query({ dimensions: [{ fieldKey }], measures: [], filters: [], limit: 200 });
      const [types, ...rooms] = await Promise.all([distinct(keys.roomType), ...keys.rooms.map((room) => distinct(room.key))]);
      roomTypes = types.map((row) => row[0]).filter((value): value is string => typeof value === 'string' && value !== '').sort();
      keys.rooms.forEach((room, index) => {
        roomValues.set(room.key, rooms[index]!.map((row) => row[0]).filter((value) => value !== null && value !== '').map(String));
      });
    })());
  const loadAmenities = () =>
    (amenitiesLoaded ??= (async () => {
      const listings = await query({ dimensions: [{ fieldKey: keys.id }, { fieldKey: keys.amenities }], measures: [], filters: [], limit: 20_000 });
      amenityIndex = listings.map((row) => ({ id: Number(row[0]), amenities: parseAmenities(row[1]) })).filter((row) => Number.isFinite(row.id));
    })().catch((error) => {
      amenitiesLoaded = undefined;
      throw error;
    }));

  // ── Draft ↔ selections ────────────────────────────────────────────────────────────────────
  let rangeKey: string | undefined;
  /** The amenities last applied, since the id list they became cannot be read back as names. */
  let appliedAmenities = new Set<string>();

  const owned = (): Set<string> =>
    new Set([keys.roomType, ...keys.rooms.map((room) => room.key), keys.id, ...keys.booking.map((option) => option.key), ...(rangeKey ? [rangeKey] : [])]);

  const idsWith = (labels: ReadonlySet<string>): number[] => {
    const choices = config.amenities.choices.filter((choice) => labels.has(choice.label));
    return (amenityIndex ?? [])
      .filter((listing) => choices.every((choice) => choice.match.some((name) => listing.amenities.has(name))))
      .map((listing) => listing.id);
  };

  const toSelections = (draft: Draft, except?: string): SelectionLike[] => {
    const out: (SelectionLike & { fieldKey: string })[] = [];
    if (draft.roomType) out.push({ fieldKey: keys.roomType, values: [draft.roomType] });
    if (draft.price && rangeKey) out.push({ fieldKey: rangeKey, operator: 'between', values: [draft.price.from, draft.price.to] });
    for (const room of keys.rooms) {
      const least = draft.rooms.get(room.key) ?? 0;
      if (least > 0) out.push({ fieldKey: room.key, values: (roomValues.get(room.key) ?? []).filter((value) => Number(value) >= least) });
    }
    // No listing has them all: an id no listing has, so the count reads 0 rather than everything.
    if (draft.amenities.size) out.push({ fieldKey: keys.id, values: idsWith(draft.amenities).length ? idsWith(draft.amenities) : [-1] });
    for (const option of keys.booking) if (draft.booking.has(option.key)) out.push({ fieldKey: option.key, values: [option.value] });
    return out.filter((selection) => selection.fieldKey !== except);
  };

  const fromApplied = (): Draft => {
    const applied = hooks.applied();
    const find = (key: string) => applied.find((selection) => selectionKey(selection) === key);
    const draft: Draft = { rooms: new Map(), amenities: new Set(), booking: new Set() };
    const type = find(keys.roomType)?.values;
    if (type?.length === 1) draft.roomType = String(type[0]);
    const price = rangeKey ? find(rangeKey) : undefined;
    const [from, to] = (price?.values ?? []).map(Number);
    if (price && Number.isFinite(from) && Number.isFinite(to)) draft.price = { from: from!, to: to! };
    for (const room of keys.rooms) {
      const values = (find(room.key)?.values ?? []).map(Number).filter(Number.isFinite);
      if (values.length) draft.rooms.set(room.key, Math.max(1, Math.min(...values)));
    }
    if (find(keys.id)) draft.amenities = new Set(appliedAmenities);
    for (const option of keys.booking) {
      if ((find(option.key)?.values ?? []).map(String).includes(option.value)) draft.booking.add(option.key);
    }
    return draft;
  };

  let draft: Draft = { rooms: new Map(), amenities: new Set(), booking: new Set() };
  const others = () => {
    const mine = owned();
    return hooks.applied().filter((selection) => !mine.has(selectionKey(selection) ?? ''));
  };

  // ── Dialog ────────────────────────────────────────────────────────────────────────────────
  const backdrop = el('div', 'modal-backdrop');
  backdrop.hidden = true;
  const dialog = el('div', 'modal');
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'filters-title');
  const head = el('header', 'modal-head');
  const close = el('button', 'modal-close');
  close.type = 'button';
  close.setAttribute('aria-label', 'Close');
  close.append(svg(CLOSE, 'modal-close-icon'));
  const title = el('h2', 'modal-title', 'Filters');
  title.id = 'filters-title';
  head.append(close, title);
  const body = el('div', 'modal-body');
  const foot = el('footer', 'modal-foot');
  const clear = el('button', 'link-button', 'Clear all');
  clear.type = 'button';
  const show = el('button', 'button-primary', 'Show listings');
  show.type = 'button';
  foot.append(clear, show);
  dialog.append(head, body, foot);
  backdrop.append(dialog);
  document.body.append(backdrop);

  const section = (heading: string, note?: string) => {
    const node = el('section', 'modal-section');
    node.append(el('h3', 'modal-section-title', heading));
    if (note) node.append(el('p', 'modal-section-note', note));
    body.append(node);
    return node;
  };

  // Type of place: the design system's pill tabs.
  const typeSection = section('Type of place', 'Search rooms, entire homes or shared spaces.');
  const typeTabs = el('div', 'pill-tabs');
  typeSection.append(typeTabs);

  // Price range: the histogram and rheostat, editing the draft.
  const range = rangeConfig
    ? createRangeFilter(app, catalog, rangeConfig, (value) => {
        draft.price = value;
        schedule(false);
      })
    : undefined;
  rangeKey = range?.fieldKey;
  if (range) {
    section(rangeConfig!.title).append(range.element);
  }

  // Rooms and beds: steppers.
  const roomsSection = section('Rooms and beds');
  const steppers = keys.rooms.map((room) => {
    const row = el('div', 'stepper-row');
    const minus = el('button', 'stepper-button', '−');
    const plus = el('button', 'stepper-button', '+');
    const value = el('span', 'stepper-value', 'Any');
    minus.type = plus.type = 'button';
    minus.setAttribute('aria-label', `Fewer ${room.label.toLowerCase()}`);
    plus.setAttribute('aria-label', `More ${room.label.toLowerCase()}`);
    const control = el('div', 'stepper');
    control.append(minus, value, plus);
    row.append(el('span', 'stepper-label', room.label), control);
    const step = (by: number) => {
      const next = Math.min(MAX_ROOMS, Math.max(0, (draft.rooms.get(room.key) ?? 0) + by));
      if (next) draft.rooms.set(room.key, next);
      else draft.rooms.delete(room.key);
      paint();
      schedule(true);
    };
    minus.addEventListener('click', () => step(-1));
    plus.addEventListener('click', () => step(1));
    roomsSection.append(row);
    return { room, minus, plus, value };
  });

  // Amenities: toggle chips with icons.
  const amenitySection = section('Amenities', 'Listings with every amenity you pick.');
  const amenityChips = el('div', 'amenity-chips');
  amenitySection.append(amenityChips);
  const chipButtons = config.amenities.choices.map((choice) => {
    const chip = el('button', 'amenity-chip');
    chip.type = 'button';
    chip.append(svg(AMENITY_ICONS[choice.icon] ?? '', 'amenity-icon'), el('span', undefined, choice.label));
    chip.addEventListener('click', () => {
      if (draft.amenities.has(choice.label)) draft.amenities.delete(choice.label);
      else draft.amenities.add(choice.label);
      paint();
      schedule(true);
    });
    amenityChips.append(chip);
    return { choice, chip };
  });

  // Booking options: the design system's toggles.
  const bookingSection = section('Booking options');
  const toggles = keys.booking.map((option) => {
    const row = el('label', 'toggle-row');
    const text = el('span', 'toggle-text');
    text.append(el('span', 'toggle-label', option.label), el('span', 'toggle-note', option.description));
    const input = el('input', 'toggle');
    input.type = 'checkbox';
    input.setAttribute('role', 'switch');
    input.addEventListener('change', () => {
      if (input.checked) draft.booking.add(option.key);
      else draft.booking.delete(option.key);
      schedule(true);
    });
    row.append(text, input);
    bookingSection.append(row);
    return { option, input };
  });

  const paint = () => {
    typeTabs.replaceChildren(
      ...[undefined, ...roomTypes].map((type) => {
        const tab = el('button', 'pill-tab', type ?? 'Any type');
        tab.type = 'button';
        tab.setAttribute('aria-pressed', String(draft.roomType === type));
        tab.addEventListener('click', () => {
          draft.roomType = type;
          paint();
          schedule(true);
        });
        return tab;
      }),
    );
    for (const { room, minus, plus, value } of steppers) {
      const least = draft.rooms.get(room.key) ?? 0;
      value.textContent = least ? `${least}+` : 'Any';
      minus.disabled = least === 0;
      plus.disabled = least >= MAX_ROOMS;
    }
    for (const { choice, chip } of chipButtons) chip.setAttribute('aria-pressed', String(draft.amenities.has(choice.label)));
    for (const { option, input } of toggles) input.checked = draft.booking.has(option.key);
    const empty = !draft.roomType && !draft.price && !draft.rooms.size && !draft.amenities.size && !draft.booking.size;
    clear.disabled = empty;
  };

  // ── Counting ───────────────────────────────────────────────────────────────────────────────
  let timer: number | undefined;
  let latest = 0;
  const recount = async (histogram: boolean) => {
    const request = ++latest;
    show.dataset.state = 'loading';
    try {
      if (draft.amenities.size) await loadAmenities();
      if (request !== latest) return;
      if (histogram && range && rangeKey) {
        const own = draft.price ? { fieldKey: rangeKey, operator: 'between', values: [draft.price.from, draft.price.to] } : undefined;
        void range.refresh([...others(), ...toSelections(draft, rangeKey)], own);
      }
      const rows = await query({
        dimensions: [],
        calculations: [calculationFor(count, 'n', config.countBy.aggregation)],
        filters: selectionFilters([...others(), ...toSelections(draft)]),
      });
      if (request !== latest) return;
      const n = Number(rows[0]?.[0] ?? 0);
      show.textContent = `Show ${formatValue(Number.isFinite(n) ? n : 0, 'integer')} ${config.noun}`;
      show.dataset.state = 'ready';
    } catch (error) {
      if (request !== latest) return;
      show.textContent = `Show ${config.noun}`;
      show.dataset.state = 'ready';
      console.error('Filters count failed', error);
    }
  };
  function schedule(histogram: boolean) {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void recount(histogram), 180);
  }

  // ── Open, apply, dismiss ──────────────────────────────────────────────────────────────────
  let returnFocus: HTMLElement | null = null;
  const dismiss = () => {
    backdrop.hidden = true;
    document.documentElement.classList.remove('has-modal');
    returnFocus?.focus();
  };
  const open = async () => {
    returnFocus = document.activeElement as HTMLElement | null;
    backdrop.hidden = false;
    document.documentElement.classList.add('has-modal');
    show.textContent = `Show ${config.noun}`;
    show.dataset.state = 'loading';
    dialog.dataset.state = 'loading';
    close.focus();
    void loadAmenities().catch((error) => console.error('Amenities failed to load', error));
    await load();
    draft = fromApplied();
    dialog.dataset.state = 'ready';
    paint();
    void recount(true);
  };

  close.addEventListener('click', dismiss);
  backdrop.addEventListener('pointerdown', (event) => {
    if (event.target === backdrop) dismiss();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !backdrop.hidden) dismiss();
  });
  clear.addEventListener('click', () => {
    draft = { rooms: new Map(), amenities: new Set(), booking: new Set() };
    paint();
    schedule(true);
  });
  show.addEventListener('click', async () => {
    if (draft.amenities.size) await loadAmenities();
    appliedAmenities = new Set(draft.amenities);
    hooks.apply(owned(), toSelections(draft));
    dismiss();
  });

  // ── The button in the filter bar ───────────────────────────────────────────────────────────
  const button = el('button', 'filters-button');
  button.type = 'button';
  const badge = el('span', 'filters-badge');
  button.append(svg(SLIDERS, 'filters-icon'), el('span', undefined, 'Filters'), badge);
  button.addEventListener('click', () => void open());

  const describe = (selection: SelectionLike): { field: string; text: string } | undefined => {
    const key = selectionKey(selection);
    const values = (selection.values ?? []).map(String);
    if (!key) return undefined;
    if (key === keys.id) return { field: 'Amenities', text: appliedAmenities.size ? [...appliedAmenities].join(', ') : `${values.length} listings` };
    const room = keys.rooms.find((candidate) => candidate.key === key);
    if (room) {
      const least = Math.min(...values.map(Number).filter(Number.isFinite));
      return { field: room.label, text: Number.isFinite(least) ? `${least}+` : values.join(', ') };
    }
    if (key === rangeKey && range) return { field: 'Price', text: range.describe(selection.values ?? []) };
    const option = keys.booking.find((candidate) => candidate.key === key);
    if (option) return { field: option.label, text: values.map((value) => hooks.label(key, value)).join(', ') };
    return undefined;
  };

  return {
    button,
    describe,
    warm() {
      // Idle time after the page is up: the reference lists, the amenity index and the unfiltered
      // price histogram, so the first open finds them answered.
      void load().catch(() => undefined);
      void loadAmenities().catch(() => undefined);
      void range?.prefetch();
      // The footer's count with nothing chosen, exactly as `recount` asks for it.
      void query({ dimensions: [], calculations: [calculationFor(count, 'n', config.countBy.aggregation)], filters: selectionFilters([...others()]) }).catch(() => undefined);
    },
    sync() {
      const mine = owned();
      const active = hooks.applied().filter((selection) => mine.has(selectionKey(selection) ?? '')).length;
      badge.textContent = active ? String(active) : '';
      badge.hidden = active === 0;
      button.classList.toggle('is-active', active > 0);
    },
  };
};
