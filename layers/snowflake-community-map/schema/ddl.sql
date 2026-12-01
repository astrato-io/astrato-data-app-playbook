-- Tables behind the "Data Superhero Map" semantic layer.
-- Generated from layer.json. Column types are the layer's logical types mapped to Snowflake;
-- the real warehouse may use narrower types. Point the layer at your own database and schema.
-- No data: load your own copy (see README.md).

-- Layer view: HEROES
CREATE TABLE IF NOT EXISTS "DATA_SUPERHEROES" (
  "ID" NUMBER(38,0),
  "CITY" VARCHAR,
  "COMPANY" VARCHAR,
  "COUNTRY" VARCHAR,
  "JOBTITLE" VARCHAR,
  "FIRST" VARCHAR,
  "LAST" VARCHAR,
  "REGIONNAME" VARCHAR,
  "LATITUDE" VARCHAR,
  "LONGITUDE" VARCHAR,
  "LINKEDINPROFILE" VARCHAR
);

-- Layer view: USER_GROUPS
CREATE TABLE IF NOT EXISTS "USER_GROUPS" (
  "GROUP_ID" VARCHAR,
  "GROUP_AREA" VARCHAR,
  "GROUP_CITY" VARCHAR,
  "GROUP_NAME" VARCHAR,
  "GROUP_COUNTRY" VARCHAR,
  "GROUP_LATITUDE" FLOAT,
  "GROUP_LONGITUDE" FLOAT,
  "GROUP_COUNTRY_CODE" VARCHAR
);
