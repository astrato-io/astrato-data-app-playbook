/**
 * Story mode: the data as a slideshow. The steps are built from what was read, so the numbers and
 * places are always the layer's own. A step names a mode, an optional region filter, a camera target,
 * and the words. app.ts plays them: a timer, play / pause, previous / next, and a progress bar.
 */

import { BEARS, HERO_REGIONS, LOCAL_KM, NEARBY_KM, type Mode } from './config';
import { heroesNear, nearestGroup, type Data } from './data';

export type Camera =
  | { readonly kind: 'fit'; readonly points: readonly (readonly [number, number])[]; readonly maxZoom?: number }
  | { readonly kind: 'fly'; readonly lat: number; readonly lon: number; readonly zoom: number };

export interface Step {
  readonly mode: Mode;
  /** A hero region code or a user-group area; `all` shows everything. */
  readonly chip: string;
  readonly eyebrow: string;
  readonly title: string;
  readonly text: string;
  readonly stat?: string;
  readonly camera: Camera;
  /** A group to ring on the map. */
  readonly ring?: string;
}

const plural = (n: number, one: string, many = `${one}s`): string => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`;

/** The most common non-empty value, with its count and the rows that have it. */
const top = <T>(rows: readonly T[], key: (row: T) => string): { value: string; rows: T[] } | undefined => {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const value = key(row).trim();
    if (value) groups.set(value, [...(groups.get(value) ?? []), row]);
  }
  let best: { value: string; rows: T[] } | undefined;
  for (const [value, list] of groups) if (!best || list.length > best.rows.length) best = { value, rows: list };
  return best;
};

const mean = (values: readonly number[]): number => values.reduce((a, b) => a + b, 0) / Math.max(1, values.length);

export const buildSteps = (data: Data): Step[] => {
  const { heroes, groups } = data;
  const steps: Step[] = [];
  const heroCountries = new Set(heroes.map((h) => h.country).filter(Boolean)).size;
  const groupCountries = new Set(groups.map((g) => g.country)).size;
  const everyone = heroes.map((h) => [h.lat, h.lon] as const);

  steps.push({
    mode: 'heroes',
    chip: 'all',
    eyebrow: 'The Data Superheroes',
    title: `${heroes.length.toLocaleString('en-GB')} people who make Snowflake data better`,
    text: heroCountries ? `Community experts in ${plural(heroCountries, 'country', 'countries')}. Here is where they are.` : 'Community experts around the world. Here is where they are.',
    stat: heroes.length.toLocaleString('en-GB'),
    camera: { kind: 'fit', points: everyone },
  });

  const byRegion = new Map<string, typeof heroes[number][]>();
  for (const h of heroes) byRegion.set(h.region, [...(byRegion.get(h.region) ?? []), h]);
  [...byRegion.entries()]
    .filter(([code]) => code)
    .sort((a, b) => b[1].length - a[1].length)
    .forEach(([code, list]) => {
      steps.push({
        mode: 'heroes',
        chip: code,
        eyebrow: 'By region',
        title: HERO_REGIONS[code] ?? code,
        text: `${Math.round((list.length / Math.max(1, heroes.length)) * 100)}% of all Data Superheroes.`,
        stat: list.length.toLocaleString('en-GB'),
        camera: { kind: 'fit', points: list.map((h) => [h.lat, h.lon] as const), maxZoom: 5 },
      });
    });

  const city = top(heroes, (h) => h.city);
  if (city && city.rows.length > 1) {
    steps.push({
      mode: 'heroes',
      chip: 'all',
      eyebrow: 'The busiest city',
      title: `${city.value} leads the way`,
      text: `${plural(city.rows.length, 'Data Superhero')} call it home.`,
      stat: city.rows.length.toLocaleString('en-GB'),
      camera: { kind: 'fly', lat: mean(city.rows.map((h) => h.lat)), lon: mean(city.rows.map((h) => h.lon)), zoom: 6.5 },
    });
  }

  steps.push({
    mode: 'groups',
    chip: 'all',
    eyebrow: 'The User Groups',
    title: 'And the places they meet',
    text: `${plural(groups.length, 'Snowflake User Group')} in ${plural(groupCountries, 'country', 'countries')}.${Object.keys(BEARS).length ? ' Look out for the polar bears.' : ''}`,
    stat: groups.length.toLocaleString('en-GB'),
    camera: { kind: 'fit', points: groups.map((g) => [g.lat, g.lon] as const) },
  });

  const wanted = ['BUILD Meetup Japan, Tokyo', 'France, IDF', 'Australia, NSW', 'Toronto, ON'];
  for (const name of wanted) {
    const group = groups.find((g) => g.name === name);
    const bear = BEARS[name];
    if (!group || !bear) continue;
    const near = heroesNear(group, heroes, NEARBY_KM).length;
    steps.push({
      mode: 'groups',
      chip: 'all',
      eyebrow: `${group.country} · User Group`,
      title: group.city,
      text: `${bear.alt}. ${near ? `${plural(near, 'Data Superhero')} within ${NEARBY_KM} km.` : 'No sampled hero nearby yet.'}`,
      stat: near ? near.toLocaleString('en-GB') : undefined,
      camera: { kind: 'fly', lat: group.lat, lon: group.lon, zoom: 5.5 },
      ring: group.id,
    });
  }

  const unserved = heroes.filter((h) => (nearestGroup(h.lat, h.lon, groups)?.km ?? Infinity) > LOCAL_KM);
  const gap = top(unserved, (h) => h.city);
  if (gap) {
    const la = mean(gap.rows.map((h) => h.lat));
    const lo = mean(gap.rows.map((h) => h.lon));
    const near = nearestGroup(la, lo, groups);
    steps.push({
      mode: 'heroes',
      chip: 'all',
      eyebrow: 'A gap on the map',
      title: `${gap.value} has no group nearby`,
      text: `${plural(gap.rows.length, 'Data Superhero')} here${near ? `, and the nearest user group is ${near.group.city}, ${Math.round(near.km).toLocaleString('en-GB')} km away` : ''}. Time to start one?`,
      stat: gap.rows.length.toLocaleString('en-GB'),
      camera: { kind: 'fly', lat: la, lon: lo, zoom: 6 },
    });
  }

  const covered = heroes.length - unserved.length;
  steps.push({
    mode: 'heroes',
    chip: 'all',
    eyebrow: 'The picture',
    title: `${Math.round((covered / Math.max(1, heroes.length)) * 100)}% of heroes have a group within ${LOCAL_KM} km`,
    text: 'Search a city or press Near me to find your local Data Superhero or User Group.',
    stat: `${Math.round((covered / Math.max(1, heroes.length)) * 100)}%`,
    camera: { kind: 'fit', points: everyone },
  });

  return steps;
};
