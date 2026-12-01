/** The two lists the page draws, how they are read from the layer, and the distances between them. */

import type { Catalog } from './fields';
import { GROUP_FIELDS, HERO_FIELDS } from './config';
import { readRows, toNumber, toText } from './queries';
import type { AstratoApp } from './runtime';

export interface Hero {
  readonly id: string;
  readonly name: string;
  readonly company: string;
  readonly jobTitle: string;
  readonly city: string;
  readonly country: string;
  /** An https profile link, or empty. */
  readonly linkedin: string;
  readonly region: string;
  readonly lat: number;
  readonly lon: number;
  /** Where the dot is drawn: the position nudged by a few km so heroes of one city fan out. */
  readonly drawLat: number;
  readonly drawLon: number;
}

export interface Group {
  readonly id: string;
  readonly name: string;
  readonly city: string;
  readonly country: string;
  readonly code: string;
  readonly area: string;
  readonly lat: number;
  readonly lon: number;
}

export interface Data {
  readonly heroes: readonly Hero[];
  readonly groups: readonly Group[];
}

/** A small stable number in [-0.5, 0.5) from text, so the same hero always lands on the same spot. */
const wobble = (text: string, salt: number): number => {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return ((h >>> 0) % 1000) / 1000 - 0.5;
};

export type HeroInput = Omit<Hero, 'drawLat' | 'drawLon'>;

export const makeHero = (hero: HeroInput): Hero => ({
  ...hero,
  drawLat: hero.lat + wobble(hero.id, 1) * 0.12,
  drawLon: hero.lon + wobble(hero.id, 2) * 0.12,
});

/** Only an https link is kept: the value comes from a table and ends up in an href. */
const safeLink = (raw: string): string => (/^https:\/\//i.test(raw) ? raw : '');

export const loadFromAstrato = async (app: AstratoApp, catalog: Catalog): Promise<Data> => {
  const h = HERO_FIELDS;
  const g = GROUP_FIELDS;
  const [heroTable, groupTable] = await Promise.all([
    readRows(app, [h.id, h.name, h.company, h.jobTitle, h.city, h.country, h.linkedin, h.region, h.lat, h.lon].map((name) => catalog.dimension(name))),
    readRows(app, [g.id, g.name, g.city, g.country, g.code, g.area, g.lat, g.lon].map((name) => catalog.dimension(name))),
  ]);
  const heroes: Hero[] = [];
  for (const [id, name, company, jobTitle, city, country, linkedin, region, lat, lon] of heroTable.rows) {
    const la = toNumber(lat);
    const lo = toNumber(lon);
    if (la !== undefined && lo !== undefined) {
      heroes.push(makeHero({ id: toText(id), name: toText(name), company: toText(company), jobTitle: toText(jobTitle), city: toText(city), country: toText(country), linkedin: safeLink(toText(linkedin)), region: toText(region), lat: la, lon: lo }));
    }
  }
  const groups: Group[] = [];
  for (const [id, name, city, country, code, area, lat, lon] of groupTable.rows) {
    const la = toNumber(lat);
    const lo = toNumber(lon);
    if (la !== undefined && lo !== undefined) {
      groups.push({ id: toText(id), name: toText(name), city: toText(city), country: toText(country), code: toText(code), area: toText(area), lat: la, lon: lo });
    }
  }
  console.info(`[dsh] ${heroes.length} heroes, ${groups.length} user groups`);
  return { heroes, groups };
};

/** Great-circle distance in km. */
export const km = (aLat: number, aLon: number, bLat: number, bLon: number): number => {
  const rad = Math.PI / 180;
  const dLat = (bLat - aLat) * rad;
  const dLon = (bLon - aLon) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(a)));
};

export const nearestGroup = (lat: number, lon: number, groups: readonly Group[]): { group: Group; km: number } | undefined => {
  let best: { group: Group; km: number } | undefined;
  for (const group of groups) {
    const d = km(lat, lon, group.lat, group.lon);
    if (!best || d < best.km) best = { group, km: d };
  }
  return best;
};

export const heroesNear = (group: Group, heroes: readonly Hero[], radius: number): { hero: Hero; km: number }[] =>
  heroes
    .map((hero) => ({ hero, km: km(group.lat, group.lon, hero.lat, hero.lon) }))
    .filter((entry) => entry.km <= radius)
    .sort((a, b) => a.km - b.km);
