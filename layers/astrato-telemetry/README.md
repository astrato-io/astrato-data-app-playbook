# Astrato Telemetry (Unified)

Astrato's own query telemetry, for a fictional tenant (Northbeam Logistics) over 90 days, from 12 August
to 9 November 2026. It covers 90 users, 23 workbooks, 4 Data Apps and 4 scheduled reports over Snowflake,
BigQuery, ClickHouse and PostgreSQL. Used by [unified-telemetry](../../examples/unified-telemetry/).
Built on MotherDuck (DuckDB SQL).

The layer reads flat `app_*` tables, one per view, built from the **unified telemetry model**: a core
that is identical on every warehouse, plus one extension table per platform. The example's
[Model page source](../../examples/unified-telemetry/project/src/content/model.md) is the full set-up
guide. It covers the schema, the load job and the schedule for each warehouse.

| View | Table | Grain |
| --- | --- | --- |
| Queries | `app_query_events` | one row per query execution; one per statement snapshot on Postgres |
| Sessions | `app_sessions` | one row per derived session (5-minute gap rule) |
| Field Usage | `app_field_usage` | one row per field a query named, by asset, role and day |
| Layer Fields | `app_layer_fields` | one row per semantic layer field, with its uses in the last 90 days |
| Snowflake | `app_snowflake` | one row per Snowflake query (extension) |
| BigQuery | `app_bigquery` | one row per BigQuery job (extension) |
| ClickHouse | `app_clickhouse` | one row per ClickHouse query log entry (extension) |
| Postgres | `app_postgres` | one row per 15-minute `pg_stat_statements` snapshot (extension) |

There are no joins and no dimensions. Every view carries the same context columns (Platform, Asset,
Asset Type, Role, Day, Month Label), so one filter bar can filter all of them. The app names a column
as `View|Field`. The layer has 39 measures and no stored business questions.

## Modelling choices

- **Flat tables, not joins.** Names from Astrato's metadata export (workbook, sheet, object, user,
  group, layer) are joined into each `app_*` table when it is built. The layer then needs no joins, and
  every view filters on the same column names.
- **Two grains, one measure.** Snowflake, BigQuery and ClickHouse log each execution. Postgres reports
  15-minute `pg_stat_statements` snapshots. The rows carry `Execution Count` and `Total Duration Ms`,
  so *Queries* and *Avg Duration (s)* are sums that add up across both grains.
- **The connection as a filter.** Query history is stored once per data source. The sample keeps all
  four in one table, and the app applies the chosen connection as a filter on `Platform`.

## Gotchas

- Measure formulas are not in [layer.json](layer.json): see its `$comment`. The names and the
  count columns (`Execution Count`, `Failed Count`, `Slow Count`, `Cache Hit Count`, `Cache Known
  Count`) are there to rebuild them from.
- `Day`, `Week` and `Month Label` are text (`yyyy-mm-dd`, `yyyy-mm`), not dates.
- *Field Uses (90 days)* and *Layer Fields* count from the metadata export, so a field that no query
  named still has a row.
