# HM Land Registry market price map — London sale prices by street

A residential property analyst asks: *what does a London home sell for, where are prices
highest, which boroughs and streets are rising, and what actually sold on this street?* The app
is one long scrolling page over every registered residential sale in Greater London from 2023 to
2025 (HM Land Registry Price Paid Data, 311,469 sales). In the screenshots the median price is
£510k across 306,234 sales once 5,235 flagged outliers are left out; the median fell 0.4% in 2025
against 2024 while sales rose 1.7%; Kensington and Chelsea is the dearest borough at a £1.15m
median.

**An explorer with a map, on public open data.** Every figure comes from the semantic layer
through the Astrato app runtime; the map is npm Leaflet on OpenStreetMap tiles. A hand-written
Astrato App on Vite and the public `@astrato-io` packages.

<p>
  <img src="screenshots/overview.png" width="240" alt="Overview: six KPI cards (median price, sales, median change 2025 v 2024, flagged outliers, sales volume change, median change 2024 v 2023) and the filter card with property type, year and price band chips, a borough select and the include-outliers switch">
  <img src="screenshots/map.png" width="240" alt="Map: borough circles over Greater London coloured by median price on a yellow-to-purple ramp and sized by number of sales, with the map layer switch and colour key">
  <img src="screenshots/boroughs.png" width="240" alt="Boroughs: all 33 ranked by median price with a bar, the latest change in median price and in sales, each labelled with the years it compares">
  <img src="screenshots/streets.png" width="240" alt="Streets: a street search box and the priciest streets with five or more sales, with sales, median and latest change">
  <img src="screenshots/bands.png" width="240" alt="Price bands: sales in four labelled bands with shares, and an Astrato bar chart of sales in £250k price buckets">
  <img src="screenshots/trends.png" width="240" alt="Trends and measures: an Astrato line chart of median price by month 2023 to 2025 and four conditional measures (share of £1m+ sales, new-build sales, freehold share, latest quarter against the one before)">
</p>

## Sections

A sticky nav with numbered sections; `?section=boroughs` (or `#boroughs`) opens the page there.

- **01 Overview** — six KPI cards and the filter card: property type, year and price band chips, a borough select, an "Include flagged outliers in statistics" switch, the applied-selection chips and Reset.
- **02 Map** — borough circles at city scale and postcode circles (those in view, up to 6,500) from zoom 12 or on request; colour is median price, size is sales. Click a borough to filter the page; click a postcode for its streets, then a street to open its sales.
- **03 Boroughs** — all 33 ranked by median, with the latest change in median price and in sales; click a row to focus the page on it.
- **04 Streets** — search over every street ("street, borough"), the 40 priciest streets with 5+ sales, and a street's individual sales (date, address, postcode, type, price, new-build and outlier badges, sortable).
- **05 Price bands** — the four labelled bands (click to filter) and a mounted Astrato bar chart of the £250k bucket dimension (click a bar to select, then apply).
- **06 Trends & measures** — a mounted Astrato line chart of median price by month, and the conditional measures: share £1m+, new-build sales, freehold share, and the latest quarter against the one before, labelled as not year on year.

Every card has a ⋯ menu with CSV export and copy.

## Worth copying

**Outliers are a measure choice, not a filter.** The layer flags a sale as an outlier (far from
its borough median, above £100m, a £5m+ category B sale, or a bulk sale) and the main measures
carry `Is Outlier = 0` as their condition. The switch swaps to the `(all)` twins
([app.ts:140](project/src/app.ts#L140)), so every query and chart follows without a filter.

**Comparisons that say what they compare.** For every KPI, borough row and street row,
`compare()` ([app.ts:78](project/src/app.ts#L78)) uses 2025 v 24 when both years have 5+ sales,
else 2025 v 2023 (2-yr), else 2024 v 2023, else the two latest years marked † small sample, else
n/a with the reason. Median change is derived from the governed per-year `Median Price`, because
the engine refuses MEDIAN inside a period comparison; volume uses the governed `Sales YoY %`.

**Postcodes for the view only.** At street zoom the map asks for postcodes inside its current
bounds, capped at 6,500, and a request counter drops any answer for a view that has moved on
([app.ts:273](project/src/app.ts#L273)).

**One selection group for everything.** Chips, the borough select, map clicks, table rows and the
street search all write `selectValues` on raw field keys into one group
([app.ts:160](project/src/app.ts#L160)); app queries turn them into filters and the two mounted
charts read them natively. [selections.ts](project/src/selections.ts) is the bar that applies a
chart click.

## Semantic layer

[layers/london-price-paid](../../layers/london-price-paid/): one view (`Sales`), 19 dimensions
including three anchored time axes, a £250k bucket and a Borough → Street → Postcode drill,
22 measures, 10 stored questions. Its README gives the rules for the derived columns (outlier
flag, labels, price band).

## Run it

```sh
cd project
npm install                # public npm: @astrato-io/app-runtime, @astrato-io/visualizations, leaflet, vite
# set semanticLayerId in astrato.json to your copy of the layer (it ships as a zero placeholder)
astrato login
astrato dev .              # open the sign-in URL it prints
astrato build .
```

## Caveats

The full list is in [example.yaml](example.yaml). The main ones:

- **Public data, fixed extract**: Greater London, 1 Jan 2023 – 31 Dec 2025. Not live. No data is in this repository.
- The outlier rule is a heuristic: a category A sale of a whole building under £100m, or a bulk sale recorded at different prices per unit, can still slip through.
- The original layer's `Sales` view is custom SQL over the raw Price Paid table; the playbook layer reads a table with the same columns and documents the rules.
- Only two objects are mounted Astrato charts; the KPIs, map and tables are drawn by the app.
- The published demo shows the HM Land Registry logo in the header; it is not in this repository.

## Data source and licence

Contains HM Land Registry data © Crown copyright and database right 2026, licensed under the
[Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/).
Coordinates are postcode centroids from ONS Postcode Directory data (via postcodes.io), under the
same licence. The app is an unofficial preview, not endorsed by HM Land Registry.
