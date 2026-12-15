-- =====================================================================
-- REVORA · admin script 011 · optional hardening of the account's PUBLIC role
-- Status: PREPARED, NOT EXECUTED. Run only with your approval, in Snowsight, as ACCOUNTADMIN.
--
-- Why: every Snowflake role inherits PUBLIC. On this trial account PUBLIC holds Cortex access
-- (USE AI FUNCTIONS and SNOWFLAKE.CORTEX_USER, both on PUBLIC by default) and
-- SNOWFLAKE_LEARNING_ROLE (OPERATE on SNOWFLAKE_LEARNING_WH, which no resource monitor covers).
-- REVORA_API_READER inherits all three. Revora's fixed queries cannot use them; a stolen service
-- key could.
--
-- Impact (measured; docs/SNOWFLAKE_RECONCILIATION.md §9): the account has 3 users (you and the
-- two Revora service users). ACCOUNTADMIN keeps USE AI FUNCTIONS (its own direct grant) and its
-- model roles. Step 2 makes sure it keeps CORTEX_USER. The learning database is empty and owned
-- by ACCOUNTADMIN.
-- Rollback: GRANT USE AI FUNCTIONS ON ACCOUNT TO ROLE PUBLIC;
--           GRANT DATABASE ROLE SNOWFLAKE.CORTEX_USER TO ROLE PUBLIC;
--           GRANT ROLE SNOWFLAKE_LEARNING_ROLE TO ROLE PUBLIC;
-- Sources: https://docs.snowflake.com/en/user-guide/snowflake-cortex/aisql-privileges-and-access
-- =====================================================================
USE ROLE ACCOUNTADMIN;

-- 1 · Before: the grants on PUBLIC.
SHOW GRANTS TO ROLE PUBLIC;

-- 2 · Keep the administrator's Cortex access as it is (a no-op if ACCOUNTADMIN already has it).
GRANT DATABASE ROLE SNOWFLAKE.CORTEX_USER TO ROLE ACCOUNTADMIN;

-- 3 · Remove the three inherited grants from PUBLIC.
REVOKE USE AI FUNCTIONS ON ACCOUNT FROM ROLE PUBLIC;
REVOKE DATABASE ROLE SNOWFLAKE.CORTEX_USER FROM ROLE PUBLIC;
REVOKE ROLE SNOWFLAKE_LEARNING_ROLE FROM ROLE PUBLIC;

-- 4 · After: none of the three may appear on PUBLIC. CORTEX_USER is listed for ACCOUNTADMIN.
SHOW GRANTS TO ROLE PUBLIC;
SHOW GRANTS TO ROLE ACCOUNTADMIN;
