-- =====================================================================
-- REVORA · Admin script 010 · Read-only role and service user for the Revora backend
-- Run in Snowsight AFTER the batch 003 rehearsal worksheet (so the ON ALL grants below
-- cover the rehearsal view). Run All is fine: every statement is idempotent.
--
-- The grants are derived from every statement the backend can send
-- (backend/src/revora_api/data/snowflake.py; tables from backend/src/revora_api/contracts.py),
-- and backend/tests/test_snowflake_admin_scripts.py keeps them in sync:
--   SELECT CURRENT_ROLE(), CURRENT_WAREHOUSE(), CURRENT_VERSION()        (no object privilege)
--   SELECT * … ORDER BY ALL LIMIT n   on CORE.DEPARTMENTS, CORE.APPLICATIONS,
--                                      CORE.CLOUD_RESOURCES, CORE.INCIDENTS (tables),
--                                      ONTOLOGY.ENTITY_RELATIONSHIPS (a view)
--   SELECT incident columns / summary  on CORE.INCIDENTS
--   SELECT … FROM REVORA_DB.INFORMATION_SCHEMA.COLUMNS (shows only objects the role can access)
--   SELECT … FROM GOVERNANCE.OSSIE_MODEL_REGISTRY, GOVERNANCE.OSSIE_RT_TEST_LOG
--   SHOW SEMANTIC VIEWS IN DATABASE REVORA_DB; DESCRIBE SEMANTIC VIEW <listed view>
--     Snowflake requires "any" privilege on a semantic view for SHOW/DESCRIBE. REFERENCES
--     exposes the definition but not the data (querying needs SELECT), so the backend
--     gets REFERENCES only.
--
-- NOT granted, on purpose: SELECT on semantic views, any write (INSERT/UPDATE/DELETE/
-- TRUNCATE), CREATE on any schema, OWNERSHIP, MODIFY/OPERATE/MONITOR on the warehouse,
-- ALL PRIVILEGES, future grants on tables, IMPORTED PRIVILEGES on SNOWFLAKE, and any admin role.
--
-- Roles used: USERADMIN creates the role and the user (it owns both); SECURITYADMIN issues
-- the object grants (MANAGE GRANTS). ACCOUNTADMIN is not used, and the backend refuses
-- ACCOUNTADMIN, SECURITYADMIN, ORGADMIN and USERADMIN in its settings validator.
--
-- ONE MANUAL STEP: replace <PASTE_PUBLIC_KEY_BODY> in step 4 with the body of your public
-- key (see docs/SNOWFLAKE_LIVE_INTEGRATION.md: generated locally with openssl; the private
-- key never leaves your machine and is never pasted anywhere).
-- =====================================================================

-- 1 · Role (owned by USERADMIN), placed under SYSADMIN per Snowflake's recommended hierarchy
USE ROLE USERADMIN;
CREATE ROLE IF NOT EXISTS REVORA_API_READER
  COMMENT = 'Revora backend: read-only access to REVORA_DB contract tables and semantic-view metadata';
GRANT ROLE REVORA_API_READER TO ROLE SYSADMIN;

-- 2 · Object grants (least privilege, explicit objects only)
USE ROLE SECURITYADMIN;
GRANT USAGE ON WAREHOUSE REVORA_DEV_WH TO ROLE REVORA_API_READER;
GRANT USAGE ON DATABASE REVORA_DB TO ROLE REVORA_API_READER;
GRANT USAGE ON SCHEMA REVORA_DB.CORE TO ROLE REVORA_API_READER;
GRANT USAGE ON SCHEMA REVORA_DB.ONTOLOGY TO ROLE REVORA_API_READER;
GRANT USAGE ON SCHEMA REVORA_DB.GOVERNANCE TO ROLE REVORA_API_READER;
GRANT USAGE ON SCHEMA REVORA_DB.SEMANTICS TO ROLE REVORA_API_READER;
GRANT USAGE ON SCHEMA REVORA_DB.QUALITY TO ROLE REVORA_API_READER;
GRANT SELECT ON TABLE REVORA_DB.CORE.DEPARTMENTS TO ROLE REVORA_API_READER;
GRANT SELECT ON TABLE REVORA_DB.CORE.APPLICATIONS TO ROLE REVORA_API_READER;
GRANT SELECT ON TABLE REVORA_DB.CORE.CLOUD_RESOURCES TO ROLE REVORA_API_READER;
GRANT SELECT ON TABLE REVORA_DB.CORE.INCIDENTS TO ROLE REVORA_API_READER;
-- ENTITY_RELATIONSHIPS is a VIEW in the live account (verified 2026-12-14); a view runs with its
-- owner's rights, so SELECT on the view is enough and no ONTOLOGY base table is exposed.
GRANT SELECT ON VIEW REVORA_DB.ONTOLOGY.ENTITY_RELATIONSHIPS TO ROLE REVORA_API_READER;
GRANT SELECT ON TABLE REVORA_DB.GOVERNANCE.OSSIE_MODEL_REGISTRY TO ROLE REVORA_API_READER;
GRANT SELECT ON TABLE REVORA_DB.GOVERNANCE.OSSIE_RT_TEST_LOG TO ROLE REVORA_API_READER;
GRANT REFERENCES ON ALL SEMANTIC VIEWS IN SCHEMA REVORA_DB.SEMANTICS TO ROLE REVORA_API_READER;
GRANT REFERENCES ON ALL SEMANTIC VIEWS IN SCHEMA REVORA_DB.QUALITY TO ROLE REVORA_API_READER;
GRANT REFERENCES ON FUTURE SEMANTIC VIEWS IN SCHEMA REVORA_DB.SEMANTICS TO ROLE REVORA_API_READER;
GRANT REFERENCES ON FUTURE SEMANTIC VIEWS IN SCHEMA REVORA_DB.QUALITY TO ROLE REVORA_API_READER;

-- 3 · Service user: key-pair only (TYPE = SERVICE cannot use a password or MFA), no secondary
--     roles, so every session runs with exactly REVORA_API_READER (plus PUBLIC).
USE ROLE USERADMIN;
CREATE USER IF NOT EXISTS REVORA_API_SVC
  TYPE = SERVICE
  DEFAULT_ROLE = REVORA_API_READER
  DEFAULT_SECONDARY_ROLES = ()
  DEFAULT_WAREHOUSE = REVORA_DEV_WH
  DEFAULT_NAMESPACE = REVORA_DB
  COMMENT = 'Revora backend service user (key-pair auth, read-only role)';
GRANT ROLE REVORA_API_READER TO USER REVORA_API_SVC;

-- 4 · Public key (the ONE value you paste: the lines between the BEGIN/END PUBLIC KEY markers,
--     joined into one line). To rotate later: SET RSA_PUBLIC_KEY_2, switch the backend, then
--     UNSET RSA_PUBLIC_KEY.
ALTER USER REVORA_API_SVC SET RSA_PUBLIC_KEY = '<PASTE_PUBLIC_KEY_BODY>';

-- 5 · Verification (read-only). Compare RSA_PUBLIC_KEY_FP with the local openssl fingerprint.
--     The LAST result grid is the grant list of the role; it must contain only the grants above.
DESC USER REVORA_API_SVC
  ->> SELECT "property", "value" FROM $1
      WHERE "property" IN ('TYPE', 'DEFAULT_ROLE', 'DEFAULT_SECONDARY_ROLES', 'DEFAULT_WAREHOUSE',
                           'HAS_RSA_PUBLIC_KEY', 'RSA_PUBLIC_KEY_FP', 'DISABLED');
SHOW GRANTS TO USER REVORA_API_SVC;
SHOW GRANTS TO ROLE REVORA_API_READER;

-- ---------------------------------------------------------------------
-- OPTIONAL · Network policy for this user only (recommended once the backend runs from a
-- fixed egress address). A user-level policy affects only REVORA_API_SVC, never your own
-- login. Replace the CIDR. The network rule lives in a schema, so run these as a role with
-- CREATE NETWORK RULE on REVORA_DB.GOVERNANCE plus CREATE NETWORK POLICY (ACCOUNTADMIN has both). Not part of Run All by default:
-- remove the leading "--" from the three lines to enable.
-- CREATE NETWORK RULE IF NOT EXISTS REVORA_DB.GOVERNANCE.REVORA_API_EGRESS MODE = INGRESS TYPE = IPV4 VALUE_LIST = ('203.0.113.10/32');
-- CREATE NETWORK POLICY IF NOT EXISTS REVORA_API_POLICY ALLOWED_NETWORK_RULE_LIST = ('REVORA_DB.GOVERNANCE.REVORA_API_EGRESS');
-- ALTER USER REVORA_API_SVC SET NETWORK_POLICY = REVORA_API_POLICY;
-- ---------------------------------------------------------------------
