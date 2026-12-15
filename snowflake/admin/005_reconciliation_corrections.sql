-- =====================================================================
-- REVORA · Admin script 005 · Reconciliation corrections (Mission 8)
-- Status: PREPARED, NOT EXECUTED. Requires the owner's approval.
-- Derived from the read-only live inspection of 2026-12-14
-- (docs/SNOWFLAKE_RECONCILIATION.md lists the query IDs behind each finding).
--
-- Only corrections for verified gaps. Every statement is idempotent:
-- GRANT repeats are no-ops, ALTER USER SET is a set, and the resource monitor block checks the live
-- state before it creates or attaches anything. Nothing is dropped, replaced or revoked, and no
-- existing object is overwritten.
--
-- Not included (separate, already-prepared steps): the batch 003 rehearsal worksheet, the backend
-- service role (010), Section D (not authorised), and cleanup of the temporary REVORA_RECON_RO.
-- =====================================================================

-- A · REVORA_DEV_ROLE cannot be activated by your user.
--     Verified cause: the role was never granted to any user or role. Your user holds only
--     ACCOUNTADMIN, ORGADMIN and PUBLIC (plus REVORA_RECON_RO since today). The user name is the
--     lowercase identifier containing a dot. Unquoted identifiers are upper-cased and cannot
--     contain a dot, so the unquoted name cannot resolve to this user. That is
--     the most likely cause of the earlier object-not-found errors; the failed statements
--     themselves were not readable (QUERY_HISTORY is outside the inspection role). The quoted
--     form was proven today: GRANT ROLE REVORA_RECON_RO TO USER "<that name>" took effect.
--     The role is also orphaned (not under SYSADMIN), against Snowflake's recommended hierarchy.
USE ROLE SECURITYADMIN;
-- The quoted user name is built from CURRENT_USER() (embedded quotes doubled), so no personal
-- identifier is stored in this public repository and the name cannot be mistyped. Run this
-- script while logged in as the user who should receive the role.
EXECUTE IMMEDIATE $$
DECLARE
  me VARCHAR DEFAULT CURRENT_USER();
BEGIN
  EXECUTE IMMEDIATE 'GRANT ROLE REVORA_DEV_ROLE TO USER "' || REPLACE(me, '"', '""') || '"';
  RETURN 'granted REVORA_DEV_ROLE to user ' || me;
END;
$$;
GRANT ROLE REVORA_DEV_ROLE TO ROLE SYSADMIN;
-- You reported this grant as done. SNOWFLAKE.ACCOUNT_USAGE did not show it at inspection time
-- (that view can lag by up to 2 hours), so it is restated here. Repeating it is a no-op.
GRANT CREATE SEMANTIC VIEW ON SCHEMA REVORA_DB.QUALITY TO ROLE REVORA_DEV_ROLE;

-- B · Your user's default warehouse is COMPUTE_WH, which does not exist in this account
--     (live warehouses: REVORA_DEV_WH, SNOWFLAKE_LEARNING_WH, SYSTEM$STREAMLIT_NOTEBOOK_WH).
USE ROLE ACCOUNTADMIN;
EXECUTE IMMEDIATE $$
DECLARE
  me VARCHAR DEFAULT CURRENT_USER();
BEGIN
  EXECUTE IMMEDIATE 'ALTER USER "' || REPLACE(me, '"', '""') || '" SET DEFAULT_WAREHOUSE = REVORA_DEV_WH';
  RETURN 'default warehouse of ' || me || ' set to REVORA_DEV_WH';
END;
$$;

-- C · Cost guard. PROJECT_STATE recorded resource monitor REVORA_DEV_MONITOR on REVORA_DEV_WH,
--     but SHOW WAREHOUSES reports resource_monitor = null for REVORA_DEV_WH. The quota below is a
--     PROPOSED value (5 credits per month, suspend at 100%) and needs your explicit approval.
--     The block never replaces an existing monitor or an existing attachment.
EXECUTE IMMEDIATE $$
DECLARE
  qid VARCHAR; monitors NUMBER; attached VARCHAR; created VARCHAR DEFAULT 'existing monitor kept';
  attach VARCHAR DEFAULT 'existing attachment kept';
BEGIN
  SHOW RESOURCE MONITORS LIKE 'REVORA_DEV_MONITOR';
  qid := SQLID;
  SELECT COUNT(*) INTO :monitors FROM TABLE(RESULT_SCAN(:qid));
  IF (monitors = 0) THEN
    CREATE RESOURCE MONITOR IF NOT EXISTS REVORA_DEV_MONITOR
      WITH CREDIT_QUOTA = 5 FREQUENCY = MONTHLY START_TIMESTAMP = IMMEDIATELY
      TRIGGERS ON 75 PERCENT DO NOTIFY ON 100 PERCENT DO SUSPEND ON 110 PERCENT DO SUSPEND_IMMEDIATE;
    created := 'created REVORA_DEV_MONITOR (5 credits/month)';
  END IF;
  SHOW WAREHOUSES LIKE 'REVORA_DEV_WH';
  qid := SQLID;
  SELECT MAX("resource_monitor") INTO :attached FROM TABLE(RESULT_SCAN(:qid));
  IF (attached IS NULL OR attached IN ('null', '')) THEN
    ALTER WAREHOUSE REVORA_DEV_WH SET RESOURCE_MONITOR = REVORA_DEV_MONITOR;
    attach := 'attached REVORA_DEV_MONITOR to REVORA_DEV_WH';
  ELSE
    attach := 'REVORA_DEV_WH already uses ' || attached;
  END IF;
  RETURN created || '; ' || attach;
END;
$$;

-- D · Verification (read-only). Expected: REVORA_DEV_ROLE among the session's available roles;
--     CREATE SEMANTIC VIEW on QUALITY in the role's grants; REVORA_DEV_WH with a resource monitor.
SELECT CURRENT_USER() AS user_name, ARRAY_CONTAINS('REVORA_DEV_ROLE'::VARIANT, PARSE_JSON(CURRENT_AVAILABLE_ROLES())) AS dev_role_available;
SHOW GRANTS TO ROLE REVORA_DEV_ROLE;
SHOW WAREHOUSES LIKE 'REVORA_DEV_WH';
