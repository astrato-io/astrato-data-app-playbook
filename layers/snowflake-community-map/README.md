# Snowflake Community Map layer

The layer behind [snowflake-community-map](../../examples/snowflake-community-map/): the
Snowflake Data Superheroes and the Snowflake User Groups, for a map. 2 views, no joins,
18 dimensions, 2 measures and no stored business questions.

**No data is in this repository, and no person is named in it.** Both lists are public Snowflake
community listings (the Data Superheroes directory and the User Groups chapter pages). The
Superheroes list holds people's names, employers, job titles and LinkedIn links: load it yourself
from the public listing, keep it current, and keep the published app to an audience allowed to
see it.

| View | Source | Grain |
| --- | --- | --- |
| `HEROES` | `DATA_SUPERHEROES` | one row per Data Superhero: id, first and last name, company, job title, city, country, region, LinkedIn link, latitude and longitude **as text** |
| `USER_GROUPS` | `USER_GROUPS` | one row per user group: id, name as the page gives it, city, country, ISO country code, area (the page's tab), city-centre latitude and longitude |

## Modelling choices and gotchas

- **Two views, deliberately not joined.** Heroes and groups share a map but no key; distances
  between them are worked out in the app from coordinates. A join would only fan rows out.
- **Coordinates as text.** The heroes table stores latitude and longitude as text, so the fields
  are `TRY_TO_DOUBLE(LATITUDE)` / `TRY_TO_DOUBLE(LONGITUDE)` expressions; a row with no usable
  position comes back null and is left off the map.
- `HERO_NAME` is `TRIM(FIRST || ' ' || LAST)`.
- **Names are the semantic view's.** The original layer was imported from a Snowflake semantic
  view (`project/sql/semantic-view.sql` in the example), so dimensions are named `HERO_ID`,
  `GROUP_LATITUDE` and so on. A layer built by hand would say `Hero Id`; the app's field lookup
  ignores case, spaces and underscores, so both work.
- The two measures (`DATA_SUPERHEROES`, `USER_GROUPS`) are plain counts. The app does not use
  them: it reads raw dimensions once and counts in the browser.

## What is in this folder

`layer.json`, `layer.ossie.yaml`, `questions.md` and `schema/ddl.sql` were written on 2026-12-01
from the Astrato MCP read tools and the example's semantic-view SQL. Every field, dimension and
measure in this layer is a plain field or count, so the definitions are complete. The original
layer is named "DSH Map"; it is called "Data Superhero Map" here, the name the semantic-view
script asks for.

## Data source

Public Snowflake community listings: the Data Superheroes directory and the Snowflake User Groups
chapter pages, read and geocoded to city centres by hand. Not included; load your own copy.
