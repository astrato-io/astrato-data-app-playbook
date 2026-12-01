# UK Air Quality by Town — seven years of DEFRA AURN readings

A council air-quality officer, or a resident, asks: *how clean is the air here, is it getting
better, and which sites break the WHO guidelines?* The app answers over daily readings from the
199 sites of DEFRA's Automatic Urban and Rural Network, 2019–2025, on one scrolling page: the
network's typical DAQI for the year with a pollutant switch, KPIs with governed year-on-year
changes, a monthly DAQI strip, a site map with a year slider, rankings, and a site's monthly
series against the WHO line. The year, the filters, map clicks and band clicks are selections in
one group.

A hand-written Astrato App on Vite, TypeScript and the public `@astrato-io` packages
(visualizations 0.8, app-runtime 0.8, sdk 0.7), with Leaflet for the map.

<p>
  <img src="screenshots/overview.png" width="240" alt="Overview: hero with the network's typical DAQI for the year and the pollutant switch, the KPI row with year-on-year changes, and the monthly DAQI strip">
  <img src="screenshots/map.png" width="240" alt="Map: monitoring sites across the UK coloured by annual mean, the year slider with play, region and site-type filters, sites by band and site-days by band">
  <img src="screenshots/rankings-site-detail.png" width="240" alt="Rankings: cleanest, most polluted, most improved and most worsened sites, above one site's monthly ozone against the all-site average">
</p>

## Sections

A sticky nav (Overview, Map, Rankings, Site detail) carries the year and the applied filters as
chips. Every card has a **…** menu (and right-click) with **Show as table** and **Export data as
CSV**.

- **Overview** — the typical DAQI of the network, or of the selected site, on the 1–10 scale; a switch between typical DAQI, NO₂, PM2.5, PM10 and ozone; KPIs for sites reporting, the mean, the governed year-on-year change, share of site-days at Moderate DAQI or worse, site-days at High or worse (with its own year-on-year), site-days above the WHO short-term guideline and share of sites above the WHO annual guideline; the monthly DAQI strip for the year.
- **Map** — one circle per site, coloured by its annual mean in DAQI colours or multiples of the WHO annual guideline; a year slider with play; Region and Site type filters; sites by band (click to filter the map and rankings); site-days by band (a mounted bar on the stored bucketed dimension).
- **Rankings** — cleanest, most polluted (with sparklines), biggest improvers and most worsened by the governed year-on-year measure.
- **Site detail** — the site's monthly series against the WHO line and the all-site average, pollutant tabs, and a mounted table of that site by year.

## Worth copying

**Governed year-on-year needs the previous year in scope.** The page is always one year (Year is
a selection, put back if cleared), so a YoY query filtered to that year would have nothing to
compare with. The YoY queries drop the Year filter, group by the Reading Year Axis and read the
chosen year's row ([app.ts:276](project/src/app.ts#L276)).

**Saying what a comparison is when there is no prior year.** 2019 is the first year, so its KPI
falls back to the governed month-on-month measure (December against November) and the label
says so; the improver rankings say why they are empty ([app.ts:289](project/src/app.ts#L289)).

**One switch, every query.** Each pollutant is a record of its mean, YoY and MoM measures, WHO
guidelines and band dimension ([config.ts:35](project/src/config.ts#L35)), so the hero, KPIs,
map colours, bands and rankings all follow the switch.

**Fields from a SQL-backed view.** `createVisualizationAvailableFields` refuses a column with no
`schema`, which every SQL-view column lacks. The app parses the layer's fields one by one, gives
those a placeholder schema and drops only what is still refused
([fields.ts:64](project/src/fields.ts#L64)).

Also useful:
- deep links `?metric=no2&year=2019&site=MY1` ([app.ts:624](project/src/app.ts#L624));
- the year slider with play ([app.ts:564](project/src/app.ts#L564));
- the site-detail table in its own selection group, mirroring every selection except the year;
- canvas charts paint blank under headless `--disable-gpu`: screenshot without it.

## Semantic layer

[`layers/uk-air-quality-aurn`](../../layers/uk-air-quality-aurn/) ("UK Air Quality (AURN)"):
2 views, 1 join, 18 dimensions, 28 measures and 8 stored business questions.

- **Views:** `Sites` (199 rows) and `Daily Readings`, a SQL view over the daily table with business names, year, month and WHO band labels; joined many-to-one on Site Code.
- **Dimensions used:** Site, Site Code, Region, Site Type, Year, Month, the four `… Band vs WHO` dimensions and the Reading Year and Month axes.
- **Measures used:** Site-Days, Monitoring Sites, Mean DAQI, NO2 / PM2.5 / PM10 / O3 Mean and their YoY and MoM %, Days at DAQI High or Worse (and its YoY), Share of Days Moderate or Worse, the `… Days Above WHO 24h` counts and shares.
- **Questions:** the 8 are listed in [questions.md](../../layers/uk-air-quality-aurn/questions.md), e.g. *Which sites are cleanest and most polluted?*, *How did each pollutant change year on year?*

## Rebuild from nothing

1. **Data.** Download the AURN site list and the hourly site files for 2019–2025 from DEFRA UK-AIR, aggregate to daily means (at least 18 of 24 valid hours), derive the DAQI from the standard breakpoints, and load tables shaped like [`schema/ddl.sql`](../../layers/uk-air-quality-aurn/schema/ddl.sql). The loading script is **not included in this repo**.
2. **Layer.** Recreate the `Sites` view, the `Daily Readings` SQL view as described in the DDL, the join, and the dimensions, measures and questions in [`layer.json`](../../layers/uk-air-quality-aurn/layer.json); each measure's description states its rule. Publish it.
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

- **Not live:** 410,213 site-days, 2019–2025. Recent months can be provisional rather than ratified; the status flag is not carried.
- The DAQI is derived without SO₂ and from calendar-day PM means, so it can differ from DEFRA's published index.
- Means are over site-days, not population weighted. Annual site means are means of daily values (a site needs 183+ valid days).
- Only two native Astrato objects (site-days by band and the site table); the rest is HTML and SVG from governed queries, and the map is Leaflet on OpenStreetMap tiles.
- Region text keeps the source's `&amp;`; the app unescapes it for display only.
- Image export is disabled in the card menu; CSV export works.
- The layer files were written from MCP read tools, not the engine's V3 export; they carry no measure formulas. See the [layer README](../../layers/uk-air-quality-aurn/README.md).
- `astrato.json` carries a zero placeholder `semanticLayerId`; `layer.json`'s datasource is a placeholder too.

## Data source and licence

Contains public sector information licensed under the
[Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/).
Source: DEFRA UK-AIR. Map tiles © OpenStreetMap contributors. The app is an unofficial data
preview, not endorsed by DEFRA. See [DATA-SOURCES.md](../../DATA-SOURCES.md).
