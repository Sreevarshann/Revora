-- =====================================================================
-- REVORA · Batch 003 Section D: promotion of SERVICE_HEALTH_V2 (worksheet revision m9-r1)
-- PREPARED, NOT APPROVED. Running this worksheet IS the promotion; run it only after you
-- approve Section D explicitly. One Snowsight worksheet, Run All, once, as ACCOUNTADMIN
-- (the role that ran the verified rehearsal and owns REVORA_DB.SEMANTICS). The backend never
-- uses this role.
--
-- Run All design (same as m8-r1): no step raises an error. Every step records PASS / FAIL /
-- ERROR / BLOCKED in the append-only test log and returns text. The import step acts only if
-- its prerequisites passed, so one failed gate makes every later step record BLOCKED. The LAST
-- statement returns one consolidated report grid.
--
-- What it does, in order:
--   S0   session context: ACCOUNTADMIN, REVORA_DEV_WH, query tag, statement timeout
--   D00  preflight: role; batch 002 is 11/11; the Mission 8 rehearsal is verified (latest
--        V01–V05 and R01 PASS); exactly one registry row whose stored hash equals Git and the
--        recomputed hash; the registry YAML names SERVICE_HEALTH_V2 exactly once and never a
--        protected or rehearsal name; any existing SEMANTICS.SERVICE_HEALTH_V2 was created by
--        Revora (prior V06 PASS) and is owned by ACCOUNTADMIN; records a fingerprint of every
--        other semantic view and of SERVICE_HEALTH's DDL
--   V06  promotion import of the registry text, UNMODIFIED, into REVORA_DB.SEMANTICS only
--   V07  all 8 metrics are native                          } same rules as batch 003-r1
--   V08  all 8 metrics equal CORE.INCIDENTS, invariants hold, AND equal the verified vector
--        total/unresolved/resolved/critical/high/medium/low/unresolved_critical = 5/4/1/2/1/1/1/2
--   V09  export to Ossie YAML is 0.1.1 and names all 8 metrics (stored in the log)
--   V10  protected views unchanged since the original V00 baseline  } same rule as 003-r1
--   D99  every pre-existing semantic view (both protected views, both fixtures, the QUALITY
--        rehearsal view) and SERVICE_HEALTH's DDL are unchanged since D00; SERVICE_HEALTH_V2
--        exists exactly once in SEMANTICS
--   RPT  consolidated report (read-only): batch 003-r1's 11-test verdict (V00–V10) plus D00
--        and D99; PROMOTED only if all 13 passed
--
-- Differences from 003-r1 Section D (Mission 8 audit, docs/SECTION_D_PROMOTION_AUDIT.md):
--   * Run All safe: failures are logged and returned instead of raised.
--   * V06 gates on D00, which adds the verified rehearsal (R01), the registry hash recomputed
--     and compared with Git, ownership of an existing target, and protected-name guards.
--   * V08 also requires the exact verified vector.
--   * V09 requires all 8 metric names, not 3.
--   * D99 extends V10's two-view check to every pre-existing semantic view plus a DDL hash.
-- NOT RUN: Section B (registry row verified by D00), any GRANT, DROP, CREATE OR REPLACE, ALTER
-- other than ALTER SESSION, or write outside GOVERNANCE.OSSIE_RT_TEST_LOG and the one new view.
-- Writes: rows in GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version '003-r1' for V06–V10 so Section
-- E and the backend read them; '003-r1-pr' for D00/D99) and SEMANTICS.SERVICE_HEALTH_V2.
-- Source of truth for the model: semantic/service_health_v2.ossie.yaml
-- Expected registry SHA-256: ac7bfc9fce0d0f2a45d2a41f4b806632a9724cb572bfdd0722183604197f7b84
-- =====================================================================

-- S0 · Session context (this session only)
USE ROLE ACCOUNTADMIN;
USE WAREHOUSE REVORA_DEV_WH;
ALTER SESSION SET QUERY_TAG = 'revora-section-d-promotion-m9-r1';
ALTER SESSION SET STATEMENT_TIMEOUT_IN_SECONDS = 600;

-- D00 · Promotion preflight (read-only apart from one log row)
EXECUTE IMMEDIATE $$
DECLARE
  expected_sha VARCHAR DEFAULT 'ac7bfc9fce0d0f2a45d2a41f4b806632a9724cb572bfdd0722183604197f7b84';
  role_now VARCHAR; rt_pass NUMBER; rt_total NUMBER; v_pass NUMBER; r01_ok NUMBER;
  reg_rows NUMBER; stored_sha VARCHAR; actual_sha VARCHAR; y VARCHAR;
  qid VARCHAR; sh NUMBER; sh_test NUMBER; target_n NUMBER; target_owner VARCHAR; prior_v06 NUMBER;
  snap VARCHAR; ddl_sha VARCHAR; problems VARCHAR DEFAULT ''; detail VARCHAR; err VARCHAR;
BEGIN
  role_now := CURRENT_ROLE();
  SELECT COUNT_IF(status = 'PASS'), COUNT(*) INTO :rt_pass, :rt_total FROM (
    SELECT status FROM REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG WHERE batch_version = '002-r2'
    QUALIFY ROW_NUMBER() OVER (PARTITION BY test_id ORDER BY run_at DESC) = 1);
  SELECT COUNT_IF(status = 'PASS') INTO :v_pass FROM (
    SELECT status FROM REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG
    WHERE batch_version = '003-r1' AND test_id IN ('V01', 'V02', 'V03', 'V04', 'V05')
    QUALIFY ROW_NUMBER() OVER (PARTITION BY test_id ORDER BY run_at DESC) = 1);
  SELECT COUNT_IF(status = 'PASS') INTO :r01_ok FROM (
    SELECT status FROM REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG
    WHERE batch_version = '003-r1-ws' AND test_id = 'R01'
    QUALIFY ROW_NUMBER() OVER (ORDER BY run_at DESC) = 1);
  SELECT COUNT(*), MAX(yaml_sha256), MAX(SHA2(yaml_text, 256)), MAX(yaml_text)
    INTO :reg_rows, :stored_sha, :actual_sha, :y
    FROM REVORA_DB.GOVERNANCE.OSSIE_MODEL_REGISTRY
    WHERE model_name = 'SERVICE_HEALTH_V2' AND model_revision = '003-r1';
  SELECT COUNT(*) INTO :prior_v06 FROM REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG
    WHERE batch_version = '003-r1' AND test_id = 'V06' AND status = 'PASS';
  SHOW SEMANTIC VIEWS IN DATABASE REVORA_DB;
  qid := SQLID;
  SELECT COUNT_IF("name" = 'SERVICE_HEALTH' AND "schema_name" = 'SEMANTICS'),
         COUNT_IF("name" = 'SERVICE_HEALTH_OSSIE_TEST'),
         COUNT_IF("name" = 'SERVICE_HEALTH_V2' AND "schema_name" = 'SEMANTICS'),
         MAX(IFF("name" = 'SERVICE_HEALTH_V2' AND "schema_name" = 'SEMANTICS', "owner", NULL)),
         LISTAGG(IFF("name" = 'SERVICE_HEALTH_V2' AND "schema_name" = 'SEMANTICS', NULL,
                     "schema_name" || '.' || "name" || '=' || TO_VARCHAR("created_on", 'YYYY-MM-DD HH24:MI:SS.FF9 TZHTZM')), ';')
           WITHIN GROUP (ORDER BY "schema_name", "name")
    INTO :sh, :sh_test, :target_n, :target_owner, :snap
    FROM TABLE(RESULT_SCAN(:qid));
  ddl_sha := (SELECT SHA2(GET_DDL('SEMANTIC VIEW', 'REVORA_DB.SEMANTICS.SERVICE_HEALTH'), 256));
  IF (role_now <> 'ACCOUNTADMIN') THEN problems := problems || 'role=' || role_now || ' '; END IF;
  IF (rt_pass <> 11 OR rt_total <> 11) THEN problems := problems || 'batch002=' || rt_pass || '/' || rt_total || ' '; END IF;
  IF (v_pass <> 5) THEN problems := problems || 'rehearsal_V01-V05_pass=' || v_pass || '/5 '; END IF;
  IF (r01_ok = 0) THEN problems := problems || 'rehearsal_R01_not_passed '; END IF;
  IF (reg_rows <> 1) THEN problems := problems || 'registry_rows=' || reg_rows || ' '; END IF;
  IF (stored_sha IS DISTINCT FROM expected_sha) THEN problems := problems || 'stored_sha_not_git '; END IF;
  IF (actual_sha IS DISTINCT FROM stored_sha) THEN problems := problems || 'registry_text_hash_mismatch '; END IF;
  IF (REGEXP_COUNT(COALESCE(y, ''), '^[ -]*name:[ ]*"?SERVICE_HEALTH_V2"?[ ]*$', 1, 'm') <> 1) THEN
    problems := problems || 'model_name_guard ';
  END IF;
  IF (REGEXP_COUNT(COALESCE(y, ''), '^[ -]*name:[ ]*"?(SERVICE_HEALTH|SERVICE_HEALTH_OSSIE_TEST|OSSIE_RT_SERVICE_HEALTH_V2)"?[ ]*$', 1, 'mi') <> 0) THEN
    problems := problems || 'protected_name_in_yaml ';
  END IF;
  IF (sh <> 1) THEN problems := problems || 'SERVICE_HEALTH_rows=' || sh || ' '; END IF;
  IF (sh_test <> 1) THEN problems := problems || 'SERVICE_HEALTH_OSSIE_TEST_rows=' || sh_test || ' '; END IF;
  IF (target_n > 0 AND (prior_v06 = 0 OR target_owner IS DISTINCT FROM 'ACCOUNTADMIN')) THEN
    problems := problems || 'existing_SERVICE_HEALTH_V2_not_revora(owner=' || COALESCE(target_owner, '<null>') ||
                ' prior_v06_pass=' || prior_v06 || ') ';
  END IF;
  detail := 'role=' || role_now || ' registry_sha256=' || COALESCE(stored_sha, '<none>') ||
            ' service_health_ddl_sha256=' || COALESCE(ddl_sha, '<none>') || ' views=' || COALESCE(snap, '<none>');
  IF (problems <> '') THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1-pr', 'D00', 'Promotion preflight', 'FAIL', 'problems: ' || :problems || '| ' || :detail;
    RETURN 'D00 FAIL: ' || problems;
  END IF;
  INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
    SELECT '003-r1-pr', 'D00', 'Promotion preflight', 'PASS', :detail;
  RETURN 'D00 PASS: ' || detail;
EXCEPTION
  WHEN OTHER THEN
    err := SQLERRM;
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1-pr', 'D00', 'Promotion preflight', 'ERROR', :err;
    RETURN 'D00 ERROR: ' || err;
END;
$$;

-- V06 · Promotion import into REVORA_DB.SEMANTICS only, of the registry text UNMODIFIED.
--       Gates: latest D00 PASS; registry guards re-checked immediately before the import.
EXECUTE IMMEDIATE $$
DECLARE
  expected_sha VARCHAR DEFAULT 'ac7bfc9fce0d0f2a45d2a41f4b806632a9724cb572bfdd0722183604197f7b84';
  d_ok NUMBER; reg_rows NUMBER; y VARCHAR; sha VARCHAR; err VARCHAR;
BEGIN
  SELECT COUNT_IF(status = 'PASS') INTO :d_ok FROM (
    SELECT status FROM REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG
    WHERE batch_version = '003-r1-pr' AND test_id = 'D00'
    QUALIFY ROW_NUMBER() OVER (ORDER BY run_at DESC) = 1);
  IF (d_ok = 0) THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1', 'V06', 'Promotion import (SEMANTICS)', 'BLOCKED', 'D00 not passed';
    RETURN 'V06 BLOCKED: D00 not passed';
  END IF;
  SELECT COUNT(*), MAX(yaml_text), MAX(yaml_sha256) INTO :reg_rows, :y, :sha
    FROM REVORA_DB.GOVERNANCE.OSSIE_MODEL_REGISTRY
    WHERE model_name = 'SERVICE_HEALTH_V2' AND model_revision = '003-r1';
  IF (reg_rows <> 1 OR y IS NULL OR sha IS DISTINCT FROM expected_sha OR SHA2(y, 256) IS DISTINCT FROM sha
      OR REGEXP_COUNT(y, '^[ -]*name:[ ]*"?SERVICE_HEALTH_V2"?[ ]*$', 1, 'm') <> 1) THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1', 'V06', 'Promotion import (SEMANTICS)', 'FAIL',
             'registry guard failed: rows=' || :reg_rows || ' stored=' || COALESCE(:sha, '<none>');
    RETURN 'V06 FAIL: registry guard failed (rows=' || reg_rows || ')';
  END IF;
  CALL SYSTEM$CREATE_SEMANTIC_VIEW_FROM_OSSIE_YAML('REVORA_DB.SEMANTICS', :y);
  INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
    SELECT '003-r1', 'V06', 'Promotion import (SEMANTICS)', 'PASS',
           'imported SEMANTICS.SERVICE_HEALTH_V2; yaml sha256=' || :sha || ' (recomputed, equals Git); ws m9-r1';
  RETURN 'V06 PASS: imported REVORA_DB.SEMANTICS.SERVICE_HEALTH_V2 (yaml sha256 ' || sha || ')';
EXCEPTION
  WHEN OTHER THEN
    err := SQLERRM;
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1', 'V06', 'Promotion import (SEMANTICS)', 'ERROR', :err;
    RETURN 'V06 ERROR: ' || err;
END;
$$;

-- V07 · SERVICE_HEALTH_V2: all 8 metrics native (same rule as 003-r1)
EXECUTE IMMEDIATE $$
DECLARE
  ok NUMBER; n NUMBER; found VARCHAR; qid VARCHAR; detail VARCHAR; err VARCHAR;
BEGIN
  SELECT COUNT_IF(status = 'PASS') INTO :ok FROM (
    SELECT status FROM REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG
    WHERE batch_version = '003-r1' AND test_id = 'V06'
    QUALIFY ROW_NUMBER() OVER (ORDER BY run_at DESC) = 1);
  IF (ok = 0) THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1', 'V07', 'V2 native metrics', 'BLOCKED', 'V06 not passed';
    RETURN 'V07 BLOCKED: V06 not passed';
  END IF;
  DESCRIBE SEMANTIC VIEW REVORA_DB.SEMANTICS.SERVICE_HEALTH_V2;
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
      SELECT '003-r1', 'V07', 'V2 native metrics', 'FAIL', :detail;
    RETURN 'V07 FAIL: ' || detail;
  END IF;
  INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
    SELECT '003-r1', 'V07', 'V2 native metrics', 'PASS', :detail;
  RETURN 'V07 PASS: ' || detail;
EXCEPTION
  WHEN OTHER THEN
    err := SQLERRM;
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1', 'V07', 'V2 native metrics', 'ERROR', :err;
    RETURN 'V07 ERROR: ' || err;
END;
$$;

-- V08 · SERVICE_HEALTH_V2 values equal direct CORE.INCIDENTS counts, invariants hold, and the
--       values equal the verified vector 5/4/1/2/1/1/1/2
EXECUTE IMMEDIATE $$
DECLARE
  ok NUMBER;
  t NUMBER; u NUMBER; r NUMBER; c NUMBER; h NUMBER; m NUMBER; l NUMBER; uc NUMBER;
  dt NUMBER; du NUMBER; dr NUMBER; dc NUMBER; dh NUMBER; dm NUMBER; dl NUMBER; duc NUMBER;
  detail VARCHAR; err VARCHAR;
BEGIN
  SELECT COUNT_IF(status = 'PASS') INTO :ok FROM (
    SELECT status FROM REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG
    WHERE batch_version = '003-r1' AND test_id = 'V06'
    QUALIFY ROW_NUMBER() OVER (ORDER BY run_at DESC) = 1);
  IF (ok = 0) THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1', 'V08', 'V2 values vs CORE', 'BLOCKED', 'V06 not passed';
    RETURN 'V08 BLOCKED: V06 not passed';
  END IF;
  SELECT total_incidents, unresolved_incidents, resolved_incidents, critical_incidents,
         high_incidents, medium_incidents, low_incidents, unresolved_critical_incidents
    INTO :t, :u, :r, :c, :h, :m, :l, :uc
    FROM SEMANTIC_VIEW(REVORA_DB.SEMANTICS.SERVICE_HEALTH_V2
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
      SELECT '003-r1', 'V08', 'V2 values vs CORE', 'FAIL', :detail;
    RETURN 'V08 FAIL: ' || detail;
  END IF;
  INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
    SELECT '003-r1', 'V08', 'V2 values vs CORE', 'PASS', :detail;
  RETURN 'V08 PASS: ' || detail;
EXCEPTION
  WHEN OTHER THEN
    err := SQLERRM;
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1', 'V08', 'V2 values vs CORE', 'ERROR', 'NOT QUERYABLE OR TYPE ERROR: ' || :err;
    RETURN 'V08 ERROR: ' || err;
END;
$$;

-- V09 · Export SERVICE_HEALTH_V2 to Ossie YAML (stored in the log for the local compare).
--       Requires 0.1.1 and all 8 metric names.
EXECUTE IMMEDIATE $$
DECLARE
  ok NUMBER; y VARCHAR; missing VARCHAR DEFAULT ''; err VARCHAR;
BEGIN
  SELECT COUNT_IF(status = 'PASS') INTO :ok FROM (
    SELECT status FROM REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG
    WHERE batch_version = '003-r1' AND test_id = 'V08'
    QUALIFY ROW_NUMBER() OVER (ORDER BY run_at DESC) = 1);
  IF (ok = 0) THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1', 'V09', 'V2 export', 'BLOCKED', 'V08 not passed';
    RETURN 'V09 BLOCKED: V08 not passed';
  END IF;
  y := (SELECT SYSTEM$READ_OSSIE_YAML_FROM_SEMANTIC_VIEW('REVORA_DB.SEMANTICS.SERVICE_HEALTH_V2'));
  IF (y IS NULL OR LENGTH(y) = 0) THEN missing := 'EMPTY_EXPORT '; END IF;
  IF (REGEXP_COUNT(COALESCE(y, ''), '0[.]1[.]1') = 0) THEN missing := missing || 'VERSION_0.1.1 '; END IF;
  LET metric_rs RESULTSET := (
    SELECT column1 AS name FROM VALUES ('total_incidents'), ('unresolved_incidents'), ('resolved_incidents'),
      ('critical_incidents'), ('high_incidents'), ('medium_incidents'), ('low_incidents'), ('unresolved_critical_incidents'));
  LET metric_cur CURSOR FOR metric_rs;
  FOR rec IN metric_cur DO
    -- whole-word match without \b (critical_incidents must not match unresolved_critical_incidents)
    IF (REGEXP_COUNT(COALESCE(y, ''), '(^|[^a-z0-9_])' || rec.name || '([^a-z0-9_]|$)', 1, 'mi') = 0) THEN
      missing := missing || rec.name || ' ';
    END IF;
  END FOR;
  IF (missing <> '') THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1', 'V09', 'V2 export', 'FAIL', 'missing: ' || :missing || ' | export: ' || COALESCE(:y, '<null>');
    RETURN 'V09 FAIL: missing ' || missing;
  END IF;
  INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
    SELECT '003-r1', 'V09', 'V2 export', 'PASS', :y;
  RETURN 'V09 PASS: export is 0.1.1 and names all 8 V2 metrics (' || LENGTH(y) || ' chars)';
EXCEPTION
  WHEN OTHER THEN
    err := SQLERRM;
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1', 'V09', 'V2 export', 'ERROR', :err;
    RETURN 'V09 ERROR: ' || err;
END;
$$;

-- V10 · SERVICE_HEALTH and SERVICE_HEALTH_OSSIE_TEST unchanged since the ORIGINAL V00 baseline
--       (same rule as 003-r1). Runs whatever happened above.
EXECUTE IMMEDIATE $$
DECLARE
  baseline VARCHAR; snap VARCHAR; qid VARCHAR; detail VARCHAR; err VARCHAR;
BEGIN
  SELECT MAX(detail) INTO :baseline FROM (
    SELECT detail FROM REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG
    WHERE batch_version = '003-r1' AND test_id = 'V00' AND status = 'PASS' ORDER BY run_at ASC LIMIT 1);
  IF (baseline IS NULL) THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1', 'V10', 'Protected views preserved', 'BLOCKED', 'no V00 baseline';
    RETURN 'V10 BLOCKED: no V00 baseline';
  END IF;
  SHOW SEMANTIC VIEWS IN DATABASE REVORA_DB;
  qid := SQLID;
  SELECT LISTAGG("schema_name" || '.' || "name" || '=' || TO_VARCHAR("created_on", 'YYYY-MM-DD HH24:MI:SS.FF9 TZHTZM'), ';')
           WITHIN GROUP (ORDER BY "schema_name", "name")
    INTO :snap
    FROM TABLE(RESULT_SCAN(:qid)) WHERE "name" IN ('SERVICE_HEALTH', 'SERVICE_HEALTH_OSSIE_TEST');
  detail := 'baseline=' || baseline || ' now=' || COALESCE(snap, '<missing>');
  IF (snap IS DISTINCT FROM baseline) THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1', 'V10', 'Protected views preserved', 'FAIL', :detail;
    RETURN 'V10 FAIL: ' || detail;
  END IF;
  INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
    SELECT '003-r1', 'V10', 'Protected views preserved', 'PASS', :detail;
  RETURN 'V10 PASS: ' || detail;
EXCEPTION
  WHEN OTHER THEN
    err := SQLERRM;
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1', 'V10', 'Protected views preserved', 'ERROR', :err;
    RETURN 'V10 ERROR: ' || err;
END;
$$;

-- D99 · Nothing pre-existing changed. Recomputes the D00 fingerprint (role, registry hash,
--       SERVICE_HEALTH DDL hash, created_on of every semantic view except the promotion target)
--       and requires it to equal the latest D00 PASS; requires SERVICE_HEALTH_V2 exactly once.
EXECUTE IMMEDIATE $$
DECLARE
  before_pr VARCHAR; now_pr VARCHAR; v2_n NUMBER;
  role_now VARCHAR; stored_sha VARCHAR; ddl_sha VARCHAR; snap VARCHAR; qid VARCHAR; detail VARCHAR; err VARCHAR;
BEGIN
  SELECT MAX(detail) INTO :before_pr FROM (
    SELECT detail FROM REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG
    WHERE batch_version = '003-r1-pr' AND test_id = 'D00' AND status = 'PASS' ORDER BY run_at DESC LIMIT 1);
  IF (before_pr IS NULL) THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1-pr', 'D99', 'Pre-existing views unchanged', 'BLOCKED', 'no D00 PASS';
    RETURN 'D99 BLOCKED: no D00 PASS';
  END IF;
  role_now := CURRENT_ROLE();
  SELECT MAX(yaml_sha256) INTO :stored_sha FROM REVORA_DB.GOVERNANCE.OSSIE_MODEL_REGISTRY
    WHERE model_name = 'SERVICE_HEALTH_V2' AND model_revision = '003-r1';
  SHOW SEMANTIC VIEWS IN DATABASE REVORA_DB;
  qid := SQLID;
  SELECT COUNT_IF("name" = 'SERVICE_HEALTH_V2' AND "schema_name" = 'SEMANTICS'),
         LISTAGG(IFF("name" = 'SERVICE_HEALTH_V2' AND "schema_name" = 'SEMANTICS', NULL,
                     "schema_name" || '.' || "name" || '=' || TO_VARCHAR("created_on", 'YYYY-MM-DD HH24:MI:SS.FF9 TZHTZM')), ';')
           WITHIN GROUP (ORDER BY "schema_name", "name")
    INTO :v2_n, :snap
    FROM TABLE(RESULT_SCAN(:qid));
  ddl_sha := (SELECT SHA2(GET_DDL('SEMANTIC VIEW', 'REVORA_DB.SEMANTICS.SERVICE_HEALTH'), 256));
  now_pr := 'role=' || role_now || ' registry_sha256=' || COALESCE(stored_sha, '<none>') ||
            ' service_health_ddl_sha256=' || COALESCE(ddl_sha, '<none>') || ' views=' || COALESCE(snap, '<none>');
  detail := 'fingerprint_equal=' || IFF(now_pr = before_pr, 'yes', 'NO') || ' service_health_v2_rows=' || v2_n ||
            ' | now: ' || now_pr;
  IF (now_pr IS DISTINCT FROM before_pr OR v2_n <> 1) THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1-pr', 'D99', 'Pre-existing views unchanged', 'FAIL', :detail || ' | before: ' || :before_pr;
    RETURN 'D99 FAIL: ' || detail;
  END IF;
  INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
    SELECT '003-r1-pr', 'D99', 'Pre-existing views unchanged', 'PASS', :detail;
  RETURN 'D99 PASS: ' || detail;
EXCEPTION
  WHEN OTHER THEN
    err := SQLERRM;
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1-pr', 'D99', 'Pre-existing views unchanged', 'ERROR', :err;
    RETURN 'D99 ERROR: ' || err;
END;
$$;

-- RPT · Consolidated report (READ-ONLY). This is the grid Run All shows last.
--       Download it as CSV → snowflake/captures/m9/promotion_report.csv. The V09 row's full
--       detail is the exported YAML (snowflake/captures/003/service_health_v2_export.yaml).
WITH latest AS (
  SELECT batch_version, test_id, test_name, status, detail, run_at, run_by_role
  FROM REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG
  WHERE (batch_version = '003-r1-pr' AND test_id IN ('D00', 'D99'))
     OR (batch_version = '003-r1' AND test_id IN ('V00', 'V01', 'V02', 'V03', 'V04', 'V05',
                                                  'V06', 'V07', 'V08', 'V09', 'V10'))
  QUALIFY ROW_NUMBER() OVER (PARTITION BY batch_version, test_id ORDER BY run_at DESC) = 1
),
expected AS (
  SELECT column1 AS test_id, column2 AS seq FROM VALUES
    ('D00', 1), ('V00', 2), ('V01', 3), ('V02', 4), ('V03', 5), ('V04', 6), ('V05', 7),
    ('V06', 8), ('V07', 9), ('V08', 10), ('V09', 11), ('V10', 12), ('D99', 13)
),
rows_out AS (
  SELECT e.seq, e.test_id, COALESCE(l.test_name, '(not run)') AS test_name, COALESCE(l.status, 'MISSING') AS status,
         l.run_at, l.run_by_role, LEFT(l.detail, 1000) AS detail
  FROM expected e LEFT JOIN latest l ON l.test_id = e.test_id
)
SELECT 0 AS seq, 'VERDICT' AS test_id, 'SERVICE_HEALTH_V2 promotion (worksheet m9-r1)' AS test_name,
       IFF(COUNT_IF(status = 'PASS') = 13, 'PROMOTED', 'NOT PROMOTED OR NOT VERIFIED') AS status,
       MAX(run_at) AS run_at, NULL AS run_by_role,
       IFF(COUNT_IF(status = 'PASS') = 13,
           'SERVICE_HEALTH_V2 VERIFIED: 13/13 (D00, V00-V10, D99) passed; batch 003-r1 is 11/11',
           'NOT VERIFIED: ' || COUNT_IF(status = 'PASS') || '/13 passed; failing or missing: ' ||
             LISTAGG(IFF(status <> 'PASS', test_id || '=' || status, NULL), ', ') WITHIN GROUP (ORDER BY seq)) AS detail
FROM rows_out
UNION ALL
SELECT seq, test_id, test_name, status, run_at, run_by_role, detail FROM rows_out
ORDER BY seq;
