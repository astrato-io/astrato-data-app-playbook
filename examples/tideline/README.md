# Tideline — river levels and flood warnings across England

Someone watching rivers through a wet week asks: *which stations are rising today, which are
above their typical range, and where are flood warnings in force?* Tideline answers on one
scrolling page over a week of Environment Agency flood-monitoring data: a headline band of
day-over-day figures, a day picker, a station map, the chosen station's week, the biggest movers,
stations by level band and trend, the rivers rising fastest, the warnings listed and a table of
every station in view. Every filter, map click and chart click is one selection, so everything
follows it.

A hand-written Astrato App on Vite, TypeScript and the public `@astrato-io` packages
(visualizations 0.8, app-runtime 0.8, sdk 0.7), with Leaflet for the map.

<p>
  <img src="screenshots/overview.png" width="240" alt="Headline: navy hero with ten day-over-day KPIs (median change, share rising and falling, stations above typical high and below typical low, warnings in force, latest day against the previous day), then the day picker and filters">
  <img src="screenshots/buckets.png" width="240" alt="Stations by level band and trend bucket, top rising rivers as a bar chart, the flood warnings listed, and the stations-in-view table">
  <img src="screenshots/station.png" width="240" alt="One station selected: the map zoomed to Hereford, the station's hourly level over the week against its typical range, and its daily change on the previous day">
</p>

## Sections

A sticky nav links the sections; each card's right-click menu offers **Show as table** and
**Export data as CSV**.

- **Headline** — ten KPIs above the fold: median day-over-day change, share of stations rising and falling, stations rising or falling more than 10 cm, above typical high, below typical low, stations reporting, warnings in force, and the layer's governed latest day against the previous day.
- **Explore stations** — seven UTC days as buttons (the chosen day is a `Reading Day` selection), river, catchment, level band and trend filters, a colour-by switch (level against typical range, or day-over-day change), chips with Clear all.
- **Map** — about 3,300 stations as circles, flood warning areas as an optional overlay. Click a station to filter the page to it; click again to clear.
- **Station** — the chosen station's hourly level over the week against its typical range, and its daily means with the change on the previous day.
- **Movers, buckets, rivers, warnings** — the biggest daily movers; stations by level band and by trend bucket (click a row to filter); top rising rivers by median change (a mounted bar, click to filter); flood warnings as listed.
- **Stations in view** — a mounted table of daily mean and change for the stations and day in view.

## Worth copying

**One selection group, with raw-column keys for queries.** A mounted chart writes its selection on
a stored dimension, but a runtime query filtered on a dimension key (`[dimension].[Station ID]`)
is refused with HTTP 400. `RAW` maps each dimension key to the column behind it
([app.ts:143](project/src/app.ts#L143)), so the day picker, filters, bucket rows, map clicks and
chart clicks all land in one group and every query can read them.

**Typed date selections.** The day picker selects `{ dataType: 'date', valueDate }`, not epoch
milliseconds ([app.ts:189](project/src/app.ts#L189)).

**Map markers as selections.** A click selects the station's ID and a second click clears it; the
map's own query leaves the station filter out so every marker stays and the selected one is
ringed ([app.ts:271](project/src/app.ts#L271)).

**A layer authored entirely through MCP.** [tools/layer.mjs](project/tools/layer.mjs) holds the
stored dimensions (field, bucket, drill-through and time-axis), the conditional and
period-comparison measures and the questions as data, and commits them in batches, then validates
and publishes ([layer.mjs:51](project/tools/layer.mjs#L51)). [tools/mcp.mjs](project/tools/mcp.mjs)
calls the MCP server with a personal access token from the environment, and reads streamed
answers that open with `: keepalive` lines.

Also useful:
- SQL-view columns arrive without a `schema`, which `createVisualizationAvailableFields` refuses; a non-empty placeholder fixes it ([fields.ts:66](project/src/fields.ts#L66));
- runtime queries return 200 rows unless given a `limit` ([app.ts:156](project/src/app.ts#L156));
- the card menu with Show as table and CSV export, image export shown disabled ([app.ts:693](project/src/app.ts#L693));
- the hero's drifting tide stops under `prefers-reduced-motion` ([styles.css:138](project/src/styles.css#L138)).

## Semantic layer

[`layers/uk-river-levels`](../../layers/uk-river-levels/) ("UK River Levels and Flood Warnings"):
5 views, 3 joins, 16 dimensions, 23 measures and 8 stored business questions.

- **Views:** `Stations`, `Readings` (hourly), `Station Days` (a SQL view: one row per station per UTC day with the daily mean, the previous day's mean, the change, the range position and the band labels), `Flood Warnings`, `Flood Areas`.
- **Dimensions used:** Reading Day, Station, Station ID, River, Catchment, Level Band and Day over Day Trend with their sort keys, Warning Severity; the time axis Reading Day Axis for the governed comparison.
- **Measures used:** Stations Reporting, Median Day over Day Change and its %, Stations With Day Pair, Stations Rising / Falling Over 10 cm, Share Rising / Falling, Stations Above Typical High, Below Typical Low, Mean Level vs Previous Day (and %), Stations Reporting vs Previous Day, Avg Daily Mean Level, Avg Hourly Level, Warnings Listed, Warnings in Force.
- **Questions:** the 8 are listed in [questions.md](../../layers/uk-river-levels/questions.md), e.g. *How are river levels moving today?*, *Which rivers are rising?*, *Which stations moved most day over day?*

## Rebuild from nothing

1. **Data.** Download stations, a week of readings, flood warnings and flood areas from the Environment Agency flood-monitoring API into tables shaped like [`schema/ddl.sql`](../../layers/uk-river-levels/schema/ddl.sql), with readings averaged to hourly means per station measure. The loading script is **not included in this repo**.
2. **Layer.** Create the four table views, the `Station Days` SQL view as described in the DDL, and the three joins; then `node tools/layer.mjs dimensions`, `measures`, `questions` and `publish` (set `ASTRATO_MCP_URL` and `ASTRATO_PAT`; it reads the layer id from `astrato.json`).
3. **App.** See Run it.

## Run it

```sh
cd project
npm install                # public npm: @astrato-io/app-runtime, @astrato-io/sdk, @astrato-io/visualizations, leaflet, vite
# set semanticLayerId in astrato.json to your copy of the layer (it ships as a zero placeholder)
astrato login
astrato dev .              # open the sign-in URL it prints
astrato build .
```

## Caveats

- **One download, not live:** 3,603 stations and 593,384 hourly readings for 29 Sep to 5 Oct 2026 (UTC), 2 warnings, 4,208 flood areas. The footer says it is unofficial and points to the official flood service.
- **Seven days, so no year-on-year or week-on-week.** Every change is day over day. The governed latest-vs-previous-day KPI is anchored at the latest day and ignores the day picker. There is no "last 24 hours" measure: the hour column is a string, so it has no time axis.
- Rivers are ranked by the median day-over-day change of all their stations, not only stage stations.
- Only two native Astrato objects (the rising-rivers bar and the stations table). The KPIs, station charts, movers, buckets and warnings are HTML and SVG drawn from governed queries; the map is Leaflet on OpenStreetMap tiles.
- Image export is disabled in the card menu; CSV export works.
- The layer files were written from MCP read tools, not the engine's V3 export; see the [layer README](../../layers/uk-river-levels/README.md).
- `astrato.json` carries a zero placeholder `semanticLayerId`; `layer.json`'s datasource is a placeholder too.

## Data source and licence

Contains Environment Agency information © Environment Agency and database right, licensed under
the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/).
Source: Environment Agency flood-monitoring API. Map tiles © OpenStreetMap contributors. See
[DATA-SOURCES.md](../../DATA-SOURCES.md).
