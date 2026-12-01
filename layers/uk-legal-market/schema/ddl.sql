-- Tables behind the "UK Legal Market (synthetic)" semantic layer.
-- Generated from layer.json. Column types are the layer's logical types mapped to Snowflake;
-- the real warehouse may use narrower types. Point the layer at your own database and schema.

-- Layer view(s): Market
CREATE TABLE IF NOT EXISTS "LAWYER_MARKET" (
  "DAYS_TO_FILL_SUM" FLOAT,
  "FEES_GBP" FLOAT,
  "FIRM" VARCHAR,
  "FIRM_TYPE" VARCHAR,
  "HEADCOUNT" FLOAT,
  "HQ_REGION" VARCHAR,
  "JOINERS" FLOAT,
  "LEAVERS" FLOAT,
  "MONTH_LABEL" VARCHAR,
  "MONTH_START" DATE,
  "OPEN_ROLES" FLOAT,
  "PLACEMENTS" FLOAT,
  "PQE_BAND" VARCHAR,
  "PRACTICE_AREA" VARCHAR
);
