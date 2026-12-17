-- =====================================================================
-- REVORA · Admin script 013 · Service user for the public Vercel deployment
-- Run in Snowsight as one worksheet with Run All. Every statement is idempotent.
--
-- Adds ONE user, REVORA_API_VERCEL_SVC, for the backend service of the Vercel deployment
-- (root vercel.json). It gets the existing read-only role REVORA_API_READER from script 010 and
-- nothing else: no new role, no object grant, no warehouse, resource monitor or account change.
-- The role's grants (USAGE ×7, SELECT ×8, REFERENCES ×6) stay exactly as 010 left them, and
-- REVORA_DEV_WH keeps its five-credit resource monitor.
--
-- Why a new user: the former production user REVORA_API_SVC (Render) is disabled and its keys
-- were removed (script 012); it is not reused. REVORA_API_DEV_SVC stays the local development
-- identity, and its private key never leaves the workstation. Separate users can be revoked
-- independently: `ALTER USER REVORA_API_VERCEL_SVC SET DISABLED = TRUE;` stops the deployment
-- without touching local development.
--
-- The public-key placeholder is filled by tools/vercel_deploy_setup.sh (step `key`), which writes
-- the ready-to-run copy outside the repository. The private key and passphrase never appear here.
--
-- Roles used: USERADMIN creates the user (and owns REVORA_API_READER, so it may grant it).
-- ACCOUNTADMIN, SECURITYADMIN and SYSADMIN are not used.
--
-- No network policy: Vercel Functions use dynamic egress addresses on the Hobby plan, so an
-- address allow-list is not possible without a paid static-IP feature.
-- =====================================================================

USE ROLE USERADMIN;
CREATE USER IF NOT EXISTS REVORA_API_VERCEL_SVC
  TYPE = SERVICE
  DEFAULT_ROLE = REVORA_API_READER
  DEFAULT_SECONDARY_ROLES = ()
  DEFAULT_WAREHOUSE = REVORA_DEV_WH
  DEFAULT_NAMESPACE = REVORA_DB
  COMMENT = 'Revora public demo backend (Vercel Services): key-pair auth, read-only role';
ALTER USER REVORA_API_VERCEL_SVC SET TYPE = SERVICE DEFAULT_ROLE = REVORA_API_READER DEFAULT_SECONDARY_ROLES = ();
GRANT ROLE REVORA_API_READER TO USER REVORA_API_VERCEL_SVC;
-- To rotate later: SET RSA_PUBLIC_KEY_2, update the Vercel variables, redeploy, then UNSET RSA_PUBLIC_KEY.
ALTER USER REVORA_API_VERCEL_SVC SET RSA_PUBLIC_KEY = '<PASTE_VERCEL_PUBLIC_KEY_BODY>';

-- Verification (read-only). RSA_PUBLIC_KEY_FP must equal the fingerprint the setup tool printed;
-- the grants must be exactly one role, REVORA_API_READER.
DESC USER REVORA_API_VERCEL_SVC
  ->> SELECT 'REVORA_API_VERCEL_SVC' AS "user", "property", "value" FROM $1
      WHERE "property" IN ('TYPE', 'DEFAULT_ROLE', 'DEFAULT_SECONDARY_ROLES', 'DEFAULT_WAREHOUSE',
                           'HAS_RSA_PUBLIC_KEY', 'RSA_PUBLIC_KEY_FP', 'DISABLED');
SHOW GRANTS TO USER REVORA_API_VERCEL_SVC;
