-- =====================================================================
-- REVORA · admin script 011 · optional hardening of the account's PUBLIC role
-- Status: PREPARED, NOT EXECUTED. Run only with your approval, in Snowsight, as ACCOUNTADMIN.
--
-- Why: every Snowflake role inherits PUBLIC. On this trial account PUBLIC holds
-- Cortex access (USE AI FUNCTIONS and SNOWFLAKE.CORTEX_USER, both granted to PUBLIC by
-- default) and SNOWFLAKE_LEARNING_ROLE (OPERATE on SNOWFLAKE_LEARNING_WH, which the
-- REVORA_DEV_MONITOR does not cover). REVORA_API_READER therefore inherits them (verified
-- 2026-12-15 with SHOW GRANTS TO ROLE PUBLIC). Revora's code cannot use them, because it runs
-- only fixed queries, but a stolen service key could. These revokes close that path.
--
-- Effect: account-wide. Every role then needs an explicit grant to call Cortex AI functions or to
-- use the learning role. Revora uses neither. Reversal: the same statements with GRANT ... TO.
-- Sources: https://docs.snowflake.com/en/user-guide/snowflake-cortex/aisql-privileges-and-access
-- =====================================================================
USE ROLE ACCOUNTADMIN;

REVOKE USE AI FUNCTIONS ON ACCOUNT FROM ROLE PUBLIC;
REVOKE DATABASE ROLE SNOWFLAKE.CORTEX_USER FROM ROLE PUBLIC;
REVOKE ROLE SNOWFLAKE_LEARNING_ROLE FROM ROLE PUBLIC;

-- Verification: none of the three may appear any more.
SHOW GRANTS TO ROLE PUBLIC;
