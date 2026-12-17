# Data sources

**This repository contains no data.** It holds semantic layers, the apps built on them and the
playbook, not the rows those apps ran on. There are no tables, extracts, CSV or JSON row files,
dimension profiles, data generators, seed or reset scripts here.

What each layer does ship is its model: `layer.json` and `layer.ossie.yaml` (views, fields,
joins, dimensions, measures, stored business questions), `questions.md`, and `schema/ddl.sql`,
the empty tables it expects. Some examples also have screenshots, and some READMEs quote a few
figures from the data the example was built on, to explain its story.

To run an example, load your own tables shaped like its layer's `schema/ddl.sql` into your
warehouse, point a copy of the layer at them, then profile that copy over MCP
([playbook step 1](playbook/1-read-the-layer.md)). For the public datasets below, the original
sources are listed if you want to rebuild them yourself, on their owners' terms.

The [MIT licence](LICENSE) covers this repository's code and documentation. It does not cover any
third-party dataset, name or logo referred to here.

## Public datasets

These examples were built on public data. Rebuilding them is up to you and subject to each
source's terms.

| Example | Layer | Tables it expects | Original source | Licence or terms |
| --- | --- | --- | --- | --- |
| [labour-market-pulse](examples/labour-market-pulse/) | [uk-labour-market](layers/uk-labour-market/) | `LMS_FACT` (one row per series per month) | Office for National Statistics, [UK Labour Market Statistics](https://www.ons.gov.uk/employmentandlabourmarket/peopleinwork/employmentandemployeetypes/bulletins/uklabourmarket/previousReleases) (the example used the release of 15 Sep 2026) | [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). Attribution: *Contains public sector information licensed under the Open Government Licence v3.0.* |
| [hotel-weather](examples/hotel-weather/) (weather half) | none: read at run time | none | [Open-Meteo historical weather API](https://open-meteo.com/en/docs/historical-weather-api), queried in the browser by the app | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); the app and README show the attribution. Nothing is stored. |
| [thessaloniki-on-the-move](examples/thessaloniki-on-the-move/) | [thessaloniki-transit](layers/thessaloniki-transit/) | `TH_SERVICE`, `TH_LINES`, `TH_STOPS`, `TH_LINE_STOPS`, `TH_FLEET_MINUTE`; optionally a one-day trips extract at `project/public/sim-day.json` for the animated day (shape documented in `project/src/sim.js`) | The public GTFS timetable feed of the Thessaloniki transport authority, [OSETH](https://oseth.com.gr/) (the example used 14 Jul – 3 Aug 2026) | **Not confirmed.** Check the feed's terms before rebuilding or redistributing anything derived from it. |
| [ed-wait-watch](examples/ed-wait-watch/) | [hospital-er-operations](layers/hospital-er-operations/) | `HOSPITAL_ER_V` (one row per emergency-department visit), plus the empty workflow tables `ER_WAIT_FLAGS` and `ER_WAIT_FLAG_EVENTS` | A public hospital emergency-room visit-log sample, distributed with a BI vendor's tutorials | **Not stated** by its publisher. |
| [superstore-explorer](examples/superstore-explorer/), [report-builder](examples/report-builder/) | [superstore-sample](layers/superstore-sample/) | `orders` (one row per order line) | The "Sample - Superstore" demonstration dataset published with a BI vendor's product (fictional orders and customers) | **Not stated** by its publisher; widely redistributed for demonstration. |
| [league-table-planner](examples/league-table-planner/) | [uk-university-rankings](layers/uk-university-rankings/) | `UNI_FACT`, `UNI_HISTORY_FACT`, `UNI_SUBJECT_FACT` | A commercially published UK university league table (copyrighted editorial content, not open data) | **Not cleared for redistribution.** Use a table you are licensed to use, or an openly licensed source such as [HESA open data](https://www.hesa.ac.uk/data-and-analysis) mapped to these tables. |
| [airbnb-explorer](examples/airbnb-explorer/) | [inside-airbnb-boston](layers/inside-airbnb-boston/) | `LISTINGS`, `CALENDAR`, `REVIEWS`, plus `SCORES_BY_CATEGORY`, `VW_AMENITIES`, `REVIEWS_WORDCLOUD` derived from them, and `BNB_ZIPS` (zip boundaries) | [Inside Airbnb](https://insideairbnb.com/get-the-data/), Boston | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Inside Airbnb is not affiliated with Airbnb. |
| [companies-house-mapped](examples/companies-house-mapped/) | [companies-house-towns](layers/companies-house-towns/) | `COMPANIES` (one row per company) | Companies House [Basic Company Data](https://download.companieshouse.gov.uk/en_output.html) (the example used a 5,000-per-town sample of the 1 Oct 2026 snapshot), with postcode centroids from [postcodes.io](https://postcodes.io) | [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/); postcode centroids contain OS data © Crown copyright and database right. |
| [tideline](examples/tideline/) | [uk-river-levels](layers/uk-river-levels/) | `STATIONS`, `READINGS`, `FLOOD_WARNINGS`, `FLOOD_AREAS`, and the `Station Days` SQL view over them | Environment Agency, [flood-monitoring API](https://environment.data.gov.uk/flood-monitoring/doc/reference) (the example used one download, 29 Sep – 5 Oct 2026) | [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). Attribution: *Contains Environment Agency information © Environment Agency and database right.* |
| [uk-air-quality](examples/uk-air-quality/) | [uk-air-quality-aurn](layers/uk-air-quality-aurn/) | `SITES`, `DAILY` (one row per site per day), and the `Daily Readings` SQL view over it | DEFRA [UK-AIR](https://uk-air.defra.gov.uk) AURN site information and hourly site data, aggregated to daily means (the example used 2019–2025) | [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). Attribution: *Contains public sector information licensed under the Open Government Licence v3.0. Source: Defra UK-AIR.* |
| [land-registry-price-map](examples/land-registry-price-map/) | [london-price-paid](layers/london-price-paid/) | `PRICE_PAID_SALES` (one row per sale) | HM Land Registry [Price Paid Data](https://www.gov.uk/government/statistical-data-sets/price-paid-data-downloads) (the example used Greater London sales, 2023–2025) | [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). Attribution: *Contains HM Land Registry data © Crown copyright and database right.* Not endorsed by HM Land Registry. |
| [snowflake-community-map](examples/snowflake-community-map/) | [snowflake-community-map](layers/snowflake-community-map/) | `DATA_SUPERHEROES`, `USER_GROUPS` | The public Snowflake Data Superheroes and Snowflake User Groups listings on Snowflake's community pages | **Not stated.** The heroes listing names real people: no rows are included, and loading it is your responsibility under its terms and data-protection law. |

## Synthetic data

These examples were built on synthetic data. Companies, people and figures in it are fictional;
any resemblance to a real organisation is unintended. Neither the data nor the scripts that
generated it are included: load your own data of the same shape.

| Example | Layer | Tables it expects |
| --- | --- | --- |
| [lending-affordability](examples/lending-affordability/) | [keystone-lending](layers/keystone-lending/) | `LENDING_AFFORDABILITY`, `LENDING_WORKFLOW_EVENTS` |
| [portfolio-os](examples/portfolio-os/) | [northstar-portfolio](layers/northstar-portfolio/) | `NSC_COMPANIES`, `NSC_FUNDS`, `NSC_FINANCIALS`, `NSC_STATEMENT_LINES`, `NSC_KPIS_MONTHLY`, `NSC_VALUATIONS`, `NSC_CASHFLOWS`, `NSC_FUND_RETURNS`, `NSC_FX_RATES`, `NSC_DEBT_FACILITIES`, `NSC_THESIS`, `NSC_PLANS`, `NSC_INITIATIVES`, `NSC_INITIATIVE_QUARTERS`, `NSC_NEXT_PERIOD`, the workflow tables `NSC_WF_RECORDS` and `NSC_WF_EVENTS`, and the reset copies `NSC_VALUATIONS_SEED` and `NSC_PLANS_SEED` |
| [snowline](examples/snowline/) | [ski-resort-operations](layers/ski-resort-operations/) | `SKI_RESORTS`, `SKI_WEEKS`, `SKI_RESORT_WEEKS`, `SKI_ASSUMPTIONS`, `SKI_SOURCES` |
| [hotel-weather](examples/hotel-weather/) (hotel half) | [harbourline-hotels](layers/harbourline-hotels/) | `HLH_HOTELS`, `HLH_HOTEL_DAYS`, `HLH_STAYS`, `HLH_CALENDAR`, `HLH_CHANNELS`, `HLH_SEGMENTS`, `HLH_OPPORTUNITIES`, `HLH_SCENARIOS`, `HLH_ACTION_EVENTS` (city names must match the app's weather city list) |
| [agency-client-reporting](examples/agency-client-reporting/) | [agency-performance](layers/agency-performance/) | `AGENCY_ADS`, `AGENCY_GA4`, `AGENCY_SEO`, `AGENCY_CLIENTS`, `AGENCY_CHANNELS`, `AGENCY_MONTHS` (real ad and analytics platforms appear only as source-system names) |
| [royalty-close](examples/royalty-close/) | [royalty-engine](layers/royalty-engine/) | `ROYALTY_BRANCHES`, `ROYALTY_SONGS`, `ROYALTY_STATEMENTS`, `ROYALTY_STATEMENT_AMOUNTS`, `ROYALTY_INCOME_DETAIL`, `ROYALTY_SUSPENSE_DETAIL`, `ROYALTY_CALC_ERRORS`, `ROYALTY_PVC_LINES`, `ROYALTY_RECEIPTS`, `ROYALTY_SONG_BRANCH_COLLECTABLE`, `ROYALTY_USERS`, and the writeback tables `ROYALTY_CLOSE_CASES`, `ROYALTY_CLOSE_EVENTS`, `ROYALTY_CLAIMS`, `ROYALTY_CLAIM_EVENTS`, `ROYALTY_RECOVERIES` (real music services and societies appear only as payer names) |
| [stock-rotation](examples/stock-rotation/) | [inventory-rotation](layers/inventory-rotation/) | `CORVO_INV_PRODUCTS`, `CORVO_INV_WAREHOUSES`, `CORVO_INV_SUPPLIERS`, `CORVO_INV_BATCHES`, `CORVO_INV_MOVEMENTS`, `CORVO_INV_PURCHASE_ORDERS`, `CORVO_INV_SALES_ORDERS` |
| [people-intelligence](examples/people-intelligence/) | [people-intelligence](layers/people-intelligence/) | the 20 `PEOPLE_*` tables in its `schema/ddl.sql` (real HR software appears only as source-system names) |
| [revenue-war-room](examples/revenue-war-room/) | [live-gallery](layers/live-gallery/) ("Four Businesses (demo)") | the tables in its `schema/ddl.sql`: `NB_*` (the SaaS business), plus `KR_*`, `HB_*` and `F1_*` for the layer's other fictional businesses (see its README) |
| [sexual-health-testing](examples/sexual-health-testing/) | [sexual-health-testing](layers/sexual-health-testing/) | `TEST_KITS`, `TEST_CUSTOMERS`, `TEST_AREAS` |
| [northwind-saas-billing](examples/northwind-saas-billing/) | [northwind-billing](layers/northwind-billing/) | `subscription_months`, and the writeback tables `price_proposals` and `dunning_actions` |
| [unified-telemetry](examples/unified-telemetry/) | [astrato-telemetry](layers/astrato-telemetry/) | `app_query_events`, `app_sessions`, `app_field_usage`, `app_layer_fields`, and the per-platform `app_snowflake`, `app_bigquery`, `app_clickhouse` and `app_postgres` |
| [support-service-desk](examples/support-service-desk/) | [support-desk](layers/support-desk/) | `BUGS`, `BUGS_HISTORY`, `COMMENTS`, `PRIORITY`, `STATUS`, `USERS`, and the writeback tables `BUGS_METADATA_WRITEBACK_CT` and `USERS_WRITEBACK` |
| [crew-pocket](examples/crew-pocket/) | [crew-pocket](layers/crew-pocket/) | `JOBS_FLAT` |
| [dispatch-board](examples/dispatch-board/) | [dispatch-board](layers/dispatch-board/) | `STOPS_FLAT`, `ROUTES_FLAT`, `GRID_FLAT`, `HISTORY_FLAT`, `DRIVER_HISTORY_FLAT` |
| [price-slider](examples/price-slider/) | [diy-retail-pricing](layers/diy-retail-pricing/) | `PRODUCTS_FLAT`, `PRICE_GRID_FLAT`, `SALES_WEEKLY_FLAT`, `FORECAST_WEEKLY_FLAT` |
| [guide-dogs](examples/guide-dogs/) | [guide-dog-charity-journey](layers/guide-dog-charity-journey/) | `FACT_INCOME`, `FACT_SUPPORTERS`, `FACT_CAMPAIGN`, `FACT_VOLUNTEERS`, `FACT_DOGS`, `FACT_PIPELINE`, `FACT_MATCHING`, `FACT_SERVICES`, `FACT_PLAN` (illustrative; not affiliated with or endorsed by the charity) |
| [nhs-ae-performance](examples/nhs-ae-performance/) | [nhs-ae-synthetic](layers/nhs-ae-synthetic/) | `AE_ATTENDANCES`, `TRUSTS` (trust names are invented, shaped like NHS England A&E statistics; not real figures) |
| [stock-warehouse-dashboard](examples/stock-warehouse-dashboard/) | [warehouse-picking](layers/warehouse-picking/) | `PICKS_FLAT`, `AISLES_FLAT`, `AISLE_FORECAST_FLAT`, `ROSTER_FORECAST_FLAT`, `ROUTES_FLAT` |
| [recruitment-desk-market-pulse](examples/recruitment-desk-market-pulse/) | [uk-legal-market](layers/uk-legal-market/) | `LAWYER_MARKET` (use invented firm names: the original data named real firms against invented figures) |

Every `schema/ddl.sql` is generated from the layer's logical types; your warehouse may use
narrower types. Database and schema names in the layers are placeholders.

## Map tiles, fonts and logos

- **Basemaps.** [thessaloniki-on-the-move](examples/thessaloniki-on-the-move/) and
  [people-intelligence](examples/people-intelligence/) fetch Esri ArcGIS Online tiles with no key
  (`src/basemap.js`), with a MapTiler option whose key is left empty. Attribution is shown, but
  Esri's and MapTiler's terms generally require an account for use in an application. Use a
  licensed tile provider in production.
- **Fonts** come from Google Fonts or `@fontsource` packages, under the SIL Open Font Licence or
  Apache 2.0.
- **Logos.** The Astrato logos belong to Astrato. Third-party product names appear only as text,
  to name a data source.
