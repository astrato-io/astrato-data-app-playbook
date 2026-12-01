# Airbnb explorer — Inside Airbnb, Boston

A short-let market analyst wants to know what the Boston market looks like from the listings
themselves: *where are the listings, what do they charge, how are they rated, how do hosts behave,
and how much of the year do they stay free?* The app reads the public [Inside Airbnb](https://insideairbnb.com/)
data for Boston (listings, nightly calendar and guest reviews) through one semantic layer. It is an
explorer: every bar can be clicked to keep, exclude or drill into the next field, and filters work
like a booking site's. An Ask panel answers questions in plain words by querying the layer under
the page's filters. It is a hand-written Astrato App on Vite, TypeScript and the public
`@astrato-io` packages (visualizations 0.8, app-runtime 0.8).

![Overview tab](screenshots/overview.png)

## Tabs

- **Overview** — four KPIs (listings, average price, rating, reviews), listings by neighbourhood, listings by the date of their reviews with a year, quarter or month switch, listings by room type and by price band, and a listings table. These charts are drawn by the app in IBCS notation: each title names the entity, the measure and its unit, and the scope.
- **Map** — every listing at its own position on an OpenStreetMap basemap, coloured by price, rating, nights free a year or review count in five quantile classes; zoomed in, the dots become price pills, and a dot opens a card for its listing.
- **Neighbourhoods** — average price, rating and nights free by neighbourhood, listings by property type, and a neighbourhood table.
- **Hosts** — Superhost share, response time, cancellation policy, the hosts with the most listings, and a host table.
- **Reviews** — reviews month by month, the average score per review category, and the most-reviewed listings.
- **Report** — tick dimensions and measures from a field rail to build a table, bar, line or scatter that follows the page's filters, then download it as Excel or CSV.
- **Availability** — nights free a year by room type, Instant Book share, listings by guests and beds, average price by cancellation policy, and a table.

Across every tab: the metric switcher in the header (Listings, Avg price, Rating, Nights free / yr)
changes the measure of every chart that has no fixed one; the Astrato app filter bar shows the
applied filters as chips; **Filters** opens a booking-site panel (type of place, a price histogram
with a two-handle slider, rooms and beds, amenities, Instant Book and Superhost) that counts what it
would show before it applies; **Ask** opens the chat.

![Map tab](screenshots/map.png)

## Worth copying

**Drill-down from a pending selection.** The page sets its selection group to manual
([app.ts:78](project/src/app.ts#L78)), so a click on a mark only proposes a filter. `createDrillMenu`
([drill.ts:236](project/src/drill.ts#L236)) opens a menu at the pointer: keep only, exclude, or drill
into a field picked from the hierarchy in `config.ts`. Drilling applies the selection and swaps the
chart's dimension by pushing a new definition into the mounted instance; the path is kept per chart
and drawn as breadcrumbs, and stepping back removes the selections the later steps applied.

**The dashboard as data.** [config.ts](project/src/config.ts) holds every tab, chart, hierarchy,
KPI, filter and the map, by the layer's own names (`Neighbourhood Cleansed (Listings)`); nothing in
it is a field key. Names are resolved at boot ([fields.ts:100](project/src/fields.ts#L100)), and a
missing one fails with the list of what the layer has. Pointing the app at another listings layer
means editing this one file.

**KPIs that follow the drill.** The KPI row is one query for every total, re-run when the applied
selections change; it turns those selections into engine filters itself
([kpis.ts:49](project/src/kpis.ts#L49)), as a chart does for its own query, so the headline numbers
never show everything while the charts below show one neighbourhood.

**A Filters panel that previews.** [filters.ts:89](project/src/filters.ts#L89) edits a draft and
counts what the draft would show ("Show 1,234 listings") under the page's other selections. Amenities
must all match, which a selection on a list column cannot say, so the panel matches each listing's
amenities and selects the listing ids that have every one. The price filter is a histogram with a
two-handle slider ([range.ts:58](project/src/range.ts#L58)), binned in the app from one query, on a
domain fixed by the first unfiltered read.

**An Ask panel over the layer.** [chat.ts](project/src/chat.ts#L139) gives an OpenAI model four tools
that run in the browser through the Astrato engine: `query_data` (dimensions × measures, filtered,
sorted, limited, with the page's applied selections), `distinct_values`, `set_dashboard_filter` and
`clear_dashboard_filters`. The model never sees rows it did not ask for, only names the app has
already resolved are offered, and a result can be drawn in the chat as an IBCS bar chart or a table.
The API key never reaches the page: the client posts to `/_openai`, and a Vite dev-server middleware
([vite.config.ts](project/vite.config.ts)) adds the key and forwards only chat completions.

Also useful:
- the Map tab: one app query for every listing's position and metrics, Leaflet with quantile colour classes and a legend of each class's range, and text latitude and longitude parsed with bad rows dropped ([map.ts:58](project/src/map.ts#L58));
- the Report tab builder: a field rail, pills, four chart types as one mounted object, and Excel or CSV of the same fields ([report.ts:89](project/src/report.ts#L89));
- `split` objects for t/f columns a mounted chart cannot relabel: labelled bars whose click keeps only that value page-wide ([split.ts:28](project/src/split.ts#L28));
- a dependency-free single-sheet `.xlsx` writer, stored zip entries and CRC-32 ([xlsx.ts:179](project/src/xlsx.ts#L179));
- a request cache around `engine.getData` keyed by the exact query ([cache.ts:19](project/src/cache.ts#L19)).

## Semantic layer

[`layers/inside-airbnb-boston`](../../layers/inside-airbnb-boston/) ("Inside Airbnb – Boston") is
written from the layer the app was built on. It has 7 views, 6 joins, 2 dimensions and 2 measures.

- **Views:** `Listings` (one row per listing, 103 fields), `Calendar` (listing × night), `Reviews` (one row per review), `Scores By Category` (the review scores unpivoted), `Vw Amenities` (listing × amenity), `Reviews Wordcloud` and `Bnb Zips` (zip code boundaries). Every join is many-to-one, to `Listings` on its id, and `Listings` to `Bnb Zips` on zip code.
- **Measures:** `# Listings` (a distinct count of listing ids in `Reviews`, so listings with at least one review) and `Avg Price` (average nightly price from `Calendar`). The app also aggregates raw columns itself: average `Score Rating`, average `AVAILABILITY_365_INT`, a count of review ids, the average category score.
- **Dimensions:** `Price Group` (nightly price in eight bands from $10 to $500) and `Accomodates / Beds` (a drill path: guests, beds, bedrooms; the misspelling is the layer's and the app refers to it).
- **Business questions:** none exported. The original layer has 11 throwaway bar-chart questions, and the app uses none.

## Rebuild from nothing

1. **Data.** Download the Boston listings, calendar and reviews files from [Inside Airbnb](https://insideairbnb.com/get-the-data/) and load them into tables shaped like [schema/ddl.sql](../../layers/inside-airbnb-boston/schema/ddl.sql). The app was built on an older Boston snapshot whose listings file has the columns in the DDL (including `PRICE_NUMBER`, `ACCOMMODATES_NUMBER` and the `PCT_AVAILABILITY_*` columns, which are not in the downloaded files and were added when the data was loaded); newer snapshots name some columns differently. `SCORES_BY_CATEGORY`, `VW_AMENITIES` and `REVIEWS_WORDCLOUD` are derived from the listings and reviews (an unpivot of the review scores, a split of the amenities list, and word counts from the comments). No data or loader is shipped.
2. **Layer.** Recreate it from `layers/inside-airbnb-boston/layer.json`, replacing `YOUR_DATABASE` and `YOUR_SCHEMA`, then publish it.
3. **App.** See Run it.

## Run it

```sh
cd project
npm install                # public npm: @astrato-io/app-runtime, @astrato-io/visualizations, leaflet, openai, vite
# set semanticLayerId in astrato.json to your copy of the layer (it ships as a zero placeholder)
astrato login
astrato dev .              # open the sign-in URL it prints
astrato build .
```

For the Ask panel, create `project/.env.local` (gitignored, never commit it) with:

```sh
OPENAI_API_KEY=<your OpenAI API key>
# optional: VITE_OPENAI_MODEL=<model id>
```

and restart `astrato dev`. The key is read by the dev server only. In a published app there is no
server, so the panel says it is unavailable; everything else works.

## Caveats

- **The Ask panel is dev-only** and needs your own OpenAI key (see Run it). It sends questions, the field names on offer and query results to OpenAI.
- **No stored business questions.** Every object and query reads layer measures or raw columns directly.
- **The layer is rough, and the app works around it.** The original reads the listings table three times (two copies are left out here), several numeric-looking columns are text (`Price`, `Number Of Reviews`, `Availability 365`, `Latitude`, `Longitude`), and its stored `Name` dimension compiled to invalid SQL, so the app uses the raw column ([config.ts:64](project/src/config.ts#L64)). `# Listings` counts listings with at least one review, not every listing.
- Superhost and Instant Bookable hold `t`/`f`, which a mounted chart cannot relabel, so they are app-drawn splits and Filters toggles.
- The Overview's charts, the KPI row, the splits, the map and the price histogram are drawn by the app from its own queries; the other tabs use native Astrato objects.
- The header shows a placeholder mark ([src/assets](project/src/assets/)) and a coral accent; the live demo shows the booking site's own logo, which is not included here.
- `layer.json` and `layer.ossie.yaml` were written from a field-by-field read of the published layer over MCP, not from the server's own export. Views, fields, joins and the two dimensions and two measures the app uses are complete; the original's seven other measures, fifteen other dimensions and 11 questions are left out.
- Runs on `@astrato-io/visualizations` 0.8 and `app-runtime` 0.8 with Vite and TypeScript. No smoke test or compile check is shipped.

## Data source and licence

Source: [Inside Airbnb](https://insideairbnb.com/), Boston. Inside Airbnb publishes its data under
the [Creative Commons Attribution 4.0 International licence](https://creativecommons.org/licenses/by/4.0/).
Inside Airbnb is an independent project, not affiliated with Airbnb. No data is included here. See
[DATA-SOURCES.md](../../DATA-SOURCES.md).
