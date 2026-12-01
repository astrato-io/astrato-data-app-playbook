# UK River Levels and Flood Warnings layer (Environment Agency open data)

The layer behind [tideline](../../examples/tideline/): river level stations across England, a week
of hourly levels, and the flood warnings and areas listed at download time. 5 views, 3 joins,
16 stored dimensions, 23 measures and 8 stored business questions.

| View | Source | Grain |
| --- | --- | --- |
| `Stations` | `STATIONS` | one row per level station: name, river, catchment, town, location, typical low and high |
| `Readings` | `READINGS` | one row per station measure per UTC hour (the hourly mean of 15-minute readings) |
| `Station Days` | SQL view over `READINGS` and `STATIONS` | one row per station per UTC day, for the station's preferred level measure |
| `Flood Warnings` | `FLOOD_WARNINGS` | one row per warning or alert listed at download time |
| `Flood Areas` | `FLOOD_AREAS` | one row per warning or alert area, with its centroid |

Joins, all many-to-one: `Readings` and `Station Days` to `Stations` on Station ID; `Flood
Warnings` to `Flood Areas` on Flood Area ID.

## Modelling choices and gotchas

- **Station Days does the work.** The daily mean (null under 12 hourly readings), the previous
  day's mean, the change and its % (only where the previous day is at least 0.1 m), the range
  position `(mean - typical low) / (typical high - typical low)` for stage measures, and the level
  band and trend labels with sort keys are all columns of the SQL view.
- **Bands live in SQL, not in mapping dimensions.** The engine refused custom-group (mapping)
  dimensions on a SQL view, so Level Band and Day over Day Trend are field dimensions over labels
  the view computes, each with an `… Order` dimension to sort by.
- **One week, so no year-on-year.** The time axis `Reading Day Axis` is "today" anchored at the
  latest date in the data; the governed `… vs Previous Day` measures compare that day with the
  day before. A period comparison over a 7-day window compared whole windows, so per-day rows were
  all zero.
- `Avg Daily Mean Level` mixes datums (mASD, mAOD): read it per station or per level type.
- Conditional measures (`Stations Rising Over 10 cm`, `Warnings in Force` and others) are
  filtered distinct counts; the shares divide two of them.

## What is in this folder

`layer.json`, `layer.ossie.yaml`, `questions.md` and `schema/ddl.sql` were written from the
Astrato MCP read tools on 2026-12-01, not from the engine's own V3 export, which the exporting
client could not read. They hold every view, field, join, dimension, measure and stored question
by name, with descriptions, formats and the questions' full definitions. Dimension and measure
**definitions** are the ones the app's build script authored
([`tools/layer.mjs`](../../examples/tideline/project/tools/layer.mjs)), in the MCP authoring
shape rather than the stored V3 shape. The `Station Days` SQL is described in `schema/ddl.sql`,
not included. The Ossie file carries only the plain aggregates.

## Data source and licence

Contains Environment Agency information © Environment Agency and database right, licensed under
the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/).
Source: the Environment Agency flood-monitoring API (one download, 6 Oct 2026: 3,603 stations,
593,384 hourly readings for 29 Sep to 5 Oct 2026, 2 warnings, 4,208 flood areas). See
[DATA-SOURCES.md](../../DATA-SOURCES.md).
