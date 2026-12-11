-- =====================================================================
-- REVORA · SQL batch 003 (revision 003-r1) · SERVICE_HEALTH_V2 from Apache Ossie 0.1.1
-- Model source of truth: semantic/service_health_v2.ossie.yaml
--
-- RUN IN SNOWSIGHT, ONE SECTION AT A TIME. Section A first, then STOP unless
-- its verdict row says "ROUND-TRIP VERIFIED: 11/11 tests passed".
-- Tests V00–V10 follow the batch-002 pattern: each checks its prerequisite,
-- logs PASS / FAIL / ERROR / BLOCKED to REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG
-- (batch_version '003-r1'), and raises "REVORA Vxx ..." on anything but PASS.
--
-- SAFETY CONTRACT
--   * Read-only on CORE, ONTOLOGY, SEMANTICS.SERVICE_HEALTH and
--     SEMANTICS.SERVICE_HEALTH_OSSIE_TEST. Nothing writes to CORE or ONTOLOGY.
--   * No DROP / CREATE OR REPLACE / ALTER / TRUNCATE / DELETE / GRANT.
--   * Creates or replaces ONLY:
--       REVORA_DB.QUALITY.OSSIE_RT_SERVICE_HEALTH_V2   (rehearsal, V02)
--       REVORA_DB.SEMANTICS.SERVICE_HEALTH_V2          (promotion, V06 — gated on
--         batch 002 = 11/11 PASS, V01–V05 PASS, and no foreign SERVICE_HEALTH_V2)
--   * Writes rows only to GOVERNANCE.OSSIE_MODEL_REGISTRY (MERGE) and OSSIE_RT_TEST_LOG.
--   * Warehouse: REVORA_DEV_WH (X-Small, 60 s auto-suspend), seconds of compute.
-- =====================================================================

USE WAREHOUSE REVORA_DEV_WH;

-- =====================================================================
-- SECTION A — Evidence retrieval (READ-ONLY). Paste/save all results.
-- =====================================================================

-- A1 · Batch 002: latest result per test (save as snowflake/captures/002/test_log_latest.csv)
SELECT test_id, test_name, status, LEFT(detail, 300) AS detail, run_at
FROM REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG
WHERE batch_version = '002-r2'
QUALIFY ROW_NUMBER() OVER (PARTITION BY test_id ORDER BY run_at DESC) = 1
ORDER BY test_id;

-- A2 · Batch 002 verdict (VERIFIED only if all 11 latest results are PASS)
SELECT IFF(COUNT_IF(status = 'PASS') = 11 AND COUNT(*) = 11,
           'ROUND-TRIP VERIFIED: 11/11 tests passed',
           'NOT VERIFIED: ' || COUNT_IF(status = 'PASS') || '/11 passed; failing or missing: ' ||
             COALESCE(LISTAGG(IFF(status <> 'PASS', test_id || '=' || status, NULL), ', '), '(missing tests)')) AS verdict
FROM (SELECT test_id, status FROM REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG
      WHERE batch_version = '002-r2'
      QUALIFY ROW_NUMBER() OVER (PARTITION BY test_id ORDER BY run_at DESC) = 1);

-- A3 · Full batch-002 log (Download → CSV → snowflake/captures/002/test_log.csv)
SELECT * FROM REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG WHERE batch_version = '002-r2' ORDER BY run_at;

-- A4 · Gen-1 export text (copy cell → snowflake/captures/002/gen1_export.yaml)
SELECT detail AS gen1_export_yaml FROM REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG
WHERE batch_version = '002-r2' AND test_id = 'T06' AND status = 'PASS'
ORDER BY run_at DESC LIMIT 1;

-- A5 · Verified column definitions (save as snowflake/captures/003/core_columns.csv)
SELECT table_name, ordinal_position, column_name, data_type, is_nullable
FROM REVORA_DB.INFORMATION_SCHEMA.COLUMNS
WHERE (table_schema = 'CORE' AND table_name IN ('INCIDENTS', 'APPLICATIONS', 'DEPARTMENTS', 'CLOUD_RESOURCES'))
   OR (table_schema = 'ONTOLOGY' AND table_name = 'ENTITY_RELATIONSHIPS')
ORDER BY table_name, ordinal_position;

-- A6 · Severity / status vocabulary of the real data (save as .../003/incident_profile.csv)
SELECT severity, status, COUNT(*) AS incidents
FROM REVORA_DB.CORE.INCIDENTS GROUP BY ALL ORDER BY severity, status;

-- A7 · The original working view's definition (save as .../003/service_health_ddl.sql and _describe.csv)
SELECT GET_DDL('SEMANTIC VIEW', 'REVORA_DB.SEMANTICS.SERVICE_HEALTH') AS service_health_ddl;
DESCRIBE SEMANTIC VIEW REVORA_DB.SEMANTICS.SERVICE_HEALTH;

-- >>> STOP HERE unless A2 says "ROUND-TRIP VERIFIED: 11/11 tests passed".
-- >>> Otherwise paste A1–A2 back; V06 would refuse to promote anyway.

-- =====================================================================
-- SECTION B — Register the V2 model (idempotent MERGE; text is byte-identical
-- to semantic/service_health_v2.ossie.yaml — enforced by ossie_check embed-check,
-- which also prints the SHA-256 that V02 reports).
-- =====================================================================
MERGE INTO REVORA_DB.GOVERNANCE.OSSIE_MODEL_REGISTRY t
USING (SELECT 'SERVICE_HEALTH_V2' AS model_name, '003-r1' AS model_revision, '0.1.1' AS ossie_version,
              $$# OSSIE-YAML-BEGIN
# Revora · SERVICE_HEALTH_V2 · Apache Ossie 0.1.1
# Target: REVORA_DB.SEMANTICS.SERVICE_HEALTH_V2 (new view; SERVICE_HEALTH and
# SERVICE_HEALTH_OSSIE_TEST are never replaced).
# Source columns: only the verified CORE.INCIDENTS columns
#   INCIDENT_ID, APPLICATION_ID, SEVERITY, STATUS, OPENED_AT
# Business rules (asserted in batch 003, V01):
#   severity vocabulary  = CRITICAL, HIGH, MEDIUM, LOW
#   resolved statuses    = RESOLVED, CLOSED   (everything else is unresolved)
# Expected on current data: total 5, unresolved 4.
# Invariants: critical+high+medium+low = total; resolved+unresolved = total.
version: "0.1.1"
semantic_model:
  - name: SERVICE_HEALTH_V2
    description: Governed incident health metrics for Revora IT operations (portable Apache Ossie definition).
    datasets:
      - name: incidents
        source: REVORA_DB.CORE.INCIDENTS
        primary_key: [incident_id]
        description: Operational incidents affecting business applications.
        fields:
          - name: incident_id
            description: Incident identifier.
            expression:
              dialects:
                - {dialect: SNOWFLAKE, expression: incident_id}
                - {dialect: ANSI_SQL, expression: incident_id}
            dimension: {is_time: false}
          - name: application_id
            description: Affected application identifier.
            expression:
              dialects:
                - {dialect: SNOWFLAKE, expression: application_id}
                - {dialect: ANSI_SQL, expression: application_id}
            dimension: {is_time: false}
          - name: severity
            description: Business severity (CRITICAL, HIGH, MEDIUM, LOW).
            expression:
              dialects:
                - {dialect: SNOWFLAKE, expression: severity}
                - {dialect: ANSI_SQL, expression: severity}
            dimension: {is_time: false}
          - name: status
            description: Incident lifecycle status. RESOLVED and CLOSED count as resolved.
            expression:
              dialects:
                - {dialect: SNOWFLAKE, expression: status}
                - {dialect: ANSI_SQL, expression: status}
            dimension: {is_time: false}
          - name: opened_at
            description: When the incident was opened.
            expression:
              dialects:
                - {dialect: SNOWFLAKE, expression: opened_at}
                - {dialect: ANSI_SQL, expression: opened_at}
            dimension: {is_time: true}
    metrics:
      - name: total_incidents
        description: Number of incidents.
        expression:
          dialects:
            - {dialect: SNOWFLAKE, expression: "COUNT(incidents.incident_id)"}
            - {dialect: ANSI_SQL, expression: "COUNT(incidents.incident_id)"}
      - name: unresolved_incidents
        description: Incidents whose status is not RESOLVED or CLOSED.
        expression:
          dialects:
            - {dialect: SNOWFLAKE, expression: "SUM(CASE WHEN UPPER(incidents.status) IN ('RESOLVED', 'CLOSED') THEN 0 ELSE 1 END)"}
            - {dialect: ANSI_SQL, expression: "SUM(CASE WHEN UPPER(incidents.status) IN ('RESOLVED', 'CLOSED') THEN 0 ELSE 1 END)"}
      - name: resolved_incidents
        description: Incidents whose status is RESOLVED or CLOSED.
        expression:
          dialects:
            - {dialect: SNOWFLAKE, expression: "SUM(CASE WHEN UPPER(incidents.status) IN ('RESOLVED', 'CLOSED') THEN 1 ELSE 0 END)"}
            - {dialect: ANSI_SQL, expression: "SUM(CASE WHEN UPPER(incidents.status) IN ('RESOLVED', 'CLOSED') THEN 1 ELSE 0 END)"}
      - name: critical_incidents
        description: Incidents with business severity CRITICAL.
        expression:
          dialects:
            - {dialect: SNOWFLAKE, expression: "SUM(CASE WHEN UPPER(incidents.severity) = 'CRITICAL' THEN 1 ELSE 0 END)"}
            - {dialect: ANSI_SQL, expression: "SUM(CASE WHEN UPPER(incidents.severity) = 'CRITICAL' THEN 1 ELSE 0 END)"}
      - name: high_incidents
        description: Incidents with business severity HIGH.
        expression:
          dialects:
            - {dialect: SNOWFLAKE, expression: "SUM(CASE WHEN UPPER(incidents.severity) = 'HIGH' THEN 1 ELSE 0 END)"}
            - {dialect: ANSI_SQL, expression: "SUM(CASE WHEN UPPER(incidents.severity) = 'HIGH' THEN 1 ELSE 0 END)"}
      - name: medium_incidents
        description: Incidents with business severity MEDIUM.
        expression:
          dialects:
            - {dialect: SNOWFLAKE, expression: "SUM(CASE WHEN UPPER(incidents.severity) = 'MEDIUM' THEN 1 ELSE 0 END)"}
            - {dialect: ANSI_SQL, expression: "SUM(CASE WHEN UPPER(incidents.severity) = 'MEDIUM' THEN 1 ELSE 0 END)"}
      - name: low_incidents
        description: Incidents with business severity LOW.
        expression:
          dialects:
            - {dialect: SNOWFLAKE, expression: "SUM(CASE WHEN UPPER(incidents.severity) = 'LOW' THEN 1 ELSE 0 END)"}
            - {dialect: ANSI_SQL, expression: "SUM(CASE WHEN UPPER(incidents.severity) = 'LOW' THEN 1 ELSE 0 END)"}
      - name: unresolved_critical_incidents
        description: CRITICAL incidents that are not yet resolved.
        expression:
          dialects:
            - {dialect: SNOWFLAKE, expression: "SUM(CASE WHEN UPPER(incidents.severity) = 'CRITICAL' AND COALESCE(UPPER(incidents.status), '') NOT IN ('RESOLVED', 'CLOSED') THEN 1 ELSE 0 END)"}
            - {dialect: ANSI_SQL, expression: "SUM(CASE WHEN UPPER(incidents.severity) = 'CRITICAL' AND COALESCE(UPPER(incidents.status), '') NOT IN ('RESOLVED', 'CLOSED') THEN 1 ELSE 0 END)"}
# OSSIE-YAML-END$$ AS yaml_text) s
ON t.model_name = s.model_name AND t.model_revision = s.model_revision
WHEN MATCHED THEN UPDATE SET yaml_text = s.yaml_text, yaml_sha256 = SHA2(s.yaml_text, 256),
                             ossie_version = s.ossie_version, registered_at = CURRENT_TIMESTAMP()
WHEN NOT MATCHED THEN INSERT (model_name, model_revision, ossie_version, yaml_text, yaml_sha256)
                      VALUES (s.model_name, s.model_revision, s.ossie_version, s.yaml_text, SHA2(s.yaml_text, 256));

-- =====================================================================
-- SECTION C — Rehearsal in QUALITY: V00 baseline · V01 source · V02 import ·
--             V03 native · V04 values vs CORE · V05 reconciliation vs SERVICE_HEALTH
-- =====================================================================

-- V00 · Baseline of both protected views (schema.name=created_on, searched across all of REVORA_DB), read-only
EXECUTE IMMEDIATE $$
DECLARE
  test_failed EXCEPTION (-20001, 'REVORA V00 FAILED: REVORA_DB.SEMANTICS.SERVICE_HEALTH not found. Details: REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG');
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
    RAISE test_failed;
  END IF;
  INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
    SELECT '003-r1', 'V00', 'Protected views baseline', 'PASS', :snap;
  RETURN 'V00 PASS: ' || snap;
EXCEPTION
  WHEN OTHER THEN
    IF (SQLCODE NOT IN (-20001, -20002)) THEN
      err := SQLERRM;
      INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
        SELECT '003-r1', 'V00', 'Protected views baseline', 'ERROR', :err;
    END IF;
    RAISE;
END;
$$;

-- V01 · Source data contract for CORE.INCIDENTS (read-only)
EXECUTE IMMEDIATE $$
DECLARE
  test_failed EXCEPTION (-20001, 'REVORA V01 FAILED: CORE.INCIDENTS does not meet the V2 data contract (columns, key, vocabulary or 5/4 totals). Details: REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG');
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
    RAISE test_failed;
  END IF;
  INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
    SELECT '003-r1', 'V01', 'Source data contract', 'PASS', :detail;
  RETURN 'V01 PASS: ' || detail;
EXCEPTION
  WHEN OTHER THEN
    IF (SQLCODE NOT IN (-20001, -20002)) THEN
      err := SQLERRM;
      INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
        SELECT '003-r1', 'V01', 'Source data contract', 'ERROR', :err;
    END IF;
    RAISE;
END;
$$;

-- V02 · Rehearsal import: registered YAML renamed SERVICE_HEALTH_V2 → OSSIE_RT_SERVICE_HEALTH_V2,
--       imported into REVORA_DB.QUALITY only.
EXECUTE IMMEDIATE $$
DECLARE
  test_failed   EXCEPTION (-20001, 'REVORA V02 FAILED: could not derive the rehearsal model name exactly once; import refused. Details: REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG');
  prereq_failed EXCEPTION (-20002, 'REVORA V02 BLOCKED: prerequisite V01 (source data contract) has not passed.');
  ok NUMBER; y VARCHAR; sha VARCHAR; renamed VARCHAR; err VARCHAR;
BEGIN
  SELECT COUNT_IF(status = 'PASS') INTO :ok FROM (
    SELECT status FROM REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG
    WHERE batch_version = '003-r1' AND test_id = 'V01'
    QUALIFY ROW_NUMBER() OVER (ORDER BY run_at DESC) = 1);
  IF (ok = 0) THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1', 'V02', 'Rehearsal import (QUALITY)', 'BLOCKED', 'V01 not passed';
    RAISE prereq_failed;
  END IF;
  SELECT yaml_text, yaml_sha256 INTO :y, :sha FROM REVORA_DB.GOVERNANCE.OSSIE_MODEL_REGISTRY
    WHERE model_name = 'SERVICE_HEALTH_V2' AND model_revision = '003-r1';
  renamed := REGEXP_REPLACE(y, 'SERVICE_HEALTH_V2', 'OSSIE_RT_SERVICE_HEALTH_V2', 1, 0, 'i');
  IF (REGEXP_COUNT(renamed, '^[ -]*name:[ ]*"?OSSIE_RT_SERVICE_HEALTH_V2"?[ ]*$', 1, 'm') <> 1) THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1', 'V02', 'Rehearsal import (QUALITY)', 'FAIL', 'rename guard failed; sha256=' || :sha;
    RAISE test_failed;
  END IF;
  CALL SYSTEM$CREATE_SEMANTIC_VIEW_FROM_OSSIE_YAML('REVORA_DB.QUALITY', :renamed);
  INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
    SELECT '003-r1', 'V02', 'Rehearsal import (QUALITY)', 'PASS', 'imported QUALITY.OSSIE_RT_SERVICE_HEALTH_V2; yaml sha256=' || :sha;
  RETURN 'V02 PASS: imported REVORA_DB.QUALITY.OSSIE_RT_SERVICE_HEALTH_V2 (yaml sha256 ' || sha || ')';
EXCEPTION
  WHEN OTHER THEN
    IF (SQLCODE NOT IN (-20001, -20002)) THEN
      err := SQLERRM;
      INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
        SELECT '003-r1', 'V02', 'Rehearsal import (QUALITY)', 'ERROR', :err;
    END IF;
    RAISE;
END;
$$;

-- V03 · Rehearsal: all 8 metrics are native DESCRIBE objects
EXECUTE IMMEDIATE $$
DECLARE
  test_failed   EXCEPTION (-20001, 'REVORA V03 FAILED: not all 8 V2 metrics are native METRIC/DERIVED_METRIC objects in the rehearsal view. Details: REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG');
  prereq_failed EXCEPTION (-20002, 'REVORA V03 BLOCKED: prerequisite V02 (rehearsal import) has not passed.');
  ok NUMBER; n NUMBER; found VARCHAR; qid VARCHAR; detail VARCHAR; err VARCHAR;
BEGIN
  SELECT COUNT_IF(status = 'PASS') INTO :ok FROM (
    SELECT status FROM REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG
    WHERE batch_version = '003-r1' AND test_id = 'V02'
    QUALIFY ROW_NUMBER() OVER (ORDER BY run_at DESC) = 1);
  IF (ok = 0) THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1', 'V03', 'Rehearsal native metrics', 'BLOCKED', 'V02 not passed';
    RAISE prereq_failed;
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
    RAISE test_failed;
  END IF;
  INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
    SELECT '003-r1', 'V03', 'Rehearsal native metrics', 'PASS', :detail;
  RETURN 'V03 PASS: ' || detail;
EXCEPTION
  WHEN OTHER THEN
    IF (SQLCODE NOT IN (-20001, -20002)) THEN
      err := SQLERRM;
      INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
        SELECT '003-r1', 'V03', 'Rehearsal native metrics', 'ERROR', :err;
    END IF;
    RAISE;
END;
$$;

-- V04 · Rehearsal: every metric equals a direct query on CORE.INCIDENTS; invariants hold
EXECUTE IMMEDIATE $$
DECLARE
  test_failed   EXCEPTION (-20001, 'REVORA V04 FAILED: rehearsal V2 metrics differ from direct CORE.INCIDENTS counts or violate invariants. Details: REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG');
  prereq_failed EXCEPTION (-20002, 'REVORA V04 BLOCKED: prerequisite V02 (rehearsal import) has not passed.');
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
    RAISE prereq_failed;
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
      OR t <> 5 OR u <> 4 OR (c + h + m + l) <> t OR (r + u) <> t) THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1', 'V04', 'Rehearsal values vs CORE', 'FAIL', :detail;
    RAISE test_failed;
  END IF;
  INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
    SELECT '003-r1', 'V04', 'Rehearsal values vs CORE', 'PASS', :detail;
  RETURN 'V04 PASS: ' || detail;
EXCEPTION
  WHEN OTHER THEN
    IF (SQLCODE NOT IN (-20001, -20002)) THEN
      err := SQLERRM;
      INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
        SELECT '003-r1', 'V04', 'Rehearsal values vs CORE', 'ERROR', 'NOT QUERYABLE OR TYPE ERROR: ' || :err;
    END IF;
    RAISE;
END;
$$;

-- V05 · Reconciliation with the original SERVICE_HEALTH (read-only on it).
-- Discovers SERVICE_HEALTH's metrics from DESCRIBE, queries each one, and requires
-- the rehearsal V2 total (5) and unresolved (4) values to appear among them.
-- The detail lists every SERVICE_HEALTH metric=value for human confirmation.
EXECUTE IMMEDIATE $$
DECLARE
  test_failed   EXCEPTION (-20001, 'REVORA V05 FAILED: SERVICE_HEALTH metric values do not reconcile with V2 total/unresolved. Details: REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG');
  prereq_failed EXCEPTION (-20002, 'REVORA V05 BLOCKED: prerequisite V04 (rehearsal values) has not passed.');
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
    RAISE prereq_failed;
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
         IFF(rec.kind = 'METRIC' AND rec.parent IS NOT NULL, '"' || rec.parent || '".', '') || '"' || rec.name || '")';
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
    RAISE test_failed;
  END IF;
  INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
    SELECT '003-r1', 'V05', 'Reconcile with SERVICE_HEALTH', 'PASS', :detail;
  RETURN 'V05 PASS: ' || detail;
EXCEPTION
  WHEN OTHER THEN
    IF (SQLCODE NOT IN (-20001, -20002)) THEN
      err := SQLERRM;
      INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
        SELECT '003-r1', 'V05', 'Reconcile with SERVICE_HEALTH', 'ERROR', :err;
    END IF;
    RAISE;
END;
$$;

-- =====================================================================
-- SECTION D — Promotion to REVORA_DB.SEMANTICS.SERVICE_HEALTH_V2 (requires your approval:
-- running this section IS the approval). V06 import · V07 native · V08 values ·
-- V09 export · V10 protected views unchanged.
-- =====================================================================

-- V06 · Promotion import. Gates: batch-002 verdict 11/11 PASS; V01–V05 latest PASS;
--       no pre-existing SERVICE_HEALTH_V2 that Revora did not create.
EXECUTE IMMEDIATE $$
DECLARE
  test_failed   EXCEPTION (-20001, 'REVORA V06 FAILED: model-name guard failed or a SERVICE_HEALTH_V2 not created by Revora already exists; import refused. Details: REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG');
  prereq_failed EXCEPTION (-20002, 'REVORA V06 BLOCKED: batch 002 is not 11/11 PASS or V01–V05 have not all passed.');
  rt_pass NUMBER; rt_total NUMBER; v_pass NUMBER; existing NUMBER; ours NUMBER;
  y VARCHAR; sha VARCHAR; qid VARCHAR; err VARCHAR;
BEGIN
  SELECT COUNT_IF(status = 'PASS'), COUNT(*) INTO :rt_pass, :rt_total FROM (
    SELECT status FROM REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG WHERE batch_version = '002-r2'
    QUALIFY ROW_NUMBER() OVER (PARTITION BY test_id ORDER BY run_at DESC) = 1);
  SELECT COUNT_IF(status = 'PASS') INTO :v_pass FROM (
    SELECT status FROM REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG
    WHERE batch_version = '003-r1' AND test_id IN ('V01', 'V02', 'V03', 'V04', 'V05')
    QUALIFY ROW_NUMBER() OVER (PARTITION BY test_id ORDER BY run_at DESC) = 1);
  IF (rt_pass <> 11 OR rt_total <> 11 OR v_pass <> 5) THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1', 'V06', 'Promotion import (SEMANTICS)', 'BLOCKED',
             'batch002 pass=' || :rt_pass || '/' || :rt_total || ' V01-V05 pass=' || :v_pass || '/5';
    RAISE prereq_failed;
  END IF;
  SHOW SEMANTIC VIEWS IN SCHEMA REVORA_DB.SEMANTICS;
  qid := SQLID;
  SELECT COUNT(*) INTO :existing FROM TABLE(RESULT_SCAN(:qid)) WHERE "name" = 'SERVICE_HEALTH_V2';
  SELECT COUNT(*) INTO :ours FROM REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG WHERE test_id = 'V06' AND status = 'PASS';
  SELECT yaml_text, yaml_sha256 INTO :y, :sha FROM REVORA_DB.GOVERNANCE.OSSIE_MODEL_REGISTRY
    WHERE model_name = 'SERVICE_HEALTH_V2' AND model_revision = '003-r1';
  IF ((existing > 0 AND ours = 0) OR REGEXP_COUNT(y, '^[ -]*name:[ ]*"?SERVICE_HEALTH_V2"?[ ]*$', 1, 'm') <> 1) THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1', 'V06', 'Promotion import (SEMANTICS)', 'FAIL',
             'existing_v2=' || :existing || ' prior_revora_v06_pass=' || :ours || ' sha256=' || :sha;
    RAISE test_failed;
  END IF;
  CALL SYSTEM$CREATE_SEMANTIC_VIEW_FROM_OSSIE_YAML('REVORA_DB.SEMANTICS', :y);
  INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
    SELECT '003-r1', 'V06', 'Promotion import (SEMANTICS)', 'PASS', 'imported SEMANTICS.SERVICE_HEALTH_V2; yaml sha256=' || :sha;
  RETURN 'V06 PASS: imported REVORA_DB.SEMANTICS.SERVICE_HEALTH_V2 (yaml sha256 ' || sha || ')';
EXCEPTION
  WHEN OTHER THEN
    IF (SQLCODE NOT IN (-20001, -20002)) THEN
      err := SQLERRM;
      INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
        SELECT '003-r1', 'V06', 'Promotion import (SEMANTICS)', 'ERROR', :err;
    END IF;
    RAISE;
END;
$$;

-- V07 · SERVICE_HEALTH_V2: all 8 metrics native
EXECUTE IMMEDIATE $$
DECLARE
  test_failed   EXCEPTION (-20001, 'REVORA V07 FAILED: not all 8 metrics are native in SEMANTICS.SERVICE_HEALTH_V2. Details: REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG');
  prereq_failed EXCEPTION (-20002, 'REVORA V07 BLOCKED: prerequisite V06 (promotion import) has not passed.');
  ok NUMBER; n NUMBER; found VARCHAR; qid VARCHAR; detail VARCHAR; err VARCHAR;
BEGIN
  SELECT COUNT_IF(status = 'PASS') INTO :ok FROM (
    SELECT status FROM REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG
    WHERE batch_version = '003-r1' AND test_id = 'V06'
    QUALIFY ROW_NUMBER() OVER (ORDER BY run_at DESC) = 1);
  IF (ok = 0) THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1', 'V07', 'V2 native metrics', 'BLOCKED', 'V06 not passed';
    RAISE prereq_failed;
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
    RAISE test_failed;
  END IF;
  INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
    SELECT '003-r1', 'V07', 'V2 native metrics', 'PASS', :detail;
  RETURN 'V07 PASS: ' || detail;
EXCEPTION
  WHEN OTHER THEN
    IF (SQLCODE NOT IN (-20001, -20002)) THEN
      err := SQLERRM;
      INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
        SELECT '003-r1', 'V07', 'V2 native metrics', 'ERROR', :err;
    END IF;
    RAISE;
END;
$$;

-- V08 · SERVICE_HEALTH_V2 values equal direct CORE.INCIDENTS counts
EXECUTE IMMEDIATE $$
DECLARE
  test_failed   EXCEPTION (-20001, 'REVORA V08 FAILED: SERVICE_HEALTH_V2 metrics differ from direct CORE.INCIDENTS counts or violate invariants. Details: REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG');
  prereq_failed EXCEPTION (-20002, 'REVORA V08 BLOCKED: prerequisite V06 (promotion import) has not passed.');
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
    RAISE prereq_failed;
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
      OR t <> 5 OR u <> 4 OR (c + h + m + l) <> t OR (r + u) <> t) THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1', 'V08', 'V2 values vs CORE', 'FAIL', :detail;
    RAISE test_failed;
  END IF;
  INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
    SELECT '003-r1', 'V08', 'V2 values vs CORE', 'PASS', :detail;
  RETURN 'V08 PASS: ' || detail;
EXCEPTION
  WHEN OTHER THEN
    IF (SQLCODE NOT IN (-20001, -20002)) THEN
      err := SQLERRM;
      INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
        SELECT '003-r1', 'V08', 'V2 values vs CORE', 'ERROR', 'NOT QUERYABLE OR TYPE ERROR: ' || :err;
    END IF;
    RAISE;
END;
$$;

-- V09 · Export SERVICE_HEALTH_V2 to Ossie YAML (stored in the log for local compare)
EXECUTE IMMEDIATE $$
DECLARE
  test_failed   EXCEPTION (-20001, 'REVORA V09 FAILED: V2 export is empty, not 0.1.1, or missing a metric name. Details: REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG');
  prereq_failed EXCEPTION (-20002, 'REVORA V09 BLOCKED: prerequisite V08 (V2 values) has not passed.');
  ok NUMBER; y VARCHAR; missing VARCHAR DEFAULT ''; err VARCHAR;
BEGIN
  SELECT COUNT_IF(status = 'PASS') INTO :ok FROM (
    SELECT status FROM REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG
    WHERE batch_version = '003-r1' AND test_id = 'V08'
    QUALIFY ROW_NUMBER() OVER (ORDER BY run_at DESC) = 1);
  IF (ok = 0) THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1', 'V09', 'V2 export', 'BLOCKED', 'V08 not passed';
    RAISE prereq_failed;
  END IF;
  y := (SELECT SYSTEM$READ_OSSIE_YAML_FROM_SEMANTIC_VIEW('REVORA_DB.SEMANTICS.SERVICE_HEALTH_V2'));
  IF (y IS NULL OR LENGTH(y) = 0) THEN missing := 'EMPTY_EXPORT '; END IF;
  IF (REGEXP_COUNT(COALESCE(y, ''), '0[.]1[.]1') = 0) THEN missing := missing || 'VERSION_0.1.1 '; END IF;
  IF (REGEXP_COUNT(COALESCE(y, ''), 'unresolved_critical_incidents', 1, 'i') = 0) THEN missing := missing || 'unresolved_critical_incidents '; END IF;
  IF (REGEXP_COUNT(COALESCE(y, ''), 'total_incidents', 1, 'i') = 0) THEN missing := missing || 'total_incidents '; END IF;
  IF (REGEXP_COUNT(COALESCE(y, ''), 'low_incidents', 1, 'i') = 0) THEN missing := missing || 'low_incidents '; END IF;
  IF (missing <> '') THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1', 'V09', 'V2 export', 'FAIL', 'missing: ' || :missing || ' | export: ' || COALESCE(:y, '<null>');
    RAISE test_failed;
  END IF;
  INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
    SELECT '003-r1', 'V09', 'V2 export', 'PASS', :y;
  RETURN 'V09 PASS: export is 0.1.1 and names the V2 metrics (' || LENGTH(y) || ' chars)';
EXCEPTION
  WHEN OTHER THEN
    IF (SQLCODE NOT IN (-20001, -20002)) THEN
      err := SQLERRM;
      INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
        SELECT '003-r1', 'V09', 'V2 export', 'ERROR', :err;
    END IF;
    RAISE;
END;
$$;

-- V10 · SERVICE_HEALTH and SERVICE_HEALTH_OSSIE_TEST unchanged since the V00 baseline
EXECUTE IMMEDIATE $$
DECLARE
  test_failed   EXCEPTION (-20001, 'REVORA V10 FAILED: a protected semantic view is missing or its created_on changed since V00. Details: REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG');
  prereq_failed EXCEPTION (-20002, 'REVORA V10 BLOCKED: no V00 baseline recorded; run V00 first.');
  baseline VARCHAR; snap VARCHAR; qid VARCHAR; detail VARCHAR; err VARCHAR;
BEGIN
  SELECT MAX(detail) INTO :baseline FROM (
    SELECT detail FROM REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG
    WHERE batch_version = '003-r1' AND test_id = 'V00' AND status = 'PASS' ORDER BY run_at ASC LIMIT 1);
  IF (baseline IS NULL) THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '003-r1', 'V10', 'Protected views preserved', 'BLOCKED', 'no V00 baseline';
    RAISE prereq_failed;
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
    RAISE test_failed;
  END IF;
  INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
    SELECT '003-r1', 'V10', 'Protected views preserved', 'PASS', :detail;
  RETURN 'V10 PASS: ' || detail;
EXCEPTION
  WHEN OTHER THEN
    IF (SQLCODE NOT IN (-20001, -20002)) THEN
      err := SQLERRM;
      INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
        SELECT '003-r1', 'V10', 'Protected views preserved', 'ERROR', :err;
    END IF;
    RAISE;
END;
$$;

-- =====================================================================
-- SECTION E — Report (READ-ONLY). Save as snowflake/captures/003/*.
-- =====================================================================
SELECT test_id, test_name, status, LEFT(detail, 300) AS detail, run_at
FROM REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG
WHERE batch_version = '003-r1'
QUALIFY ROW_NUMBER() OVER (PARTITION BY test_id ORDER BY run_at DESC) = 1
ORDER BY test_id;

SELECT IFF(COUNT_IF(status = 'PASS') = 11 AND COUNT(*) = 11,
           'SERVICE_HEALTH_V2 VERIFIED: 11/11 tests passed',
           'NOT VERIFIED: ' || COUNT_IF(status = 'PASS') || '/11 passed; failing or missing: ' ||
             COALESCE(LISTAGG(IFF(status <> 'PASS', test_id || '=' || status, NULL), ', '), '(missing tests)')) AS verdict
FROM (SELECT test_id, status FROM REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG
      WHERE batch_version = '003-r1'
      QUALIFY ROW_NUMBER() OVER (PARTITION BY test_id ORDER BY run_at DESC) = 1);

-- V2 export text (copy cell → snowflake/captures/003/service_health_v2_export.yaml)
SELECT detail AS service_health_v2_export_yaml FROM REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG
WHERE batch_version = '003-r1' AND test_id = 'V09' AND status = 'PASS'
ORDER BY run_at DESC LIMIT 1;

-- Business view of V2 (informational): incidents by severity and status
SELECT * FROM SEMANTIC_VIEW(
  REVORA_DB.SEMANTICS.SERVICE_HEALTH_V2
  DIMENSIONS incidents.severity, incidents.status
  METRICS total_incidents, unresolved_incidents
) ORDER BY severity, status;
