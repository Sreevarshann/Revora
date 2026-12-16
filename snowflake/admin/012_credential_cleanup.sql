-- =====================================================================
-- REVORA · admin script 012 · remove credentials Revora no longer needs
-- Status: PREPARED, NOT EXECUTED. Run once, with your approval, in Snowsight, as ACCOUNTADMIN.
--
-- What it removes (and nothing else):
--   1. REVORA_RECON_KEY, the temporary inspection key pair on YOUR user (key slot named by
--      REVORA_RECON_KEY), and the role REVORA_RECON_RO that only that key used. Your own
--      login, roles and other keys are untouched.
--   2. The RSA public key of REVORA_API_SVC, the production identity intended for Render. That
--      user is already disabled and never logged in; unsetting its key makes any copy of its
--      private key (local, or possibly uploaded to Render) useless. The user itself is kept.
--
-- What it does NOT touch: REVORA_API_DEV_SVC (the active local identity), REVORA_API_READER,
-- the warehouse, the resource monitor, any database object or any PUBLIC grant.
--
-- Verification (step 3): SHOW ROLES returns no row; REVORA_API_SVC shows DISABLED = true and
-- empty RSA_PUBLIC_KEY_FP / RSA_PUBLIC_KEY_2_FP; REVORA_API_DEV_SVC still shows DISABLED = false
-- and an RSA_PUBLIC_KEY_FP.
-- Rollback: none needed for normal use. A key can be registered again with
--   ALTER USER ... SET RSA_PUBLIC_KEY = '<public key>' if it is ever wanted.
-- =====================================================================
USE ROLE ACCOUNTADMIN;

-- 1 · Temporary inspection access.
EXECUTE IMMEDIATE $$
DECLARE stmt VARCHAR;
BEGIN
  stmt := 'ALTER USER "' || REPLACE(CURRENT_USER(), '"', '""') || '" REMOVE KEY PAIR REVORA_RECON_KEY';
  EXECUTE IMMEDIATE :stmt;
  RETURN 'removed REVORA_RECON_KEY';
END;
$$;
DROP ROLE IF EXISTS REVORA_RECON_RO;

-- 2 · Unused production identity: keep the user disabled, revoke its keys.
ALTER USER REVORA_API_SVC UNSET RSA_PUBLIC_KEY;
ALTER USER REVORA_API_SVC UNSET RSA_PUBLIC_KEY_2;

-- 3 · Verify.
SHOW ROLES LIKE 'REVORA_RECON_RO';
DESC USER REVORA_API_SVC;
DESC USER REVORA_API_DEV_SVC;
