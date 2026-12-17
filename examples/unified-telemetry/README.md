# Astrato Telemetry: one model for every warehouse

A data platform lead at a fictional company, Northbeam Logistics, asks: *how does our Astrato
workspace use our warehouses, and what should we fix first?* Astrato tags every query it sends with
metadata. Snowflake, Postgres and Databricks get a JSON comment, ClickHouse gets `log_comment`, and
BigQuery gets job labels. This app reads all of them from one **unified telemetry model**: a
core that is identical on every warehouse, plus an extension table per platform for what only that
platform reports. In the screenshots, the Snowflake Finance connection served 28.2k queries from 86 users over
90 days, averaging 1.35 s. Three critical findings lead the Health page, the first a drill-through table that averages 42.6 s.

It is the example to open for **a monitor over operational data with rule-based recommendations**,
and for **one layer and filter bar over several sources that share column names**. It is a hand-written
Astrato App on Vite and TypeScript with the public `@astrato-io` packages (visualizations 0.12,
app-runtime 0.11). Every chart is a native Astrato object.

<p>
  <img src="screenshots/pulse.jpg" width="240" alt="Pulse: six KPI tiles with last-7-days change and sparklines, queries per day by asset type, and share of queries by collection">
  <img src="screenshots/health.jpg" width="240" alt="Health: counts of critical, warning and off-track findings, spill to storage by day, latency of flagged assets, and the first recommendation">
  <img src="screenshots/data-source.jpg" width="240" alt="Data source: the shared core measures for the connection and a table by compute and semantic layer">
  <img src="screenshots/fields.jpg" width="240" alt="Fields: fields in use and never used, most-used fields, uses by layer and role, and the unused fields">
  <img src="screenshots/model.jpg" width="240" alt="Model: the unified telemetry model rendered in the app, with contents, a Markdown download and a table of set-up steps per warehouse">
</p>

## Pages

Above every page are the **Connected to** picker, the tabs, a **Dark** toggle and **Export to Excel**.
Below them is a sticky filter bar for month, asset type and role, which updates every page.

- **Pulse**: queries, active users, average duration, error rate, cache hit rate and estimated warehouse cost, each with its last-7-days change and a native sparkline by day; daily queries by asset type; share by collection; an hour × weekday heat map; duration bands; the busiest assets.
- **Health**: recommendations for the connected source from rules over the core and its extension: spilling, compute size (one size up, or a dedicated warehouse), warehouse queueing, slow objects, errors, bytes billed per job, memory headroom and buffer hits. Each rule compares the last 7 days with the 21 before and marks a 25% rise as off-track. Trend charts sit beside the list.
- **Data source**: the core measures for the connection and a table by compute and layer, then that platform's extension: Snowflake spill and queueing, BigQuery bytes billed and failures, ClickHouse memory, Postgres calls and execution times.
- **Assets**: asset-type mix by week, the slowest and most expensive objects, and scheduled reports.
- **People**: sessions (5-minute gap rule), roles, session length, draft activity and the most active people.
- **Fields**: used, never-used and not-reported semantic layer fields.
- **Model**: the unified model itself, rendered from [`src/content/model.md`](project/src/content/model.md), with a contents list and a Markdown download.

## Worth copying

**One connection picker over several sources.** Query history is stored once per data source,
and an App reads one source at a time. The picker applies the chosen connection as an App-level filter
on the shared `Platform` column ([app.ts:127](project/src/app.ts#L127)). The layer keeps every source,
and nothing stored is removed.

**One filter bar over eight views.** Every view shares the context columns (Platform, Asset, Asset
Type, Role, Day, Month Label). [`VIEW_FILTERS`](project/src/ctx.ts#L19) says which menus each view can
answer and which column each one filters, so a query on any view gets the right filters.

**Recommendations as rules.** [`recommend`](project/src/health.ts#L60) runs governed queries for
the last 7 days and the 21 before, then turns them into findings. Each finding has a severity, the
number behind it and a recommended action. A metric that rose 25% or more is off-track and moves up
one severity.

**Fail loudly on a renamed field.** [`loadCatalog`](project/src/catalog.ts#L25) resolves each
`View|Field` column and each measure against the layer's live field list at boot. A miss throws with
the list of what the layer has.

## The model

[`src/content/model.md`](project/src/content/model.md) is a set-up guide you can follow on your own
warehouse. For Snowflake, BigQuery, ClickHouse and PostgreSQL / Supabase it gives the scripts that
create the schema, the load job, how to schedule it (a task, a scheduled query, refreshable
materialized views, `pg_cron`) and queries that check it worked. The layer this app reads is in
[layers/astrato-telemetry](../../layers/astrato-telemetry/).

## Running it

```bash
cd project
npm install
npx astrato dev
```

Set `semanticLayerId` in `astrato.json` to a layer with the views in
[layers/astrato-telemetry](../../layers/astrato-telemetry/) first.
