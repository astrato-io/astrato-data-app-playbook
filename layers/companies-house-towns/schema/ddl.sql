-- Tables behind the "Companies by Town (Companies House)" semantic layer.
-- Written from the layer's fields (names, source columns, logical types mapped to Snowflake);
-- the real warehouse may use narrower types. Point the layer at your own database and schema.

-- Layer view: Companies
CREATE TABLE IF NOT EXISTS "COMPANIES" (
  "COUNTY" VARCHAR,
  "COUNTRY" VARCHAR,
  "LATITUDE" FLOAT,
  "POSTCODE" VARCHAR,
  "SIC_CODE" VARCHAR,
  "AGE_YEARS" FLOAT,
  "IS_ACTIVE" FLOAT,
  "LONGITUDE" FLOAT,
  "POST_TOWN" VARCHAR,
  "COMPANY_NAME" VARCHAR,
  "COMPANY_NUMBER" VARCHAR,
  "COMPANY_STATUS" VARCHAR,
  "SIC_DESCRIPTION" VARCHAR,
  "COMPANY_CATEGORY" VARCHAR,
  "DISSOLUTION_DATE" DATE,
  "INCORPORATION_DATE" DATE
);
