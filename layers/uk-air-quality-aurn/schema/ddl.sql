-- Tables behind the "UK Air Quality (AURN)" semantic layer.
-- Written from the layer's fields (names, source columns, logical types mapped to Snowflake);
-- the real warehouse may use narrower types. Point the layer at your own database and schema.

-- Layer view: Sites
CREATE TABLE IF NOT EXISTS "SITES" (
  "REGION" VARCHAR,
  "LATITUDE" FLOAT,
  "LONGITUDE" FLOAT,
  "SITE_CODE" VARCHAR,
  "SITE_NAME" VARCHAR,
  "UKA_ID" VARCHAR,
  "ENVIRONMENT_TYPE" VARCHAR
);

-- The table the Daily Readings SQL view reads: one row per site per day, columns as in the public
-- dataset build (daily means in ug/m3, DAQI derived; see the example README).
CREATE TABLE IF NOT EXISTS "DAILY" (
  "SITE_CODE" VARCHAR,
  "DATE" DATE,
  "NO2_UGM3" FLOAT,
  "PM25_UGM3" FLOAT,
  "PM10_UGM3" FLOAT,
  "O3_UGM3" FLOAT,
  "NO2_MAX_HOURLY_UGM3" FLOAT,
  "O3_MAX_8H_UGM3" FLOAT,
  "DAQI_INDEX" NUMBER(38,0),
  "DAQI_BAND" VARCHAR
);

-- Layer view: Daily Readings (a SQL view over DAILY; its SQL was not exported). It renames every
-- column to a business name and adds Year and Month of DATE and four WHO band labels, each
-- "1 Within guideline" ... "5 Over 3x" of the WHO 2021 guideline (NO2 25, PM2.5 15, PM10 45 on the
-- daily mean; O3 100 on the max 8-hour mean). Columns:
--   "Year" NUMBER(38,0)
--   "Month" NUMBER(38,0)
--   "DAQI Band" VARCHAR
--   "Site Code" VARCHAR
--   "DAQI Index" NUMBER(38,0)
--   "O3 WHO Band" VARCHAR
--   "NO2 WHO Band" VARCHAR
--   "Reading Date" DATE
--   "O3 Daily Mean" FLOAT
--   "PM10 WHO Band" VARCHAR
--   "NO2 Daily Mean" FLOAT
--   "NO2 Max Hourly" FLOAT
--   "O3 Max 8h Mean" FLOAT
--   "PM2.5 WHO Band" VARCHAR
--   "PM10 Daily Mean" FLOAT
--   "PM2.5 Daily Mean" FLOAT
