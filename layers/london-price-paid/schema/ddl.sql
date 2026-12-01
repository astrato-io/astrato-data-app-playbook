-- Tables behind the "London House Prices (Price Paid)" semantic layer.
-- Generated from layer.json. Column types are the layer's logical types mapped to Snowflake;
-- the real warehouse may use narrower types. Point the layer at your own database and schema.
-- No data: load your own copy (see README.md).

-- Layer view: Sales
CREATE TABLE IF NOT EXISTS "PRICE_PAID_SALES" (
  "Town" VARCHAR,
  "Price" NUMBER(38,0),
  "County" VARCHAR,
  "Latitude" FLOAT,
  "Locality" VARCHAR,
  "Postcode" VARCHAR,
  "Longitude" FLOAT,
  "Sale Date" DATE,
  "Sale Year" NUMBER(38,0),
  "Is Outlier" NUMBER(38,0),
  "Sale Count" NUMBER(38,0),
  "Sale Month" DATE,
  "Street Name" VARCHAR,
  "Tenure Code" VARCHAR,
  "Borough Name" VARCHAR,
  "Flat or Unit" VARCHAR,
  "PPD Category" VARCHAR,
  "Sale Quarter" VARCHAR,
  "Tenure Label" VARCHAR,
  "Outlier Label" VARCHAR,
  "New Build Flag" VARCHAR,
  "Outlier Reason" VARCHAR,
  "Sale Half-Year" VARCHAR,
  "Transaction ID" VARCHAR,
  "New Build Label" VARCHAR,
  "Price Band Label" VARCHAR,
  "District Code Name" VARCHAR,
  "Property Type Code" VARCHAR,
  "Street and Borough" VARCHAR,
  "Property Type Label" VARCHAR,
  "Sale Category Label" VARCHAR,
  "House Number or Name" VARCHAR
);
