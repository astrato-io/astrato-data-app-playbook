/**
 * The map: Leaflet over OpenStreetMap tiles that CSS turns midnight blue. One layer holds the current
 * mode's markers (pulsing dots for heroes, snowflake pins for user groups); a second holds the polar
 * bears standing on some groups, which stay in both modes. Markers are DOM, so every animation is CSS.
 */

import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

import { BEARS } from './config';
import { chapterUrl } from './chapters';
import type { Group, Hero } from './data';
import qrcode from './vendor/qrcode';

const bearFiles = import.meta.glob('./assets/bears/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>;
const bearUrl = (file: string): string => bearFiles[`./assets/bears/${file}.webp`] ?? '';

export type Kind = 'hero' | 'group';
export type Pick = (kind: Kind, id: string) => void;

const SNOWFLAKE =
  '<svg viewBox="-12 -12 24 24" aria-hidden="true"><g stroke="currentColor" stroke-width="2.2" stroke-linecap="round" fill="none">' +
  '<path d="M0-10V10M-8.7-5L8.7 5M-8.7 5L8.7-5"/><path d="M-2.6-8.2L0-5.6L2.6-8.2M-2.6 8.2L0 5.6L2.6 8.2" stroke-width="1.6"/></g></svg>';

const escapeHtml = (text: string): string =>
  text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);

/** An inline SVG QR code for `text`: dark modules on white, with the four-module quiet zone scanners need. */
const qrSvg = (text: string): string => {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  let d = '';
  for (let r = 0; r < n; r += 1) for (let c = 0; c < n; c += 1) if (qr.isDark(r, c)) d += `M${c + 4} ${r + 4}h1v1h-1z`;
  const size = n + 8;
  return `<svg class="qr" viewBox="0 0 ${size} ${size}" role="img" aria-label="QR code for the chapter page" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="#fff"/><path d="${d}" fill="#0b1b33"/></svg>`;
};

const LINKEDIN_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M4.98 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM3 9.75h4v11.5H3zM10 9.75h3.8v1.6h.05c.53-1 1.83-2.05 3.77-2.05 4.03 0 4.78 2.65 4.78 6.1v5.85h-4v-5.2c0-1.24-.02-2.84-1.73-2.84-1.73 0-2 1.35-2 2.75v5.29h-4z"/></svg>';

/** The longest a bear's box gets, in px, by zoom: small at world view, large over a city. */
const bearSize = (zoom: number): number => Math.max(34, Math.min(92, 14 + 12 * zoom));

/** Neighbours are nudged apart at world view; by city zoom they have room and stand on their pin. */
const bearSpread = (zoom: number): number => Math.max(0, Math.min(1, (6 - zoom) / 3));

export interface MapView {
  /** Draw one mode's markers; `animate` staggers them in. */
  show(mode: 'heroes' | 'groups', heroes: readonly Hero[], groups: readonly Group[], animate: boolean): void;
  /** Which groups wear a bear right now (the others are filtered out). */
  setBears(groups: readonly Group[]): void;
  /** Fade the markers out, run `change`, fade them back in. */
  swap(change: () => void): void;
  select(kind: Kind, id: string | undefined, lat?: number, lon?: number): void;
  flyTo(lat: number, lon: number, zoom: number): void;
  /** Frame a set of points, leaving room for the side panel. */
  fit(points: readonly (readonly [number, number])[], animate?: boolean, maxZoom?: number): void;
  onPick(handler: Pick): void;
  invalidate(): void;
}

export const createMapView = (host: HTMLElement, reduceMotion: boolean): MapView => {
  const map = L.map(host, {
    zoomSnap: 0.25,
    zoomDelta: 0.5,
    // A phone is too narrow to show the world at zoom 1.5.
    minZoom: host.clientWidth < 760 ? 0.5 : 1.5,
    maxZoom: 12,
    worldCopyJump: true,
    zoomControl: false,
    attributionControl: true,
  }).setView([28, 10], 2.25);
  L.control.zoom({ position: 'bottomright' }).addTo(map);
  map.attributionControl.setPrefix(false);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    // OSM's tile servers refuse requests with no Referer; set it per tile so a host that sends no-referrer cannot strip it.
    referrerPolicy: 'strict-origin-when-cross-origin',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors',
    maxZoom: 19,
    className: 'dsh-tiles',
  }).addTo(map);

  if (import.meta.env.DEV) (window as unknown as { __dshMap: L.Map }).__dshMap = map;
  const markers = L.layerGroup().addTo(map);
  const bears = L.layerGroup().addTo(map);
  const ring = L.layerGroup().addTo(map);
  let picked: Pick = () => undefined;

  // One hover card, shared by every marker. It stays open while the pointer is on it, so its link and QR code can be reached.
  const hoverCard = document.createElement('div');
  hoverCard.className = 'hover-card';
  hoverCard.hidden = true;
  host.appendChild(hoverCard);
  L.DomEvent.disableClickPropagation(hoverCard);
  L.DomEvent.disableScrollPropagation(hoverCard);
  let hideTimer = 0;
  const hideCard = (): void => {
    window.clearTimeout(hideTimer);
    hoverCard.hidden = true;
  };
  const hideSoon = (): void => {
    window.clearTimeout(hideTimer);
    hideTimer = window.setTimeout(hideCard, 220);
  };
  hoverCard.addEventListener('mouseenter', () => window.clearTimeout(hideTimer));
  hoverCard.addEventListener('mouseleave', hideSoon);
  map.on('movestart zoomstart', hideCard);
  const hoverOn = (marker: L.Marker, html: () => string, lift: number): void => {
    marker.on('mouseover', () => {
      window.clearTimeout(hideTimer);
      hoverCard.innerHTML = html();
      hoverCard.hidden = false;
      const pt = map.latLngToContainerPoint(marker.getLatLng());
      hoverCard.style.left = `${pt.x}px`;
      hoverCard.style.top = `${pt.y - lift}px`;
    });
    marker.on('mouseout', hideSoon);
  };
  const groupCard = (group: Group): string => {
    const url = chapterUrl(group.name);
    return `<b>${escapeHtml(group.city)}</b><span>${escapeHtml(group.country)} · User Group</span>` +
      `<a class="qr-link" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" aria-label="Open the ${escapeHtml(group.city)} chapter page">${qrSvg(url)}</a>` +
      `<span class="scan">Scan or <a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">open the chapter page</a></span>`;
  };
  const heroCard = (hero: Hero): string =>
    `<b>${escapeHtml(hero.name)}</b><span>${escapeHtml([hero.jobTitle, hero.company].filter(Boolean).join(' at ') || 'Data Superhero')}</span>` +
    (hero.linkedin
      ? `<a class="li-link" href="${escapeHtml(hero.linkedin)}" target="_blank" rel="noopener noreferrer">${LINKEDIN_ICON}LinkedIn profile</a>`
      : '');

  /** Room the page takes from the map: the side panel on the left, or the story card along the bottom. */
  const insets = (): { left: number; bottom: number } => {
    const shell = host.parentElement;
    if (shell?.dataset.story === 'on') return { left: 24, bottom: host.clientWidth < 760 ? host.clientHeight * 0.4 : 230 };
    return { left: shell?.dataset.panel === 'closed' ? 24 : 400, bottom: 0 };
  };

  const setBearSize = (): void => {
    host.style.setProperty('--bear', `${bearSize(map.getZoom()).toFixed(1)}px`);
    host.style.setProperty('--spread', bearSpread(map.getZoom()).toFixed(2));
  };
  setBearSize();
  map.on('zoom', setBearSize);

  const stagger = (i: number): string => (reduceMotion ? '0ms' : `${Math.min(i * 9, 700)}ms`);

  return {
    show(mode, heroes, groups, animate) {
      markers.clearLayers();
      const calm = mode === 'heroes' && heroes.length > 400 ? ' calm' : '';
      if (mode === 'heroes') {
        heroes.forEach((hero, i) => {
          const marker = L.marker([hero.drawLat, hero.drawLon], {
            icon: L.divIcon({
              className: `hero-pin${calm}`,
              html: `<span class="inner${animate ? ' pop' : ''}" style="--i:${stagger(i)};--ping:${(i * 137) % 2400}ms"><span class="ping"></span><span class="core"></span></span>`,
              iconSize: [22, 22],
              iconAnchor: [11, 11],
            }),
            keyboard: false,
            zIndexOffset: 800,
          });
          hoverOn(marker, () => heroCard(hero), 14);
          marker.on('click', () => picked('hero', hero.id));
          marker.addTo(markers);
        });
      } else {
        groups.forEach((group, i) => {
          const marker = L.marker([group.lat, group.lon], {
            icon: L.divIcon({
              className: 'group-pin',
              html: `<span class="inner${animate ? ' pop' : ''}" style="--i:${stagger(i)}">${SNOWFLAKE}</span>`,
              iconSize: [28, 28],
              iconAnchor: [14, 14],
            }),
            keyboard: false,
            riseOnHover: true,
          });
          hoverOn(marker, () => groupCard(group), 18);
          marker.on('click', () => picked('group', group.id));
          marker.addTo(markers);
        });
      }
    },

    setBears(groups) {
      bears.clearLayers();
      groups.forEach((group, i) => {
        const bear = BEARS[group.name];
        // The bear art is not in the public repository: with no image in assets/bears/, no bear is drawn.
        if (!bear || !bearUrl(bear.file)) return;
        const marker = L.marker([group.lat, group.lon], {
          icon: L.divIcon({
            className: 'bear-pin',
            html:
              `<span class="bear" style="--s:${bear.scale ?? 1};--dx:${bear.dx ?? 0};--dy:${bear.dy ?? 0};--d:${(i * 330) % 2600}ms">` +
              `<img src="${bearUrl(bear.file)}" alt="${escapeHtml(bear.alt)}" draggable="false" decoding="async"></span>`,
            iconSize: [0, 0],
            iconAnchor: [0, 0],
          }),
          zIndexOffset: 400,
          keyboard: false,
        });
        hoverOn(marker, () => groupCard(group), 40);
        marker.on('click', () => picked('group', group.id));
        marker.addTo(bears);
      });
    },

    swap(change) {
      if (reduceMotion) {
        change();
        return;
      }
      host.classList.add('swapping');
      window.setTimeout(() => {
        change();
        // Two frames: the new markers must be in the DOM at opacity 0 before the fade back starts.
        requestAnimationFrame(() => requestAnimationFrame(() => host.classList.remove('swapping')));
      }, 220);
    },

    select(_kind, id, lat, lon) {
      ring.clearLayers();
      if (id === undefined || lat === undefined || lon === undefined) return;
      L.marker([lat, lon], {
        icon: L.divIcon({ className: 'select-ring', html: '<span></span><span></span>', iconSize: [64, 64], iconAnchor: [32, 32] }),
        interactive: false,
        keyboard: false,
        zIndexOffset: -200,
      }).addTo(ring);
    },

    flyTo(lat, lon, zoom) {
      const narrow = host.clientWidth < 760;
      const { left, bottom } = insets();
      // Shift the target so the point sits in the open part of the map, clear of the side panel (or the story card).
      const target = map.project([lat, lon], zoom).subtract(narrow ? [0, -(host.clientHeight * 0.14 + bottom / 2)] : [left / 2, -bottom / 2]);
      const to = map.unproject(target, zoom);
      if (reduceMotion) map.setView(to, zoom, { animate: false });
      else map.flyTo(to, zoom, { duration: 1.1 });
    },

    fit(points, animate = true, maxZoom = 5) {
      if (points.length === 0) return;
      const narrow = host.clientWidth < 760;
      const { left, bottom } = insets();
      map.fitBounds(L.latLngBounds(points.map(([a, b]) => L.latLng(a, b))), {
        paddingTopLeft: narrow ? [16, 120] : [left, 96],
        paddingBottomRight: narrow ? [16, Math.max(bottom, host.clientHeight * 0.44)] : [24, 32 + bottom],
        maxZoom,
        animate: animate && !reduceMotion,
      });
    },

    onPick(handler) {
      picked = handler;
    },

    invalidate() {
      map.invalidateSize();
    },
  };
};
