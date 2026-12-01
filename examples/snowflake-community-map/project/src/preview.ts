/**
 * The page's data for `?preview` on the raw Vite port (dev only): the 73 user groups, and made-up
 * heroes standing a few km from some of them. No real person is in this file.
 */
import sample from './preview-data.json';
import { makeHero, type Data } from './data';

const REGION: Record<string, string> = { 'North America': 'NAMER', 'Europe & Middle East': 'EMEA', Asia: 'APAC', Japan: 'APAC', 'Latin America': 'LATAM' };

export const previewData = async (): Promise<Data> => {
  const groups = sample.groups.map((g) => ({
    id: g.group_id,
    name: g.group_name,
    city: g.group_city,
    country: g.group_country,
    code: g.group_country_code,
    area: g.group_area,
    lat: g.group_latitude,
    lon: g.group_longitude,
  }));
  const heroes = groups
    .filter((_, i) => i % 2 === 0)
    .flatMap((g, i) =>
      Array.from({ length: 1 + (i % 3) }, (_, k) =>
        makeHero({
          id: `P${g.id}-${k}`,
          name: `Sample Hero ${i + 1}${'abc'[k]}`,
          company: 'Example Co',
          jobTitle: 'Data Engineer',
          city: g.city,
          country: g.country,
          linkedin: 'https://www.linkedin.com/in/example',
          region: REGION[g.area] ?? 'EMEA',
          lat: g.lat + (k - 1) * 0.15,
          lon: g.lon + k * 0.1,
        }),
      ),
    );
  return { groups, heroes };
};
