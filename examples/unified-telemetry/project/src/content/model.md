# Astrato telemetry: one model for every warehouse

Every query Astrato sends to your warehouse carries a small label: which user, which fields, and what
asked for it: a workbook's sheet and chart, a scheduled report, or a Data App (its name, the chart
type, the Business Question, or the data action it ran). This guide shows how to collect those queries into a
handful of tables, **the same tables on every warehouse**, and keep them filled on a schedule.

When you're done you'll have:

- a `telemetry` schema in your warehouse with the core tables in it;
- a job that runs on its own (hourly or every 15 minutes) and adds new Astrato queries;
- names for every ID, from Astrato's metadata export;
- tables a dashboard can read without knowing which warehouse it's on.

Pick your warehouse below, run the scripts in order, and check the result with the queries at the
end of each section. Each set-up takes about 20 minutes.

| Your warehouse | What you run | Runs on its own via | New data every | Go to |
| --- | --- | --- | --- | --- |
| Snowflake | 1 setup script, 1 procedure | a Snowflake task | hour | [Snowflake](#set-up-on-snowflake) |
| Google BigQuery | 1 setup script, 1 load script | a BigQuery scheduled query | hour | [BigQuery](#set-up-on-google-bigquery) |
| ClickHouse | 1 setup script | refreshable materialized views | 15 minutes | [ClickHouse](#set-up-on-clickhouse) |
| PostgreSQL / Supabase | 1 setup script, 1 function | `pg_cron` | 15 minutes | [Postgres](#set-up-on-postgresql-or-supabase) |

The sample data behind this App runs on this model in MotherDuck (DuckDB dialect).

---

## How it works

Astrato tags the queries it sends; only the place it puts the tag differs:

| Warehouse | Where Astrato puts the tag | Where your warehouse logs it |
| --- | --- | --- |
| Snowflake | a JSON comment at the end of the SQL (`-- {"workbookId": …}` or `-- {"appId": …}`) | `SNOWFLAKE.ACCOUNT_USAGE.QUERY_HISTORY` |
| BigQuery | job labels (`workbook_id`, `app_id`, `d1`, `m1`, `f1`, …) | `INFORMATION_SCHEMA.JOBS_BY_PROJECT` |
| ClickHouse | the `log_comment` setting, as JSON | `system.query_log` |
| Postgres / Supabase | a JSON comment in the SQL | `pg_stat_statements` |

A load job reads that log, pulls the tag apart, and writes three kinds of table:

```text
 your warehouse's query log
        │  load job (runs on a schedule)
        ▼
 CORE: the same on every warehouse
   tel_query_event     one row per query: when, how long, how big, who, which workbook, report or Data App
   tel_query_field     the dimensions, measures and fields each query used
   tel_query_table     the warehouse tables each query read (BigQuery and ClickHouse)
        │
        ├──▶ EXTENSION: one per warehouse, joined on event_id
        │      ext_snowflake_query · ext_bigquery_job · ext_clickhouse_query · ext_postgres_statement
        │
        └──▶ NAMES: Astrato's metadata export (users, workbooks, sheets, charts, collections);
                    a Data App's name travels on the query itself
```

Build dashboards, alerts and semantic layers on the **core** and they work on any warehouse. Join an
**extension** only for something one warehouse alone reports, such as Snowflake spill, BigQuery
slot time, ClickHouse memory or Postgres call counts.

Each data source keeps its own copy of these tables, next to its own query log, and an Astrato data
connection to that source reads only that copy. Because the tables are identical everywhere, the same
semantic layer and App work on any source. The sample stacks four sources in one schema, and the App
picks one with a filter on `source_platform`.

Five rules keep the core the same everywhere:

1. **No warehouse-only columns in the core.** They go in the extension.
2. **Every row knows its source.** `source_platform` is on every row, and `event_id` is an MD5 of
   the platform and the native query ID, so running a load twice never duplicates a row.
3. **Fixed units.** Times are UTC, durations are milliseconds, sizes are bytes, money is US dollars.
4. **Sum, then divide.** Average duration is `SUM(total_duration_ms) / SUM(execution_count)`. That
   is what lets Postgres, which reports totals per statement, sit beside per-query logs.
5. **Names come from the export.** The tag carries IDs; the metadata export turns them into names.

### Workbooks, reports, Data Apps and the rest

Each query comes from one of these. The load sets `asset_type` from the keys the tag carries:

| `asset_type` | When | `asset_id` | What else it carries |
| --- | --- | --- | --- |
| `workbook` | `workbookId` is present | `workbookId` | `sheetId`, `objectId`, `workbookState` |
| `report` | `reportRunId` is present | `workbookId` of the source workbook | `reportName`, `reportRunType`, `reportDeliveryMethod` |
| `app` | `appId` is present and `workbookId` is not | `appId` | `appName`, `appUrl`, `objectType`, `businessQuestionName`; for data actions `dataAction`, `actionStatement`, `actionInputIndex`, `correlationId` |
| `other` | none of the above | NULL (empty on ClickHouse) | Astrato statements outside a workbook or App, such as SQL, writeback, export or a data action run elsewhere |

A query from a Data App's native visualizations carries no workbook, sheet or object ID, and the
metadata export has no table for Data Apps. A request the Data App makes itself can set `workbookId`,
and the load then files it under `workbook`. Its name comes from `appName` on the query. `objectType` is the native chart type
(`bar`, `line`, `table`, `number`, `filter`…), or `custom` for a request the App makes itself.
`type` is `query` for queries and `dataAction` for the statements a data action runs. One run of a
data action is several statements that share a `correlationId`, so count runs with
`COUNT(DISTINCT correlation_id)`.

---

## Set up on Snowflake

**You need:** `ACCOUNTADMIN` (once, for grants) and a warehouse for the job. An X-Small warehouse is
plenty. Replace `MY_WH` in the scripts with its name.

### Step 1: grants (run once as ACCOUNTADMIN)

```sql
use role accountadmin;

create role if not exists ASTRATO_TELEMETRY;
grant role ASTRATO_TELEMETRY to role SYSADMIN;

-- read SNOWFLAKE.ACCOUNT_USAGE, run tasks, use the warehouse
grant imported privileges on database SNOWFLAKE to role ASTRATO_TELEMETRY;
grant execute task on account to role ASTRATO_TELEMETRY;
grant usage on warehouse MY_WH to role ASTRATO_TELEMETRY;

-- the database the telemetry tables live in
create database if not exists ASTRATO_QUERY_LOGS;
grant usage, create schema on database ASTRATO_QUERY_LOGS to role ASTRATO_TELEMETRY;
```

### Step 2: create the schema and tables

```sql
use role ASTRATO_TELEMETRY;
use warehouse MY_WH;
create schema if not exists ASTRATO_QUERY_LOGS.TELEMETRY;
use schema ASTRATO_QUERY_LOGS.TELEMETRY;

create table if not exists TEL_QUERY_EVENT (
  event_id               varchar(32)   not null primary key,
  source_platform        varchar       not null,
  source_connection      varchar,
  source_query_id        varchar       not null,
  event_grain            varchar       not null,
  execution_count        number(38,0)  not null,
  started_at             timestamp_ntz,
  ended_at               timestamp_ntz,
  event_date             date,
  duration_ms            float,
  total_duration_ms      float,
  queue_ms               float,
  status                 varchar,
  error_code             varchar,
  error_message          varchar,
  rows_returned          number(38,0),
  bytes_scanned          number(38,0),
  served_from_cache      boolean,
  warehouse_user         varchar,
  compute_name           varchar,
  database_name          varchar,
  schema_name            varchar,
  cost_metric            varchar,
  cost_quantity          float,
  estimated_cost_usd     float,
  metadata_carrier       varchar,
  metadata_raw           varchar,
  astrato_query_type     varchar,
  astrato_user_id        varchar,
  astrato_role_type      varchar,
  asset_type             varchar,
  asset_id               varchar,
  asset_state            varchar,
  sheet_id               varchar,
  object_id              varchar,
  report_name            varchar,
  report_run_id          varchar,
  report_run_type        varchar,
  report_delivery_method varchar,
  asset_name_hint        varchar,
  sheet_name_hint        varchar,
  object_name_hint       varchar,
  app_id                 varchar,
  app_name               varchar,
  app_url                varchar,
  business_question_name varchar,
  object_type            varchar,
  data_action            varchar,
  action_statement       varchar,
  action_input_index     varchar,
  correlation_id         varchar,
  loaded_at              timestamp_ntz not null
) cluster by (event_date);

create table if not exists TEL_QUERY_FIELD (
  event_id              varchar(32) not null,
  source_platform       varchar     not null,
  field_role            varchar     not null,   -- dimension, measure, field
  position              number      not null,
  field_name            varchar,
  field_name_normalised varchar
);

-- the tables each query read; the load below leaves it empty (see the reference)
create table if not exists TEL_QUERY_TABLE (
  event_id        varchar(32) not null,
  source_platform varchar     not null,
  database_name   varchar,
  schema_name     varchar,
  table_name      varchar
);

create table if not exists EXT_SNOWFLAKE_QUERY (
  event_id                        varchar(32) not null primary key,
  source_platform                 varchar     not null,
  query_id                        varchar,
  query_tag                       varchar,
  role_name                       varchar,
  warehouse_size                  varchar,
  warehouse_type                  varchar,
  compilation_time_ms             number,
  execution_time_ms               number,
  queued_provisioning_ms          number,
  queued_overload_ms              number,
  percentage_scanned_from_cache   float,
  bytes_spilled_to_local_storage  number,
  bytes_spilled_to_remote_storage number,
  bytes_sent_over_the_network     number,
  rows_inserted                   number,
  credits_used_cloud_services     float,
  credits_attributed_compute      float,
  credit_method                   varchar,
  loaded_at                       timestamp_ntz
);

-- your prices; leave empty and estimated_cost_usd stays NULL
create table if not exists DIM_PLATFORM_RATE (
  source_platform varchar, cost_metric varchar, usd_per_unit float, valid_from date, valid_to date
);
-- insert into DIM_PLATFORM_RATE values ('snowflake', 'credits', 3.00, '2024-01-01', null);  -- your price per credit
```

### Step 3: create the load procedure

The procedure reads the last 8 days of Snowflake query history, keeps the queries that carry an
Astrato comment, and adds the ones it hasn't seen yet. It writes in one transaction, so a run that
fails leaves nothing behind: run it again with the same lookback. Steps 2 and 3 also fill in any
query in the window that has no field or extension rows yet. Running it twice is safe.

```sql
create or replace procedure LOAD_TELEMETRY(lookback_days number default 8)
returns varchar
language sql
execute as owner
as
$$
begin
  let run_at timestamp_ntz := current_timestamp()::timestamp_ntz;
  let since timestamp_ltz := dateadd(day, -lookback_days, current_timestamp());
  let added number := 0;
  let credit_note varchar := 'compute credits from QUERY_ATTRIBUTION_HISTORY where Snowflake has them';

  -- every write below commits together, or not at all
  start transaction;

  -- 1. one row per Astrato query
  merge into TEL_QUERY_EVENT t
  using (
    select q.*,
           try_parse_json(regexp_substr(q.query_text, '--\\s*(\\{.*\\})', 1, 1, 'e', 1)) as m
    from snowflake.account_usage.query_history q
    where q.start_time >= :since
      and q.query_tag = 'Astrato'          -- set on every statement from an Astrato connection
  ) s
  on t.event_id = md5('snowflake:' || s.query_id || ':')
  when not matched and s.m is not null then insert (
    event_id, source_platform, source_query_id, event_grain, execution_count,
    started_at, ended_at, event_date, duration_ms, total_duration_ms, queue_ms,
    status, error_code, error_message, rows_returned, bytes_scanned, served_from_cache,
    warehouse_user, compute_name, database_name, schema_name,
    cost_metric, cost_quantity, metadata_carrier, metadata_raw,
    astrato_query_type, astrato_user_id, astrato_role_type, asset_type, asset_id, asset_state,
    sheet_id, object_id, report_name, report_run_id, report_run_type, report_delivery_method,
    asset_name_hint, sheet_name_hint, object_name_hint,
    app_id, app_name, app_url, business_question_name, object_type,
    data_action, action_statement, action_input_index, correlation_id, loaded_at)
  values (
    md5('snowflake:' || s.query_id || ':'), 'snowflake', s.query_id, 'execution', 1,
    convert_timezone('UTC', s.start_time)::timestamp_ntz,
    convert_timezone('UTC', s.end_time)::timestamp_ntz,
    to_date(convert_timezone('UTC', s.start_time)),
    s.total_elapsed_time, s.total_elapsed_time,
    coalesce(s.queued_provisioning_time, 0) + coalesce(s.queued_overload_time, 0) + coalesce(s.queued_repair_time, 0),
    case when s.error_message ilike '%SQL execution canceled%' then 'cancelled'
         else case upper(s.execution_status) when 'SUCCESS' then 'success' when 'FAIL' then 'error'
                            when 'INCIDENT' then 'error' else 'cancelled' end end,
    s.error_code::varchar, s.error_message, s.rows_produced, s.bytes_scanned,
    s.percentage_scanned_from_cache >= 1,
    s.user_name, s.warehouse_name, s.database_name, s.schema_name,
    'credits', s.credits_used_cloud_services, 'sql_comment', s.m::varchar,
    s.m:type::varchar, s.m:userId::varchar, s.m:roleType::varchar,
    case when s.m:reportRunId is not null then 'report'
         when s.m:workbookId is not null then 'workbook'
         when s.m:appId is not null then 'app' else 'other' end,
    coalesce(s.m:workbookId::varchar, s.m:appId::varchar),
    replace(s.m:workbookState::varchar, 'depublished', 'unpublished'),
    s.m:sheetId::varchar, s.m:objectId::varchar,
    s.m:reportName::varchar, s.m:reportRunId::varchar, s.m:reportRunType::varchar,
    s.m:reportDeliveryMethod::varchar,
    coalesce(s.m:workbookName::varchar, s.m:appName::varchar), s.m:sheetName::varchar, s.m:objectName::varchar,
    s.m:appId::varchar, s.m:appName::varchar, s.m:appUrl::varchar, s.m:businessQuestionName::varchar,
    s.m:objectType::varchar, s.m:dataAction::varchar, s.m:actionStatement::varchar,
    s.m:actionInputIndex::varchar, s.m:correlationId::varchar,
    :run_at);
  added := sqlrowcount;

  -- 2. the dimensions, measures and fields of the new queries
  insert into TEL_QUERY_FIELD (event_id, source_platform, field_role, position, field_name, field_name_normalised)
  with e as (
    select event_id, parse_json(metadata_raw) as m
    from TEL_QUERY_EVENT e
    where source_platform = 'snowflake' and event_date >= to_date(convert_timezone('UTC', :since))
      and not exists (select 1 from TEL_QUERY_FIELD f where f.event_id = e.event_id)
  ), r as (
    select event_id, 'dimension' as field_role, m:dimensions as a from e union all
    select event_id, 'measure', m:measures from e union all
    select event_id, 'field', m:fields from e
  )
  select r.event_id, 'snowflake', r.field_role, f.index + 1, f.value::varchar,
         trim(lower(regexp_replace(f.value::varchar, '[^A-Za-z0-9]+', '_')), '_')
  from r, lateral flatten(input => r.a) f;

  -- 3. Snowflake-only detail: spill, warehouse size, queueing, cache
  insert into EXT_SNOWFLAKE_QUERY
  select e.event_id, 'snowflake', q.query_id, q.query_tag, q.role_name, q.warehouse_size, q.warehouse_type,
         q.compilation_time, q.execution_time, q.queued_provisioning_time, q.queued_overload_time,
         q.percentage_scanned_from_cache, q.bytes_spilled_to_local_storage, q.bytes_spilled_to_remote_storage,
         q.bytes_sent_over_the_network, q.rows_inserted, q.credits_used_cloud_services,
         null, 'cloud_services_only', :run_at
  from TEL_QUERY_EVENT e
  join snowflake.account_usage.query_history q
    on q.query_id = e.source_query_id and q.start_time >= :since
  where e.source_platform = 'snowflake' and e.event_date >= to_date(convert_timezone('UTC', :since))
    and not exists (select 1 from EXT_SNOWFLAKE_QUERY x where x.event_id = e.event_id);

  -- 4. compute credits per query (Enterprise edition and above; skipped where the view is missing)
  --    first check the view can be read; errors from the writes below reach the rollback
  let has_attribution boolean := true;
  begin
    let probe resultset := (select 1 from snowflake.account_usage.query_attribution_history limit 1);
  exception
    when other then
      has_attribution := false;
      credit_note := 'cloud services credits only (QUERY_ATTRIBUTION_HISTORY not available)';
  end;

  if (has_attribution) then
    merge into EXT_SNOWFLAKE_QUERY x
    using (
      select query_id, sum(credits_attributed_compute) as credits
      from snowflake.account_usage.query_attribution_history
      where start_time >= :since
      group by query_id
    ) a
    on x.event_id = md5('snowflake:' || a.query_id || ':')
    when matched and x.credits_attributed_compute is null then update
      set credits_attributed_compute = a.credits, credit_method = 'query_attribution_history';

    update TEL_QUERY_EVENT e
      set cost_quantity = x.credits_attributed_compute + coalesce(x.credits_used_cloud_services, 0)
    from EXT_SNOWFLAKE_QUERY x
    where x.event_id = e.event_id and x.credit_method = 'query_attribution_history'
      and e.event_date >= to_date(convert_timezone('UTC', :since));
  end if;

  -- 5. dollars, from your rate table
  update TEL_QUERY_EVENT e
    set estimated_cost_usd = e.cost_quantity * r.usd_per_unit
  from DIM_PLATFORM_RATE r
  where r.source_platform = e.source_platform and r.cost_metric = e.cost_metric
    and e.event_date >= r.valid_from and (r.valid_to is null or e.event_date < r.valid_to)
    and e.event_date >= to_date(convert_timezone('UTC', :since));

  commit;
  return 'Added ' || added || ' queries. Cost: ' || credit_note || '.';
exception
  when other then
    rollback;
    raise;
end;
$$;
```

Run it once now. Snowflake keeps a year of history, so the first run can backfill all of it:

```sql
call LOAD_TELEMETRY(365);
```

### Step 4: schedule it

```sql
create or replace task LOAD_TELEMETRY_HOURLY
  warehouse = MY_WH
  schedule = 'USING CRON 15 * * * * UTC'   -- quarter past every hour
as
  call LOAD_TELEMETRY(8);

alter task LOAD_TELEMETRY_HOURLY resume;   -- tasks are created paused
```

`ACCOUNT_USAGE` runs up to 45 minutes behind, so new queries appear within about two hours. Each run
takes a few seconds on X-Small. For fewer warehouse wake-ups, use `'USING CRON 0 */6 * * * UTC'`.

### Step 5: add names from Astrato

Point Astrato's scheduled metadata export at `ASTRATO_QUERY_LOGS.ASTRATO_METADATA`, or fetch the
same lists as JSON from Astrato's API and load them there: see
[Names from Astrato's metadata export](#names-from-astratos-metadata-export).

### Step 6: check it worked

```sql
use schema ASTRATO_QUERY_LOGS.TELEMETRY;

-- queries loaded, and the date range they cover
select count(*) as queries, min(started_at), max(started_at), count(distinct asset_id) as workbooks
from TEL_QUERY_EVENT;

-- dimensions, measures and fields found in the comments
select field_role, count(*) from TEL_QUERY_FIELD group by 1;

-- the task's last runs and what it returned
select scheduled_time, state, return_value, error_message
from table(information_schema.task_history(task_name => 'LOAD_TELEMETRY_HOURLY'))
order by scheduled_time desc limit 5;
```

**If `queries` is 0:** run a workbook or Data App in Astrato, wait an hour for `ACCOUNT_USAGE` to catch
up, and call the procedure again. Check that Astrato's statements arrive with their tag and comment:
`select query_tag, query_text from snowflake.account_usage.query_history where query_tag = 'Astrato' order by start_time desc limit 5;`

**If the call says `SNOWFLAKE.ACCOUNT_USAGE` "does not exist or not authorized":** the procedure runs
with its owner's role only, not your secondary roles. Run the `grant imported privileges` line from
step 1 for the role that owns the procedure.

**Good to know:** Snowflake attributes compute credits to only some queries (very short ones are
left out), so many rows keep cloud-services credits only. In a test on a live account, about a quarter
of Astrato queries got compute credits.

---

## Set up on Google BigQuery

**You need:** a dataset in the **same location** as the jobs you're reading (for example `EU`).
The account that runs the scheduled query needs:

- `BigQuery Resource Viewer` on the project, to read every user's jobs in `JOBS_BY_PROJECT`;
- `BigQuery Job User` on the project;
- `BigQuery Data Editor` on the `astrato_telemetry` dataset.

Wherever the scripts say `region-eu` and `EU`, use your region.

### Step 1: create the dataset and tables

Run this in the BigQuery console, with the project you want selected.

```sql
create schema if not exists astrato_telemetry options (location = 'EU');

create table if not exists astrato_telemetry.tel_query_event (
  event_id STRING NOT NULL, source_platform STRING NOT NULL, source_connection STRING,
  source_query_id STRING NOT NULL, event_grain STRING NOT NULL, execution_count INT64 NOT NULL,
  started_at TIMESTAMP, ended_at TIMESTAMP, event_date DATE,
  duration_ms FLOAT64, total_duration_ms FLOAT64, queue_ms FLOAT64,
  status STRING, error_code STRING, error_message STRING,
  rows_returned INT64, bytes_scanned INT64, served_from_cache BOOL,
  warehouse_user STRING, compute_name STRING, database_name STRING, schema_name STRING,
  cost_metric STRING, cost_quantity FLOAT64, estimated_cost_usd FLOAT64,
  metadata_carrier STRING, metadata_raw STRING,
  astrato_query_type STRING, astrato_user_id STRING, astrato_role_type STRING,
  asset_type STRING, asset_id STRING, asset_state STRING, sheet_id STRING, object_id STRING,
  report_name STRING, report_run_id STRING, report_run_type STRING, report_delivery_method STRING,
  asset_name_hint STRING, sheet_name_hint STRING, object_name_hint STRING,
  app_id STRING, app_name STRING, app_url STRING, business_question_name STRING, object_type STRING,
  data_action STRING, action_statement STRING, action_input_index STRING, correlation_id STRING,
  loaded_at TIMESTAMP NOT NULL
)
partition by event_date
cluster by asset_id, sheet_id, object_id;

create table if not exists astrato_telemetry.tel_query_field (
  event_id STRING NOT NULL, source_platform STRING NOT NULL, field_role STRING NOT NULL,
  position INT64, field_name STRING, field_name_normalised STRING
)
cluster by event_id;

create table if not exists astrato_telemetry.tel_query_table (
  event_id STRING NOT NULL, source_platform STRING NOT NULL,
  database_name STRING, schema_name STRING, table_name STRING
)
cluster by event_id;

create table if not exists astrato_telemetry.ext_bigquery_job (
  event_id STRING NOT NULL, source_platform STRING NOT NULL,
  project_id STRING, job_id STRING, user_email STRING, creation_time TIMESTAMP,
  statement_type STRING, priority STRING, reservation_id STRING,
  total_bytes_processed INT64, total_bytes_billed INT64, total_slot_ms INT64, cache_hit BOOL,
  error_reason STRING, labels STRING, referenced_tables STRING,
  event_date DATE, loaded_at TIMESTAMP
)
partition by event_date;

-- your prices; leave empty and estimated_cost_usd stays NULL
create table if not exists astrato_telemetry.dim_platform_rate (
  source_platform STRING, cost_metric STRING, usd_per_unit FLOAT64, valid_from DATE, valid_to DATE
);
-- on-demand pricing: your price per TiB, divided down to bytes
-- insert into astrato_telemetry.dim_platform_rate values ('bigquery', 'bytes_billed', 6.25 / pow(2, 40), date '2024-01-01', null);
```

### Step 2: the load script

BigQuery has no comment to parse: Astrato writes **job labels**, one per key. Label keys are the
comment's keys in snake case (`workbook_id`, `user_id`, `app_id`, `business_question_name`,
`report_run_id`…), and because a label holds one value, dimensions, measures and fields arrive as
numbered labels: `d1`, `d2`…, `m1`… and `f1`….

A label value may contain only lower-case letters, digits, `_` and `-`, at most 63 characters, so
Astrato encodes everything else: a capital letter becomes `_u` and the letter (`T` is `_ut`), a space
`_s`, a dot `_d`, a slash `_f`, any other character `_`, and a value cut at 63 characters ends `_etc`.
IDs arrive unchanged. The script decodes names with a small function; a name with other punctuation
or over 63 characters does not decode exactly, so it also keeps a normalised form for joining.

This script reads the last 8 days of jobs, skips those already loaded, and adds the rest. Running it
twice is safe.

```sql
-- Astrato telemetry: BigQuery load. Change `region-eu` to your region.
declare run_at timestamp default current_timestamp();
declare since timestamp default timestamp_sub(run_at, interval 8 day);

-- label values are encoded: _u + letter = capital, _s space, _d dot, _f slash
create temp function label_decode(v string) returns string language js as r"""
  if (v === null) return null;
  return v.replace(/_(u[a-z]|s|d|f|)/g, (m, c) =>
    c === '' ? '_' : c[0] === 'u' ? c[1].toUpperCase() : ({ s: ' ', d: '.', f: '/' })[c]);
""";

create temp table src as
select
  j.*,
  to_hex(md5(concat('bigquery:', j.job_id, ':'))) as event_id,
  (select as struct
     max(if(l.key = 'type', l.value, null))                   as a_type,
     max(if(l.key = 'user_id', l.value, null))                as a_user,
     max(if(l.key = 'role_type', l.value, null))              as a_role,
     max(if(l.key = 'workbook_id', l.value, null))            as a_workbook,
     max(if(l.key = 'workbook_state', l.value, null))         as a_state,
     max(if(l.key = 'sheet_id', l.value, null))               as a_sheet,
     max(if(l.key = 'object_id', l.value, null))              as a_object,
     max(if(l.key = 'report_name', l.value, null))            as a_report,
     max(if(l.key = 'report_run_id', l.value, null))          as a_report_run,
     max(if(l.key = 'report_run_type', l.value, null))        as a_report_type,
     max(if(l.key = 'report_delivery_method', l.value, null)) as a_report_delivery,
     max(if(l.key = 'app_id', l.value, null))                 as a_app,
     max(if(l.key = 'app_name', l.value, null))               as a_app_name,
     max(if(l.key = 'app_url', l.value, null))                as a_app_url,
     max(if(l.key = 'business_question_name', l.value, null)) as a_question,
     max(if(l.key = 'object_type', l.value, null))            as a_object_type,
     max(if(l.key = 'data_action', l.value, null))            as a_action,
     max(if(l.key = 'action_statement', l.value, null))       as a_statement,
     max(if(l.key = 'action_input_index', l.value, null))     as a_input_index,
     max(if(l.key = 'correlation_id', l.value, null))         as a_correlation
   from unnest(j.labels) l) as a
from `region-eu`.INFORMATION_SCHEMA.JOBS_BY_PROJECT j
where j.job_type = 'QUERY' and j.state = 'DONE'
  and coalesce(j.statement_type, '') != 'SCRIPT'
  and j.creation_time >= since
  -- every job with Astrato metadata has `type`; if other tools also label jobs with `type`,
  -- add `and l.key in ('workbook_id', 'app_id', 'user_id')` style checks
  and exists (select 1 from unnest(j.labels) l where l.key = 'type')
  and exists (select 1 from unnest(j.labels) l where l.key in ('user_id', 'workbook_id', 'app_id'));

-- skip jobs already loaded
delete from src
where event_id in (select event_id from astrato_telemetry.tel_query_event
                   where event_date >= date_sub(date(since), interval 1 day));

-- 1. one row per Astrato job
insert into astrato_telemetry.tel_query_event (
  event_id, source_platform, source_query_id, event_grain, execution_count,
  started_at, ended_at, event_date, duration_ms, total_duration_ms, queue_ms,
  status, error_code, error_message, bytes_scanned, served_from_cache,
  warehouse_user, compute_name, cost_metric, cost_quantity, metadata_carrier, metadata_raw,
  astrato_query_type, astrato_user_id, astrato_role_type, asset_type, asset_id, asset_state,
  sheet_id, object_id, report_name, report_run_id, report_run_type, report_delivery_method,
  asset_name_hint, app_id, app_name, app_url, business_question_name, object_type,
  data_action, action_statement, action_input_index, correlation_id, loaded_at)
select
  event_id, 'bigquery', job_id, 'execution', 1,
  start_time, end_time, date(start_time),
  timestamp_diff(end_time, start_time, millisecond),
  timestamp_diff(end_time, start_time, millisecond),
  timestamp_diff(start_time, creation_time, millisecond),
  if(error_result is null, 'success', 'error'), error_result.reason, error_result.message,
  total_bytes_processed, cache_hit,
  user_email, project_id, 'bytes_billed', total_bytes_billed, 'job_labels', to_json_string(labels),
  a.a_type, a.a_user, a.a_role,
  case when a.a_report_run is not null then 'report'
       when a.a_workbook is not null then 'workbook'
       when a.a_app is not null then 'app' else 'other' end,
  coalesce(a.a_workbook, a.a_app),
  replace(a.a_state, 'depublished', 'unpublished'), a.a_sheet, a.a_object,
  label_decode(a.a_report), a.a_report_run, a.a_report_type, a.a_report_delivery,
  label_decode(a.a_app_name), a.a_app, label_decode(a.a_app_name), label_decode(a.a_app_url),
  label_decode(a.a_question), a.a_object_type,
  label_decode(a.a_action), label_decode(a.a_statement), a.a_input_index, a.a_correlation, run_at
from src;

-- 2. dN labels are dimensions, mN measures, fN fields
insert into astrato_telemetry.tel_query_field (event_id, source_platform, field_role, position, field_name, field_name_normalised)
select s.event_id, 'bigquery',
       case substr(l.key, 1, 1) when 'd' then 'dimension' when 'm' then 'measure' else 'field' end,
       cast(substr(l.key, 2) as int64), label_decode(l.value),
       trim(lower(regexp_replace(label_decode(l.value), r'[^A-Za-z0-9]+', '_')), '_')
from src s, unnest(s.labels) l
where regexp_contains(l.key, r'^[dmf][0-9]+$');

-- 3. the tables each job read
insert into astrato_telemetry.tel_query_table (event_id, source_platform, database_name, schema_name, table_name)
select s.event_id, 'bigquery', t.project_id, t.dataset_id, t.table_id
from src s, unnest(s.referenced_tables) t;

-- 4. BigQuery-only detail: slot time, bytes billed, reservation
insert into astrato_telemetry.ext_bigquery_job
select event_id, 'bigquery', project_id, job_id, user_email, creation_time,
       statement_type, priority, reservation_id,
       total_bytes_processed, total_bytes_billed, total_slot_ms, cache_hit,
       error_result.reason, to_json_string(labels), to_json_string(referenced_tables),
       date(start_time), run_at
from src;

-- 5. dollars, from your rate table
update astrato_telemetry.tel_query_event e
set estimated_cost_usd = e.cost_quantity * r.usd_per_unit
from astrato_telemetry.dim_platform_rate r
where e.loaded_at = run_at
  and r.source_platform = e.source_platform and r.cost_metric = e.cost_metric
  and e.event_date >= r.valid_from and (r.valid_to is null or e.event_date < r.valid_to);
```

To backfill on the first run, change `interval 8 day` to `interval 180 day` (BigQuery keeps
180 days of jobs), run it once, then change it back.

### Step 3: schedule it

1. Paste the load script into a new BigQuery query tab.
2. Select **Schedule > Create new scheduled query**.
3. Name it `Astrato telemetry load`, set **Repeats** to **Hours**, every **1** hour.
4. Leave **Destination** empty: the script writes its own tables.
5. Set **Location** to your dataset's region, choose the service account from "You need", and **Save**.

### Step 4: add names from Astrato

Point Astrato's scheduled metadata export at a dataset such as `astrato_metadata` (BigQuery writes
`STRING` for `VARCHAR`): see [Names from Astrato's metadata export](#names-from-astratos-metadata-export).

### Step 5: check it worked

```sql
select count(*) as queries, min(started_at), max(started_at), count(distinct asset_id) as workbooks
from astrato_telemetry.tel_query_event;

select field_role, count(*) from astrato_telemetry.tel_query_field group by 1;
```

Scheduled runs and their errors are listed under **Scheduled queries > Astrato telemetry load > Run history**.

**Good to know:** names decoded from labels can differ from the layer's display names where they
held punctuation or ran past 63 characters, so join fields on `field_name_normalised`, and workbooks,
users and Data Apps on their IDs. `app_url` is usually cut short by the 63-character limit.

---

## Set up on ClickHouse

**You need:** ClickHouse 24.10 or later (for refreshable materialized views), and a user that can
read `system.query_log` and create a database. Query logging is on by default (`log_queries = 1`).
The user Astrato connects as must **not** be read-only: Astrato sets `log_comment` only when that
user's `readonly` setting is `0`, so queries from a read-only user arrive with no metadata.

Nothing to schedule: **refreshable materialized views** run inside ClickHouse every 15 minutes and
append new Astrato queries to the core tables. The tables use `ReplacingMergeTree`, so an overlap
between runs is merged away.

On **ClickHouse Cloud**, each replica keeps its own query log. Replace `system.query_log` with
`clusterAllReplicas(default, system.query_log)` in the four views below.

### Step 1: create the database, tables and refresh views

```sql
system flush logs;   -- makes sure system.query_log exists before the views refer to it
create database if not exists telemetry;

create table if not exists telemetry.dim_platform_rate (
  source_platform String, cost_metric String, usd_per_unit Float64,
  valid_from Date, valid_to Nullable(Date)
) engine = MergeTree order by (source_platform, cost_metric, valid_from);
-- insert into telemetry.dim_platform_rate values ('clickhouse', 'cpu_ms', 0.0000001, '2024-01-01', null);  -- your price per CPU-ms

create table if not exists telemetry.tel_query_event (
  event_id String, source_platform LowCardinality(String), source_connection String,
  source_query_id String, event_grain LowCardinality(String), execution_count UInt32,
  started_at DateTime64(6, 'UTC'), ended_at DateTime64(6, 'UTC'), event_date Date,
  duration_ms Float64, total_duration_ms Float64, queue_ms Float64,
  status LowCardinality(String), error_code String, error_message String,
  rows_returned UInt64, bytes_scanned UInt64, served_from_cache Bool,
  warehouse_user String, compute_name String, database_name String, schema_name String,
  cost_metric LowCardinality(String), cost_quantity Float64, estimated_cost_usd Nullable(Float64),
  metadata_carrier LowCardinality(String), metadata_raw String,
  astrato_query_type LowCardinality(String), astrato_user_id String, astrato_role_type LowCardinality(String),
  asset_type LowCardinality(String), asset_id String, asset_state LowCardinality(String),
  sheet_id String, object_id String,
  report_name String, report_run_id String, report_run_type String, report_delivery_method String,
  asset_name_hint String, sheet_name_hint String, object_name_hint String,
  app_id String, app_name String, app_url String, business_question_name String,
  object_type LowCardinality(String), data_action String, action_statement String,
  action_input_index String, correlation_id String,
  loaded_at DateTime64(3, 'UTC')
)
engine = ReplacingMergeTree(loaded_at)
partition by toYYYYMM(event_date)
order by (event_date, event_id);

create table if not exists telemetry.tel_query_field (
  event_id String, source_platform LowCardinality(String), field_role LowCardinality(String),
  position UInt32, field_name String, field_name_normalised String, loaded_at DateTime64(3, 'UTC')
)
engine = ReplacingMergeTree(loaded_at)
order by (event_id, field_role, position);

create table if not exists telemetry.tel_query_table (
  event_id String, source_platform LowCardinality(String),
  database_name String, schema_name String, table_name String, loaded_at DateTime64(3, 'UTC')
)
engine = ReplacingMergeTree(loaded_at)
order by (event_id, database_name, table_name);

create table if not exists telemetry.ext_clickhouse_query (
  event_id String, source_platform LowCardinality(String),
  query_id String, initial_query_id String, query_kind LowCardinality(String), log_type LowCardinality(String),
  read_rows UInt64, read_bytes UInt64, written_rows UInt64, written_bytes UInt64,
  result_rows UInt64, result_bytes UInt64, memory_usage UInt64, peak_threads_usage UInt64,
  cpu_time_ms Float64, selected_parts UInt64, selected_marks UInt64,
  query_cache_usage LowCardinality(String), normalized_query_hash UInt64,
  databases Array(LowCardinality(String)), tables Array(LowCardinality(String)), client_name String,
  event_date Date, loaded_at DateTime64(3, 'UTC')
)
engine = ReplacingMergeTree(loaded_at)
partition by toYYYYMM(event_date)
order by (event_date, event_id);

-- 1. one row per Astrato query, every 15 minutes
create materialized view if not exists telemetry.rmv_query_event
refresh every 15 minute append to telemetry.tel_query_event
as
select
  lower(hex(MD5(concat('clickhouse:', query_id, ':'))))     as event_id,
  'clickhouse'                                               as source_platform,
  ''                                                         as source_connection,
  query_id                                                   as source_query_id,
  'execution'                                                as event_grain,
  1                                                          as execution_count,
  query_start_time_microseconds                              as started_at,
  event_time_microseconds                                    as ended_at,
  toDate(query_start_time, 'UTC')                            as event_date,
  query_duration_ms                                          as duration_ms,
  query_duration_ms                                          as total_duration_ms,
  0                                                          as queue_ms,
  if(type = 'QueryFinish', 'success', 'error')               as status,
  if(exception_code = 0, '', toString(exception_code))       as error_code,
  exception                                                  as error_message,
  result_rows                                                as rows_returned,
  read_bytes                                                 as bytes_scanned,
  ProfileEvents['QueryCacheHits'] > 0                        as served_from_cache,
  user                                                       as warehouse_user,
  hostname                                                   as compute_name,
  current_database                                           as database_name,
  ''                                                         as schema_name,
  'cpu_ms'                                                   as cost_metric,
  ProfileEvents['OSCPUVirtualTimeMicroseconds'] / 1000       as cost_quantity,
  -- the rate in force on the query's date; NULL when no rate covers it
  if(empty(arrayFilter(r -> r.1 <= toDate(query_start_time, 'UTC') and (isNull(r.2) or toDate(query_start_time, 'UTC') < assumeNotNull(r.2)),
             (select groupArray((valid_from, valid_to, usd_per_unit)) from telemetry.dim_platform_rate where source_platform = 'clickhouse' and cost_metric = 'cpu_ms'))),
     NULL,
     cost_quantity * arrayElement(arrayFilter(r -> r.1 <= toDate(query_start_time, 'UTC') and (isNull(r.2) or toDate(query_start_time, 'UTC') < assumeNotNull(r.2)),
             (select groupArray((valid_from, valid_to, usd_per_unit)) from telemetry.dim_platform_rate where source_platform = 'clickhouse' and cost_metric = 'cpu_ms')), 1).3)
                                                             as estimated_cost_usd,
  'log_comment'                                              as metadata_carrier,
  log_comment                                                as metadata_raw,
  JSONExtractString(log_comment, 'type')                     as astrato_query_type,
  JSONExtractString(log_comment, 'userId')                   as astrato_user_id,
  JSONExtractString(log_comment, 'roleType')                 as astrato_role_type,
  multiIf(JSONHas(log_comment, 'reportRunId'), 'report',
          JSONHas(log_comment, 'workbookId'), 'workbook',
          JSONHas(log_comment, 'appId'), 'app',
          'other')                                           as asset_type,
  if(JSONHas(log_comment, 'workbookId'), JSONExtractString(log_comment, 'workbookId'),
     JSONExtractString(log_comment, 'appId'))                as asset_id,
  replaceAll(JSONExtractString(log_comment, 'workbookState'), 'depublished', 'unpublished') as asset_state,
  JSONExtractString(log_comment, 'sheetId')                  as sheet_id,
  JSONExtractString(log_comment, 'objectId')                 as object_id,
  JSONExtractString(log_comment, 'reportName')               as report_name,
  JSONExtractString(log_comment, 'reportRunId')              as report_run_id,
  JSONExtractString(log_comment, 'reportRunType')            as report_run_type,
  JSONExtractString(log_comment, 'reportDeliveryMethod')     as report_delivery_method,
  if(JSONHas(log_comment, 'workbookName'), JSONExtractString(log_comment, 'workbookName'),
     JSONExtractString(log_comment, 'appName'))              as asset_name_hint,
  JSONExtractString(log_comment, 'sheetName')                as sheet_name_hint,
  JSONExtractString(log_comment, 'objectName')               as object_name_hint,
  JSONExtractString(log_comment, 'appId')                    as app_id,
  JSONExtractString(log_comment, 'appName')                  as app_name,
  JSONExtractString(log_comment, 'appUrl')                   as app_url,
  JSONExtractString(log_comment, 'businessQuestionName')     as business_question_name,
  JSONExtractString(log_comment, 'objectType')               as object_type,
  JSONExtractString(log_comment, 'dataAction')               as data_action,
  JSONExtractString(log_comment, 'actionStatement')          as action_statement,
  JSONExtractString(log_comment, 'actionInputIndex')         as action_input_index,
  JSONExtractString(log_comment, 'correlationId')            as correlation_id,
  now64(3)                                                   as loaded_at
from system.query_log
where event_time >= now() - interval 2 hour
  and type in ('QueryFinish', 'ExceptionWhileProcessing', 'ExceptionBeforeStart')
  and is_initial_query
  and length(log_comment) > 20 and isValidJSON(log_comment) and JSONHas(log_comment, 'type')
  and user != 'monitoring-internal' and initial_user not like 'sql-console:%'
  and query_id not in (select source_query_id from telemetry.tel_query_event where event_date >= today() - 1);

-- 2. dimensions, measures and fields
create materialized view if not exists telemetry.rmv_query_field
refresh every 15 minute append to telemetry.tel_query_field
as
select
  event_id,
  'clickhouse'                                                        as source_platform,
  f.1                                                                 as field_role,
  toUInt32(f.2)                                                       as position,
  f.3                                                                 as field_name,
  trim(BOTH '_' FROM lower(replaceRegexpAll(f.3, '[^A-Za-z0-9]+', '_'))) as field_name_normalised,
  now64(3)                                                            as loaded_at
from (
  select lower(hex(MD5(concat('clickhouse:', query_id, ':')))) as event_id,
         JSONExtract(log_comment, 'dimensions', 'Array(String)')  as dims,
         JSONExtract(log_comment, 'measures', 'Array(String)')    as meas,
         JSONExtract(log_comment, 'fields', 'Array(String)')      as flds
  from system.query_log
  where event_time >= now() - interval 2 hour
    and type in ('QueryFinish', 'ExceptionWhileProcessing', 'ExceptionBeforeStart')
    and is_initial_query
    and length(log_comment) > 20 and isValidJSON(log_comment) and JSONHas(log_comment, 'type')
)
array join arrayConcat(
  arrayMap((v, i) -> ('dimension', i, v), dims, arrayEnumerate(dims)),
  arrayMap((v, i) -> ('measure', i, v), meas, arrayEnumerate(meas)),
  arrayMap((v, i) -> ('field', i, v), flds, arrayEnumerate(flds))) as f
where event_id not in (select event_id from telemetry.tel_query_field where loaded_at >= now() - interval 1 day);

-- 3. the tables each query read
create materialized view if not exists telemetry.rmv_query_table
refresh every 15 minute append to telemetry.tel_query_table
as
select
  lower(hex(MD5(concat('clickhouse:', query_id, ':')))) as event_id,
  'clickhouse'                                           as source_platform,
  splitByChar('.', t)[1]                                 as database_name,
  ''                                                     as schema_name,
  splitByChar('.', t)[2]                                 as table_name,
  now64(3)                                               as loaded_at
from system.query_log
array join tables as t
where event_time >= now() - interval 2 hour
  and type = 'QueryFinish' and is_initial_query
  and length(log_comment) > 20 and isValidJSON(log_comment) and JSONHas(log_comment, 'type');

-- 4. ClickHouse-only detail: memory, threads, parts and marks
create materialized view if not exists telemetry.rmv_clickhouse_query
refresh every 15 minute append to telemetry.ext_clickhouse_query
as
select
  lower(hex(MD5(concat('clickhouse:', query_id, ':')))) as event_id,
  'clickhouse'                                           as source_platform,
  query_id, initial_query_id, query_kind,
  toString(type)                                         as log_type,
  read_rows, read_bytes, written_rows, written_bytes, result_rows, result_bytes,
  memory_usage, peak_threads_usage,
  ProfileEvents['OSCPUVirtualTimeMicroseconds'] / 1000   as cpu_time_ms,
  ProfileEvents['SelectedParts']                         as selected_parts,
  ProfileEvents['SelectedMarks']                         as selected_marks,
  toString(query_cache_usage)                            as query_cache_usage,
  normalized_query_hash, databases, tables, client_name,
  toDate(query_start_time, 'UTC')                        as event_date,
  now64(3)                                               as loaded_at
from system.query_log
where event_time >= now() - interval 2 hour
  and type in ('QueryFinish', 'ExceptionWhileProcessing', 'ExceptionBeforeStart')
  and is_initial_query
  and length(log_comment) > 20 and isValidJSON(log_comment) and JSONHas(log_comment, 'type');
```

The views only look back 2 hours. To backfill, run each view's `select` once as an
`insert into telemetry.<table> select …` with a wider window, up to what your `system.query_log`
retention keeps.

### Step 2: add names from Astrato

Point Astrato's scheduled metadata export at a database such as `astrato_metadata` (ClickHouse
writes `String`, `DateTime64(3)` and `ENGINE = MergeTree ORDER BY tuple()`): see
[Names from Astrato's metadata export](#names-from-astratos-metadata-export).

### Step 3: check it worked

```sql
system flush logs;                               -- write recent queries to system.query_log
system refresh view telemetry.rmv_query_event;   -- run now instead of waiting 15 minutes

select * from system.view_refreshes where database = 'telemetry';

select count() as queries, min(started_at), max(started_at), uniq(asset_id) as workbooks
from telemetry.tel_query_event final;
```

Read with `final` (or `argMax` by `loaded_at`) to see each query once, even before ClickHouse has
merged an overlap.

**Older ClickHouse without refreshable views:** create the tables the same way, and run the four
`select`s as `insert into … select …` statements from cron on any machine with `clickhouse-client`.
The `not in` filters keep reruns of the event and field queries from adding duplicates. The table
and extension queries re-read their whole window each time, so keep `ReplacingMergeTree` and read
them with `final`, as shown above.

---

## Set up on PostgreSQL or Supabase

**You need:** PostgreSQL 14 or later (Supabase is 15+) and two extensions:

- `pg_stat_statements`, which collects query statistics. It's on by default in Supabase. Elsewhere it
  must be in `shared_preload_libraries`, which needs a restart.
- `pg_cron`, which runs the load on a schedule. In Supabase, open **Database > Extensions** and switch
  on `pg_cron`. Elsewhere, add it to `shared_preload_libraries` too, set `cron.database_name` to the
  database that holds the `telemetry` schema, and restart. Step 2 then creates the extension in that
  database.

**How Postgres differs:** Postgres doesn't log each query. `pg_stat_statements` keeps a **running
total per distinct statement** (calls, total time, rows). So the load takes a snapshot every 15
minutes and stores the **difference** since the last one. Each row in `tel_query_event` is then "this
statement ran N times in these 15 minutes" (`event_grain = 'statement_snapshot'`,
`execution_count = N`). Totals and averages still add up, because the core always sums
`total_duration_ms` and `execution_count`. The first snapshot, and the first after a statistics reset,
covers everything since the reset: its `started_at` is the reset time (or the previous snapshot,
for a statement whose entry was evicted, when the exact restart is unknown), but its `event_date` is the day
it was taken, so a daily chart shows that history as a spike on that day.

### Step 1: create the schema, tables and load function

Run this in the Supabase **SQL editor** (as `postgres`) or with `psql`.

```sql
create extension if not exists pg_stat_statements;
create schema if not exists telemetry;

create table if not exists telemetry.tel_query_event (
  event_id char(32) primary key,
  source_platform text not null, source_connection text,
  source_query_id text not null, event_grain text not null, execution_count integer not null,
  started_at timestamptz, ended_at timestamptz, event_date date,
  duration_ms double precision, total_duration_ms double precision, queue_ms double precision,
  status text, error_code text, error_message text,
  rows_returned bigint, bytes_scanned bigint, served_from_cache boolean,
  warehouse_user text, compute_name text, database_name text, schema_name text,
  cost_metric text, cost_quantity double precision, estimated_cost_usd double precision,
  metadata_carrier text, metadata_raw jsonb,
  astrato_query_type text, astrato_user_id text, astrato_role_type text,
  asset_type text, asset_id text, asset_state text, sheet_id text, object_id text,
  report_name text, report_run_id text, report_run_type text, report_delivery_method text,
  asset_name_hint text, sheet_name_hint text, object_name_hint text,
  app_id text, app_name text, app_url text, business_question_name text, object_type text,
  data_action text, action_statement text, action_input_index text, correlation_id text,
  loaded_at timestamptz not null default now()
);
create index if not exists tel_query_event_date on telemetry.tel_query_event (event_date);

create table if not exists telemetry.tel_query_field (
  event_id char(32) not null references telemetry.tel_query_event on delete cascade,
  source_platform text not null, field_role text not null, position integer not null,
  field_name text, field_name_normalised text,
  primary key (event_id, field_role, position)
);

-- the tables each query read; pg_stat_statements does not report them, so this stays empty
create table if not exists telemetry.tel_query_table (
  event_id char(32) not null references telemetry.tel_query_event on delete cascade,
  source_platform text not null, database_name text, schema_name text, table_name text
);

create table if not exists telemetry.ext_postgres_statement (
  event_id char(32) primary key references telemetry.tel_query_event on delete cascade,
  source_platform text not null,
  queryid bigint, dbid oid, userid oid,
  calls bigint, total_exec_time double precision, mean_exec_time double precision,
  min_exec_time double precision, max_exec_time double precision, stddev_exec_time double precision,
  rows bigint, shared_blks_hit bigint, shared_blks_read bigint, temp_blks_written bigint,
  snapshot_taken_at timestamptz, capture_method text
);

-- the last counters seen per statement, so each run stores only what changed
create table if not exists telemetry.pg_statement_watermark (
  queryid bigint, dbid oid, userid oid,
  calls bigint, total_exec_time double precision, rows bigint, taken_at timestamptz not null,
  primary key (queryid, dbid, userid)
);

-- your prices; leave empty and estimated_cost_usd stays NULL
create table if not exists telemetry.dim_platform_rate (
  source_platform text, cost_metric text, usd_per_unit double precision, valid_from date, valid_to date,
  primary key (source_platform, cost_metric, valid_from)
);

-- parse JSON without failing the whole run on one bad comment
create or replace function telemetry.try_jsonb(t text) returns jsonb
language plpgsql immutable as $$
begin
  return t::jsonb;
exception when others then
  return null;
end $$;

create or replace function telemetry.capture() returns integer
language plpgsql
set search_path = telemetry, public, extensions
as $fn$
declare
  run_at   timestamptz;
  reset_at timestamptz;
  added    integer;
begin
  -- one capture at a time, so two overlapping runs can't both count the same calls
  perform pg_advisory_xact_lock(hashtext('telemetry.capture'));
  run_at := clock_timestamp();   -- after the lock, so a reset while waiting is seen below
  select stats_reset into reset_at from pg_stat_statements_info;

  -- the current counters for statements that carry an Astrato comment
  drop table if exists pg_temp.cur;
  create temp table cur as
  select s.*, telemetry.try_jsonb(substring(s.query from '--\s*(\{[^\n]*\})')) as m
  from pg_stat_statements s
  where s.toplevel and s.query like '%-- {%'
    and s.dbid = (select oid from pg_database where datname = current_database());  -- this database only

  -- a reset while the counters were being read: skip this run; the next one counts from the reset
  if (select stats_reset from pg_stat_statements_info) is distinct from reset_at then
    return 0;
  end if;

  -- what changed since the last run; a drop in calls, or a reset after the last run, starts a new baseline
  drop table if exists pg_temp.delta;
  create temp table delta as
  select c.*,
         md5('postgres:' || c.queryid || ':' || c.dbid || '/' || c.userid || '/' || extract(epoch from run_at)::bigint) as event_id,
         case when w.calls is null or c.calls < w.calls or reset_at > w.taken_at then c.calls else c.calls - w.calls end as d_calls,
         case when w.calls is null or c.calls < w.calls or reset_at > w.taken_at then c.total_exec_time
              else c.total_exec_time - w.total_exec_time end as d_exec_ms,
         case when w.calls is null or c.calls < w.calls or reset_at > w.taken_at then c.rows else c.rows - w.rows end as d_rows,
         -- an entry evicted or reset on its own has no known restart time: start from the last run
         case when w.calls is null then coalesce(reset_at, run_at - interval '15 minutes')
              when reset_at > w.taken_at then reset_at
              else w.taken_at end as window_start
  from cur c
  left join telemetry.pg_statement_watermark w using (queryid, dbid, userid)
  where c.m is not null;
  delete from delta where d_calls <= 0;

  -- 1. one row per statement per snapshot
  insert into telemetry.tel_query_event (
    event_id, source_platform, source_query_id, event_grain, execution_count,
    started_at, ended_at, event_date, duration_ms, total_duration_ms, queue_ms, status, rows_returned,
    warehouse_user, compute_name, database_name, cost_metric, cost_quantity, metadata_carrier, metadata_raw,
    astrato_query_type, astrato_user_id, astrato_role_type, asset_type, asset_id, asset_state,
    sheet_id, object_id, report_name, report_run_id, report_run_type, report_delivery_method,
    asset_name_hint, sheet_name_hint, object_name_hint,
    app_id, app_name, app_url, business_question_name, object_type,
    data_action, action_statement, action_input_index, correlation_id, loaded_at)
  select d.event_id, 'postgres', d.queryid::text, 'statement_snapshot', d.d_calls,
         d.window_start, run_at, (run_at at time zone 'UTC')::date,
         d.d_exec_ms / d.d_calls, d.d_exec_ms, 0, 'success', d.d_rows,
         pg_get_userbyid(d.userid), db.datname, db.datname, 'exec_ms', d.d_exec_ms, 'sql_comment', d.m,
         d.m->>'type', d.m->>'userId', d.m->>'roleType',
         case when d.m ? 'reportRunId' then 'report'
              when d.m ? 'workbookId' then 'workbook'
              when d.m ? 'appId' then 'app' else 'other' end,
         coalesce(d.m->>'workbookId', d.m->>'appId'),
         replace(d.m->>'workbookState', 'depublished', 'unpublished'),
         d.m->>'sheetId', d.m->>'objectId',
         d.m->>'reportName', d.m->>'reportRunId', d.m->>'reportRunType', d.m->>'reportDeliveryMethod',
         coalesce(d.m->>'workbookName', d.m->>'appName'), d.m->>'sheetName', d.m->>'objectName',
         d.m->>'appId', d.m->>'appName', d.m->>'appUrl', d.m->>'businessQuestionName', d.m->>'objectType',
         d.m->>'dataAction', d.m->>'actionStatement', d.m->>'actionInputIndex', d.m->>'correlationId', run_at
  from delta d
  left join pg_database db on db.oid = d.dbid
  on conflict (event_id) do nothing;
  get diagnostics added = row_count;

  -- 2. dimensions, measures and fields
  insert into telemetry.tel_query_field (event_id, source_platform, field_role, position, field_name, field_name_normalised)
  select d.event_id, 'postgres', a.field_role, f.ord, f.v,
         trim(both '_' from lower(regexp_replace(f.v, '[^A-Za-z0-9]+', '_', 'g')))
  from delta d
  cross join (values ('dimension', 'dimensions'), ('measure', 'measures'), ('field', 'fields')) a(field_role, json_key)
  cross join lateral jsonb_array_elements_text(
    case when jsonb_typeof(d.m -> a.json_key) = 'array' then d.m -> a.json_key else '[]'::jsonb end
  ) with ordinality f(v, ord)
  on conflict do nothing;

  -- 3. Postgres-only detail: cache hits, temp blocks, min / max / stddev (cumulative since the last reset)
  insert into telemetry.ext_postgres_statement
  select d.event_id, 'postgres', d.queryid, d.dbid, d.userid,
         d.calls, d.total_exec_time, d.mean_exec_time, d.min_exec_time, d.max_exec_time, d.stddev_exec_time,
         d.rows, d.shared_blks_hit, d.shared_blks_read, d.temp_blks_written, run_at, 'pg_stat_statements'
  from delta d
  on conflict do nothing;

  -- 4. remember where this run got to
  insert into telemetry.pg_statement_watermark (queryid, dbid, userid, calls, total_exec_time, rows, taken_at)
  select queryid, dbid, userid, calls, total_exec_time, rows, run_at from cur where m is not null
  on conflict (queryid, dbid, userid) do update
    set calls = excluded.calls, total_exec_time = excluded.total_exec_time,
        rows = excluded.rows, taken_at = excluded.taken_at;

  -- 5. dollars, from your rate table
  update telemetry.tel_query_event e
  set estimated_cost_usd = e.cost_quantity * r.usd_per_unit
  from telemetry.dim_platform_rate r
  where e.loaded_at = run_at
    and r.source_platform = e.source_platform and r.cost_metric = e.cost_metric
    and e.event_date >= r.valid_from and (r.valid_to is null or e.event_date < r.valid_to);

  return added;
end $fn$;

select telemetry.capture();   -- first run: everything since the statistics were last reset
```

In Supabase, `telemetry` is not exposed through the Data API unless you add it under **Settings >
API**. Leave it out.

### Step 2: schedule it

Run this in the database that holds the `telemetry` schema:

```sql
create extension if not exists pg_cron;
select cron.schedule('astrato-telemetry', '*/15 * * * *', 'select telemetry.capture()');
```

### Step 3: add names from Astrato

Point Astrato's scheduled metadata export at a schema such as `astrato_metadata`: see
[Names from Astrato's metadata export](#names-from-astratos-metadata-export).

### Step 4: check it worked

```sql
select count(*) as snapshots, sum(execution_count) as queries,
       min(started_at), max(ended_at), count(distinct asset_id) as workbooks
from telemetry.tel_query_event;

select jobname, schedule, active from cron.job;

select status, return_message, start_time
from cron.job_run_details order by start_time desc limit 5;
```

**Good to know:**

- **One user per statement.** `pg_stat_statements` groups queries by their SQL with comments ignored,
  so every Astrato query with the same SQL shares one entry. That entry keeps the **first** comment it
  saw. So a snapshot row's user, role, workbook state, App URL and correlation ID belong to whoever ran
  that SQL first, not to every caller. The workbook, sheet, chart or Data App on the row is an example
  too: two of them that send the same SQL share one row. Data action runs can't be counted here: use
  per-query logs for that.
- **Counts can be off either way.** Calls with the same SQL from the same database and role share
  one entry, whether or not they carry an Astrato comment. If an untagged call created the entry, the
  load does not recognise it and later Astrato calls are not counted. If an Astrato call created it,
  later untagged calls are counted as Astrato calls. Treat snapshot totals as approximate.
- **No errors or bytes.** `pg_stat_statements` doesn't record failed queries or bytes read, so `status`
  is always `success` and `bytes_scanned` is NULL.
- **A restart resets the counters.** The function sees the drop and starts a new baseline; nothing
  is lost from earlier snapshots.
- **Per-query logs instead:** for one row per query with the right user on each, turn on statement
  logging. The log then holds the full text of every statement that role runs, including literal
  values and bind parameter values from your data, so limit who can read the logs and how long you keep them. Turn it on for the
  role your Astrato data connection uses
  (`alter role astrato_user set log_min_duration_statement = 0;`, with `astrato_user` replaced by that
  user), export the Postgres logs, and load each logged statement as `event_grain = 'execution'`,
  `execution_count = 1`. Nothing downstream changes.

---

## Databricks (not covered by Astrato's guides)

Databricks takes the same JSON comment as Snowflake, and records it in `system.query.history.statement_text`.
To set it up, copy the Snowflake section with these changes:

- Parse the comment with `get_json_object(regexp_extract(statement_text, '--\\s*(\\{.*\\})', 1), '$.workbookId')`.
- Map `statement_id`, `start_time`, `end_time`, `total_duration_ms`, `waiting_at_capacity_duration_ms`
  (queue), `execution_status`, `produced_rows`, `read_bytes`, `from_result_cache`, `executed_by` and
  `compute.warehouse_id` to the core.
- Load with `MERGE`, and schedule it as a Databricks SQL scheduled query or a Job.

`ext_databricks_query` holds `statement_id`, `warehouse_id`, `compilation_duration_ms`,
`execution_duration_ms`, `waiting_for_compute_duration_ms`, `waiting_at_capacity_duration_ms`,
`read_files`, `read_partitions`, `pruned_files`, `spilled_local_bytes`, `total_task_duration_ms` and
`from_result_cache`.

---

## Names from Astrato's metadata export

The queries carry IDs. Astrato's scheduled metadata export writes the names, as nine
`ASTRATO_METADATA_*` tables, into a schema on any of your data connections except Google Sheets. It
writes through a semantic layer, so:

1. **Create the tables** in that schema with the script on Astrato's *Query telemetry* page
   (docs.astrato.io/query-telemetry). The export writes only into tables that exist.
2. **Add them to a semantic layer** on the same data connection. In the two access tables, rename the
   `NAME_OR_EMAIL` field to exactly `Name or email`.
3. **Schedule it** under **Administration > Export > Scheduled exports**: that data connection, that
   schema, Daily, then **Save schedule**.
4. **Run it once** with **Run now**, and open **View details** on the run to check each table.

Each run **appends** rows with `EXPORTED_AT`, so read the latest export of each table:
`where EXPORTED_AT = (select max(EXPORTED_AT) from …)`.

| Export table | Join it to | On |
| --- | --- | --- |
| `ASTRATO_METADATA_USERS` | `tel_query_event` | `ID` = `astrato_user_id` |
| `ASTRATO_METADATA_WORKBOOKS` | `tel_query_event` | `ID` = `asset_id` where `asset_type` is `workbook` or `report` |
| `ASTRATO_METADATA_WORKBOOK_SHEETS` | `tel_query_event` | `ID` = `sheet_id` |
| `ASTRATO_METADATA_WORKBOOK_OBJECTS` | `tel_query_event` | `OBJECTID` = `object_id` |
| `ASTRATO_METADATA_GROUPS` | users | `USERID` = user `ID` |
| `ASTRATO_METADATA_COLLECTIONS` | workbooks | `WORKBOOKNAME` = workbook `NAME` |

Workbooks, sheets and objects come from published versions only, so a query from a draft can carry
an ID with no row. There is **no export table for Data Apps**: use `app_name` from the query. If you
would rather not schedule an export, the same lists download as CSV from **Administration > Exports**;
load each as a table named after its export.

### Or fetch the names as JSON

The same exports come back as JSON from Astrato's API, so a script can load names into the telemetry
schema with no export schedule and no semantic layer. Call it with a
[personal access token](https://docs.astrato.io/auth/#personal-access-tokens) created by an owner or
administrator (see *Fetch exports over the API* on docs.astrato.io/administration-exports):

```bash
curl --silent --show-error --fail --output workbooks.json --config - <<CONFIG
url = "https://app.astrato.io/api/sle/tenant-admin/exports/workbooks?format=json"
header = "Authorization: Bearer ${ASTRATO_TOKEN}"
CONFIG
```

The response is `{"items": [ … ]}`, one item per CSV row keyed by the CSV column names, with every
value a string and an empty cell `""`. The export IDs are `users`, `group-members`, `workbooks`,
`workbook-sheets`, `workbook-objects`, `collections`, `collection-access`, `data-views` and
`data-view-access`. The keys are the export's column names (`id`, `name`, `objectId`, `sheetId`,
`GroupId`…), so load each into a table named after its export (`users.json` into
`ASTRATO_METADATA_USERS`, and so on) and the joins below work unchanged on a warehouse that ignores
the case of unquoted names, such as Snowflake; on Postgres or ClickHouse, keep the keys' case.
`data-views` is the list of semantic layers: join `workbooks.semanticLayerId` to its `id` for each
workbook's layer name. Unlike the scheduled export,
a fetch returns the current list rather than appending, so replace the table on each load. Run it
on the same schedule as the telemetry load, from anywhere that can keep the token secret.

---

## Connect Astrato to the tables

1. **Give Astrato read access.** Grant the user your Astrato data connection signs in as `SELECT` on
   the telemetry schema, and on future tables in it. The schemas are `ASTRATO_QUERY_LOGS.TELEMETRY`
   and `ASTRATO_METADATA` on Snowflake, `astrato_telemetry` on BigQuery, and `telemetry` on ClickHouse
   and Postgres.
2. **Build a semantic layer** on `tel_query_event`, joined on the keys in the table below.
3. **Count with sums.** Make `Queries = SUM(execution_count)` and
   `Avg duration = SUM(total_duration_ms) / SUM(execution_count)`, never `COUNT(*)` or `AVG(duration_ms)`.
   Then the same measures are right on Postgres snapshots too. Sum them at the `tel_query_event`
   grain: `tel_query_field` and `tel_query_table` have several rows per query, so joining them
   repeats each query. Count those in their own measures, or reduce them to one row per `event_id`
   first, and use left joins so queries without them still count.
4. **Name every asset the same way.** Make one `Asset` dimension:
   `COALESCE(NULLIF(workbook NAME, ''), NULLIF(app_name, ''), NULLIF(asset_name_hint, ''), asset_id)`
   (ClickHouse stores a missing name as an empty string), and an `Asset type` dimension from
   `asset_type` (Workbook, Report, Data App). For Data Apps, add `Visualization` (`object_type`),
   `Business question` (`business_question_name`) and `Data action` (`data_action`) as dimensions, and
   `Data action runs = COUNT(DISTINCT correlation_id)` as a measure.

| From | To | Join on |
| --- | --- | --- |
| `tel_query_event` | `tel_query_field`, `tel_query_table`, `ext_<platform>` | `event_id` |
| `tel_query_event` | `ASTRATO_METADATA_USERS` | `astrato_user_id` = `ID` |
| `tel_query_event` | `ASTRATO_METADATA_WORKBOOKS` | `asset_id` = `ID` (workbooks and reports) |
| `tel_query_event` | `ASTRATO_METADATA_WORKBOOK_SHEETS` | `sheet_id` = `ID` |
| `tel_query_event` | `ASTRATO_METADATA_WORKBOOK_OBJECTS` | `object_id` = `OBJECTID` |
| `tel_query_field` | your layer's field list | `field_name_normalised` |

---

## Already set up? Add the Data App columns

Tables created from an earlier version of this guide lack the nine Data App columns. Add them, then
replace the load procedure, script, views or function with the current one above.

```sql
-- Snowflake
alter table ASTRATO_QUERY_LOGS.TELEMETRY.TEL_QUERY_EVENT add column
  app_id varchar, app_name varchar, app_url varchar, business_question_name varchar, object_type varchar,
  data_action varchar, action_statement varchar, action_input_index varchar, correlation_id varchar;

-- BigQuery
alter table astrato_telemetry.tel_query_event
  add column if not exists app_id STRING, add column if not exists app_name STRING,
  add column if not exists app_url STRING, add column if not exists business_question_name STRING,
  add column if not exists object_type STRING, add column if not exists data_action STRING,
  add column if not exists action_statement STRING, add column if not exists action_input_index STRING,
  add column if not exists correlation_id STRING;

-- ClickHouse (then drop and re-create telemetry.rmv_query_event)
alter table telemetry.tel_query_event
  add column if not exists app_id String, add column if not exists app_name String,
  add column if not exists app_url String, add column if not exists business_question_name String,
  add column if not exists object_type LowCardinality(String), add column if not exists data_action String,
  add column if not exists action_statement String, add column if not exists action_input_index String,
  add column if not exists correlation_id String;

-- Postgres / Supabase
alter table telemetry.tel_query_event
  add column if not exists app_id text, add column if not exists app_name text,
  add column if not exists app_url text, add column if not exists business_question_name text,
  add column if not exists object_type text, add column if not exists data_action text,
  add column if not exists action_statement text, add column if not exists action_input_index text,
  add column if not exists correlation_id text;
```

The earlier load kept only queries with a `workbookId`, so Data App queries before the upgrade were
skipped. Snowflake and BigQuery keep their history, so a backfill run (`call LOAD_TELEMETRY(365)`, or
the BigQuery script with a 180-day window) picks them up.

---

## Reference: core tables

### `tel_query_event`

One row per query. On Postgres, one row per statement per 15-minute snapshot.

| Column | Meaning |
| --- | --- |
| `event_id` | MD5 of platform and native query ID (plus the snapshot on Postgres); the primary key |
| `source_platform` | `snowflake`, `bigquery`, `clickhouse`, `postgres`, `databricks` |
| `source_connection` | the Astrato data connection, if you set it |
| `source_query_id` | the warehouse's own query or job ID |
| `event_grain` | `execution`, or `statement_snapshot` on Postgres |
| `execution_count` | 1, or the number of calls in a Postgres snapshot |
| `started_at`, `ended_at`, `event_date` | UTC; `event_date` is for partitioning |
| `duration_ms` | one execution's wall-clock time (mean, for a snapshot) |
| `total_duration_ms` | `duration_ms × execution_count`: **sum this** |
| `queue_ms` | time waiting for compute (0 where the warehouse has no queue) |
| `status`, `error_code`, `error_message` | `success`, `error` or `cancelled`, and the warehouse's error |
| `rows_returned`, `bytes_scanned` | rows sent back to Astrato; bytes read from storage |
| `served_from_cache` | answered from a result or query cache |
| `warehouse_user` | the warehouse login Astrato connected as |
| `compute_name` | Snowflake warehouse, BigQuery project, ClickHouse host, Postgres database |
| `database_name`, `schema_name` | where the query ran |
| `cost_metric`, `cost_quantity` | the warehouse's cost driver and its amount: `credits`, `bytes_billed`, `cpu_ms`, `exec_ms` |
| `estimated_cost_usd` | `cost_quantity × dim_platform_rate.usd_per_unit` |
| `metadata_carrier`, `metadata_raw` | `sql_comment`, `job_labels` or `log_comment`, and the whole tag as text |
| `astrato_query_type` | `query`, `sql`, `export`, `procedure`, `writeback`, `dataAction`, `report` |
| `astrato_user_id`, `astrato_role_type` | the Astrato user (not the warehouse login) and their role: `owner`, `administrator`, `viewer`… |
| `asset_type` | `workbook`, `report` (the tag has a report run ID), `app` (an App ID and no workbook ID) or `other` (neither) |
| `asset_id`, `asset_state` | the workbook or Data App, and the workbook's `published`, `draft`, `readonly`, `shared_draft` or `unpublished` (NULL for Data Apps) |
| `sheet_id`, `object_id` | the sheet and the chart (workbooks and reports only) |
| `report_name`, `report_run_id`, `report_run_type`, `report_delivery_method` | scheduled reports only |
| `asset_name_hint`, `sheet_name_hint`, `object_name_hint` | `asset_name_hint` holds `appName` for Data Apps; Astrato sends no workbook, sheet or object names, so take those from the export |
| `app_id`, `app_name`, `app_url` | the Data App, its name, and the page that sent the query (a publication URL, or the App builder) |
| `business_question_name` | the stored Business Question a Data App query asked, by name; Business Questions have no ID |
| `object_type` | the native visualization type a Data App query came from, or `custom` |
| `data_action`, `action_statement`, `action_input_index`, `correlation_id` | a Data App data action: its name, the statement, the input row, and the ID shared by one run's statements |
| `loaded_at` | when the load wrote the row |

### `tel_query_field`

One row per dimension, measure or field a query used: `event_id`, `source_platform`, `field_role`
(`dimension`, `measure` or `field`), `position` (from 1), `field_name` as Astrato sent it, and
`field_name_normalised` (lower case, runs of other characters replaced by `_`). Join on the normalised
name, because BigQuery lower-cases and shortens label values.

### `tel_query_table`

One row per warehouse table a query read: `event_id`, `source_platform`, `database_name`,
`schema_name`, `table_name`. Filled on BigQuery (`referenced_tables`) and ClickHouse (`tables`).
The Snowflake and PostgreSQL scripts create it empty, so joins to it work on every warehouse. On
Snowflake, `ACCESS_HISTORY` (Enterprise edition) gives the same list if you want to fill it.

### Tag keys

| Core column | JSON comment key | BigQuery label |
| --- | --- | --- |
| `astrato_query_type` | `type` | `type` |
| `astrato_user_id` | `userId` | `user_id` |
| `astrato_role_type` | `roleType` | `role_type` |
| `asset_id` | `workbookId`, or `appId` for a Data App | `workbook_id`, `app_id` |
| `asset_state` | `workbookState` (`depublished` becomes `unpublished`) | `workbook_state` |
| `sheet_id` | `sheetId` | `sheet_id` |
| `object_id` | `objectId` | `object_id` |
| `report_name`, `report_run_id` | `reportName`, `reportRunId` | `report_name`, `report_run_id` |
| `report_run_type`, `report_delivery_method` | `reportRunType`, `reportDeliveryMethod` | `report_run_type`, `report_delivery_method` |
| `app_id`, `app_name`, `app_url` | `appId`, `appName`, `appUrl` | `app_id`, `app_name`, `app_url` |
| `business_question_name` | `businessQuestionName` | `business_question_name` |
| `object_type` | `objectType` | `object_type` |
| `data_action`, `action_statement` | `dataAction`, `actionStatement` | `data_action`, `action_statement` |
| `action_input_index`, `correlation_id` | `actionInputIndex`, `correlationId` | `action_input_index`, `correlation_id` |
| `tel_query_field` dimensions | `dimensions[]` | `d1`, `d2`, … |
| `tel_query_field` measures | `measures[]` | `m1`, `m2`, … |
| `tel_query_field` fields | `fields[]` | `f1`, `f2`, … |

### What each warehouse fills

| Core column | Snowflake | BigQuery | ClickHouse | Postgres |
| --- | --- | --- | --- | --- |
| `source_query_id` | `QUERY_ID` | `job_id` | `query_id` | `queryid` |
| `duration_ms` | `TOTAL_ELAPSED_TIME` | end − start | `query_duration_ms` | `mean_exec_time` |
| `queue_ms` | queued provisioning + overload + repair | start − creation | 0 | 0 |
| `status` | `EXECUTION_STATUS` | `error_result` | `type` | always success |
| `rows_returned` | `ROWS_PRODUCED` | NULL | `result_rows` | `rows` |
| `bytes_scanned` | `BYTES_SCANNED` | `total_bytes_processed` | `read_bytes` | NULL |
| `served_from_cache` | 100% scanned from cache | `cache_hit` | query cache hits | NULL |
| `cost_metric` | `credits` | `bytes_billed` | `cpu_ms` | `exec_ms` |
| measures, report keys, Data App keys | yes | yes, as labels | yes | yes, one example per SQL shape |

### Extension tables

| Table | What's in it | Use it for |
| --- | --- | --- |
| `ext_snowflake_query` | warehouse size and type, compile and execute time, queueing, local and remote spill, cache %, credits | spill, warehouse sizing, queueing |
| `ext_bigquery_job` | slot-ms, bytes processed and billed, reservation, priority, raw labels, referenced tables | scan cost, slot use |
| `ext_clickhouse_query` | memory, peak threads, CPU time, parts and marks read, query cache use | memory pressure, scan efficiency |
| `ext_postgres_statement` | calls, mean, min, max and stddev time, buffer hits and reads, temp blocks | cache hit ratio, outliers |

### Derived tables

Built from the core alone, so the same SQL runs everywhere. Sessions need per-query timing, so they
use `event_grain = 'execution'` rows only and leave out reports.

| Table | One row per | Rule |
| --- | --- | --- |
| `tel_asset_session` | user × workbook × session | more than 5 minutes between a user's queries starts a new session; sessions of 5 seconds or less are dropped |
| `tel_session` | user × session | the same rule across all workbooks |
| `tel_daily_asset_usage` | day × platform × workbook | queries, users, total and p95 duration, bytes, cost, errors |

```sql
-- tel_asset_session (DuckDB shown; date_diff is DATEDIFF on Snowflake,
-- TIMESTAMP_DIFF on BigQuery, EXTRACT(EPOCH FROM …) on Postgres, dateDiff on ClickHouse)
with q as (
  select astrato_user_id, asset_id, source_platform, started_at, ended_at,
         case when lag(ended_at) over w is null
                or started_at - lag(ended_at) over w > interval '5 minutes' then 1 else 0 end as is_new
  from tel_query_event
  where astrato_user_id is not null and asset_id is not null
    and event_grain = 'execution' and asset_type <> 'report'
  window w as (partition by astrato_user_id, asset_id order by started_at)
), numbered as (
  select *, sum(is_new) over (partition by astrato_user_id, asset_id order by started_at
                              rows unbounded preceding) as n
  from q
)
select md5(astrato_user_id || asset_id || cast(min(started_at) as varchar)) as asset_session_id,
       astrato_user_id, asset_id, min(source_platform) as source_platform,
       min(started_at) as session_start, max(ended_at) as session_end, count(*) as queries,
       date_diff('second', min(started_at), max(ended_at)) as session_seconds
from numbered
group by astrato_user_id, asset_id, n
having date_diff('second', min(started_at), max(ended_at)) > 5;
```

### Health rules

The Health page applies these to the connected source. Each rule compares the last 7 days with the 21
before. A metric up 25% or more is **off-track**, and its recommendation moves up one level (Watch,
Warning, Critical).

| Source | Area | Raised when | Recommendation |
| --- | --- | --- | --- |
| All | Latency | a workbook or Data App averages over 5 s per query, or one chart over 15 s | pre-aggregate or materialise the slow chart; cache it for busy hours |
| All | Errors | error rate over 1.5% (5%: critical) | fix the most common error; for timeouts, fix the chart before raising the limit |
| Snowflake | Spilling | over 0.5 GB remote spill (critical) or 5 GB local spill | reduce the rows each query sorts or joins |
| Snowflake | Compute size | a workbook spills remotely, or over 20 GB locally | one warehouse size up, or a dedicated warehouse for that workbook |
| Snowflake | Queueing | a warehouse spends over 5% of query time queued (15%: critical) | multi-cluster, or a scheduled resize at peak |
| BigQuery | Scan cost | over 2 GB billed per job | partition and cluster on date with a required filter, or a materialised view |
| ClickHouse | Memory | peak memory over 80% of the per-query limit (90%: critical) | pre-aggregate, or a larger replica with a higher `max_memory_usage` |
| Postgres | Cache | buffer hit ratio under 99% | a covering index, or more `shared_buffers` |

Spill comes from `ext_snowflake_query.bytes_spilled_to_local_storage` and
`bytes_spilled_to_remote_storage`. The next size up comes from `ext_snowflake_query.warehouse_size`.
Thresholds are starting points: tune them to your workload.

### Types on each warehouse

| Logical | Snowflake | BigQuery | ClickHouse | Postgres | DuckDB / MotherDuck |
| --- | --- | --- | --- | --- | --- |
| text | `VARCHAR` | `STRING` | `String` | `text` | `VARCHAR` |
| whole number | `NUMBER(38,0)` | `INT64` | `UInt64` | `bigint` | `BIGINT` |
| decimal | `FLOAT` | `FLOAT64` | `Float64` | `double precision` | `DOUBLE` |
| true / false | `BOOLEAN` | `BOOL` | `Bool` | `boolean` | `BOOLEAN` |
| timestamp (UTC) | `TIMESTAMP_NTZ` | `TIMESTAMP` | `DateTime64(6, 'UTC')` | `timestamptz` | `TIMESTAMP` |
| date | `DATE` | `DATE` | `Date` | `date` | `DATE` |
| JSON | `VARCHAR` | `STRING` | `String` | `jsonb` | `JSON` |

### Questions the core answers on any warehouse

| Question | Tables |
| --- | --- |
| Most-used workbooks: queries and distinct users, last 30 days | `tel_query_event` + workbooks export |
| Slowest sheets: `SUM(total_duration_ms) / SUM(execution_count)` | `tel_query_event` + sheets export |
| Most expensive charts: `SUM(estimated_cost_usd)`, `SUM(bytes_scanned)` | `tel_query_event` + objects export |
| Most active users and their roles | `tel_query_event` + users and groups exports |
| Error rate by workbook | `tel_query_event` |
| Which layer fields are used, and which never are | `tel_query_field` vs the layer's field list |
| Session counts and lengths | `tel_session`, `tel_asset_session` |
| Report runs and delivery methods | `tel_query_event` where `asset_type = 'report'` |
| Data App use: queries by App, chart type and Business Question | `tel_query_event` where `asset_type = 'app'` |
| Data action runs and failures | `tel_query_event` where `astrato_query_type = 'dataAction'`, counting `correlation_id` |
