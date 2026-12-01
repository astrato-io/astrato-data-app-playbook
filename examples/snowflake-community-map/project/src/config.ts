/**
 * The page, as data. Every name is the semantic layer's own: two unjoined views over
 * MY_DATABASE.COMMUNITY.DATA_SUPERHEROES (the heroes) and
 * MY_DATABASE.COMMUNITY.USER_GROUPS (see sql/semantic-view.sql). The semantic view's
 * dimensions come in as HERO_LATITUDE; lookups ignore case, spaces and underscores, so "Hero Latitude"
 * finds it. Names are unique across the two views, so a name alone finds its field.
 */

export type Mode = 'heroes' | 'groups';

export const HERO_FIELDS = {
  id: 'Hero Id',
  name: 'Hero Name',
  company: 'Hero Company',
  jobTitle: 'Hero Job Title',
  city: 'Hero City',
  country: 'Hero Country',
  linkedin: 'Hero Linkedin',
  region: 'Hero Region',
  lat: 'Hero Latitude',
  lon: 'Hero Longitude',
} as const;

export const GROUP_FIELDS = {
  id: 'Group Id',
  name: 'Group Name',
  city: 'Group City',
  country: 'Group Country',
  code: 'Group Country Code',
  area: 'Group Area',
  lat: 'Group Latitude',
  lon: 'Group Longitude',
} as const;

/** The hero table's own region codes, with the label the chip shows. */
export const HERO_REGIONS: Readonly<Record<string, string>> = {
  NAMER: 'North America',
  EMEA: 'Europe & Middle East',
  APAC: 'Asia Pacific',
  LATAM: 'Latin America',
};

/** The six tabs of the user-group page, in its order. */
export const GROUP_AREAS = ['North America', 'Europe & Middle East', 'Asia', 'Japan', 'Latin America'] as const;

/** A hero is "covered" when a user group is this close, in km. */
export const LOCAL_KM = 100;
/** The radius of "Data Superheroes near this group", in km. */
export const NEARBY_KM = 500;

export const BRAND = {
  blue: '#29B5E8',
  deep: '#11567F',
  teal: '#71D3DC',
  orange: '#FF9F36',
  night: '#0b1f33',
} as const;

/**
 * Polar bears standing on a user group, keyed by the group's name in the table. `file` is a webp in
 * src/assets/bears. `dx` and `dy` nudge the bear by a fraction of its size so neighbours (Paris and
 * Stockholm, Seoul and Tokyo, Singapore and Jakarta) do not stand on each other at world zoom; `scale`
 * is relative to the other bears.
 */
export interface Bear {
  readonly file: string;
  readonly alt: string;
  readonly dx?: number;
  readonly dy?: number;
  readonly scale?: number;
}

/**
 * The bear art is not in the public repository. Only bears whose webp is in src/assets/bears are
 * kept, so with an empty folder the map, list badges, cards and story slides show no bears at all.
 * Drop your own art in with the file names below to bring them back.
 */
const bearArt = import.meta.glob('./assets/bears/*.webp');
const hasArt = (bear: Bear): boolean => `./assets/bears/${bear.file}.webp` in bearArt;

const ALL_BEARS: Readonly<Record<string, Bear>> = {
  'BUILD Meetup Japan, Tokyo': { file: 'tokyo', alt: 'Polar bear in a Japanese robe', dx: 0.45, dy: 0.1 },
  Seoul: { file: 'seoul', alt: 'Polar bear in traditional Korean dress', dx: -0.5, dy: -0.05 },
  Singapore: { file: 'singapore', alt: 'Polar bear with the Merlion', dx: 0.55, dy: -0.3, scale: 1.1 },
  'Indonesia, Jakarta': { file: 'jakarta', alt: 'Polar bear in a batik shirt', dx: -0.35, dy: 0.35 },
  'India, MH': { file: 'mumbai', alt: 'Polar bear celebrating Diwali', scale: 1.1 },
  'Australia, NSW': { file: 'sydney', alt: 'Polar bear with an Australian-flag surfboard', dx: 0.1, dy: 0.05 },
  'UAE, Dubai': { file: 'dubai', alt: 'Polar bear pilot with a suitcase' },
  'France, IDF': { file: 'paris', alt: 'Polar bear on a Vespa with a French flag', dx: 0.25, dy: 0.45 },
  Stockholm: { file: 'stockholm', alt: 'Polar bear driving a Volvo', dx: 0.45, dy: -0.2, scale: 1.25 },
  'Toronto, ON': { file: 'toronto', alt: 'Polar bear waving a Canadian flag', dx: 0.15 },
  'Dallas / Ft. Worth, TX': { file: 'dallas', alt: 'Polar bear in a Mustang convertible', scale: 1.3 },
  'Los Angeles, CA': { file: 'losangeles', alt: 'Polar bear on the Hollywood Walk of Fame', dx: 0.2, dy: 0.25 },
  'Bay Area, CA': { file: 'bayarea', alt: 'Polar bear in a Snowflake hoodie', dx: -0.55, dy: -0.1 },
  'Utah, UT': { file: 'utah', alt: 'Polar bear snowmaker', dx: 0.05, dy: -0.15 },
};

export const BEARS: Readonly<Record<string, Bear>> = Object.fromEntries(Object.entries(ALL_BEARS).filter(([, bear]) => hasArt(bear)));
