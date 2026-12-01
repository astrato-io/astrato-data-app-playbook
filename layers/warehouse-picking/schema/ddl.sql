-- Tables behind the "Warehouse picking (illustrative synthetic data)" semantic layer.
-- Written from the layer's views and fields (column types are the layer's logical types mapped to
-- Snowflake). Point the layer at your own database and schema. No data is shipped.

-- Layer view: Aisles. One row per aisle and working day.
CREATE TABLE IF NOT EXISTS "AISLES_FLAT" (
  "WEEK" VARCHAR,
  "ZONE" VARCHAR,
  "AISLE" VARCHAR,
  "WEEKDAY" VARCHAR,
  "ROW_COUNT" NUMBER(38,0),
  "WORK_DATE" VARCHAR,
  "AISLE_LINES" NUMBER(38,0),
  "SHORT_PICKS" NUMBER(38,0),
  "SECS_PER_LINE" FLOAT,
  "CONGESTION_PCT" FLOAT,
  "BLOCKED_MINUTES" FLOAT,
  "DIFFICULTY_SCORE" FLOAT
);

-- Layer view: Forecast. Tomorrow's forecast, one row per aisle and volume scenario.
CREATE TABLE IF NOT EXISTS "AISLE_FORECAST_FLAT" (
  "WHY" VARCHAR,
  "ZONE" VARCHAR,
  "AISLE" VARCHAR,
  "IS_TOUGH" NUMBER(38,0),
  "SCENARIO" VARCHAR,
  "PEAK_HOUR" VARCHAR,
  "ROW_COUNT" NUMBER(38,0),
  "SCENARIO_PCT" NUMBER(38,0),
  "DIFFICULTY_BAND" VARCHAR,
  "PREDICTED_LINES" NUMBER(38,0),
  "DIFFICULTY_SCORE" FLOAT,
  "PREDICTED_SECS_PER_LINE" FLOAT
);

-- Layer view: Picks. One row per picker, working day and hour of shift.
CREATE TABLE IF NOT EXISTS "PICKS_FLAT" (
  "WEEK" VARCHAR,
  "ZONE" VARCHAR,
  "LINES" NUMBER(38,0),
  "SHIFT" VARCHAR,
  "UNITS" NUMBER(38,0),
  "ERRORS" NUMBER(38,0),
  "PICKER" VARCHAR,
  "WEEKDAY" VARCHAR,
  "ROW_COUNT" NUMBER(38,0),
  "TEAM_LEAD" VARCHAR,
  "WORK_DATE" VARCHAR,
  "ERR_DAMAGED" NUMBER(38,0),
  "PICK_MINUTES" FLOAT,
  "ERR_SHORT_QTY" NUMBER(38,0),
  "HOUR_OF_SHIFT" VARCHAR,
  "ERR_WRONG_ITEM" NUMBER(38,0),
  "TRAVEL_MINUTES" FLOAT,
  "STANDARD_MINUTES" FLOAT,
  "PERSONAL_BEST_RATE" FLOAT
);

-- Layer view: Roster. Tomorrow's roster against forecast demand, one row per shift, zone and volume scenario.
CREATE TABLE IF NOT EXISTS "ROSTER_FORECAST_FLAT" (
  "ZONE" VARCHAR,
  "SHIFT" VARCHAR,
  "SCENARIO" VARCHAR,
  "ROW_COUNT" NUMBER(38,0),
  "PICKER_GAP" NUMBER(38,0),
  "SCENARIO_PCT" NUMBER(38,0),
  "LINES_AT_RISK" NUMBER(38,0),
  "PICKERS_SHORT" NUMBER(38,0),
  "CAPACITY_LINES" NUMBER(38,0),
  "PICKERS_NEEDED" NUMBER(38,0),
  "PREDICTED_LINES" NUMBER(38,0),
  "PICKERS_ROSTERED" NUMBER(38,0)
);

-- Layer view: Routes. One row per leg of the usual and the suggested walk through a zone.
CREATE TABLE IF NOT EXISTS "ROUTES_FLAT" (
  "ZONE" VARCHAR,
  "AISLE" VARCHAR,
  "ROUTE" VARCHAR,
  "LEG_NO" VARCHAR,
  "METRES" FLOAT,
  "MINUTES" FLOAT,
  "ROW_COUNT" NUMBER(38,0),
  "CUM_METRES" FLOAT,
  "CUM_MINUTES" FLOAT
);
