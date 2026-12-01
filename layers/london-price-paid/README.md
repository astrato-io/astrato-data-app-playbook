# London Price Paid layer (HM Land Registry open data)

The layer behind [land-registry-price-map](../../examples/land-registry-price-map/): every
registered residential sale in Greater London from 2023 to 2025, from HM Land Registry Price Paid
Data. 1 view, no joins, 19 dimensions, 22 measures and 10 stored business questions.

| View | Source | Grain |
| --- | --- | --- |
| `Sales` | `PRICE_PAID_SALES` | one row per registered sale: price, date, postcode and address parts, property type, tenure, new-build flag, PPD category, postcode-centroid latitude and longitude, plus derived columns |

## The derived columns

In the original layer `Sales` is a custom SQL view over the raw Price Paid table. Here it reads a
table with the same columns (`schema/ddl.sql`); build it from the raw file with these rules:

- **`Is Outlier`, `Outlier Label`, `Outlier Reason`.** A sale is flagged, first clause that
  applies, when it is (1) under £1,000 or more than 5 robust deviations (median/MAD of log price,
  MAD floored at 0.15) from its borough median; (2) above £100m; (3) PPD category B (additional
  price paid: company, portfolio, repossession and transfer sales) at £5m or more; (4) a bulk
  sale, 3 or more sales at the same price on the same day and street, at £1m or more. Window
  functions, so the flag lives on each row and measures can filter on it. About 1.7% of sales are
  flagged.
- `Sale Year`, `Sale Month` (first day), `Sale Quarter` (`2025 Q4`), `Sale Half-Year` (`2025 H2`).
- `Borough Name` in title case, `Street and Borough` (`Cathles Road, Wandsworth`: street names
  repeat across boroughs), label columns for the property type, tenure, new-build and PPD category
  codes, `Price Band Label` (`1. Under £250k` … `4. £1m and over`, numbered so they sort) and
  `Sale Count` = 1.

The labels are columns rather than custom-group dimensions because Astrato refuses custom groups
on a SQL view ("Custom groups require a base field on a table"); on a plain table you could model
them as mapping dimensions instead.

## Modelling choices and gotchas

- **Outliers are excluded inside the measures, not by a filter.** `Sales`, `Median Price`,
  `Average Price` and the shares each carry the condition `Is Outlier = 0`; the `(all)` twins do
  not. The app's "Include flagged outliers" switch swaps measures rather than adding a filter.
- **Median change is not a stored measure.** The engine refuses MEDIAN inside a period
  comparison, so the layer stores `Average Price YoY %` and the app derives median change from
  per-year `Median Price`.
- **Three time axes, all anchored.** `Sale Period (latest year)` ends at 2025-12-31 because the
  data does (2025 against 2024), `Sale Period (2024)` gives 2024 against 2023, and
  `Sale Period (latest quarter)` gives 2025 Q4 against Q3. The QoQ measures say "not year on
  year" in their descriptions; label them so on screen.
- `Price Bucket (£250k steps)` is an engine bucket: eight £250k buckets from £0 to £2m with outer
  buckets. A chart will not take a money format on it, so its axis shows plain numbers.
- `Location Drill` goes Borough → Street → Postcode.

## What is in this folder

`layer.json`, `layer.ossie.yaml`, `questions.md` and `schema/ddl.sql` were written on 2026-12-01
from the Astrato MCP read tools (views, fields, items, every stored question, and the exact
definitions of representative measures and dimensions), not from the engine's own V3 export,
which the exporting client could not read. Measures and dimensions whose definition was not read
one by one were transcribed from their descriptions, which state each rule exactly (for example
"counts only sales where New Build Flag = Y and Is Outlier = 0"). The Ossie file is a portable
projection written for this playbook: plain SQL aggregates, with period comparisons marked
reference only, and none of Astrato's extensions.

## Data source and licence

Contains HM Land Registry data © Crown copyright and database right 2026, licensed under the
[Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/).
Source: HM Land Registry Price Paid Data, Greater London, 2023 to 2025 (311,469 sales).
Coordinates are postcode centroids (postcodes.io, from ONS Postcode Directory data under the same
licence). No data is in this repository: download the Price Paid files and load your own copy.
