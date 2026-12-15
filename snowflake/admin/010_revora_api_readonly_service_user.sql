-- =====================================================================
-- REVORA · Admin script 010 · Read-only role and service users for the Revora backend
-- Run in Snowsight as one worksheet with Run All, after the Mission 9 promotion (the explicit
-- grants below name SEMANTICS.SERVICE_HEALTH_V2). Every statement is idempotent.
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
--     Snowflake requires any privilege on a semantic view for SHOW and DESCRIBE; REFERENCES
--     exposes the definition, not the data.
--   SELECT * FROM SEMANTIC_VIEW(REVORA_DB.SEMANTICS.SERVICE_HEALTH_V2 METRICS …)
--     Querying a semantic view needs SELECT on that view only, not on its base tables
--     (docs.snowflake.com/en/user-guide/views-semantic/querying). SELECT is granted on this
--     one view; every other semantic view gets REFERENCES only.
--
-- Every semantic-view grant names one existing view. There are NO grants ON ALL or ON FUTURE
-- objects: a view created later stays invisible to the backend until a reviewed grant names it.
-- NOT granted, on purpose: any write (INSERT/UPDATE/DELETE/TRUNCATE), CREATE on any schema,
-- OWNERSHIP, MODIFY/OPERATE/MONITOR on the warehouse, ALL PRIVILEGES, IMPORTED PRIVILEGES on
-- SNOWFLAKE, and any admin role.
--
-- Two service users share the read-only role, so production and development credentials are
-- separate and can be revoked independently:
--   REVORA_API_SVC      production backend (Render). Its key file is uploaded only there.
--   REVORA_API_DEV_SVC  local development on your machine.
--
-- Roles used: USERADMIN creates the role and the users (it owns them); SECURITYADMIN issues
-- the object grants (MANAGE GRANTS). ACCOUNTADMIN is not used, and the backend refuses
-- ACCOUNTADMIN, SECURITYADMIN, ORGADMIN and USERADMIN in its settings validator.
--
-- The two public-key placeholders are filled by tools/snowflake_service_user_setup.sh, which
-- writes the ready-to-run copy outside the repository. The secret halves never leave your
-- machine and are never pasted anywhere.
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
-- Semantic views: one grant per existing view (the six verified on 2026-12-14).
GRANT REFERENCES ON SEMANTIC VIEW REVORA_DB.SEMANTICS.SERVICE_HEALTH TO ROLE REVORA_API_READER;
GRANT REFERENCES ON SEMANTIC VIEW REVORA_DB.SEMANTICS.SERVICE_HEALTH_OSSIE_TEST TO ROLE REVORA_API_READER;
GRANT REFERENCES ON SEMANTIC VIEW REVORA_DB.SEMANTICS.SERVICE_HEALTH_V2 TO ROLE REVORA_API_READER;
GRANT REFERENCES ON SEMANTIC VIEW REVORA_DB.QUALITY.OSSIE_RT_FIXTURE TO ROLE REVORA_API_READER;
GRANT REFERENCES ON SEMANTIC VIEW REVORA_DB.QUALITY.OSSIE_RT_FIXTURE_GEN2 TO ROLE REVORA_API_READER;
GRANT REFERENCES ON SEMANTIC VIEW REVORA_DB.QUALITY.OSSIE_RT_SERVICE_HEALTH_V2 TO ROLE REVORA_API_READER;
-- The governed native metric path: SELECT on the promoted view only.
GRANT SELECT ON SEMANTIC VIEW REVORA_DB.SEMANTICS.SERVICE_HEALTH_V2 TO ROLE REVORA_API_READER;

-- 3 · Service users: key-pair only (TYPE = SERVICE cannot use a password or MFA), no secondary
--     roles, so every session runs with exactly REVORA_API_READER (plus PUBLIC). The ALTER
--     statements re-assert the settings if a user already exists.
USE ROLE USERADMIN;
CREATE USER IF NOT EXISTS REVORA_API_SVC
  TYPE = SERVICE
  DEFAULT_ROLE = REVORA_API_READER
  DEFAULT_SECONDARY_ROLES = ()
  DEFAULT_WAREHOUSE = REVORA_DEV_WH
  DEFAULT_NAMESPACE = REVORA_DB
  COMMENT = 'Revora production backend (Render): key-pair auth, read-only role';
ALTER USER REVORA_API_SVC SET TYPE = SERVICE DEFAULT_ROLE = REVORA_API_READER DEFAULT_SECONDARY_ROLES = ();
GRANT ROLE REVORA_API_READER TO USER REVORA_API_SVC;
CREATE USER IF NOT EXISTS REVORA_API_DEV_SVC
  TYPE = SERVICE
  DEFAULT_ROLE = REVORA_API_READER
  DEFAULT_SECONDARY_ROLES = ()
  DEFAULT_WAREHOUSE = REVORA_DEV_WH
  DEFAULT_NAMESPACE = REVORA_DB
  COMMENT = 'Revora local development backend: key-pair auth, read-only role';
ALTER USER REVORA_API_DEV_SVC SET TYPE = SERVICE DEFAULT_ROLE = REVORA_API_READER DEFAULT_SECONDARY_ROLES = ();
GRANT ROLE REVORA_API_READER TO USER REVORA_API_DEV_SVC;

-- 4 · Public keys (filled by the setup script). To rotate later: SET RSA_PUBLIC_KEY_2, switch
--     the backend, then UNSET RSA_PUBLIC_KEY.
ALTER USER REVORA_API_SVC SET RSA_PUBLIC_KEY = '<PASTE_PROD_PUBLIC_KEY_BODY>';
ALTER USER REVORA_API_DEV_SVC SET RSA_PUBLIC_KEY = '<PASTE_DEV_PUBLIC_KEY_BODY>';

-- 5 · Verification (read-only). Compare RSA_PUBLIC_KEY_FP with the fingerprints printed by the
--     setup script. The LAST result grid is the role's grant list: it must contain exactly the
--     grants above (USAGE ×7, SELECT ×8, REFERENCES ×6) and nothing else.
DESC USER REVORA_API_SVC
  ->> SELECT 'REVORA_API_SVC' AS "user", "property", "value" FROM $1
      WHERE "property" IN ('TYPE', 'DEFAULT_ROLE', 'DEFAULT_SECONDARY_ROLES', 'DEFAULT_WAREHOUSE',
                           'HAS_RSA_PUBLIC_KEY', 'RSA_PUBLIC_KEY_FP', 'DISABLED');
DESC USER REVORA_API_DEV_SVC
  ->> SELECT 'REVORA_API_DEV_SVC' AS "user", "property", "value" FROM $1
      WHERE "property" IN ('TYPE', 'DEFAULT_ROLE', 'DEFAULT_SECONDARY_ROLES', 'DEFAULT_WAREHOUSE',
                           'HAS_RSA_PUBLIC_KEY', 'RSA_PUBLIC_KEY_FP', 'DISABLED');
SHOW GRANTS TO USER REVORA_API_SVC;
SHOW GRANTS TO USER REVORA_API_DEV_SVC;
SHOW GRANTS TO ROLE REVORA_API_READER;

-- A network policy for REVORA_API_SVC is deliberately not part of this script: Render's free
-- plan uses shared regional egress addresses (docs/LIVE_DEPLOYMENT_SEQUENCE.md, stage 2).
