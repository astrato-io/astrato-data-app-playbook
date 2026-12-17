-- Tables behind the "Astrato Telemetry (Unified)" semantic layer, in DuckDB / MotherDuck types.
-- Written from the source tables' column list. Each is a flat table built from the unified telemetry
-- model (joins already made, labels as text); the app's Model page and README.md say how to fill them
-- from your own warehouse's query history. Point the layer at your own database and schema.

-- Layer view: Queries
CREATE TABLE IF NOT EXISTS app_query_events (
  "Platform" VARCHAR,
  "Asset" VARCHAR,
  "Asset Type" VARCHAR,
  "Collection" VARCHAR,
  "Semantic Layer" VARCHAR,
  "Sheet" VARCHAR,
  "Object" VARCHAR,
  "Object Type" VARCHAR,
  "Object Path" VARCHAR,
  "User" VARCHAR,
  "User Group" VARCHAR,
  "Role" VARCHAR,
  "Day" VARCHAR,
  "Week" VARCHAR,
  "Month Label" VARCHAR,
  "Weekday" VARCHAR,
  "Hour" VARCHAR,
  "Query Type" VARCHAR,
  "Asset State" VARCHAR,
  "Visualization" VARCHAR,
  "Business Question" VARCHAR,
  "Data Action" VARCHAR,
  "Status" VARCHAR,
  "Error Code" VARCHAR,
  "Error Message" VARCHAR,
  "Cache" VARCHAR,
  "Duration Band" VARCHAR,
  "Report" VARCHAR,
  "Delivery Method" VARCHAR,
  "Compute" VARCHAR,
  "Event Grain" VARCHAR,
  "Metadata Carrier" VARCHAR,
  "Event Id" VARCHAR,
  "Started At" TIMESTAMP,
  "Execution Count" BIGINT,
  "Total Duration Ms" DOUBLE,
  "Queue Ms" DOUBLE,
  "Rows Returned" BIGINT,
  "Bytes Scanned" BIGINT,
  "Cost Usd" DOUBLE,
  "Failed Count" BIGINT,
  "Cache Hit Count" INTEGER,
  "Cache Known Count" INTEGER,
  "Slow Count" BIGINT
);

-- Layer view: Sessions
CREATE TABLE IF NOT EXISTS app_sessions (
  "Session Id" VARCHAR,
  "Platform" VARCHAR,
  "Asset" VARCHAR,
  "Asset Type" VARCHAR,
  "User" VARCHAR,
  "User Group" VARCHAR,
  "Role" VARCHAR,
  "Day" VARCHAR,
  "Week" VARCHAR,
  "Month Label" VARCHAR,
  "Session Seconds" BIGINT,
  "Session Queries" BIGINT,
  "Session Count" INTEGER
);

-- Layer view: Field Usage
CREATE TABLE IF NOT EXISTS app_field_usage (
  "Platform" VARCHAR,
  "Asset" VARCHAR,
  "Asset Type" VARCHAR,
  "Semantic Layer" VARCHAR,
  "Role" VARCHAR,
  "Month Label" VARCHAR,
  "Day" VARCHAR,
  "Field" VARCHAR,
  "Field Role" VARCHAR,
  "Name Match" VARCHAR,
  "Uses" BIGINT
);

-- Layer view: Layer Fields
CREATE TABLE IF NOT EXISTS app_layer_fields (
  "Semantic Layer" VARCHAR,
  "Platform" VARCHAR,
  "Field" VARCHAR,
  "Field Role" VARCHAR,
  "Usage Status" VARCHAR,
  "Uses" BIGINT,
  "Assets Using" BIGINT
);

-- Layer view: Snowflake
CREATE TABLE IF NOT EXISTS app_snowflake (
  "Platform" VARCHAR,
  "Asset" VARCHAR,
  "Asset Type" VARCHAR,
  "Object Path" VARCHAR,
  "Role" VARCHAR,
  "Day" VARCHAR,
  "Month Label" VARCHAR,
  "Hour" VARCHAR,
  "Weekday" VARCHAR,
  "Warehouse" VARCHAR,
  "Warehouse Size" VARCHAR,
  "Compilation Ms" BIGINT,
  "Execution Ms" BIGINT,
  "Queued Provisioning Ms" BIGINT,
  "Queued Overload Ms" BIGINT,
  "Spilled Local Bytes" BIGINT,
  "Spilled Remote Bytes" BIGINT,
  "Compute Credits" DOUBLE,
  "Cloud Services Credits" DOUBLE,
  "Pct Scanned From Cache" DOUBLE,
  "Query Count" INTEGER
);

-- Layer view: BigQuery
CREATE TABLE IF NOT EXISTS app_bigquery (
  "Platform" VARCHAR,
  "Asset" VARCHAR,
  "Asset Type" VARCHAR,
  "Object Path" VARCHAR,
  "Role" VARCHAR,
  "Day" VARCHAR,
  "Month Label" VARCHAR,
  "Hour" VARCHAR,
  "Project" VARCHAR,
  "Priority" VARCHAR,
  "Error Reason" VARCHAR,
  "Cache" VARCHAR,
  "Bytes Processed" BIGINT,
  "Bytes Billed" BIGINT,
  "Slot Ms" BIGINT,
  "Dimension Labels" BIGINT,
  "Query Count" INTEGER
);

-- Layer view: ClickHouse
CREATE TABLE IF NOT EXISTS app_clickhouse (
  "Platform" VARCHAR,
  "Asset" VARCHAR,
  "Asset Type" VARCHAR,
  "Object Path" VARCHAR,
  "Role" VARCHAR,
  "Day" VARCHAR,
  "Month Label" VARCHAR,
  "Hour" VARCHAR,
  "Log Type" VARCHAR,
  "Query Cache" VARCHAR,
  "Read Rows" BIGINT,
  "Read Bytes" BIGINT,
  "Result Rows" BIGINT,
  "Memory Bytes" BIGINT,
  "Cpu Ms" DOUBLE,
  "Selected Marks" BIGINT,
  "Peak Threads" INTEGER,
  "Query Count" INTEGER
);

-- Layer view: Postgres
CREATE TABLE IF NOT EXISTS app_postgres (
  "Platform" VARCHAR,
  "Asset" VARCHAR,
  "Asset Type" VARCHAR,
  "Object Path" VARCHAR,
  "Role" VARCHAR,
  "Day" VARCHAR,
  "Month Label" VARCHAR,
  "Hour" VARCHAR,
  "Query Id" VARCHAR,
  "Snapshot" VARCHAR,
  "Calls" BIGINT,
  "Total Exec Ms" DOUBLE,
  "Max Exec Ms" DOUBLE,
  "Rows" BIGINT,
  "Blocks Hit" BIGINT,
  "Blocks Read" BIGINT,
  "Snapshot Count" INTEGER
);
