-- Tables behind the "NHS A&E Performance" semantic layer.
-- Generated from layer.json. Column types are the layer's logical types mapped to Snowflake;
-- the real warehouse may use narrower types. Point the layer at your own database and schema.
-- No data: load your own copy (see README.md).

-- Layer view: Attendances
CREATE TABLE IF NOT EXISTS "AE_ATTENDANCES" (
  "PERIOD" DATE,
  "TRUST_ID" NUMBER(38,0),
  "ATTENDANCES" NUMBER(38,0),
  "OVER_4_HOURS" NUMBER(38,0),
  "WITHIN_4_HOURS" NUMBER(38,0),
  "DEPARTMENT_TYPE" VARCHAR,
  "DTA_OVER_12_HOURS" NUMBER(38,0),
  "AMBULANCE_ARRIVALS" NUMBER(38,0),
  "EMERGENCY_ADMISSIONS" NUMBER(38,0),
  "OVER_12_HOURS_FROM_ARRIVAL" NUMBER(38,0)
);

-- Layer view: Trusts
CREATE TABLE IF NOT EXISTS "TRUSTS" (
  "TOWN" VARCHAR,
  "REGION" VARCHAR,
  "TEACHING" VARCHAR,
  "TRUST_ID" NUMBER(38,0),
  "SIZE_BAND" VARCHAR,
  "TRUST_NAME" VARCHAR
);
