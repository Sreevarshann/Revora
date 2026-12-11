-- =====================================================================
-- REVORA · SQL batch 002 (revision 002-r2) · Apache Ossie 0.1.1 metric round-trip
--
-- RUN IN SNOWSIGHT, ONE SECTION AT A TIME (select the section → Run).
-- Each test (T00–T10) is an independent block that:
--   * refuses to run unless its prerequisite test's latest result is PASS
--     (status BLOCKED + error "REVORA Txx BLOCKED"),
--   * logs PASS / FAIL / ERROR / BLOCKED to REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG,
--   * raises an error naming the test on anything but PASS.
-- FAIL = an assertion failed. ERROR = Snowflake rejected a statement
-- (e.g. a metric is not queryable). Re-running any section is safe.
--
-- SAFETY CONTRACT (audited; see docs/OSSIE_ROUNDTRIP.md §Batch 002 audit)
--   * REVORA_DB.SEMANTICS, CORE, ONTOLOGY: read-only (SHOW / DESCRIBE / GET_DDL /
--     SYSTEM$READ_OSSIE_YAML_FROM_SEMANTIC_VIEW). Nothing is written there.
--   * No DROP, no CREATE OR REPLACE, no ALTER, no TRUNCATE, no DELETE.
--   * No account, security, role, grant, warehouse or billing settings change.
--   * New objects only:
--       REVORA_DB.QUALITY.OSSIE_RT_APPLICATIONS, OSSIE_RT_INCIDENTS (tables)
--       REVORA_DB.QUALITY.OSSIE_RT_FIXTURE, OSSIE_RT_FIXTURE_GEN2 (semantic views)
--       REVORA_DB.GOVERNANCE.OSSIE_MODEL_REGISTRY, OSSIE_RT_TEST_LOG (tables)
--   * The Ossie import procedure REPLACES a view of the same name in the target
--     schema. It is only ever called with target 'REVORA_DB.QUALITY' and a model
--     name asserted to be OSSIE_RT_FIXTURE or OSSIE_RT_FIXTURE_GEN2.
--   * Warehouse: REVORA_DEV_WH only, a few seconds of compute.
-- =====================================================================

USE WAREHOUSE REVORA_DEV_WH;

-- =====================================================================
-- SECTION 1 — Setup (idempotent): log + registry tables, fixture tables, seed
-- =====================================================================
CREATE TABLE IF NOT EXISTS REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (
  run_at        TIMESTAMP_LTZ DEFAULT CURRENT_TIMESTAMP(),
  batch_version VARCHAR,
  test_id       VARCHAR,
  test_name     VARCHAR,
  status        VARCHAR,          -- PASS | FAIL | ERROR | BLOCKED
  detail        VARCHAR,
  run_by_role   VARCHAR DEFAULT CURRENT_ROLE()
) COMMENT = 'Revora: Apache Ossie round-trip test results (append-only)';

CREATE TABLE IF NOT EXISTS REVORA_DB.GOVERNANCE.OSSIE_MODEL_REGISTRY (
  model_name     VARCHAR NOT NULL,
  model_revision VARCHAR NOT NULL,
  ossie_version  VARCHAR NOT NULL,
  yaml_text      VARCHAR NOT NULL,
  yaml_sha256    VARCHAR NOT NULL,
  registered_at  TIMESTAMP_LTZ DEFAULT CURRENT_TIMESTAMP()
) COMMENT = 'Revora: version-controlled Apache Ossie models (source of truth is Git)';

CREATE TABLE IF NOT EXISTS REVORA_DB.QUALITY.OSSIE_RT_APPLICATIONS (
  application_id    VARCHAR NOT NULL PRIMARY KEY,
  application_name  VARCHAR NOT NULL,
  criticality_tier  NUMBER(1,0) NOT NULL
) COMMENT = 'Revora synthetic fixture for Ossie round-trip tests';

CREATE TABLE IF NOT EXISTS REVORA_DB.QUALITY.OSSIE_RT_INCIDENTS (
  incident_id     VARCHAR NOT NULL PRIMARY KEY,
  application_id  VARCHAR NOT NULL,
  severity        VARCHAR NOT NULL,
  status          VARCHAR NOT NULL,
  is_resolved     BOOLEAN NOT NULL,
  opened_at       TIMESTAMP_NTZ NOT NULL
) COMMENT = 'Revora synthetic fixture for Ossie round-trip tests';

MERGE INTO REVORA_DB.QUALITY.OSSIE_RT_APPLICATIONS t
USING (SELECT column1 AS application_id, column2 AS application_name, column3 AS criticality_tier
       FROM VALUES
  ('APP-RT-01', 'Helix Billing Engine',   0),
  ('APP-RT-02', 'Orbit Catalog Service',  1),
  ('APP-RT-03', 'Quill Notification Hub', 2)) s
ON t.application_id = s.application_id
WHEN MATCHED THEN UPDATE SET application_name = s.application_name, criticality_tier = s.criticality_tier
WHEN NOT MATCHED THEN INSERT (application_id, application_name, criticality_tier)
                      VALUES (s.application_id, s.application_name, s.criticality_tier);

-- Expected from these rows: total 5 · unresolved 4 (only 001 resolved)
--                           critical 2 (P1: 001, 003) · other 3 (002, 004, 005)
MERGE INTO REVORA_DB.QUALITY.OSSIE_RT_INCIDENTS t
USING (SELECT column1 AS incident_id, column2 AS application_id, column3 AS severity,
              column4 AS status, column5 AS is_resolved, column6::TIMESTAMP_NTZ AS opened_at
       FROM VALUES
  ('INC-RT-001', 'APP-RT-01', 'P1', 'RESOLVED',      TRUE,  '2026-11-02 08:14:00'),
  ('INC-RT-002', 'APP-RT-01', 'P2', 'OPEN',          FALSE, '2026-11-09 13:40:00'),
  ('INC-RT-003', 'APP-RT-02', 'P1', 'INVESTIGATING', FALSE, '2026-11-17 22:05:00'),
  ('INC-RT-004', 'APP-RT-03', 'P3', 'OPEN',          FALSE, '2026-11-24 10:30:00'),
  ('INC-RT-005', 'APP-RT-02', 'P2', 'MITIGATED',     FALSE, '2026-12-01 06:55:00')) s
ON t.incident_id = s.incident_id
WHEN MATCHED THEN UPDATE SET application_id = s.application_id, severity = s.severity,
                             status = s.status, is_resolved = s.is_resolved, opened_at = s.opened_at
WHEN NOT MATCHED THEN INSERT (incident_id, application_id, severity, status, is_resolved, opened_at)
                      VALUES (s.incident_id, s.application_id, s.severity, s.status, s.is_resolved, s.opened_at);

-- Register the model. The $$…$$ text is byte-identical to
-- semantic/fixtures/ossie_rt_fixture.ossie.yaml (wrapped in marker comments);
-- `tools/ossie_check.py embed-check` enforces this and prints the SHA-256 that
-- T02 reports, so you can confirm Snowflake received the exact Git model.
MERGE INTO REVORA_DB.GOVERNANCE.OSSIE_MODEL_REGISTRY t
USING (SELECT 'OSSIE_RT_FIXTURE' AS model_name, '002-r2' AS model_revision, '0.1.1' AS ossie_version,
              $$# OSSIE-YAML-BEGIN
# Revora · Apache Ossie 0.1.1 round-trip fixture model
# Purpose: prove that metrics written as MODEL-LEVEL aggregates over declared
# fields import into Snowflake as native (derived) semantic-view metrics.
# Source tables: REVORA_DB.QUALITY.OSSIE_RT_* (synthetic, created by batch 002).
# Expected values: total_incidents=5, unresolved_incidents=4,
#                  critical_incidents=2 (P1), other_incidents=3 (not P1)
# Invariant: critical_incidents + other_incidents = total_incidents
version: "0.1.1"
semantic_model:
  - name: OSSIE_RT_FIXTURE
    description: Revora round-trip fixture for incident health metrics.
    datasets:
      - name: incidents
        source: REVORA_DB.QUALITY.OSSIE_RT_INCIDENTS
        primary_key: [incident_id]
        description: Synthetic operational incidents.
        fields:
          - name: incident_id
            expression:
              dialects:
                - {dialect: SNOWFLAKE, expression: incident_id}
                - {dialect: ANSI_SQL, expression: incident_id}
            dimension: {is_time: false}
          - name: application_id
            expression:
              dialects:
                - {dialect: SNOWFLAKE, expression: application_id}
                - {dialect: ANSI_SQL, expression: application_id}
            dimension: {is_time: false}
          - name: severity
            expression:
              dialects:
                - {dialect: SNOWFLAKE, expression: severity}
                - {dialect: ANSI_SQL, expression: severity}
            dimension: {is_time: false}
          - name: status
            expression:
              dialects:
                - {dialect: SNOWFLAKE, expression: status}
                - {dialect: ANSI_SQL, expression: status}
            dimension: {is_time: false}
          - name: is_resolved
            expression:
              dialects:
                - {dialect: SNOWFLAKE, expression: is_resolved}
                - {dialect: ANSI_SQL, expression: is_resolved}
            dimension: {is_time: false}
          - name: opened_at
            expression:
              dialects:
                - {dialect: SNOWFLAKE, expression: opened_at}
                - {dialect: ANSI_SQL, expression: opened_at}
            dimension: {is_time: true}
      - name: applications
        source: REVORA_DB.QUALITY.OSSIE_RT_APPLICATIONS
        primary_key: [application_id]
        description: Synthetic business applications.
        fields:
          - name: application_id
            expression:
              dialects:
                - {dialect: SNOWFLAKE, expression: application_id}
                - {dialect: ANSI_SQL, expression: application_id}
            dimension: {is_time: false}
          - name: application_name
            expression:
              dialects:
                - {dialect: SNOWFLAKE, expression: application_name}
                - {dialect: ANSI_SQL, expression: application_name}
            dimension: {is_time: false}
          - name: criticality_tier
            expression:
              dialects:
                - {dialect: SNOWFLAKE, expression: criticality_tier}
                - {dialect: ANSI_SQL, expression: criticality_tier}
            dimension: {is_time: false}
    relationships:
      - name: incident_affects_application
        from: incidents
        to: applications
        from_columns: [application_id]
        to_columns: [application_id]
    # Model-level metrics only (Ossie 0.1.1 has no dataset-level metrics).
    # Each aggregates DECLARED fields, qualified as dataset.field, so Snowflake
    # can create them as native derived metrics (queried without a table prefix).
    metrics:
      - name: total_incidents
        description: Count of incidents.
        expression:
          dialects:
            - {dialect: SNOWFLAKE, expression: "COUNT(incidents.incident_id)"}
            - {dialect: ANSI_SQL, expression: "COUNT(incidents.incident_id)"}
      - name: unresolved_incidents
        description: Incidents not yet resolved.
        expression:
          dialects:
            - {dialect: SNOWFLAKE, expression: "SUM(CASE WHEN incidents.is_resolved THEN 0 ELSE 1 END)"}
            - {dialect: ANSI_SQL, expression: "SUM(CASE WHEN incidents.is_resolved THEN 0 ELSE 1 END)"}
      - name: critical_incidents
        description: Critical incidents (severity P1).
        expression:
          dialects:
            - {dialect: SNOWFLAKE, expression: "SUM(CASE WHEN incidents.severity = 'P1' THEN 1 ELSE 0 END)"}
            - {dialect: ANSI_SQL, expression: "SUM(CASE WHEN incidents.severity = 'P1' THEN 1 ELSE 0 END)"}
      - name: other_incidents
        description: Non-critical incidents (any severity other than P1).
        expression:
          dialects:
            - {dialect: SNOWFLAKE, expression: "SUM(CASE WHEN incidents.severity = 'P1' THEN 0 ELSE 1 END)"}
            - {dialect: ANSI_SQL, expression: "SUM(CASE WHEN incidents.severity = 'P1' THEN 0 ELSE 1 END)"}
# OSSIE-YAML-END$$ AS yaml_text) s
ON t.model_name = s.model_name AND t.model_revision = s.model_revision
WHEN MATCHED THEN UPDATE SET yaml_text = s.yaml_text, yaml_sha256 = SHA2(s.yaml_text, 256),
                             ossie_version = s.ossie_version, registered_at = CURRENT_TIMESTAMP()
WHEN NOT MATCHED THEN INSERT (model_name, model_revision, ossie_version, yaml_text, yaml_sha256)
                      VALUES (s.model_name, s.model_revision, s.ossie_version, s.yaml_text, SHA2(s.yaml_text, 256));

-- =====================================================================
-- SECTION 2 — T00 baseline of the protected view + T01 fixture validation
-- =====================================================================

-- T00 · Original Semantic View baseline (read-only on SEMANTICS)
EXECUTE IMMEDIATE $$
DECLARE
  test_failed EXCEPTION (-20001, 'REVORA T00 FAILED: REVORA_DB.SEMANTICS.SERVICE_HEALTH not found. Details: REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG');
  n NUMBER; created VARCHAR; qid VARCHAR; err VARCHAR;
BEGIN
  SHOW SEMANTIC VIEWS LIKE 'SERVICE_HEALTH' IN SCHEMA REVORA_DB.SEMANTICS;
  qid := SQLID;
  SELECT COUNT(*), MAX(TO_VARCHAR("created_on", 'YYYY-MM-DD HH24:MI:SS.FF9 TZHTZM'))
    INTO :n, :created
    FROM TABLE(RESULT_SCAN(:qid)) WHERE "name" = 'SERVICE_HEALTH';
  IF (n <> 1) THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '002-r2', 'T00', 'Protected view baseline', 'FAIL', 'SERVICE_HEALTH rows found: ' || :n;
    RAISE test_failed;
  END IF;
  INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
    SELECT '002-r2', 'T00', 'Protected view baseline', 'PASS', :created;
  RETURN 'T00 PASS: SERVICE_HEALTH created_on = ' || created;
EXCEPTION
  WHEN OTHER THEN
    IF (SQLCODE NOT IN (-20001, -20002)) THEN
      err := SQLERRM;
      INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
        SELECT '002-r2', 'T00', 'Protected view baseline', 'ERROR', :err;
    END IF;
    RAISE;
END;
$$;

-- T01 · Fixture creation: exact rows, expected direct counts, no orphans
EXECUTE IMMEDIATE $$
DECLARE
  test_failed EXCEPTION (-20001, 'REVORA T01 FAILED: fixture tables do not hold exactly the expected synthetic rows. Details: REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG');
  t NUMBER; u NUMBER; c NUMBER; o NUMBER; extra NUMBER; apps NUMBER; orphans NUMBER;
  reg NUMBER; detail VARCHAR; err VARCHAR;
BEGIN
  SELECT COUNT(*), COUNT_IF(NOT is_resolved), COUNT_IF(severity = 'P1'), COUNT_IF(severity <> 'P1'),
         COUNT_IF(incident_id NOT IN ('INC-RT-001','INC-RT-002','INC-RT-003','INC-RT-004','INC-RT-005'))
    INTO :t, :u, :c, :o, :extra
    FROM REVORA_DB.QUALITY.OSSIE_RT_INCIDENTS;
  SELECT COUNT(*) INTO :apps FROM REVORA_DB.QUALITY.OSSIE_RT_APPLICATIONS;
  SELECT COUNT(*) INTO :orphans
    FROM REVORA_DB.QUALITY.OSSIE_RT_INCIDENTS i
    LEFT JOIN REVORA_DB.QUALITY.OSSIE_RT_APPLICATIONS a ON a.application_id = i.application_id
    WHERE a.application_id IS NULL;
  SELECT COUNT(*) INTO :reg FROM REVORA_DB.GOVERNANCE.OSSIE_MODEL_REGISTRY
    WHERE model_name = 'OSSIE_RT_FIXTURE' AND model_revision = '002-r2';
  detail := 'incidents=' || t || ' unresolved=' || u || ' critical=' || c || ' other=' || o ||
            ' unexpected_ids=' || extra || ' applications=' || apps || ' orphans=' || orphans ||
            ' registry_rows=' || reg;
  IF (t <> 5 OR u <> 4 OR c <> 2 OR o <> 3 OR extra <> 0 OR apps <> 3 OR orphans <> 0 OR reg <> 1) THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '002-r2', 'T01', 'Fixture creation', 'FAIL', :detail;
    RAISE test_failed;
  END IF;
  INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
    SELECT '002-r2', 'T01', 'Fixture creation', 'PASS', :detail;
  RETURN 'T01 PASS: ' || detail;
EXCEPTION
  WHEN OTHER THEN
    IF (SQLCODE NOT IN (-20001, -20002)) THEN
      err := SQLERRM;
      INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
        SELECT '002-r2', 'T01', 'Fixture creation', 'ERROR', :err;
    END IF;
    RAISE;
END;
$$;

-- =====================================================================
-- SECTION 3 — Generation 1: T02 import · T03 native discovery · T04 queryable · T05 values
-- =====================================================================

-- T02 · Initial import (creates/replaces REVORA_DB.QUALITY.OSSIE_RT_FIXTURE only)
EXECUTE IMMEDIATE $$
DECLARE
  test_failed   EXCEPTION (-20001, 'REVORA T02 FAILED: registered YAML does not name model OSSIE_RT_FIXTURE exactly once; import refused. Details: REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG');
  prereq_failed EXCEPTION (-20002, 'REVORA T02 BLOCKED: prerequisite T01 (fixture creation) has not passed.');
  ok NUMBER; y VARCHAR; sha VARCHAR; err VARCHAR;
BEGIN
  SELECT COUNT_IF(status = 'PASS') INTO :ok FROM (
    SELECT status FROM REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG
    WHERE batch_version = '002-r2' AND test_id = 'T01'
    QUALIFY ROW_NUMBER() OVER (ORDER BY run_at DESC) = 1);
  IF (ok = 0) THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '002-r2', 'T02', 'Initial import', 'BLOCKED', 'T01 not passed';
    RAISE prereq_failed;
  END IF;
  SELECT yaml_text, yaml_sha256 INTO :y, :sha FROM REVORA_DB.GOVERNANCE.OSSIE_MODEL_REGISTRY
    WHERE model_name = 'OSSIE_RT_FIXTURE' AND model_revision = '002-r2';
  IF (REGEXP_COUNT(y, '^[ -]*name:[ ]*"?OSSIE_RT_FIXTURE"?[ ]*$', 1, 'm') <> 1) THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '002-r2', 'T02', 'Initial import', 'FAIL', 'model-name guard failed; sha256=' || :sha;
    RAISE test_failed;
  END IF;
  CALL SYSTEM$CREATE_SEMANTIC_VIEW_FROM_OSSIE_YAML('REVORA_DB.QUALITY', :y);
  INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
    SELECT '002-r2', 'T02', 'Initial import', 'PASS', 'imported REVORA_DB.QUALITY.OSSIE_RT_FIXTURE; yaml sha256=' || :sha;
  RETURN 'T02 PASS: imported REVORA_DB.QUALITY.OSSIE_RT_FIXTURE (yaml sha256 ' || sha || ')';
EXCEPTION
  WHEN OTHER THEN
    IF (SQLCODE NOT IN (-20001, -20002)) THEN
      err := SQLERRM;
      INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
        SELECT '002-r2', 'T02', 'Initial import', 'ERROR', :err;
    END IF;
    RAISE;
END;
$$;

-- T03 · Native metric discovery (gen 1): all 4 metrics must be DESCRIBE objects of
-- kind METRIC or DERIVED_METRIC — not merely text inside a custom extension.
EXECUTE IMMEDIATE $$
DECLARE
  test_failed   EXCEPTION (-20001, 'REVORA T03 FAILED: not all 4 metrics exist as native METRIC/DERIVED_METRIC objects in QUALITY.OSSIE_RT_FIXTURE. Details: REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG');
  prereq_failed EXCEPTION (-20002, 'REVORA T03 BLOCKED: prerequisite T02 (initial import) has not passed.');
  ok NUMBER; n NUMBER; found VARCHAR; ext NUMBER; qid VARCHAR; detail VARCHAR; err VARCHAR;
BEGIN
  SELECT COUNT_IF(status = 'PASS') INTO :ok FROM (
    SELECT status FROM REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG
    WHERE batch_version = '002-r2' AND test_id = 'T02'
    QUALIFY ROW_NUMBER() OVER (ORDER BY run_at DESC) = 1);
  IF (ok = 0) THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '002-r2', 'T03', 'Native metric discovery (gen 1)', 'BLOCKED', 'T02 not passed';
    RAISE prereq_failed;
  END IF;
  DESCRIBE SEMANTIC VIEW REVORA_DB.QUALITY.OSSIE_RT_FIXTURE;
  qid := SQLID;
  SELECT COUNT(DISTINCT UPPER("object_name")),
         LISTAGG(DISTINCT "object_kind" || ':' || "object_name", ', ')
    INTO :n, :found
    FROM TABLE(RESULT_SCAN(:qid))
    WHERE "object_kind" IN ('METRIC', 'DERIVED_METRIC')
      AND UPPER("object_name") IN ('TOTAL_INCIDENTS', 'UNRESOLVED_INCIDENTS', 'CRITICAL_INCIDENTS', 'OTHER_INCIDENTS');
  SELECT COUNT(*) INTO :ext FROM TABLE(RESULT_SCAN(:qid)) WHERE "property" ILIKE '%EXTENSION%';
  detail := 'native=' || n || '/4 [' || COALESCE(found, '') || '] extension_properties=' || ext;
  IF (n <> 4) THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '002-r2', 'T03', 'Native metric discovery (gen 1)', 'FAIL', :detail;
    RAISE test_failed;
  END IF;
  INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
    SELECT '002-r2', 'T03', 'Native metric discovery (gen 1)', 'PASS', :detail;
  RETURN 'T03 PASS: ' || detail;
EXCEPTION
  WHEN OTHER THEN
    IF (SQLCODE NOT IN (-20001, -20002)) THEN
      err := SQLERRM;
      INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
        SELECT '002-r2', 'T03', 'Native metric discovery (gen 1)', 'ERROR', :err;
    END IF;
    RAISE;
END;
$$;

-- T04 · First metric query (gen 1): the metrics must be QUERYABLE.
-- Prerequisite is T02 (not T03), so queryability is measured even if discovery fails.
-- ERROR here = Snowflake refused the query = metrics not queryable.
EXECUTE IMMEDIATE $$
DECLARE
  prereq_failed EXCEPTION (-20002, 'REVORA T04 BLOCKED: prerequisite T02 (initial import) has not passed.');
  ok NUMBER; t NUMBER; u NUMBER; c NUMBER; o NUMBER; detail VARCHAR; err VARCHAR;
BEGIN
  SELECT COUNT_IF(status = 'PASS') INTO :ok FROM (
    SELECT status FROM REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG
    WHERE batch_version = '002-r2' AND test_id = 'T02'
    QUALIFY ROW_NUMBER() OVER (ORDER BY run_at DESC) = 1);
  IF (ok = 0) THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '002-r2', 'T04', 'Metric query (gen 1)', 'BLOCKED', 'T02 not passed';
    RAISE prereq_failed;
  END IF;
  SELECT total_incidents, unresolved_incidents, critical_incidents, other_incidents
    INTO :t, :u, :c, :o
    FROM SEMANTIC_VIEW(
      REVORA_DB.QUALITY.OSSIE_RT_FIXTURE
      METRICS total_incidents, unresolved_incidents, critical_incidents, other_incidents);
  detail := 'queryable; total=' || t || ' unresolved=' || u || ' critical=' || c || ' other=' || o;
  INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
    SELECT '002-r2', 'T04', 'Metric query (gen 1)', 'PASS', :detail;
  RETURN 'T04 PASS: ' || detail;
EXCEPTION
  WHEN OTHER THEN
    IF (SQLCODE NOT IN (-20001, -20002)) THEN
      err := SQLERRM;
      INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
        SELECT '002-r2', 'T04', 'Metric query (gen 1)', 'ERROR', 'NOT QUERYABLE: ' || :err;
    END IF;
    RAISE;
END;
$$;

-- T05 · Numeric validation (gen 1): 5 / 4 / 2 / 3 and critical + other = total
EXECUTE IMMEDIATE $$
DECLARE
  test_failed   EXCEPTION (-20001, 'REVORA T05 FAILED: gen-1 metric values differ from expected total=5 unresolved=4 critical=2 other=3. Details: REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG');
  prereq_failed EXCEPTION (-20002, 'REVORA T05 BLOCKED: prerequisite T04 (metric query) has not passed.');
  ok NUMBER; t NUMBER; u NUMBER; c NUMBER; o NUMBER; detail VARCHAR; err VARCHAR;
BEGIN
  SELECT COUNT_IF(status = 'PASS') INTO :ok FROM (
    SELECT status FROM REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG
    WHERE batch_version = '002-r2' AND test_id = 'T04'
    QUALIFY ROW_NUMBER() OVER (ORDER BY run_at DESC) = 1);
  IF (ok = 0) THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '002-r2', 'T05', 'Numeric validation (gen 1)', 'BLOCKED', 'T04 not passed';
    RAISE prereq_failed;
  END IF;
  SELECT total_incidents, unresolved_incidents, critical_incidents, other_incidents
    INTO :t, :u, :c, :o
    FROM SEMANTIC_VIEW(
      REVORA_DB.QUALITY.OSSIE_RT_FIXTURE
      METRICS total_incidents, unresolved_incidents, critical_incidents, other_incidents);
  detail := 'expected 5/4/2/3, got ' || t || '/' || u || '/' || c || '/' || o;
  IF (t IS DISTINCT FROM 5 OR u IS DISTINCT FROM 4 OR c IS DISTINCT FROM 2 OR o IS DISTINCT FROM 3
      OR (c + o) IS DISTINCT FROM t) THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '002-r2', 'T05', 'Numeric validation (gen 1)', 'FAIL', :detail;
    RAISE test_failed;
  END IF;
  INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
    SELECT '002-r2', 'T05', 'Numeric validation (gen 1)', 'PASS', :detail;
  RETURN 'T05 PASS: ' || detail;
EXCEPTION
  WHEN OTHER THEN
    IF (SQLCODE NOT IN (-20001, -20002)) THEN
      err := SQLERRM;
      INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
        SELECT '002-r2', 'T05', 'Numeric validation (gen 1)', 'ERROR', :err;
    END IF;
    RAISE;
END;
$$;

-- =====================================================================
-- SECTION 4 — Generation 2: T06 export · T07 re-import · T08 discovery · T09 values
-- =====================================================================

-- T06 · Export gen 1 back to Ossie YAML. The full export is stored in the log
-- detail so it can be diffed locally against the Git source.
EXECUTE IMMEDIATE $$
DECLARE
  test_failed   EXCEPTION (-20001, 'REVORA T06 FAILED: export is empty, not version 0.1.1, or is missing a metric name. Details: REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG');
  prereq_failed EXCEPTION (-20002, 'REVORA T06 BLOCKED: prerequisite T05 (gen-1 numeric validation) has not passed.');
  ok NUMBER; y VARCHAR; missing VARCHAR; err VARCHAR;
BEGIN
  SELECT COUNT_IF(status = 'PASS') INTO :ok FROM (
    SELECT status FROM REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG
    WHERE batch_version = '002-r2' AND test_id = 'T05'
    QUALIFY ROW_NUMBER() OVER (ORDER BY run_at DESC) = 1);
  IF (ok = 0) THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '002-r2', 'T06', 'Export (gen 1)', 'BLOCKED', 'T05 not passed';
    RAISE prereq_failed;
  END IF;
  y := (SELECT SYSTEM$READ_OSSIE_YAML_FROM_SEMANTIC_VIEW('REVORA_DB.QUALITY.OSSIE_RT_FIXTURE'));
  missing := '';
  IF (y IS NULL OR LENGTH(y) = 0) THEN missing := 'EMPTY_EXPORT '; END IF;
  IF (REGEXP_COUNT(COALESCE(y, ''), '0[.]1[.]1') = 0) THEN missing := missing || 'VERSION_0.1.1 '; END IF;
  IF (REGEXP_COUNT(COALESCE(y, ''), 'total_incidents', 1, 'i') = 0) THEN missing := missing || 'total_incidents '; END IF;
  IF (REGEXP_COUNT(COALESCE(y, ''), 'unresolved_incidents', 1, 'i') = 0) THEN missing := missing || 'unresolved_incidents '; END IF;
  IF (REGEXP_COUNT(COALESCE(y, ''), 'critical_incidents', 1, 'i') = 0) THEN missing := missing || 'critical_incidents '; END IF;
  IF (REGEXP_COUNT(COALESCE(y, ''), 'other_incidents', 1, 'i') = 0) THEN missing := missing || 'other_incidents '; END IF;
  IF (missing <> '') THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '002-r2', 'T06', 'Export (gen 1)', 'FAIL', 'missing: ' || :missing || ' | export: ' || COALESCE(:y, '<null>');
    RAISE test_failed;
  END IF;
  INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
    SELECT '002-r2', 'T06', 'Export (gen 1)', 'PASS', :y;
  RETURN 'T06 PASS: export contains version 0.1.1 and all 4 metric names (' || LENGTH(y) || ' chars)';
EXCEPTION
  WHEN OTHER THEN
    IF (SQLCODE NOT IN (-20001, -20002)) THEN
      err := SQLERRM;
      INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
        SELECT '002-r2', 'T06', 'Export (gen 1)', 'ERROR', :err;
    END IF;
    RAISE;
END;
$$;

-- T07 · Second import: the exported YAML, renamed OSSIE_RT_FIXTURE → OSSIE_RT_FIXTURE_GEN2,
-- imported into REVORA_DB.QUALITY. Uses the export stored by the latest T06 PASS.
EXECUTE IMMEDIATE $$
DECLARE
  test_failed   EXCEPTION (-20001, 'REVORA T07 FAILED: could not rename the exported model to OSSIE_RT_FIXTURE_GEN2 exactly once; import refused. Details: REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG');
  prereq_failed EXCEPTION (-20002, 'REVORA T07 BLOCKED: prerequisite T06 (export) has not passed.');
  ok NUMBER; y VARCHAR; renamed VARCHAR; err VARCHAR;
BEGIN
  SELECT COUNT_IF(status = 'PASS'), MAX(IFF(status = 'PASS', detail, NULL)) INTO :ok, :y FROM (
    SELECT status, detail FROM REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG
    WHERE batch_version = '002-r2' AND test_id = 'T06'
    QUALIFY ROW_NUMBER() OVER (ORDER BY run_at DESC) = 1);
  IF (ok = 0) THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '002-r2', 'T07', 'Second import', 'BLOCKED', 'T06 not passed';
    RAISE prereq_failed;
  END IF;
  renamed := REGEXP_REPLACE(y, 'OSSIE_RT_FIXTURE', 'OSSIE_RT_FIXTURE_GEN2', 1, 0, 'i');
  IF (REGEXP_COUNT(renamed, '^[ -]*name:[ ]*"?OSSIE_RT_FIXTURE_GEN2"?[ ]*$', 1, 'm') <> 1) THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '002-r2', 'T07', 'Second import', 'FAIL', 'model-name line not found exactly once after rename';
    RAISE test_failed;
  END IF;
  CALL SYSTEM$CREATE_SEMANTIC_VIEW_FROM_OSSIE_YAML('REVORA_DB.QUALITY', :renamed);
  INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
    SELECT '002-r2', 'T07', 'Second import', 'PASS', 'imported REVORA_DB.QUALITY.OSSIE_RT_FIXTURE_GEN2 from gen-1 export';
  RETURN 'T07 PASS: imported REVORA_DB.QUALITY.OSSIE_RT_FIXTURE_GEN2';
EXCEPTION
  WHEN OTHER THEN
    IF (SQLCODE NOT IN (-20001, -20002)) THEN
      err := SQLERRM;
      INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
        SELECT '002-r2', 'T07', 'Second import', 'ERROR', :err;
    END IF;
    RAISE;
END;
$$;

-- T08 · Native metric discovery (gen 2)
EXECUTE IMMEDIATE $$
DECLARE
  test_failed   EXCEPTION (-20001, 'REVORA T08 FAILED: not all 4 metrics survived the second import as native METRIC/DERIVED_METRIC objects. Details: REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG');
  prereq_failed EXCEPTION (-20002, 'REVORA T08 BLOCKED: prerequisite T07 (second import) has not passed.');
  ok NUMBER; n NUMBER; found VARCHAR; ext NUMBER; qid VARCHAR; detail VARCHAR; err VARCHAR;
BEGIN
  SELECT COUNT_IF(status = 'PASS') INTO :ok FROM (
    SELECT status FROM REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG
    WHERE batch_version = '002-r2' AND test_id = 'T07'
    QUALIFY ROW_NUMBER() OVER (ORDER BY run_at DESC) = 1);
  IF (ok = 0) THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '002-r2', 'T08', 'Native metric discovery (gen 2)', 'BLOCKED', 'T07 not passed';
    RAISE prereq_failed;
  END IF;
  DESCRIBE SEMANTIC VIEW REVORA_DB.QUALITY.OSSIE_RT_FIXTURE_GEN2;
  qid := SQLID;
  SELECT COUNT(DISTINCT UPPER("object_name")),
         LISTAGG(DISTINCT "object_kind" || ':' || "object_name", ', ')
    INTO :n, :found
    FROM TABLE(RESULT_SCAN(:qid))
    WHERE "object_kind" IN ('METRIC', 'DERIVED_METRIC')
      AND UPPER("object_name") IN ('TOTAL_INCIDENTS', 'UNRESOLVED_INCIDENTS', 'CRITICAL_INCIDENTS', 'OTHER_INCIDENTS');
  SELECT COUNT(*) INTO :ext FROM TABLE(RESULT_SCAN(:qid)) WHERE "property" ILIKE '%EXTENSION%';
  detail := 'native=' || n || '/4 [' || COALESCE(found, '') || '] extension_properties=' || ext;
  IF (n <> 4) THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '002-r2', 'T08', 'Native metric discovery (gen 2)', 'FAIL', :detail;
    RAISE test_failed;
  END IF;
  INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
    SELECT '002-r2', 'T08', 'Native metric discovery (gen 2)', 'PASS', :detail;
  RETURN 'T08 PASS: ' || detail;
EXCEPTION
  WHEN OTHER THEN
    IF (SQLCODE NOT IN (-20001, -20002)) THEN
      err := SQLERRM;
      INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
        SELECT '002-r2', 'T08', 'Native metric discovery (gen 2)', 'ERROR', :err;
    END IF;
    RAISE;
END;
$$;

-- T09 · Gen-2 query + numeric validation. ERROR = not queryable; FAIL = wrong values.
EXECUTE IMMEDIATE $$
DECLARE
  test_failed   EXCEPTION (-20001, 'REVORA T09 FAILED: gen-2 metric values differ from expected total=5 unresolved=4 critical=2 other=3. Details: REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG');
  prereq_failed EXCEPTION (-20002, 'REVORA T09 BLOCKED: prerequisite T07 (second import) has not passed.');
  ok NUMBER; t NUMBER; u NUMBER; c NUMBER; o NUMBER; detail VARCHAR; err VARCHAR;
BEGIN
  SELECT COUNT_IF(status = 'PASS') INTO :ok FROM (
    SELECT status FROM REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG
    WHERE batch_version = '002-r2' AND test_id = 'T07'
    QUALIFY ROW_NUMBER() OVER (ORDER BY run_at DESC) = 1);
  IF (ok = 0) THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '002-r2', 'T09', 'Query + numeric validation (gen 2)', 'BLOCKED', 'T07 not passed';
    RAISE prereq_failed;
  END IF;
  SELECT total_incidents, unresolved_incidents, critical_incidents, other_incidents
    INTO :t, :u, :c, :o
    FROM SEMANTIC_VIEW(
      REVORA_DB.QUALITY.OSSIE_RT_FIXTURE_GEN2
      METRICS total_incidents, unresolved_incidents, critical_incidents, other_incidents);
  detail := 'expected 5/4/2/3, got ' || t || '/' || u || '/' || c || '/' || o;
  IF (t IS DISTINCT FROM 5 OR u IS DISTINCT FROM 4 OR c IS DISTINCT FROM 2 OR o IS DISTINCT FROM 3
      OR (c + o) IS DISTINCT FROM t) THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '002-r2', 'T09', 'Query + numeric validation (gen 2)', 'FAIL', :detail;
    RAISE test_failed;
  END IF;
  INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
    SELECT '002-r2', 'T09', 'Query + numeric validation (gen 2)', 'PASS', :detail;
  RETURN 'T09 PASS: ' || detail;
EXCEPTION
  WHEN OTHER THEN
    IF (SQLCODE NOT IN (-20001, -20002)) THEN
      err := SQLERRM;
      INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
        SELECT '002-r2', 'T09', 'Query + numeric validation (gen 2)', 'ERROR', 'NOT QUERYABLE: ' || :err;
    END IF;
    RAISE;
END;
$$;

-- =====================================================================
-- SECTION 5 — T10 protected-view check + final report (read-only on SEMANTICS)
-- =====================================================================

-- T10 · Original Semantic View preservation: created_on must equal the earliest T00 baseline
EXECUTE IMMEDIATE $$
DECLARE
  test_failed   EXCEPTION (-20001, 'REVORA T10 FAILED: SERVICE_HEALTH is missing or its created_on changed since the T00 baseline. Details: REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG');
  prereq_failed EXCEPTION (-20002, 'REVORA T10 BLOCKED: no T00 baseline recorded yet; run T00 first.');
  baseline VARCHAR; n NUMBER; created VARCHAR; qid VARCHAR; detail VARCHAR; err VARCHAR;
BEGIN
  SELECT MAX(detail) INTO :baseline FROM (
    SELECT detail FROM REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG
    WHERE test_id = 'T00' AND status = 'PASS' ORDER BY run_at ASC LIMIT 1);
  IF (baseline IS NULL) THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '002-r2', 'T10', 'Protected view preserved', 'BLOCKED', 'no T00 baseline';
    RAISE prereq_failed;
  END IF;
  SHOW SEMANTIC VIEWS LIKE 'SERVICE_HEALTH' IN SCHEMA REVORA_DB.SEMANTICS;
  qid := SQLID;
  SELECT COUNT(*), MAX(TO_VARCHAR("created_on", 'YYYY-MM-DD HH24:MI:SS.FF9 TZHTZM'))
    INTO :n, :created
    FROM TABLE(RESULT_SCAN(:qid)) WHERE "name" = 'SERVICE_HEALTH';
  detail := 'baseline=' || baseline || ' now=' || COALESCE(created, '<missing>');
  IF (n <> 1 OR created IS DISTINCT FROM baseline) THEN
    INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
      SELECT '002-r2', 'T10', 'Protected view preserved', 'FAIL', :detail;
    RAISE test_failed;
  END IF;
  INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
    SELECT '002-r2', 'T10', 'Protected view preserved', 'PASS', :detail;
  RETURN 'T10 PASS: ' || detail;
EXCEPTION
  WHEN OTHER THEN
    IF (SQLCODE NOT IN (-20001, -20002)) THEN
      err := SQLERRM;
      INSERT INTO REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG (batch_version, test_id, test_name, status, detail)
        SELECT '002-r2', 'T10', 'Protected view preserved', 'ERROR', :err;
    END IF;
    RAISE;
END;
$$;

-- Final report: latest result per test (read-only).
SELECT test_id, test_name, status, LEFT(detail, 200) AS detail, run_at
FROM REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG
WHERE batch_version = '002-r2'
QUALIFY ROW_NUMBER() OVER (PARTITION BY test_id ORDER BY run_at DESC) = 1
ORDER BY test_id;

-- Verdict: says VERIFIED only if all 11 tests' latest results are PASS.
SELECT IFF(COUNT_IF(status = 'PASS') = 11 AND COUNT(*) = 11,
           'ROUND-TRIP VERIFIED: 11/11 tests passed',
           'NOT VERIFIED: ' || COUNT_IF(status = 'PASS') || '/11 passed; failing or missing: ' ||
             COALESCE(LISTAGG(IFF(status <> 'PASS', test_id || '=' || status, NULL), ', '), '(missing tests)')) AS verdict
FROM (
  SELECT test_id, status FROM REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG
  WHERE batch_version = '002-r2'
  QUALIFY ROW_NUMBER() OVER (PARTITION BY test_id ORDER BY run_at DESC) = 1);

-- Copy-back: the gen-1 export, for the local diff (tools/ossie_check.py diff).
SELECT detail AS gen1_export_yaml
FROM REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG
WHERE batch_version = '002-r2' AND test_id = 'T06' AND status = 'PASS'
ORDER BY run_at DESC LIMIT 1;

-- =====================================================================
-- SECTION 6 — INFORMATIONAL (not a pass/fail criterion): metrics by a
-- dimension across the relationship. Derived metrics + DIMENSIONS is not
-- explicitly documented; an error here does not affect the verdict.
-- =====================================================================
SELECT * FROM SEMANTIC_VIEW(
  REVORA_DB.QUALITY.OSSIE_RT_FIXTURE
  DIMENSIONS applications.application_name
  METRICS total_incidents, unresolved_incidents
) ORDER BY application_name;   -- expected: Helix 2/1, Orbit 2/2, Quill 1/1

-- =====================================================================
-- SECTION 7 — Capture for SERVICE_HEALTH_V2 (read-only; independent of tests)
-- Paste each result back. If one statement errors, continue with the next.
-- =====================================================================
SELECT GET_DDL('SEMANTIC VIEW', 'REVORA_DB.SEMANTICS.SERVICE_HEALTH') AS service_health_ddl;
DESCRIBE SEMANTIC VIEW REVORA_DB.SEMANTICS.SERVICE_HEALTH;
SELECT SYSTEM$READ_OSSIE_YAML_FROM_SEMANTIC_VIEW('REVORA_DB.SEMANTICS.SERVICE_HEALTH') AS service_health_export;
SHOW SEMANTIC VIEWS LIKE 'SERVICE_HEALTH_OSSIE_TEST' IN DATABASE REVORA_DB;   -- locates the earlier test view
DESCRIBE TABLE REVORA_DB.CORE.DEPARTMENTS;
DESCRIBE TABLE REVORA_DB.CORE.APPLICATIONS;
DESCRIBE TABLE REVORA_DB.CORE.CLOUD_RESOURCES;
DESCRIBE TABLE REVORA_DB.CORE.INCIDENTS;
DESCRIBE TABLE REVORA_DB.ONTOLOGY.ENTITY_RELATIONSHIPS;
SHOW WAREHOUSES LIKE 'REVORA_DEV_WH';   -- size, auto_suspend, resource_monitor
