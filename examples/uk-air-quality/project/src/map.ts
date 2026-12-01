/**
 * The monitoring-site map: one circle per AURN site, coloured by the site's annual mean of the chosen
 * metric (DAQI colours, or multiples of the WHO annual guideline). Leaflet from npm, OpenStreetMap
 * standard tiles. Clicking a site writes a Site Code selection, so it filters every object.
 */

import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export interface SitePoint {
  readonly code: string;
  readonly name: string;
  readonly type: string;
  readonly lat: number;
  readonly lon: number;
  readonly value: number | undefined;
  readonly tooltip: string;
  readonly colour: string;
}

export interface SiteMap {
  setPoints(points: readonly SitePoint[], selected: string | undefined): void;
  onPick(handler: (code: string) => void): void;
  focus(code: string): void;
  /** Zoom to the points shown (or back to the UK when all are). */
  fit(all: boolean): void;
  invalidate(): void;
}

export const createSiteMap = (host: HTMLElement): SiteMap => {
  const map = L.map(host, { zoomSnap: 0.5, scrollWheelZoom: false }).setView([54.4, -2.6], 6);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    // OSM's tile servers refuse requests with no Referer; set it per tile so a host that sends no-referrer cannot strip it.
    referrerPolicy: 'strict-origin-when-cross-origin',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 19,
  }).addTo(map);
  const layer = L.layerGroup().addTo(map);
  const markers = new Map<string, L.CircleMarker>();
  let picked: (code: string) => void = () => undefined;

  return {
    setPoints(points, selected) {
      layer.clearLayers();
      markers.clear();
      for (const p of points) {
        const on = p.code === selected;
        const marker = L.circleMarker([p.lat, p.lon], {
          radius: on ? 9 : 6,
          weight: on ? 2 : 1,
          color: on ? '#1d1d1b' : '#ffffff',
          fillColor: p.colour,
          fillOpacity: p.value === undefined ? 0.35 : 0.92,
        });
        marker.bindTooltip(p.tooltip);
        marker.on('click', () => picked(p.code));
        marker.addTo(layer);
        markers.set(p.code, marker);
      }
      if (selected) markers.get(selected)?.bringToFront();
    },
    onPick(handler) {
      picked = handler;
    },
    focus(code) {
      const marker = markers.get(code);
      if (marker) map.panTo(marker.getLatLng());
    },
    fit(all) {
      const shown = [...markers.values()].map((m) => m.getLatLng());
      if (all || shown.length === 0) map.setView([54.4, -2.6], 6);
      else map.fitBounds(L.latLngBounds(shown), { padding: [30, 30], maxZoom: 11 });
    },
    invalidate() {
      map.invalidateSize();
    },
  };
};
