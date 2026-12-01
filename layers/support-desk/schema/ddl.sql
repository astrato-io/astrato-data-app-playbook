-- Tables behind the "Support Desk" semantic layer.
-- Generated from layer.json. Column types are the layer's logical types mapped to Snowflake;
-- the real warehouse may use narrower types. Point the layer at your own database and schema.
--
-- BUGS and BUGS_HISTORY are views in the original warehouse, not tables: BUGS_HISTORY reads the
-- change log BUGS_METADATA_WRITEBACK_CT (one row per property change), and BUGS pivots the newest
-- row per property into one row per bug. Their SQL is not part of the layer and is not included;
-- the columns below are what the layer reads from them. USERS_WRITEBACK holds people added from the app.

-- Layer view(s): Bugs (a VIEW in the original warehouse)
CREATE TABLE IF NOT EXISTS "BUGS" (
  "TITLE" VARCHAR,
  "BUG_ID" NUMBER(38,0),
  "STATUS" VARCHAR,
  "ASSIGNEE" VARCHAR,
  "PRIORITY" NUMBER(38,0),
  "REPORTER" VARCHAR,
  "RESOLVED" BOOLEAN,
  "CREATED_AT" TIMESTAMP_NTZ,
  "CREATED_BY" VARCHAR,
  "UPDATED_AT" TIMESTAMP_NTZ,
  "UPDATED_BY" VARCHAR,
  "CUSTOMER_ID" NUMBER(38,0),
  "DESCRIPTION" VARCHAR,
  "RESOLVED_AT" TIMESTAMP_NTZ,
  "RESOLVED_BY" VARCHAR,
  "STORY_POINTS" NUMBER(38,0),
  "NO_OF_DAYS_OPEN" NUMBER(38,0)
);

-- Layer view(s): Bugs History (a VIEW in the original warehouse)
CREATE TABLE IF NOT EXISTS "BUGS_HISTORY" (
  "BUG_ID" NUMBER(38,0),
  "TO_FROM" VARCHAR,
  "PROPERTY" VARCHAR,
  "UPDATED_AT" TIMESTAMP_NTZ,
  "UPDATED_BY" VARCHAR,
  "CURRENT_VALUE" VARCHAR,
  "PREVIOUS_VALUE" VARCHAR,
  "UPDATE_MESSAGE" VARCHAR
);

-- Layer view(s): Bugs Metadata Writeback Ct
CREATE TABLE IF NOT EXISTS "BUGS_METADATA_WRITEBACK_CT" (
  "VALUE" VARCHAR,
  "BUG_ID" NUMBER(38,0),
  "PROPERTY" VARCHAR,
  "UPDATED_BY" VARCHAR,
  "IS_INITIAL_VALUE" BOOLEAN,
  "IS_CREATION_EVENT" BOOLEAN
);

-- Layer view(s): Comments
CREATE TABLE IF NOT EXISTS "COMMENTS" (
  "ID" NUMBER(38,0),
  "BUG_ID" NUMBER(38,0),
  "COMMENT" VARCHAR,
  "CREATED_AT" TIMESTAMP_NTZ,
  "CREATED_BY" VARCHAR,
  "IS_DELETED" BOOLEAN
);

-- Layer view(s): Priority
CREATE TABLE IF NOT EXISTS "PRIORITY" (
  "PRIORITY" NUMBER(38,0),
  "PRIORITY_NAME" VARCHAR
);

-- Layer view(s): Status
CREATE TABLE IF NOT EXISTS "STATUS" (
  "STATUS" VARCHAR
);

-- Layer view(s): Assignee, Changed By, CommentMadeBy, Created By, Reporters, Updated By
CREATE TABLE IF NOT EXISTS "USERS" (
  "NAME" VARCHAR,
  "EMAIL" VARCHAR,
  "IMAGE" VARCHAR
);

-- Layer view(s): Users Writeback
CREATE TABLE IF NOT EXISTS "USERS_WRITEBACK" (
  "NAME" VARCHAR,
  "EMAIL" VARCHAR,
  "IMAGE" VARCHAR,
  "UPDATED_BY" VARCHAR
);
