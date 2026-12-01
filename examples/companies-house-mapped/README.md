# Companies House, Mapped — company age and incorporations in 12 English towns

A local economic development officer asks: *how established are this town's businesses, which
sectors are growing, and where do new companies cluster?* The app answers over a sample of the
Companies House register in 12 English towns: a side column of KPIs and six native Astrato
objects beside a full-height postcode map. Town, sector and age-band filters, chart clicks and
map clicks are one selection, so everything cross-filters.

A hand-written Astrato App on Vite, TypeScript and the public `@astrato-io` packages
(visualizations 0.8, app-runtime 0.8, sdk 0.7), with Leaflet for the map.

<p>
  <img src="screenshots/overview.png" width="240" alt="Overview for one town: filter row, caveats notice, headline with median age, four headline KPIs and four conditional KPIs, beside the postcode cluster map">
  <img src="screenshots/charts.png" width="240" alt="Charts beside the map: age bands, the 5-year age distribution and incorporations per year for one town">
</p>

## Layout

- **Header and filters** — a sticky header with the service name and an "unofficial data preview" note; a filter row with **Town**, **Sector** and **Company age band**, plus chips for anything clicked in a chart or on the map.
- **Side column** — a caveats notice; a headline (town, sector, median age); four headline KPIs (companies, median age, aged 20+ share, incorporations with YoY); four conditional KPIs with their rule printed under each (established share, incorporated in the last 12 months, active 5+ years, young-company distress rate); six native objects: age bands, a 5-year age distribution, incorporations per year, status mix, sector mix with YoY, and the ten oldest companies still registered.
- **Map** — postcode clusters per zoom level on OpenStreetMap tiles, sized by companies and coloured by median age; click a cluster to filter the page to its postcodes. The map flies to the town when the town changes.
- **Download companies by postcode (CSV)** exports the map's query under the current selections.

## Worth copying

**Chart selections remapped onto raw fields.** A chart click selects on a stored dimension, but
the runtime query API refused a filter on `[dimension].[Town]`. `selectionFilters(applied,
remap)` turns each selection into a filter on the raw field behind it
([queries.ts:42](project/src/queries.ts#L42)), and the filters and map clicks are written on
those raw fields in the first place ([app.ts:116](project/src/app.ts#L116)).

**KPIs that never wait on the slowest figure.** The KPIs run as three small queries in parallel
and paint as each arrives, so a slow period comparison never holds back the counts
([app.ts:161](project/src/app.ts#L161)).

**A comparison labelled for what it is.** 2026 is a part year, so YoY compares 2025 with 2024,
and the rolling 12 months against the 12 before is labelled "not YoY"
([config.ts:54](project/src/config.ts#L54)).

**Bucketed labels that sort.** Age bands are zero-padded (`00-01`, `01-03` … `20+ yrs`), so no
object needs a custom sort.

Also useful:
- postcode clusters per zoom, coloured by a company-weighted median ([map.ts:58](project/src/map.ts#L58));
- the CSV download reusing the map's governed query ([app.ts:246](project/src/app.ts#L246)).

## Semantic layer

[`layers/companies-house-towns`](../../layers/companies-house-towns/) ("Companies by Town
(Companies House)"): 1 view, 11 dimensions, 16 measures and 7 stored business questions.

- **View:** `Companies`, one row per sampled company, with all 16 columns as fields.
- **Dimensions used:** Town, Postcode, Company, Sector, Age Band, Age Bucket (5-year), Status Group; the Incorporation Year and Incorporation Rolling 12 Months axes.
- **Measures used:** Companies, Median and Avg Age (Years), Aged 20+ Share, Established Share, Incorporated Last 12 Months, Active 5+ Years, Young Company Distress Rate, Incorporations (Latest Year / Previous Year / Last 12 Months), Incorporations YoY %, Incorporations 12M vs Prior 12M %, Avg Latitude and Longitude.
- **Questions:** the 7 are listed in [questions.md](../../layers/companies-house-towns/questions.md), e.g. *How old are companies in each town?*, *Which sectors are growing incorporations year on year?*

## Rebuild from nothing

1. **Data.** From Companies House Basic Company Data, sample live companies in the towns you want, add postcode-centroid latitude and longitude (postcodes.io) and age in years at the snapshot, and load a table shaped like [`schema/ddl.sql`](../../layers/companies-house-towns/schema/ddl.sql). The loading script is **not included in this repo**.
2. **Layer.** Recreate the `Companies` view and the dimensions, measures and questions in [`layer.json`](../../layers/companies-house-towns/layer.json); each measure's description states its rule. Publish it.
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

- **A sample:** 5,000 live companies in each of 12 towns from the register of 1 Oct 2026; town sizes are not proportional and every count is of the sample.
- **No dissolved companies**, so no survival or failure rate (the page says so); ages are ages of survivors, and the young-company distress rate is not a failure rate.
- About 178 rows carry old 4-digit SIC 2003 codes, which fall into the matching 2007 division as strings.
- The map colours a cluster by a company-weighted mean of postcode medians, not a true median.
- The incorporations-per-year axis is crowded (1869 onwards). No image export.
- The live app's header carries a government-service logo; this copy shows a plain wordmark instead. Everything else matches.
- The layer files were written from MCP read tools, not the engine's V3 export; they carry no measure formulas. See the [layer README](../../layers/companies-house-towns/README.md).
- `astrato.json` carries a zero placeholder `semanticLayerId`; `layer.json`'s datasource is a placeholder too.

## Data source and licence

Contains public sector information licensed under the
[Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/).
Source: Companies House Basic Company Data; postcode centroids from postcodes.io (Contains OS data
© Crown copyright and database right). Map tiles © OpenStreetMap contributors. The app is an
unofficial data preview, not endorsed by Companies House. See [DATA-SOURCES.md](../../DATA-SOURCES.md).
