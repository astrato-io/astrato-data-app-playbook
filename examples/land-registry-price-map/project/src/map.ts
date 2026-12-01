/**
 * The map: borough circles at city scale, postcode circles once zoomed in (preview look).
 * Colour is median price on the preview's eight-step ramp, size is the number of sales.
 * Data comes from app queries against the layer; the map only draws and reports clicks.
 */

import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export const STOPS = [300e3, 400e3, 500e3, 650e3, 850e3, 1200e3, 2000e3];
export const COLS = ['#ffe9a8', '#fdc77b', '#f8a05a', '#ec7447', '#d4351c', '#a32a66', '#6b2a8a', '#2a1a5e'];
export const colour = (v: number): string => {
  let i = 0;
  while (i < STOPS.length && v >= STOPS[i]!) i++;
  return COLS[i]!;
};

export interface Point {
  readonly id: string;
  readonly lat: number;
  readonly lon: number;
  readonly median: number;
  readonly sales: number;
  readonly tip: string;
}

export interface Bounds {
  readonly south: number;
  readonly north: number;
  readonly west: number;
  readonly east: number;
}

export type MapMode = 'auto' | 'd' | 'p';

export interface PriceMap {
  setBoroughs(points: readonly Point[], selected: string | undefined): void;
  setPostcodes(points: readonly Point[]): void;
  /** Whether postcodes should show at the current zoom and mode. */
  wantsPostcodes(): boolean;
  bounds(): Bounds;
  setMode(mode: MapMode): void;
  flyTo(lat: number, lon: number, zoom: number): void;
  fit(points: readonly { lat: number; lon: number }[]): void;
  popup(lat: number, lon: number, html: string): void;
  closePopup(): void;
  invalidate(): void;
  onMove(handler: () => void): void;
  onBorough(handler: (id: string) => void): void;
  onPostcode(handler: (point: Point) => void): void;
}

export const createPriceMap = (host: HTMLElement, reduceMotion: boolean): PriceMap => {
  const map = L.map(host, { preferCanvas: true, minZoom: 9, scrollWheelZoom: false, zoomControl: false }).setView([51.505, -0.11], 10);
  const canvas = L.canvas({ padding: 0.5 });
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    // OSM's tile servers refuse requests with no Referer; set it per tile so a host that sends no-referrer cannot strip it.
    referrerPolicy: 'strict-origin-when-cross-origin',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 19,
    className: 'basetile',
  }).addTo(map);
  const boroughLayer = L.layerGroup().addTo(map);
  const postcodeLayer = L.layerGroup().addTo(map);
  L.control.zoom({ position: 'topright' }).addTo(map);
  map.on('focus click', () => map.scrollWheelZoom.enable());
  map.on('mouseout', () => map.scrollWheelZoom.disable());

  let mode: MapMode = 'auto';
  let boroughs: readonly Point[] = [];
  let selected: string | undefined;
  let postcodes: readonly Point[] = [];
  let move: () => void = () => undefined;
  let pickBorough: (id: string) => void = () => undefined;
  let pickPostcode: (point: Point) => void = () => undefined;

  const showPostcodes = () => mode === 'p' || (mode === 'auto' && map.getZoom() >= 12);

  const draw = () => {
    boroughLayer.clearLayers();
    postcodeLayer.clearLayers();
    const z = map.getZoom();
    if (!showPostcodes()) {
      const f = z <= 10 ? 1 : z === 11 ? 1.3 : 1.7;
      for (const b of boroughs) {
        const circle = L.circleMarker([b.lat, b.lon], {
          renderer: canvas,
          radius: (4 + Math.sqrt(b.sales) * 0.17) * f,
          fillColor: colour(b.median),
          fillOpacity: 0.78,
          color: '#0b0c0c',
          weight: selected === b.id ? 3.5 : 1,
        }).addTo(boroughLayer);
        circle.bindTooltip(b.tip, { sticky: true });
        circle.on('click', () => pickBorough(b.id));
      }
    } else {
      const zf = z <= 12 ? 0.7 : z <= 13 ? 0.85 : z <= 15 ? 1.1 : 1.4;
      const sorted = [...postcodes].sort((a, b) => b.sales - a.sales);
      for (const p of sorted) {
        const circle = L.circleMarker([p.lat, p.lon], {
          renderer: canvas,
          radius: (2.2 + Math.sqrt(p.sales) * 1.5) * zf,
          fillColor: colour(p.median),
          fillOpacity: 0.8,
          color: '#0b0c0c',
          weight: 0.6,
        }).addTo(postcodeLayer);
        circle.bindTooltip(p.tip, { sticky: true });
        circle.on('click', () => pickPostcode(p));
      }
    }
    const key = document.getElementById('keyT');
    if (key) key.textContent = showPostcodes() ? 'Postcode median price' : 'Borough median price';
  };

  map.on('moveend', () => {
    draw();
    move();
  });

  return {
    setBoroughs(points, sel) {
      boroughs = points;
      selected = sel;
      draw();
    },
    setPostcodes(points) {
      postcodes = points;
      draw();
    },
    wantsPostcodes: showPostcodes,
    bounds() {
      const b = map.getBounds().pad(0.1);
      return { south: b.getSouth(), north: b.getNorth(), west: b.getWest(), east: b.getEast() };
    },
    setMode(next) {
      mode = next;
      draw();
      move();
    },
    flyTo(lat, lon, zoom) {
      map.flyTo([lat, lon], zoom, { animate: !reduceMotion });
    },
    fit(points) {
      if (points.length) map.fitBounds(L.latLngBounds(points.map((p) => [p.lat, p.lon] as [number, number])).pad(0.6), { maxZoom: 16, animate: !reduceMotion });
    },
    popup(lat, lon, html) {
      L.popup({ maxHeight: 260 }).setLatLng([lat, lon]).setContent(html).openOn(map);
    },
    closePopup: () => map.closePopup(),
    invalidate: () => map.invalidateSize(),
    onMove(handler) {
      move = handler;
    },
    onBorough(handler) {
      pickBorough = handler;
    },
    onPostcode(handler) {
      pickPostcode = handler;
    },
  };
};
