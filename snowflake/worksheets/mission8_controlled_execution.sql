-- =====================================================================
-- REVORA · Mission 8 controlled live execution (worksheet revision m8-r1)
-- One Snowsight worksheet, run top to bottom with "Run All" by the account owner, ONCE,
-- as ACCOUNTADMIN. ACCOUNTADMIN is used only here, for this one-time run: it is the only
-- role that can create and attach a resource monitor, and it owns REVORA_DB and its schemas.
-- The Revora backend never uses this role (see admin/010_revora_api_readonly_service_user.sql).
--
-- Run All design: no step raises an error. Every scripted step records PASS / FAIL / ERROR /
-- BLOCKED in the append-only test log and returns text. Each step that changes anything checks
-- its prerequisites in that log first, so one failed gate makes every later step record BLOCKED
-- instead of acting. The LAST statement returns one consolidated report grid.
--
-- What it does, in order:
--   S0   session context: ACCOUNTADMIN, REVORA_DEV_WH, query tag, statement timeout
--   M01  approved cost guard: resource monitor REVORA_DEV_MONITOR, 5 credits per calendar
--        month, NOTIFY at 75 %, SUSPEND at 100 % (CREATE ... IF NOT EXISTS; never replaced)
--   C01  attaches REVORA_DEV_MONITOR to REVORA_DEV_WH only if the warehouse has no monitor,
--        refuses to touch a warehouse attached to a different monitor, verifies the result
--   P00  preflight: role, registry row and SHA-256 (byte-identical to Git), protected and
--        existing semantic views, DDL fingerprint of SERVICE_HEALTH, rehearsal-target owner
--   V00  protected-view baseline (refreshed)       } same logic as batch 003-r1
--   V01  source-data contract on CORE.INCIDENTS    } (refreshed source baseline)
--   V02  rehearsal import → REVORA_DB.QUALITY.OSSIE_RT_SERVICE_HEALTH_V2 only
--        (gates: latest C01, P00 and V01 PASS; registry hash recomputed)
--   V03  all 8 metrics are native
--   V04  all 8 metrics equal a direct query on CORE.INCIDENTS AND equal the documented
--        vector total/unresolved/resolved/critical/high/medium/low/unresolved_critical
--        = 5/4/1/2/1/1/1/2
--   V05  reconciliation with SEMANTICS.SERVICE_HEALTH
--   R01  every pre-existing semantic view unchanged; protected views unchanged since the
--        original 2026-12-10 V00 baseline
--   RPT  consolidated report (read-only): 9 checks, VERIFIED only if all 9 passed
--
-- Corrections from admin/005_reconciliation_corrections.sql that are included: the resource
-- monitor only (owner-approved: 5 credits, 75 % NOTIFY, 100 % SUSPEND). Not included, because
-- this run does not need them: granting REVORA_DEV_ROLE to a user or to SYSADMIN, the QUALITY
-- CREATE SEMANTIC VIEW grant (ACCOUNTADMIN owns QUALITY), and the default-warehouse change.
--
-- NOT RUN: Section B (the registry row exists; P00 verifies it), Section D (promotion into
-- SEMANTICS) and Section E. No DROP, no GRANT, no CREATE OR REPLACE, no user or role change,
-- no writes to CORE, ONTOLOGY or SEMANTICS. The only ALTER statements: ALTER SESSION, and one
-- ALTER WAREHOUSE ... SET RESOURCE_MONITOR inside C01 (only when the warehouse has none).
-- Writes: the resource monitor and its attachment; rows in GOVERNANCE.OSSIE_RT_TEST_LOG
-- (batch_version '003-r1' for V00–V05 so the existing Section D gates and the Revora backend
-- read them; '003-r1-ws' for P00/R01; 'm8-ws' for C01); and the one Revora-owned rehearsal
-- view QUALITY.OSSIE_RT_SERVICE_HEALTH_V2, which the Ossie import procedure replaces if it
-- already exists (documented Snowflake behaviour).
--
-- What the resource monitor does NOT cover (Snowflake documentation, resource monitors):
--   * serverless features and AI services (Cortex), which need a budget instead;
--   * any other warehouse (SNOWFLAKE_LEARNING_WH, SYSTEM$STREAMLIT_NOTEBOOK_WH);
--   * cloud services: counted toward the quota, but never suspended by a monitor;
--   * SUSPEND lets running statements finish, so usage can end slightly above 5 credits;
--   * NOTIFY emails only account administrators who verified their email address and turned on
--     resource-monitor notifications in their Snowsight profile (off by default).
--
-- Differences from 003-r1 Section C (owner-approved review recommendations, Mission 8):
--   * V02 refuses a missing registry row explicitly, recomputes SHA2(yaml_text) and requires
--     it to equal both the stored hash and the hash of the Git file.
--   * V02 also requires the latest C01 and P00 to have passed.
--   * V04 also requires the exact documented vector, not only CORE equality.
--   * V05 doubles embedded double quotes in metric identifiers.
--   * Failures are logged and returned as text instead of raised (Run All design).
-- Source of truth for the model: semantic/service_health_v2.ossie.yaml
-- Expected registry SHA-256: ac7bfc9fce0d0f2a45d2a41f4b806632a9724cb572bfdd0722183604197f7b84
-- =====================================================================

-- S0 · Session context (this session only)
USE ROLE ACCOUNTADMIN;
USE WAREHOUSE REVORA_DEV_WH;
ALTER SESSION SET QUERY_TAG = 'revora-mission8-controlled-execution-m8-r1';
ALTER SESSION SET STATEMENT_TIMEOUT_IN_SECONDS = 600;

-- M01 · Approved cost guard. IF NOT EXISTS: an existing monitor of this name is never
--       replaced; C01 then verifies its quota and frequency and fails if they differ.
CREATE RESOURCE MONITOR IF NOT EXISTS REVORA_DEV_MONITOR WITH
  CREDIT_QUOTA = 5
  FREQUENCY = MONTHLY
  START_TIMESTAMP = IMMEDIATELY
  TRIGGERS ON 75 PERCENT DO NOTIFY
           ON 100 PERCENT DO SUSPEND;

-- C01 · Attach REVORA_DEV_MONITOR to REVORA_DEV_WH only if the warehouse has no monitor, then
--       verify. SHOW WAREHOUSES reports an unattached warehouse as the text 'null' (observed live).
--       Columns are read through OBJECT_CONSTRUCT(*) so an unexpected column name yields a FAIL
--       with the full row in the log rather than a compilation error.
EXECUTE IMMEDIATE $$
DECLARE
  qid VARCHAR; mon_n NUMBER; quota FLOAT; freq VARCHAR; mon_json VARCHAR;
  wh_n NUMBER; rm_before VARCHAR; rm_after VARCHAR; attach_action VARCHAR DEFAULT 'none';
  detail VARCHAR; err VARCHAR;
BEGIN
  SHOW RESOURCE MONITORS LIKE 'REVORA_DEV_MONITOR';
  qid := SQLID;
  SELECT COUNT(*), MAX(TRY_TO_DOUBLE(GET(OBJECT_CONSTRUCT(*), 'credit_quota')::VARCHAR)),
         MAX(GET(OBJECT_CONSTRUCT(*), 'frequency')::VARCHAR), MAX(TO_JSON(OBJECT_CONSTRUCT(*)))
    INTO :mon_n, :quota, :freq, :mon_json
    FROM TABLE(RESULT_SCAN(:qid));
  SHOW WAREHOUSES LIKE 'REVORA_DEV_WH';
  qid := SQLID;
  SELECT COUNT(*), MAX(GET(OBJECT_CONSTRUCT(*), 'resource_monitor')::VARCHAR)
    INTO :wh_n, :rm_before
    FROM TABLE(RESULT_SCAN(:qid));
  detail := 'monitor_rows=' || mon_n || ' credit_quota=' || COALESCE(TO_VARCHAR(quota), '<none>') ||
            ' frequency=' || COALESCE(freq, '<none>') || ' warehouse_rows=' || wh_n ||
            ' resource_monitor_before=' || COALESCE(rm_before, '<none>');
  IF (mon_n <> 1 OR wh_n <> 1 OR quota IS DISTINCT FROM 5 OR UPPER(freq) IS DISTINCT FROM 'MONTHLY') THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT 'm8-ws', 'C01', 'Resource monitor attached', 'FAIL',
             'monitor or warehouse not as approved; nothing attached | ' || :detail || ' | monitor=' || COALESCE(:mon_json, '<none>');
    RETURN 'C01 FAIL: ' || detail;
  END IF;
  IF (rm_before IS NULL OR rm_before = '' OR LOWER(rm_before) = 'null') THEN
    EXECUTE IMMEDIATE 'ALTER WAREHOUSE REVORA_DEV_WH SET RESOURCE_MONITOR = REVORA_DEV_MONITOR';
    attach_action := 'attached';
  ELSEIF (UPPER(rm_before) <> 'REVORA_DEV_MONITOR') THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT 'm8-ws', 'C01', 'Resource monitor attached', 'FAIL',
             'warehouse already uses a different monitor; left unchanged | ' || :detail;
    RETURN 'C01 FAIL: warehouse already uses ' || rm_before || '; left unchanged';
  ELSE
    attach_action := 'already attached';
  END IF;
  SHOW WAREHOUSES LIKE 'REVORA_DEV_WH';
  qid := SQLID;
  SELECT MAX(GET(OBJECT_CONSTRUCT(*), 'resource_monitor')::VARCHAR) INTO :rm_after FROM TABLE(RESULT_SCAN(:qid));
  detail := 'action=' || attach_action || ' ' || detail || ' resource_monitor_after=' || COALESCE(rm_after, '<none>') ||
            ' | monitor=' || COALESCE(mon_json, '<none>');
  IF (UPPER(rm_after) IS DISTINCT FROM 'REVORA_DEV_MONITOR') THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT 'm8-ws', 'C01', 'Resource monitor attached', 'FAIL', :detail;
    RETURN 'C01 FAIL: ' || detail;
  END IF;
  INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
    SELECT 'm8-ws', 'C01', 'Resource monitor attached', 'PASS', :detail;
  RETURN 'C01 PASS: ' || detail;
EXCEPTION
  WHEN OTHER THEN
    err := SQLERRM;
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT 'm8-ws', 'C01', 'Resource monitor attached', 'ERROR', :err;
    RETURN 'C01 ERROR: ' || err;
END;
$$;

-- P00 · Preflight (read-only apart from one log row)
EXECUTE IMMEDIATE $$
DECLARE
  expected_sha VARCHAR DEFAULT 'ac7bfc9fce0d0f2a45d2a41f4b806632a9724cb572bfdd0722183604197f7b84';
  role_now VARCHAR; reg_rows NUMBER; stored_sha VARCHAR; actual_sha VARCHAR;
  qid VARCHAR; sh NUMBER; sh_test NUMBER; target_n NUMBER; target_owner VARCHAR;
  snap VARCHAR; ddl_sha VARCHAR; problems VARCHAR DEFAULT ''; detail VARCHAR; err VARCHAR;
BEGIN
  role_now := CURRENT_ROLE();
  SELECT COUNT(*), MAX(yaml_sha256), MAX(SHA2(yaml_text, 256))
    INTO :reg_rows, :stored_sha, :actual_sha
    FROM REVORA_DB.GOVERNANCE.OSSIE_MODEL_REGISTRY
    WHERE model_name = 'SERVICE_HEALTH_V2' AND model_revision = '003-r1';
  SHOW SEMANTIC VIEWS IN DATABASE REVORA_DB;
  qid := SQLID;
  SELECT COUNT_IF("name" = 'SERVICE_HEALTH' AND "schema_name" = 'SEMANTICS'),
         COUNT_IF("name" = 'SERVICE_HEALTH_OSSIE_TEST'),
         COUNT_IF("name" = 'OSSIE_RT_SERVICE_HEALTH_V2' AND "schema_name" = 'QUALITY'),
         MAX(IFF("name" = 'OSSIE_RT_SERVICE_HEALTH_V2' AND "schema_name" = 'QUALITY', "owner", NULL)),
         LISTAGG(IFF("name" = 'OSSIE_RT_SERVICE_HEALTH_V2' AND "schema_name" = 'QUALITY', NULL,
                     "schema_name" || '.' || "name" || '=' || TO_VARCHAR("created_on", 'YYYY-MM-DD HH24:MI:SS.FF9 TZHTZM')), ';')
           WITHIN GROUP (ORDER BY "schema_name", "name")
    INTO :sh, :sh_test, :target_n, :target_owner, :snap
    FROM TABLE(RESULT_SCAN(:qid));
  ddl_sha := (SELECT SHA2(GET_DDL('SEMANTIC VIEW', 'REVORA_DB.SEMANTICS.SERVICE_HEALTH'), 256));
  IF (role_now <> 'ACCOUNTADMIN') THEN problems := problems || 'role=' || role_now || ' '; END IF;
  IF (reg_rows <> 1) THEN problems := problems || 'registry_rows=' || reg_rows || ' '; END IF;
  IF (stored_sha IS DISTINCT FROM expected_sha) THEN problems := problems || 'stored_sha_not_git '; END IF;
  IF (actual_sha IS DISTINCT FROM stored_sha) THEN problems := problems || 'registry_text_hash_mismatch '; END IF;
  IF (sh <> 1) THEN problems := problems || 'SERVICE_HEALTH_rows=' || sh || ' '; END IF;
  IF (sh_test <> 1) THEN problems := problems || 'SERVICE_HEALTH_OSSIE_TEST_rows=' || sh_test || ' '; END IF;
  IF (target_n > 0 AND target_owner IS DISTINCT FROM 'ACCOUNTADMIN') THEN
    problems := problems || 'rehearsal_view_owned_by=' || COALESCE(target_owner, '<null>') || ' ';
  END IF;
  detail := 'role=' || role_now || ' registry_sha256=' || COALESCE(stored_sha, '<none>') ||
            ' service_health_ddl_sha256=' || COALESCE(ddl_sha, '<none>') || ' views=' || COALESCE(snap, '<none>');
  IF (problems <> '') THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1-ws', 'P00', 'Rehearsal preflight', 'FAIL', 'problems: ' || :problems || '| ' || :detail;
    RETURN 'P00 FAIL: ' || problems;
  END IF;
  INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
    SELECT '003-r1-ws', 'P00', 'Rehearsal preflight', 'PASS', :detail;
  RETURN 'P00 PASS: ' || detail;
EXCEPTION
  WHEN OTHER THEN
    err := SQLERRM;
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1-ws', 'P00', 'Rehearsal preflight', 'ERROR', :err;
    RETURN 'P00 ERROR: ' || err;
END;
$$;

-- V00 · Baseline of both protected views (same check and detail format as 003-r1)
EXECUTE IMMEDIATE $$
DECLARE
  n NUMBER; snap VARCHAR; qid VARCHAR; err VARCHAR;
BEGIN
  SHOW SEMANTIC VIEWS IN DATABASE REVORA_DB;
  qid := SQLID;
  SELECT COUNT_IF("name" = 'SERVICE_HEALTH' AND "schema_name" = 'SEMANTICS'),
         LISTAGG("schema_name" || '.' || "name" || '=' || TO_VARCHAR("created_on", 'YYYY-MM-DD HH24:MI:SS.FF9 TZHTZM'), ';')
           WITHIN GROUP (ORDER BY "schema_name", "name")
    INTO :n, :snap
    FROM TABLE(RESULT_SCAN(:qid)) WHERE "name" IN ('SERVICE_HEALTH', 'SERVICE_HEALTH_OSSIE_TEST');
  IF (n <> 1) THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1', 'V00', 'Protected views baseline', 'FAIL', 'SERVICE_HEALTH rows: ' || :n;
    RETURN 'V00 FAIL: SERVICE_HEALTH rows: ' || n;
  END IF;
  INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
    SELECT '003-r1', 'V00', 'Protected views baseline', 'PASS', :snap;
  RETURN 'V00 PASS: ' || snap;
EXCEPTION
  WHEN OTHER THEN
    err := SQLERRM;
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1', 'V00', 'Protected views baseline', 'ERROR', :err;
    RETURN 'V00 ERROR: ' || err;
END;
$$;

-- V01 · Source data contract for CORE.INCIDENTS (same check as 003-r1; read-only on CORE)
EXECUTE IMMEDIATE $$
DECLARE
  cols NUMBER; ts_ok NUMBER; t NUMBER; ids NUMBER; null_ids NUMBER; u NUMBER;
  bad_sev VARCHAR; bad_status VARCHAR; statuses VARCHAR; detail VARCHAR; err VARCHAR;
BEGIN
  SELECT COUNT_IF(column_name IN ('INCIDENT_ID', 'APPLICATION_ID', 'SEVERITY', 'STATUS', 'OPENED_AT')),
         COUNT_IF(column_name = 'OPENED_AT' AND data_type IN ('DATE', 'TIMESTAMP_NTZ', 'TIMESTAMP_LTZ', 'TIMESTAMP_TZ'))
    INTO :cols, :ts_ok
    FROM REVORA_DB.INFORMATION_SCHEMA.COLUMNS
    WHERE table_schema = 'CORE' AND table_name = 'INCIDENTS';
  SELECT COUNT(*), COUNT(DISTINCT incident_id), COUNT_IF(incident_id IS NULL),
         SUM(CASE WHEN UPPER(status) IN ('RESOLVED', 'CLOSED') THEN 0 ELSE 1 END),
         LISTAGG(DISTINCT IFF(severity IS NULL OR UPPER(severity) NOT IN ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW'), COALESCE(severity, '<null>'), NULL), ','),
         LISTAGG(DISTINCT IFF(status IS NULL OR UPPER(status) NOT IN ('OPEN', 'NEW', 'ACKNOWLEDGED', 'ASSIGNED', 'INVESTIGATING', 'IDENTIFIED',
                                                    'IN_PROGRESS', 'MITIGATED', 'MONITORING', 'ON_HOLD', 'RESOLVED', 'CLOSED'),
                              COALESCE(status, '<null>'), NULL), ','),
         LISTAGG(DISTINCT status, ',')
    INTO :t, :ids, :null_ids, :u, :bad_sev, :bad_status, :statuses
    FROM REVORA_DB.CORE.INCIDENTS;
  detail := 'columns=' || cols || '/5 opened_at_temporal=' || ts_ok || ' rows=' || t || ' distinct_ids=' || ids ||
            ' null_ids=' || null_ids || ' unresolved=' || u || ' statuses=[' || COALESCE(statuses, '') || ']' ||
            ' unexpected_severity=[' || COALESCE(bad_sev, '') || '] unexpected_status=[' || COALESCE(bad_status, '') || ']';
  IF (cols <> 5 OR ts_ok <> 1 OR ids <> t OR null_ids <> 0 OR t <> 5 OR u <> 4
      OR COALESCE(bad_sev, '') <> '' OR COALESCE(bad_status, '') <> '') THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1', 'V01', 'Source data contract', 'FAIL', :detail;
    RETURN 'V01 FAIL: ' || detail;
  END IF;
  INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
    SELECT '003-r1', 'V01', 'Source data contract', 'PASS', :detail;
  RETURN 'V01 PASS: ' || detail;
EXCEPTION
  WHEN OTHER THEN
    err := SQLERRM;
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1', 'V01', 'Source data contract', 'ERROR', :err;
    RETURN 'V01 ERROR: ' || err;
END;
$$;

-- V02 · Rehearsal import into REVORA_DB.QUALITY only (registered YAML renamed
--       SERVICE_HEALTH_V2 → OSSIE_RT_SERVICE_HEALTH_V2). Gates: latest C01, P00 and V01 PASS,
--       exactly one registry row whose recomputed hash equals the stored hash and the Git hash.
EXECUTE IMMEDIATE $$
DECLARE
  expected_sha VARCHAR DEFAULT 'ac7bfc9fce0d0f2a45d2a41f4b806632a9724cb572bfdd0722183604197f7b84';
  c_ok NUMBER; p_ok NUMBER; v_ok NUMBER; reg_rows NUMBER; y VARCHAR; sha VARCHAR; renamed VARCHAR; err VARCHAR;
BEGIN
  SELECT COUNT_IF(status = 'PASS') INTO :c_ok FROM (
    SELECT status FROM REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG
    WHERE batch_version = 'm8-ws' AND test_id = 'C01'
    QUALIFY ROW_NUMBER() OVER (ORDER BY run_at DESC) = 1);
  SELECT COUNT_IF(status = 'PASS') INTO :p_ok FROM (
    SELECT status FROM REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG
    WHERE batch_version = '003-r1-ws' AND test_id = 'P00'
    QUALIFY ROW_NUMBER() OVER (ORDER BY run_at DESC) = 1);
  SELECT COUNT_IF(status = 'PASS') INTO :v_ok FROM (
    SELECT status FROM REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG
    WHERE batch_version = '003-r1' AND test_id = 'V01'
    QUALIFY ROW_NUMBER() OVER (ORDER BY run_at DESC) = 1);
  IF (c_ok = 0 OR p_ok = 0 OR v_ok = 0) THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1', 'V02', 'Rehearsal import (QUALITY)', 'BLOCKED',
             'C01 pass=' || :c_ok || ' P00 pass=' || :p_ok || ' V01 pass=' || :v_ok;
    RETURN 'V02 BLOCKED: C01 pass=' || c_ok || ' P00 pass=' || p_ok || ' V01 pass=' || v_ok;
  END IF;
  SELECT COUNT(*), MAX(yaml_text), MAX(yaml_sha256) INTO :reg_rows, :y, :sha
    FROM REVORA_DB.GOVERNANCE.OSSIE_MODEL_REGISTRY
    WHERE model_name = 'SERVICE_HEALTH_V2' AND model_revision = '003-r1';
  IF (reg_rows <> 1 OR y IS NULL OR sha IS DISTINCT FROM expected_sha OR SHA2(y, 256) IS DISTINCT FROM sha) THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1', 'V02', 'Rehearsal import (QUALITY)', 'FAIL',
             'registry guard failed: rows=' || :reg_rows || ' stored=' || COALESCE(:sha, '<none>');
    RETURN 'V02 FAIL: registry guard failed (rows=' || reg_rows || ')';
  END IF;
  renamed := REGEXP_REPLACE(y, 'SERVICE_HEALTH_V2', 'OSSIE_RT_SERVICE_HEALTH_V2', 1, 0, 'i');
  IF (renamed IS NULL OR REGEXP_COUNT(renamed, '^[ -]*name:[ ]*"?OSSIE_RT_SERVICE_HEALTH_V2"?[ ]*$', 1, 'm') <> 1) THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1', 'V02', 'Rehearsal import (QUALITY)', 'FAIL', 'rename guard failed; sha256=' || :sha;
    RETURN 'V02 FAIL: rename guard failed';
  END IF;
  CALL SYSTEM$CREATE_SEMANTIC_VIEW_FROM_OSSIE_YAML('REVORA_DB.QUALITY', :renamed);
  INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
    SELECT '003-r1', 'V02', 'Rehearsal import (QUALITY)', 'PASS',
           'imported QUALITY.OSSIE_RT_SERVICE_HEALTH_V2; yaml sha256=' || :sha || ' (recomputed, equals Git); ws m8-r1';
  RETURN 'V02 PASS: imported REVORA_DB.QUALITY.OSSIE_RT_SERVICE_HEALTH_V2 (yaml sha256 ' || sha || ')';
EXCEPTION
  WHEN OTHER THEN
    err := SQLERRM;
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1', 'V02', 'Rehearsal import (QUALITY)', 'ERROR', :err;
    RETURN 'V02 ERROR: ' || err;
END;
$$;

-- V03 · All 8 metrics are native METRIC / DERIVED_METRIC objects in the rehearsal view
EXECUTE IMMEDIATE $$
DECLARE
  ok NUMBER; n NUMBER; found VARCHAR; qid VARCHAR; detail VARCHAR; err VARCHAR;
BEGIN
  SELECT COUNT_IF(status = 'PASS') INTO :ok FROM (
    SELECT status FROM REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG
    WHERE batch_version = '003-r1' AND test_id = 'V02'
    QUALIFY ROW_NUMBER() OVER (ORDER BY run_at DESC) = 1);
  IF (ok = 0) THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1', 'V03', 'Rehearsal native metrics', 'BLOCKED', 'V02 not passed';
    RETURN 'V03 BLOCKED: V02 not passed';
  END IF;
  DESCRIBE SEMANTIC VIEW REVORA_DB.QUALITY.OSSIE_RT_SERVICE_HEALTH_V2;
  qid := SQLID;
  SELECT COUNT(DISTINCT UPPER("object_name")), LISTAGG(DISTINCT "object_kind" || ':' || "object_name", ', ')
    INTO :n, :found
    FROM TABLE(RESULT_SCAN(:qid))
    WHERE "object_kind" IN ('METRIC', 'DERIVED_METRIC')
      AND UPPER("object_name") IN ('TOTAL_INCIDENTS', 'UNRESOLVED_INCIDENTS', 'RESOLVED_INCIDENTS', 'CRITICAL_INCIDENTS',
                                   'HIGH_INCIDENTS', 'MEDIUM_INCIDENTS', 'LOW_INCIDENTS', 'UNRESOLVED_CRITICAL_INCIDENTS');
  detail := 'native=' || n || '/8 [' || COALESCE(found, '') || ']';
  IF (n <> 8) THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1', 'V03', 'Rehearsal native metrics', 'FAIL', :detail;
    RETURN 'V03 FAIL: ' || detail;
  END IF;
  INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
    SELECT '003-r1', 'V03', 'Rehearsal native metrics', 'PASS', :detail;
  RETURN 'V03 PASS: ' || detail;
EXCEPTION
  WHEN OTHER THEN
    err := SQLERRM;
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1', 'V03', 'Rehearsal native metrics', 'ERROR', :err;
    RETURN 'V03 ERROR: ' || err;
END;
$$;

-- V04 · Every rehearsal metric equals a direct query on CORE.INCIDENTS, invariants hold, and
--       the values equal the documented vector 5/4/1/2/1/1/1/2
EXECUTE IMMEDIATE $$
DECLARE
  ok NUMBER;
  t NUMBER; u NUMBER; r NUMBER; c NUMBER; h NUMBER; m NUMBER; l NUMBER; uc NUMBER;
  dt NUMBER; du NUMBER; dr NUMBER; dc NUMBER; dh NUMBER; dm NUMBER; dl NUMBER; duc NUMBER;
  detail VARCHAR; err VARCHAR;
BEGIN
  SELECT COUNT_IF(status = 'PASS') INTO :ok FROM (
    SELECT status FROM REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG
    WHERE batch_version = '003-r1' AND test_id = 'V02'
    QUALIFY ROW_NUMBER() OVER (ORDER BY run_at DESC) = 1);
  IF (ok = 0) THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1', 'V04', 'Rehearsal values vs CORE', 'BLOCKED', 'V02 not passed';
    RETURN 'V04 BLOCKED: V02 not passed';
  END IF;
  SELECT total_incidents, unresolved_incidents, resolved_incidents, critical_incidents,
         high_incidents, medium_incidents, low_incidents, unresolved_critical_incidents
    INTO :t, :u, :r, :c, :h, :m, :l, :uc
    FROM SEMANTIC_VIEW(REVORA_DB.QUALITY.OSSIE_RT_SERVICE_HEALTH_V2
      METRICS total_incidents, unresolved_incidents, resolved_incidents, critical_incidents,
              high_incidents, medium_incidents, low_incidents, unresolved_critical_incidents);
  -- Same CASE expressions as the V2 metrics (a NULL status counts as unresolved in both).
  SELECT COUNT(incident_id),
         SUM(CASE WHEN UPPER(status) IN ('RESOLVED', 'CLOSED') THEN 0 ELSE 1 END),
         SUM(CASE WHEN UPPER(status) IN ('RESOLVED', 'CLOSED') THEN 1 ELSE 0 END),
         SUM(CASE WHEN UPPER(severity) = 'CRITICAL' THEN 1 ELSE 0 END),
         SUM(CASE WHEN UPPER(severity) = 'HIGH' THEN 1 ELSE 0 END),
         SUM(CASE WHEN UPPER(severity) = 'MEDIUM' THEN 1 ELSE 0 END),
         SUM(CASE WHEN UPPER(severity) = 'LOW' THEN 1 ELSE 0 END),
         SUM(CASE WHEN UPPER(severity) = 'CRITICAL' AND COALESCE(UPPER(status), '') NOT IN ('RESOLVED', 'CLOSED') THEN 1 ELSE 0 END)
    INTO :dt, :du, :dr, :dc, :dh, :dm, :dl, :duc
    FROM REVORA_DB.CORE.INCIDENTS;
  detail := 'v2 total/unres/res/crit/high/med/low/unres_crit=' || t||'/'||u||'/'||r||'/'||c||'/'||h||'/'||m||'/'||l||'/'||uc ||
            ' core=' || dt||'/'||du||'/'||dr||'/'||dc||'/'||dh||'/'||dm||'/'||dl||'/'||duc;
  IF (t IS DISTINCT FROM dt OR u IS DISTINCT FROM du OR r IS DISTINCT FROM dr OR c IS DISTINCT FROM dc
      OR h IS DISTINCT FROM dh OR m IS DISTINCT FROM dm OR l IS DISTINCT FROM dl OR uc IS DISTINCT FROM duc
      OR t <> 5 OR u <> 4 OR (c + h + m + l) <> t OR (r + u) <> t
      OR r <> 1 OR c <> 2 OR h <> 1 OR m <> 1 OR l <> 1 OR uc <> 2) THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1', 'V04', 'Rehearsal values vs CORE', 'FAIL', :detail;
    RETURN 'V04 FAIL: ' || detail;
  END IF;
  INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
    SELECT '003-r1', 'V04', 'Rehearsal values vs CORE', 'PASS', :detail;
  RETURN 'V04 PASS: ' || detail;
EXCEPTION
  WHEN OTHER THEN
    err := SQLERRM;
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1', 'V04', 'Rehearsal values vs CORE', 'ERROR', 'NOT QUERYABLE OR TYPE ERROR: ' || :err;
    RETURN 'V04 ERROR: ' || err;
END;
$$;

-- V05 · Reconciliation with the original SERVICE_HEALTH (read-only on it). Queries every
--       SERVICE_HEALTH metric and requires the V2 total and unresolved values among them.
--       The detail lists every metric=value; a human confirms which metrics correspond.
EXECUTE IMMEDIATE $$
DECLARE
  ok NUMBER; qid VARCHAR; qid2 VARCHAR; q VARCHAR; v FLOAT; t NUMBER; u NUMBER;
  has_t BOOLEAN DEFAULT FALSE; has_u BOOLEAN DEFAULT FALSE; listing VARCHAR DEFAULT ''; detail VARCHAR; err VARCHAR;
BEGIN
  SELECT COUNT_IF(status = 'PASS') INTO :ok FROM (
    SELECT status FROM REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG
    WHERE batch_version = '003-r1' AND test_id = 'V04'
    QUALIFY ROW_NUMBER() OVER (ORDER BY run_at DESC) = 1);
  IF (ok = 0) THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1', 'V05', 'Reconcile with SERVICE_HEALTH', 'BLOCKED', 'V04 not passed';
    RETURN 'V05 BLOCKED: V04 not passed';
  END IF;
  SELECT total_incidents, unresolved_incidents INTO :t, :u
    FROM SEMANTIC_VIEW(REVORA_DB.QUALITY.OSSIE_RT_SERVICE_HEALTH_V2 METRICS total_incidents, unresolved_incidents);
  DESCRIBE SEMANTIC VIEW REVORA_DB.SEMANTICS.SERVICE_HEALTH;
  qid := SQLID;
  LET metrics_rs RESULTSET := (
    SELECT DISTINCT "object_kind" AS kind, "object_name" AS name, "parent_entity" AS parent
    FROM TABLE(RESULT_SCAN(:qid)) WHERE "object_kind" IN ('METRIC', 'DERIVED_METRIC'));
  LET metrics_cur CURSOR FOR metrics_rs;
  FOR rec IN metrics_cur DO
    q := 'SELECT * FROM SEMANTIC_VIEW(REVORA_DB.SEMANTICS.SERVICE_HEALTH METRICS ' ||
         IFF(rec.kind = 'METRIC' AND rec.parent IS NOT NULL, '"' || REPLACE(rec.parent, '"', '""') || '".', '') ||
         '"' || REPLACE(rec.name, '"', '""') || '")';
    EXECUTE IMMEDIATE :q;
    qid2 := SQLID;
    SELECT $1 INTO :v FROM TABLE(RESULT_SCAN(:qid2));
    listing := listing || rec.name || '=' || COALESCE(TO_VARCHAR(v), 'null') || '; ';
    IF (v = t) THEN has_t := TRUE; END IF;
    IF (v = u) THEN has_u := TRUE; END IF;
  END FOR;
  detail := 'v2 total=' || t || ' unresolved=' || u || ' | SERVICE_HEALTH: ' || listing;
  IF (NOT has_t OR NOT has_u) THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1', 'V05', 'Reconcile with SERVICE_HEALTH', 'FAIL', :detail;
    RETURN 'V05 FAIL: ' || detail;
  END IF;
  INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
    SELECT '003-r1', 'V05', 'Reconcile with SERVICE_HEALTH', 'PASS', :detail;
  RETURN 'V05 PASS: ' || detail;
EXCEPTION
  WHEN OTHER THEN
    err := SQLERRM;
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1', 'V05', 'Reconcile with SERVICE_HEALTH', 'ERROR', :err;
    RETURN 'V05 ERROR: ' || err;
END;
$$;

-- R01 · Nothing pre-existing changed. Recomputes the P00 fingerprint (role, registry hash,
--       SERVICE_HEALTH DDL hash, created_on of every semantic view except the rehearsal target)
--       and requires it to equal the latest P00 PASS. Also requires both protected views to be
--       unchanged since the ORIGINAL (earliest) V00 baseline. Runs whatever happened above.
EXECUTE IMMEDIATE $$
DECLARE
  before_ws VARCHAR; first_v00 VARCHAR; now_ws VARCHAR; now_v00 VARCHAR;
  role_now VARCHAR; stored_sha VARCHAR; ddl_sha VARCHAR; snap VARCHAR; qid VARCHAR; detail VARCHAR; err VARCHAR;
BEGIN
  SELECT MAX(detail) INTO :before_ws FROM (
    SELECT detail FROM REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG
    WHERE batch_version = '003-r1-ws' AND test_id = 'P00' AND status = 'PASS' ORDER BY run_at DESC LIMIT 1);
  SELECT MAX(detail) INTO :first_v00 FROM (
    SELECT detail FROM REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG
    WHERE batch_version = '003-r1' AND test_id = 'V00' AND status = 'PASS' ORDER BY run_at ASC LIMIT 1);
  IF (before_ws IS NULL OR first_v00 IS NULL) THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1-ws', 'R01', 'Pre-existing views unchanged', 'BLOCKED', 'no P00 PASS or no V00 baseline';
    RETURN 'R01 BLOCKED: no P00 PASS or no V00 baseline';
  END IF;
  role_now := CURRENT_ROLE();
  SELECT MAX(yaml_sha256) INTO :stored_sha FROM REVORA_DB.GOVERNANCE.OSSIE_MODEL_REGISTRY
    WHERE model_name = 'SERVICE_HEALTH_V2' AND model_revision = '003-r1';
  SHOW SEMANTIC VIEWS IN DATABASE REVORA_DB;
  qid := SQLID;
  SELECT LISTAGG(IFF("name" = 'OSSIE_RT_SERVICE_HEALTH_V2' AND "schema_name" = 'QUALITY', NULL,
                     "schema_name" || '.' || "name" || '=' || TO_VARCHAR("created_on", 'YYYY-MM-DD HH24:MI:SS.FF9 TZHTZM')), ';')
           WITHIN GROUP (ORDER BY "schema_name", "name"),
         LISTAGG(IFF("name" IN ('SERVICE_HEALTH', 'SERVICE_HEALTH_OSSIE_TEST'),
                     "schema_name" || '.' || "name" || '=' || TO_VARCHAR("created_on", 'YYYY-MM-DD HH24:MI:SS.FF9 TZHTZM'), NULL), ';')
           WITHIN GROUP (ORDER BY "schema_name", "name")
    INTO :snap, :now_v00
    FROM TABLE(RESULT_SCAN(:qid));
  ddl_sha := (SELECT SHA2(GET_DDL('SEMANTIC VIEW', 'REVORA_DB.SEMANTICS.SERVICE_HEALTH'), 256));
  now_ws := 'role=' || role_now || ' registry_sha256=' || COALESCE(stored_sha, '<none>') ||
            ' service_health_ddl_sha256=' || COALESCE(ddl_sha, '<none>') || ' views=' || COALESCE(snap, '<none>');
  detail := 'fingerprint_equal=' || IFF(now_ws = before_ws, 'yes', 'NO') ||
            ' protected_since_first_V00=' || IFF(now_v00 IS NOT DISTINCT FROM first_v00, 'yes', 'NO') ||
            ' | now: ' || now_ws || ' | first V00: ' || first_v00;
  IF (now_ws IS DISTINCT FROM before_ws OR now_v00 IS DISTINCT FROM first_v00) THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1-ws', 'R01', 'Pre-existing views unchanged', 'FAIL', :detail || ' | before: ' || :before_ws;
    RETURN 'R01 FAIL: ' || detail;
  END IF;
  INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
    SELECT '003-r1-ws', 'R01', 'Pre-existing views unchanged', 'PASS', :detail;
  RETURN 'R01 PASS: ' || detail;
EXCEPTION
  WHEN OTHER THEN
    err := SQLERRM;
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1-ws', 'R01', 'Pre-existing views unchanged', 'ERROR', :err;
    RETURN 'R01 ERROR: ' || err;
END;
$$;

-- RPT · Consolidated report (READ-ONLY). This is the grid Run All shows last.
--       Download it as CSV → snowflake/captures/m8/controlled_execution_report.csv
WITH latest AS (
  SELECT batch_version, test_id, test_name, status, detail, run_at, run_by_role
  FROM REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG
  WHERE (batch_version = 'm8-ws' AND test_id = 'C01')
     OR (batch_version = '003-r1-ws' AND test_id IN ('P00', 'R01'))
     OR (batch_version = '003-r1' AND test_id IN ('V00', 'V01', 'V02', 'V03', 'V04', 'V05'))
  QUALIFY ROW_NUMBER() OVER (PARTITION BY batch_version, test_id ORDER BY run_at DESC) = 1
),
expected AS (
  SELECT column1 AS test_id, column2 AS seq FROM VALUES
    ('C01', 1), ('P00', 2), ('V00', 3), ('V01', 4), ('V02', 5), ('V03', 6), ('V04', 7), ('V05', 8), ('R01', 9)
),
rows_out AS (
  SELECT e.seq, e.test_id, COALESCE(l.test_name, '(not run)') AS test_name, COALESCE(l.status, 'MISSING') AS status,
         l.run_at, l.run_by_role, LEFT(l.detail, 1000) AS detail
  FROM expected e LEFT JOIN latest l ON l.test_id = e.test_id
)
SELECT 0 AS seq, 'VERDICT' AS test_id, 'Mission 8 controlled execution (worksheet m8-r1)' AS test_name,
       IFF(COUNT_IF(status = 'PASS') = 9, 'VERIFIED', 'NOT VERIFIED') AS status,
       MAX(run_at) AS run_at, NULL AS run_by_role,
       IFF(COUNT_IF(status = 'PASS') = 9,
           'VERIFIED: 9/9 (C01, P00, V00-V05, R01) passed. REVORA_DEV_MONITOR attached to REVORA_DEV_WH; ' ||
             'V04 enforced the vector 5/4/1/2/1/1/1/2: ' ||
             IFF(BOOLOR_AGG(IFF(test_id = 'V04', CONTAINS(detail, 'core=5/4/1/2/1/1/1/2'), FALSE)), 'matches', 'DETAIL DIFFERS'),
           'NOT VERIFIED: ' || COUNT_IF(status = 'PASS') || '/9 passed; failing or missing: ' ||
             LISTAGG(IFF(status <> 'PASS', test_id || '=' || status, NULL), ', ') WITHIN GROUP (ORDER BY seq)) AS detail
FROM rows_out
UNION ALL
SELECT seq, test_id, test_name, status, run_at, run_by_role, detail FROM rows_out
ORDER BY seq;
