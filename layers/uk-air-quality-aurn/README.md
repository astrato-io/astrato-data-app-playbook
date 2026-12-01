# UK Air Quality (AURN) layer (DEFRA UK-AIR open data)

The layer behind [uk-air-quality](../../examples/uk-air-quality/): daily air quality at the 199
monitoring sites of DEFRA's Automatic Urban and Rural Network (AURN), 2019–2025. 2 views, 1 join,
18 stored dimensions, 28 measures and 8 stored business questions.

| View | Source | Grain |
| --- | --- | --- |
| `Sites` | `SITES` | one row per AURN site: name, environment type, government region, location |
| `Daily Readings` | SQL view over `DAILY` | one row per site per day: daily mean NO2, PM2.5, PM10 and O3 (µg/m³), NO2 hourly maximum, O3 maximum 8-hour mean, a derived DAQI index and band, year, month and four WHO band labels |

Join: `Daily Readings` to `Sites` on Site Code, many-to-one.

## Modelling choices and gotchas

- **Means are over site-days.** `NO2 Mean` and the other pollutant means average valid daily
  means across the site-days in context; they are not population weighted.
- **WHO bands are computed in the view.** A custom-group (mapping) dimension was refused on this
  source, so the four `… WHO Band` columns are labels ("1 Within guideline" … "5 Over 3x") whose
  leading digit sorts them. The `… Concentration Bucket` dimensions are engine buckets one
  guideline wide.
- **Two time axes.** `Reading Year Axis` (2019–2025) carries the governed `… YoY %` measures and
  `Reading Month Axis` the `… MoM %` measures, each anchored at the last date in the data. A YoY
  query must keep the previous year in scope: read the axis row for the year, do not filter on
  `Year`.
- 2019 is the first year, so it has no year-on-year change.
- The DAQI is derived from daily data without SO2, so it can understate the official index on
  days when SO2 was the worst pollutant. `Region` keeps the source's HTML entities (`&amp;`).

## What is in this folder

`layer.json`, `layer.ossie.yaml`, `questions.md` and `schema/ddl.sql` were written from the
Astrato MCP read tools on 2026-12-01, not from the engine's own V3 export, which the exporting
client could not read. They hold every view, field, join, dimension, measure and stored question
by name, with descriptions, formats and the questions' full definitions, but **not** the
dimension and measure formulas or the view's SQL. Each measure's description states its rule
(conditional counts, shares, YoY and MoM comparisons), and `schema/ddl.sql` describes the view.
The Ossie file carries only the plain aggregates.

## Data source and licence

Contains public sector information licensed under the
[Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/).
Source: DEFRA UK-AIR (AURN hourly site data, aggregated to daily means where at least 18 of 24
hours are valid; the DAQI is derived, not supplied). See [DATA-SOURCES.md](../../DATA-SOURCES.md).
