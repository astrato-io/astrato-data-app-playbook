-- Tables behind the "Crew Pocket" semantic layer.
-- Generated from layer.json. Column types are the layer's logical types mapped to Snowflake;
-- the real warehouse may use narrower types. Point the layer at your own database and schema.

-- Layer view(s): Jobs
CREATE TABLE IF NOT EXISTS "JOBS_FLAT" (
  "AREA" VARCHAR,
  "CREW" VARCHAR,
  "SITE" VARCHAR,
  "TRADE" VARCHAR,
  "JOB_ID" VARCHAR,
  "STATUS" VARCHAR,
  "WORKER" VARCHAR,
  "JOB_DATE" VARCHAR,
  "PRIORITY" VARCHAR,
  "SLIP1_OK" NUMBER(38,0),
  "SLIP2_OK" NUMBER(38,0),
  "SUPPLIER" VARCHAR,
  "ACCESS_OK" NUMBER(38,0),
  "DAY_LABEL" VARCHAR,
  "DONE_FLAG" NUMBER(38,0),
  "JOB_COUNT" NUMBER(38,0),
  "JOB_TITLE" VARCHAR,
  "PERMIT_OK" NUMBER(38,0),
  "START_TIME" VARCHAR,
  "WEATHER_OK" NUMBER(38,0),
  "WEEK_START" VARCHAR,
  "PERMIT_NAME" VARCHAR,
  "DELIVERY_ETA" VARCHAR,
  "DURATION_HRS" NUMBER(38,0),
  "MATERIALS_OK" NUMBER(38,0),
  "ON_TIME_FLAG" NUMBER(38,0),
  "WEATHER_NOTE" VARCHAR,
  "MATERIAL_ITEM" VARCHAR,
  "PRIORITY_RANK" NUMBER(38,0),
  "ACCESS_CONTACT" VARCHAR,
  "DELIVERY_SLACK_DAYS" NUMBER(38,0)
);
