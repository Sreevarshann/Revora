-- =====================================================================
-- REVORA · Discovery batch 001 · READ-ONLY
-- Run in Snowsight (Projects » Workspaces / Worksheets), one section at a time.
-- Contains NO CREATE / ALTER / GRANT / CALL / INSERT / DROP statements.
-- Paste results (or screenshots) back into the Revora session.
-- Do not paste: passwords, keys, tokens, or your full account URL if you prefer
--   to keep it private (region + edition are enough).
-- =====================================================================

-- ---------------------------------------------------------------------
-- SECTION A — Identity & context (metadata only)
-- Context functions; if Snowsight resumes a warehouse for this,
-- the cost is at most a 60-second X-Small minimum.
-- ---------------------------------------------------------------------
SELECT CURRENT_REGION()         AS region,
       CURRENT_ACCOUNT()        AS account_locator,
       CURRENT_ROLE()           AS role,
       CURRENT_AVAILABLE_ROLES() AS available_roles,
       CURRENT_WAREHOUSE()      AS warehouse,
       CURRENT_VERSION()        AS snowflake_version;

-- ---------------------------------------------------------------------
-- SECTION B — Existing objects (SHOW = metadata, no warehouse needed)
-- Tells us what the trial pre-created (e.g. COMPUTE_WH) and its settings.
-- ---------------------------------------------------------------------
SHOW WAREHOUSES;            -- note: size, auto_suspend, state, resource_monitor
SHOW DATABASES;
SHOW RESOURCE MONITORS;     -- needs ACCOUNTADMIN to see all
SHOW ROLES;

-- ---------------------------------------------------------------------
-- SECTION C — Cortex / AI configuration
-- ---------------------------------------------------------------------
SHOW PARAMETERS LIKE 'CORTEX_ENABLED_CROSS_REGION' IN ACCOUNT;
SHOW PARAMETERS LIKE 'ENABLE_CORTEX_ANALYST'      IN ACCOUNT;
SHOW PARAMETERS LIKE 'CORTEX_MCP_SERVER_FORCE_SQL_EXEC_READ_ONLY' IN ACCOUNT;
SHOW PARAMETERS LIKE 'STATEMENT_TIMEOUT_IN_SECONDS' IN ACCOUNT;
-- If any of the above errors with "invalid parameter", that itself is a finding — report it.

-- ---------------------------------------------------------------------
-- SECTION D — Do the new object types exist in this account?
-- An empty result = supported but none created (good).
-- A syntax/"unsupported" error = feature not available here (report it).
-- ---------------------------------------------------------------------
SHOW SEMANTIC VIEWS IN ACCOUNT;
SHOW CORTEX SEARCH SERVICES IN ACCOUNT;
SHOW AGENTS IN ACCOUNT;
SHOW MCP SERVERS IN ACCOUNT;

-- ---------------------------------------------------------------------
-- SECTION E — Does the Ossie interop procedure exist? (metadata lookup only;
-- does NOT call it)
-- ---------------------------------------------------------------------
SHOW USER PROCEDURES LIKE '%OSSIE%' IN ACCOUNT;   -- expected empty (system procs aren't user procs)
DESCRIBE FUNCTION SYSTEM$READ_OSSIE_YAML_FROM_SEMANTIC_VIEW(VARCHAR);
-- If DESCRIBE errors, that is fine — report the exact message; we will
-- confirm availability in Phase 2 with a tiny, approved test instead.

-- ---------------------------------------------------------------------
-- SECTION F — Usage history so far (OPTIONAL — uses the warehouse briefly).
-- ACCOUNT_USAGE requires ACCOUNTADMIN (or IMPORTED PRIVILEGES on SNOWFLAKE).
-- Latency up to ~3 hours. Expected near-zero on a fresh trial.
-- ---------------------------------------------------------------------
SELECT service_type,
       ROUND(SUM(credits_used), 4) AS credits_used
FROM   SNOWFLAKE.ACCOUNT_USAGE.METERING_DAILY_HISTORY
WHERE  usage_date >= DATEADD(day, -30, CURRENT_DATE())
GROUP  BY service_type
ORDER  BY credits_used DESC;

-- =====================================================================
-- SECTION G — UI checks in Snowsight (no SQL). Please report each:
--   G1. Admin » Billing (or Cost Management): edition (Standard/Enterprise/
--       Business Critical), cloud + region, remaining trial balance/credits,
--       trial end date, whether a payment method is on file.
--   G2. Catalog » is "Business Ontology" listed? (yes / no / greyed out)
--   G3. AI & ML menu: are Cortex Search, Agents, Snowflake CoWork
--       (formerly Snowflake Intelligence) visible? Any "AI features are
--       disabled for trial accounts" banner?
--   G4. Admin » Cost Management » Budgets: is the account budget available?
-- =====================================================================
