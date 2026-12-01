-- Tables behind the "UK River Levels and Flood Warnings" semantic layer.
-- Written from the layer's fields (names, source columns, logical types mapped to Snowflake);
-- the real warehouse may use narrower types. Point the layer at your own database and schema.

-- Layer view: Stations
CREATE TABLE IF NOT EXISTS "STATIONS" (
  "LAT" FLOAT,
  "LON" FLOAT,
  "TOWN" VARCHAR,
  "LABEL" VARCHAR,
  "RIVER" VARCHAR,
  "STATUS" VARCHAR,
  "CATCHMENT" VARCHAR,
  "STATION_ID" VARCHAR,
  "DATE_OPENED" VARCHAR,
  "TYPICAL_LOW" FLOAT,
  "TYPICAL_HIGH" FLOAT
);

-- Layer view: Readings
CREATE TABLE IF NOT EXISTS "READINGS" (
  "UNIT" VARCHAR,
  "LEVEL" FLOAT,
  "MEASURE" VARCHAR,
  "HOUR_UTC" VARCHAR,
  "QUALIFIER" VARCHAR,
  "N_READINGS" NUMBER(38,0),
  "STATION_ID" VARCHAR
);

-- Layer view: Flood Warnings
CREATE TABLE IF NOT EXISTS "FLOOD_WARNINGS" (
  "COUNTY" VARCHAR,
  "EA_AREA" VARCHAR,
  "MESSAGE" VARCHAR,
  "IS_TIDAL" VARCHAR,
  "SEVERITY" VARCHAR,
  "DESCRIPTION" VARCHAR,
  "TIME_RAISED" VARCHAR,
  "RIVER_OR_SEA" VARCHAR,
  "FLOOD_AREA_ID" VARCHAR,
  "SEVERITY_LEVEL" NUMBER(38,0),
  "TIME_MESSAGE_CHANGED" VARCHAR,
  "TIME_SEVERITY_CHANGED" VARCHAR
);

-- Layer view: Flood Areas
CREATE TABLE IF NOT EXISTS "FLOOD_AREAS" (
  "LAT" FLOAT,
  "LON" FLOAT,
  "LABEL" VARCHAR,
  "COUNTY" VARCHAR,
  "EA_AREA" VARCHAR,
  "DESCRIPTION" VARCHAR,
  "RIVER_OR_SEA" VARCHAR,
  "FLOOD_AREA_ID" VARCHAR
);

-- Layer view: Station Days (a SQL view in the layer, over READINGS joined to STATIONS; its SQL was
-- not exported). One row per station per UTC day for the station's preferred level measure (Stage,
-- then Downstream Stage, Tidal Level, Groundwater; metres only). DAILY_MEAN is null under 12 hourly
-- readings; PRIOR_DAY_MEAN is the previous calendar day's mean; DOD_CHANGE = DAILY_MEAN - PRIOR_DAY_MEAN;
-- DOD_CHANGE_PCT only where PRIOR_DAY_MEAN >= 0.1; RANGE_POSITION = (DAILY_MEAN - TYPICAL_LOW) /
-- (TYPICAL_HIGH - TYPICAL_LOW) for stage measures only; LEVEL_BAND / DOD_TREND are labels with sort keys
-- (thresholds in layer.json's dimension descriptions). Columns:
--   "UNIT" VARCHAR
--   "MEASURE" VARCHAR
--   "QUALIFIER" VARCHAR
--   "STATION_ID" VARCHAR
--   "READING_DAY" DATE
--   "HOURS_REPORTED" NUMBER(38,0)
--   "RANGE_POSITION" FLOAT
--   "LEVEL_BAND_ORDER" NUMBER(38,0)
--   "DAILY_MEAN" FLOAT
--   "LEVEL_BAND" VARCHAR
--   "STATION_DAY_COUNT" NUMBER(38,0)
--   "DOD_CHANGE" FLOAT
--   "PRIOR_DAY_MEAN" FLOAT
--   "DOD_CHANGE_PCT" FLOAT
--   "DOD_TREND_ORDER" NUMBER(38,0)
--   "DOD_TREND" VARCHAR
