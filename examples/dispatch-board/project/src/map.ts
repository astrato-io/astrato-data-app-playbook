/**
 * The dispatch map: Leaflet on OpenStreetMap tiles (the same mechanism as uk-air-quality and data-superhero-map; the SDK ships
 * no map object). Leaflet only draws what the semantic layer returned: job positions and status, van positions and the
 * previous-stop coordinates that make each route a line. Nothing here computes a position, ETA or route order.
 */

import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export interface JobPt {
  readonly id: string;
  readonly lat: number;
  readonly lon: number;
  readonly status: 0 | 1 | 2;
  readonly moved: boolean;
  readonly label: string;
  readonly tooltip: string;
}
export interface VanPt {
  readonly id: string;
  readonly lat: number;
  readonly lon: number;
  readonly tooltip: string;
  readonly role: 'plain' | 'selected' | 'candidate' | 'target';
  readonly rank?: number;
}
export interface RouteLine {
  readonly points: readonly (readonly [number, number])[];
  readonly kind: 'selected' | 'from';
}
export interface MapState {
  readonly jobs: readonly JobPt[];
  readonly vans: readonly VanPt[];
  readonly routes: readonly RouteLine[];
  readonly depot?: { readonly lat: number; readonly lon: number };
  readonly selectedJob?: string;
  /** Dashed hints from the selected late job to each candidate van. */
  readonly hints: readonly (readonly [readonly [number, number], readonly [number, number]])[];
  /** Zoom to the route, the job and the candidates (otherwise keep the view; the first draw fits every job). */
  readonly refit: boolean;
}

export const COLOURS = { late: '#e5484d', risk: '#f0a02e', ok: '#1f9d8a', navy: '#274c77' } as const;
const STATUS = [COLOURS.ok, COLOURS.risk, COLOURS.late] as const;
const GM: [number, number] = [53.5, -2.3];

export interface DispatchMap {
  draw(state: MapState): void;
  onJob(handler: (id: string) => void): void;
  onVan(handler: (id: string) => void): void;
  invalidate(): void;
}

export const createDispatchMap = (host: HTMLElement): DispatchMap => {
  const map = L.map(host, { zoomSnap: 0.25, scrollWheelZoom: false }).setView(GM, 10);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    // OSM tile servers refuse requests with no Referer; set it per tile so a host that sends no-referrer cannot strip it.
    referrerPolicy: 'strict-origin-when-cross-origin',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 19,
    className: 'dsp-tiles',
  }).addTo(map);
  map.createPane('routes').style.zIndex = '420';
  map.createPane('jobs').style.zIndex = '450';
  map.createPane('vans').style.zIndex = '620';
  const layer = L.layerGroup().addTo(map);
  let pickedJob: (id: string) => void = () => undefined;
  let pickedVan: (id: string) => void = () => undefined;
  let first = true;

  const vanIcon = (v: VanPt): L.DivIcon => {
    const badge = v.rank ? `<b class="vb">${v.rank}</b>` : '';
    return L.divIcon({
      className: 'van-wrap',
      iconSize: [38, 24],
      iconAnchor: [19, 12],
      html: `<div class="van ${v.role}"><span class="cab"></span>${v.id}${badge}</div>`,
    });
  };

  return {
    onJob(h) {
      pickedJob = h;
    },
    onVan(h) {
      pickedVan = h;
    },
    invalidate() {
      map.invalidateSize();
    },
    draw(s) {
      layer.clearLayers();
      const fit: L.LatLngTuple[] = [];
      for (const r of s.routes) {
        const sel = r.kind === 'selected';
        L.polyline(r.points.map((p) => [p[0], p[1]] as L.LatLngTuple), { pane: 'routes', color: sel ? COLOURS.navy : '#7b8794', weight: sel ? 4 : 3, opacity: sel ? 0.85 : 0.7, dashArray: sel ? undefined : '6 6', lineJoin: 'round' }).addTo(layer);
        if (sel) for (const p of r.points) fit.push([p[0], p[1]]);
      }
      for (const [a, b] of s.hints) L.polyline([[a[0], a[1]], [b[0], b[1]]], { pane: 'routes', color: COLOURS.risk, weight: 2, opacity: 0.9, dashArray: '2 6' }).addTo(layer);
      if (s.depot) L.circleMarker([s.depot.lat, s.depot.lon], { pane: 'jobs', radius: 6, weight: 2, color: '#ffffff', fillColor: COLOURS.navy, fillOpacity: 1 }).bindTooltip('Depot (Trafford Park)').addTo(layer);
      // on-time first, late last, so late jobs draw on top
      for (const j of [...s.jobs].sort((a, b) => a.status - b.status)) {
        const on = j.id === s.selectedJob;
        const showLabel = on || j.status === 2;
        const m = L.circleMarker([j.lat, j.lon], {
          pane: 'jobs',
          radius: on ? 9 : j.status === 2 ? 6 : 4.5,
          weight: on ? 3 : j.moved ? 3 : 1.5,
          color: on ? '#16212b' : j.moved ? COLOURS.navy : '#ffffff',
          fillColor: STATUS[j.status],
          fillOpacity: j.status === 0 && !on ? 0.75 : 1,
        });
        m.bindTooltip(on ? j.tooltip : j.label, { permanent: showLabel, direction: 'right', offset: [on ? 10 : 6, 0], className: `dsp-lab${on ? ' on' : ''}` });
        m.on('click', () => pickedJob(j.id));
        m.addTo(layer);
        if (on) fit.push([j.lat, j.lon]);
      }
      for (const v of s.vans) {
        const m = L.marker([v.lat, v.lon], { pane: 'vans', icon: vanIcon(v), keyboard: false, zIndexOffset: v.role === 'plain' ? 0 : 500 });
        m.bindTooltip(v.tooltip, { direction: 'top', offset: [0, -12] });
        m.on('click', () => pickedVan(v.id));
        m.addTo(layer);
        if (v.role === 'candidate' || v.role === 'target') fit.push([v.lat, v.lon]);
      }
      if (first) {
        first = false;
        const all = s.jobs.map((j) => [j.lat, j.lon] as L.LatLngTuple);
        if (all.length) map.fitBounds(L.latLngBounds(all), { padding: [24, 24], maxZoom: 11 });
      } else if (s.refit && fit.length) {
        map.fitBounds(L.latLngBounds(fit), { padding: [40, 40], maxZoom: 12, animate: true });
      }
    },
  };
};
