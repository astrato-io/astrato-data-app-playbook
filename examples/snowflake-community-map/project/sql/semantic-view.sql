-- Snowflake semantic view over the community's Data Superhero table and the user-group table. Astrato imports it into a semantic layer
-- (name the layer "Data Superhero Map"). The two views are deliberately not related: heroes and user groups
-- are drawn on the same map but never joined. The app reads the dimensions below by Astrato's names for them
-- ("Hero Id", "Group Latitude", ...), so keep the aliases as they are.
--
-- Run it after `python tools/load_snowflake.py`, which creates USER_GROUPS. The heroes are read where they are. To use another database or
-- schema, change MY_DATABASE.COMMUNITY here (the loader's --with-view does that for you).

CREATE OR REPLACE SEMANTIC VIEW MY_DATABASE.COMMUNITY.DATA_SUPERHERO_MAP
  TABLES (
    heroes AS MY_DATABASE.COMMUNITY.DATA_SUPERHEROES PRIMARY KEY (ID)
      COMMENT = 'The Data Superheroes, from the community DSH map table. Latitude and longitude are stored as text.',
    user_groups AS MY_DATABASE.COMMUNITY.USER_GROUPS PRIMARY KEY (GROUP_ID)
      COMMENT = 'Snowflake User Groups from the Find your Local Data Superhero page. Positions are the city centre.'
  )
  DIMENSIONS (
    heroes.hero_id AS heroes.ID COMMENT = 'Identifier of the Data Superhero.',
    heroes.hero_name AS TRIM(heroes.FIRST || ' ' || heroes.LAST) COMMENT = 'Full name.',
    heroes.hero_company AS heroes.COMPANY COMMENT = 'Employer.',
    heroes.hero_job_title AS heroes.JOBTITLE COMMENT = 'Job title.',
    heroes.hero_city AS heroes.CITY COMMENT = 'City.',
    heroes.hero_country AS heroes.COUNTRY COMMENT = 'Country.',
    heroes.hero_linkedin AS heroes.LINKEDINPROFILE COMMENT = 'LinkedIn profile URL.',
    heroes.hero_region AS heroes.REGIONNAME COMMENT = 'NAMER, EMEA, APAC or LATAM.',
    heroes.hero_latitude AS TRY_TO_DOUBLE(heroes.LATITUDE) COMMENT = 'Latitude (the table holds it as text).',
    heroes.hero_longitude AS TRY_TO_DOUBLE(heroes.LONGITUDE) COMMENT = 'Longitude (the table holds it as text).',
    user_groups.group_id AS user_groups.GROUP_ID COMMENT = 'Identifier of the user group.',
    user_groups.group_name AS user_groups.GROUP_NAME COMMENT = 'The group as the page names it, for example London, United Kingdom.',
    user_groups.group_city AS user_groups.GROUP_CITY COMMENT = 'City or place the group meets in.',
    user_groups.group_country AS user_groups.GROUP_COUNTRY COMMENT = 'Country.',
    user_groups.group_country_code AS user_groups.GROUP_COUNTRY_CODE COMMENT = 'ISO 3166-1 alpha-2 country code.',
    user_groups.group_area AS user_groups.GROUP_AREA COMMENT = 'The page tab: North America, Europe & Middle East, Asia, Japan or Latin America.',
    user_groups.group_latitude AS user_groups.GROUP_LATITUDE COMMENT = 'Latitude of the city centre.',
    user_groups.group_longitude AS user_groups.GROUP_LONGITUDE COMMENT = 'Longitude of the city centre.'
  )
  METRICS (
    heroes.data_superheroes AS COUNT(heroes.ID) COMMENT = 'Number of Data Superheroes.',
    user_groups.user_groups AS COUNT(user_groups.GROUP_ID) COMMENT = 'Number of user groups.'
  )
  COMMENT = 'Data Superhero Map: where the Data Superheroes and the Snowflake User Groups are.';
