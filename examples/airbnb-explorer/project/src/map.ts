/**
 * The Map tab: every listing at its own latitude and longitude, coloured by a metric.
 *
 * One app query reads each listing's position and metrics under the page's selections; Leaflet
 * draws them on a light basemap. Colour runs through five quantile classes of the metric, so a
 * skewed price still spreads across the ramp, and the legend states each class's range. Zoomed in
 * far enough, the dots in view become price pills, as on Airbnb's own map. A dot opens a card for
 * its listing.
 *
 * Latitude and Longitude are text columns in this layer; they are parsed here, and a row that does
 * not parse is left off the map rather than drawn at 0,0.
 */

import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

import type { MapConfig, MapMetric } from './config';
import type { Catalog } from './fields';
import { calculationFor, formatValue, selectionFilters } from './kpis';
import type { AstratoApp, SelectionLike } from './runtime';

interface Listing {
  readonly lat: number;
  readonly lng: number;
  readonly name: string;
  readonly roomType: string;
  readonly neighbourhood: string;
  readonly values: Record<string, number | undefined>;
}

export interface ListingMap {
  readonly element: HTMLElement;
  /** Re-read under `applied`; drawn now if visible, or when `show` is next called. */
  refresh(applied: readonly SelectionLike[]): Promise<void>;
  /** The tab opened: Leaflet measures its container, which is 0×0 while hidden. */
  show(): void;
}

/** Accent 01 → Primary 02 → Accent 02 → a deep plum: the design system's pinks, light to dark. */
const RAMP = ['#f6d7df', '#f98ba0', '#ff385c', '#d03660', '#7a1a3a'];
const PILL_ZOOM = 15;
const MAX_PILLS = 250;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const escape = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const quantiles = (values: number[], classes: number): number[] => {
  const sorted = [...values].sort((a, b) => a - b);
  return Array.from({ length: classes - 1 }, (_, index) => sorted[Math.floor(((index + 1) / classes) * (sorted.length - 1))]!);
};

export const createListingMap = (app: AstratoApp, catalog: Catalog, config: MapConfig): ListingMap => {
  const keyOf = (name: string) => {
    const field = catalog.dimension(name);
    return field.column ?? field.key;
  };
  const keys = {
    lat: keyOf(config.latitude),
    lng: keyOf(config.longitude),
    name: keyOf(config.name),
    roomType: keyOf(config.roomType),
    neighbourhood: keyOf(config.neighbourhood),
    price: keyOf(config.price),
    rating: keyOf(config.rating),
    nightsFree: keyOf(config.nightsFree),
  };
  const reviews = catalog.measure(config.reviews.name);

  // ── Markup ─────────────────────────────────────────────────────────────────────────────────
  const element = el('section', 'card map-card');
  const head = el('header', 'card-head');
  const heading = el('div');
  const title = el('h2', 'card-title', 'Listings on the map');
  const note = el('p', 'map-note', 'Loading listings…');
  heading.append(title, note);
  const metricTabs = el('div', 'segmented');
  metricTabs.setAttribute('role', 'group');
  metricTabs.setAttribute('aria-label', 'Colour listings by');
  head.append(heading, metricTabs);
  const body = el('div', 'map-body');
  const canvas = el('div', 'map-canvas');
  const legend = el('div', 'map-legend');
  body.append(canvas, legend);
  element.append(head, body);

  let metric: MapMetric = config.metrics[0]!;
  let listings: Listing[] = [];
  let map: L.Map | undefined;
  let dots: L.LayerGroup | undefined;
  let pills: L.LayerGroup | undefined;
  let fitted = false;
  let dirty = true;
  let latest = 0;

  for (const option of config.metrics) {
    const button = el('button', undefined, option.label);
    button.type = 'button';
    button.dataset.metric = option.id;
    button.addEventListener('click', () => {
      metric = option;
      paintTabs();
      draw();
    });
    metricTabs.append(button);
  }
  const paintTabs = () =>
    metricTabs.querySelectorAll<HTMLButtonElement>('button').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.metric === metric.id)));
  paintTabs();

  // ── Drawing ────────────────────────────────────────────────────────────────────────────────
  const ensureMap = () => {
    if (map) return map;
    map = L.map(canvas, { zoomControl: true, preferCanvas: true, attributionControl: true }).setView([42.33, -71.08], 12);
    // OpenStreetMap's own tiles need no key. They are muted in CSS (`.map-tiles`) so the pinks read.
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { referrerPolicy:'strict-origin-when-cross-origin',
      maxZoom: 19,
      className: 'map-tiles',
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map);
    dots = L.layerGroup().addTo(map);
    pills = L.layerGroup().addTo(map);
    map.on('zoomend moveend', paintPills);
    return map;
  };

  const format = (value: number | undefined, option: MapMetric = metric) =>
    value === undefined ? '—' : option.id === 'price' ? `$${formatValue(value, 'integer')}` : formatValue(value, option.format);

  const card = (listing: Listing) =>
    `<div class="map-popup"><p class="map-popup-kicker">${escape(listing.roomType)} · ${escape(listing.neighbourhood)}</p>` +
    `<p class="map-popup-name">${escape(listing.name)}</p><dl>` +
    config.metrics.map((option) => `<div><dt>${escape(option.label)}</dt><dd>${escape(format(listing.values[option.id], option))}</dd></div>`).join('') +
    `</dl></div>`;

  let breaks: number[] = [];
  const colourOf = (value: number | undefined) => {
    if (value === undefined) return '#b0b0b0';
    let index = breaks.findIndex((edge) => value <= edge);
    if (index === -1) index = RAMP.length - 1;
    return RAMP[index]!;
  };

  const paintLegend = (values: number[]) => {
    legend.replaceChildren();
    legend.append(el('p', 'map-legend-title', metric.label));
    if (!values.length) return;
    const min = Math.min(...values);
    const max = Math.max(...values);
    const edges = [min, ...breaks, max];
    RAMP.forEach((colour, index) => {
      const row = el('div', 'map-legend-row');
      const swatch = el('span', 'map-legend-swatch');
      swatch.style.background = colour;
      row.append(swatch, el('span', undefined, `${format(edges[index])} – ${format(edges[index + 1])}`));
      legend.append(row);
    });
    const missing = listings.length - values.length;
    if (missing > 0) {
      const row = el('div', 'map-legend-row');
      const swatch = el('span', 'map-legend-swatch');
      swatch.style.background = '#b0b0b0';
      row.append(swatch, el('span', undefined, `No value (${formatValue(missing, 'integer')})`));
      legend.append(row);
    }
  };

  function paintPills() {
    if (!map || !pills) return;
    pills.clearLayers();
    const zoomedIn = map.getZoom() >= PILL_ZOOM;
    canvas.classList.toggle('is-pills', zoomedIn);
    if (!zoomedIn) return;
    const bounds = map.getBounds();
    const inView = listings.filter((listing) => bounds.contains([listing.lat, listing.lng])).slice(0, MAX_PILLS);
    for (const listing of inView) {
      const icon = L.divIcon({
        className: 'map-pill-anchor',
        html: `<span class="map-pill">${escape(format(listing.values[metric.id]))}</span>`,
        iconSize: undefined,
      });
      L.marker([listing.lat, listing.lng], { icon, riseOnHover: true }).bindPopup(card(listing), { className: 'map-popup-shell', offset: [0, -8] }).addTo(pills);
    }
  }

  const draw = () => {
    const current = ensureMap();
    dots!.clearLayers();
    const values = listings.map((listing) => listing.values[metric.id]).filter((value): value is number => value !== undefined);
    breaks = values.length ? quantiles(values, RAMP.length) : [];
    // Draw the missing first and the highest last, so the top of the range sits on top.
    const ordered = [...listings].sort((a, b) => (a.values[metric.id] ?? -Infinity) - (b.values[metric.id] ?? -Infinity));
    for (const listing of ordered) {
      L.circleMarker([listing.lat, listing.lng], {
        radius: 5,
        weight: 1,
        color: '#ffffff',
        opacity: 0.9,
        fillColor: colourOf(listing.values[metric.id]),
        fillOpacity: 0.9,
      })
        .bindPopup(card(listing), { className: 'map-popup-shell' })
        .addTo(dots!);
    }
    paintLegend(values);
    paintPills();
    note.textContent = `${formatValue(listings.length, 'integer')} listings · coloured by ${metric.label.toLowerCase()}, darker is ${metric.higherIsBetter ? 'better' : 'higher'}`;
    if (!fitted && listings.length) {
      current.fitBounds(L.latLngBounds(listings.map((listing) => [listing.lat, listing.lng] as [number, number])), { padding: [24, 24] });
      fitted = true;
    }
    dirty = false;
  };

  const visible = () => element.offsetParent !== null;

  return {
    element,
    async refresh(applied) {
      const request = ++latest;
      element.dataset.state = 'loading';
      try {
        const result = (await app.client.hostServices.engine.getData({
          semanticLayerId: app.dataBinding.semanticLayerId,
          query: {
            dimensions: [keys.lat, keys.lng, keys.name, keys.roomType, keys.neighbourhood, keys.price, keys.rating, keys.nightsFree].map((fieldKey) => ({ fieldKey })),
            calculations: [calculationFor(reviews, 'reviews', config.reviews.aggregation)],
            filters: selectionFilters(applied),
            limit: 20_000,
          },
        } as never)) as { response?: { data?: Record<string, unknown[]> | unknown[][] } };
        if (request !== latest) return;
        const data = result.response?.data ?? [];
        const rows = (Array.isArray(data) ? data : Object.values(data)) as unknown[][];
        const number = (value: unknown) => (value === null || value === undefined || value === '' ? undefined : Number.isFinite(Number(value)) ? Number(value) : undefined);
        listings = rows
          .map((row) => ({
            lat: Number(row[0]),
            lng: Number(row[1]),
            name: String(row[2] ?? 'Listing'),
            roomType: String(row[3] ?? ''),
            neighbourhood: String(row[4] ?? ''),
            values: { price: number(row[5]), rating: number(row[6]), nightsFree: number(row[7]), reviews: number(row[8]) },
          }))
          .filter((listing) => Number.isFinite(listing.lat) && Number.isFinite(listing.lng) && Math.abs(listing.lat) > 0.1);
        dirty = true;
        if (visible()) draw();
        element.dataset.state = 'ready';
      } catch (error) {
        if (request !== latest) return;
        element.dataset.state = 'error';
        note.textContent = 'Listings could not be loaded.';
        console.error('Map query failed', error);
      }
    },
    show() {
      ensureMap().invalidateSize();
      if (dirty) draw();
    },
  };
};
