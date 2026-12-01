/**
 * The map: one circle per cluster of postcodes, sized by companies and coloured by median age, on
 * OpenStreetMap tiles (npm leaflet). Postcodes are grouped into a screen-sized grid at each zoom,
 * as in the preview. Clicking a circle selects its postcodes in the page's selection group.
 */
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';

export interface PostcodeRow {
  readonly postcode: string;
  readonly companies: number;
  readonly medianAge: number;
  readonly lat: number;
  readonly lon: number;
}

const STOPS = ['#cfe2f3', '#5694ca', '#1d70b8', '#003078'];
const rgb = (c: string) => [1, 3, 5].map((k) => Number.parseInt(c.slice(k, k + 2), 16));
/** Young (pale) to 20+ years (dark blue). */
const colour = (age: number): string => {
  const t = Math.min(1, Math.max(0, age) / 20) * 3;
  const i = Math.min(2, Math.floor(t));
  const f = t - i;
  const a = rgb(STOPS[i]!);
  const b = rgb(STOPS[i + 1]!);
  return `rgb(${a.map((v, k) => Math.round(v + (b[k]! - v) * f)).join(',')})`;
};

export interface MapView {
  setData(rows: readonly PostcodeRow[], fit: boolean): void;
  onPick(handler: (postcodes: string[]) => void): void;
  resize(): void;
}

export const createMapView = (host: HTMLElement): MapView => {
  const map = L.map(host, { zoomSnap: 0.5, preferCanvas: true }).setView([53.48, -2.24], 12);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    // OSM's tile servers refuse requests with no Referer; set it per tile so a host that sends no-referrer cannot strip it.
    referrerPolicy: 'strict-origin-when-cross-origin',
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map);
  const layer = L.layerGroup().addTo(map);
  let rows: readonly PostcodeRow[] = [];
  let picked: (postcodes: string[]) => void = () => undefined;

  const draw = () => {
    layer.clearLayers();
    const cell = (360 / (256 * 2 ** map.getZoom())) * 38;
    const cells = new Map<string, { lat: number; lon: number; n: number; ageSum: number; postcodes: string[] }>();
    for (const row of rows) {
      const key = `${Math.round(row.lat / cell)}_${Math.round(row.lon / (cell * 1.6))}`;
      let c = cells.get(key);
      if (!c) cells.set(key, (c = { lat: 0, lon: 0, n: 0, ageSum: 0, postcodes: [] }));
      c.lat += row.lat * row.companies;
      c.lon += row.lon * row.companies;
      c.n += row.companies;
      // Median per postcode, weighted by companies: an approximation of the cluster's median.
      c.ageSum += row.medianAge * row.companies;
      c.postcodes.push(row.postcode);
    }
    for (const c of cells.values()) {
      const age = c.ageSum / c.n;
      L.circleMarker([c.lat / c.n, c.lon / c.n], { radius: 4 + Math.sqrt(c.n) * 2.2, color: '#fff', weight: 1, fillColor: colour(age), fillOpacity: 0.8 })
        .bindTooltip(
          `<b>${c.n.toLocaleString('en-GB')} companies in sample</b><br>Typical age ${age.toFixed(1)} yrs (company-weighted median by postcode)<br>${/\d/.test(c.postcodes[0] ?? '') ? `${c.postcodes.length} postcode${c.postcodes.length === 1 ? '' : 's'}: click to filter` : `${c.postcodes[0]}: click to show this town`}`,
        )
        .on('click', () => picked(c.postcodes))
        .addTo(layer);
    }
  };
  // moveend, not zoomend: an interrupted flyTo (two applies in a row) left the SVG overlay
  // stranded off-screen with the circles invisible. Canvas plus a redraw on moveend fixes it.
  map.on('moveend', draw);
  // Dev only: lets a test drive a cluster click without pixel hunting.
  if (import.meta.env.DEV) (window as unknown as { __townMap?: unknown }).__townMap = { map, layer };

  return {
    setData(next, fit) {
      rows = next;
      draw();
      if (fit && rows.length) {
        const lats = rows.map((r) => r.lat).sort((a, b) => a - b);
        const lons = rows.map((r) => r.lon).sort((a, b) => a - b);
        // Middle 80% so a stray registered office does not zoom the map out to the whole country.
        const q = (a: number[], p: number) => a[Math.floor((a.length - 1) * p)]!;
        const bounds = L.latLngBounds([q(lats, 0.1), q(lons, 0.1)], [q(lats, 0.9), q(lons, 0.9)]);
        const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (reduce) map.fitBounds(bounds, { maxZoom: 13 });
        else map.flyToBounds(bounds, { maxZoom: 13, duration: 1.2 });
      }
    },
    onPick(handler) {
      picked = handler;
    },
    resize: () => map.invalidateSize(),
  };
};
