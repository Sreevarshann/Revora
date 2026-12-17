# One-time account actions

These steps need your accounts or your admin authority. Claude cannot do them and must not.
Every service stays on its free tier; no step needs a payment method. Values from your own
machine are read with copy commands and never appear in this file or in Git.

## Current status (checked 2026-12-16)

| Step | State |
|---|---|
| A. Snowflake service identities | **Done and verified.** `REVORA_API_DEV_SVC` is the active local identity. `REVORA_API_SVC` (meant for Render) is **disabled by you**; do not re-enable it |
| B. Supabase project, migration, hook, ES256 key, URLs, administrator | **Done by you and verified** (4 tables, RLS on all, 8 policies, hook function). Live persistence still needs one signed-in session (G) |
| C. Render | **Not used.** Configuration kept for reference; nothing to do |
| D. Vercel | **Superseded by [VERCEL_DEPLOYMENT.md](VERCEL_DEPLOYMENT.md)** (Vercel Services, one project). Follow its deployment steps, not section D below |
| E. Remove the temporary inspection key, and revoke the unused production key | **Pending: run `snowflake/admin/012_credential_cleanup.sql` (below)** |
| F. PUBLIC-role hardening (`011`) | **Done.** A read-only check on 2026-12-16 found none of `USE AI FUNCTIONS`, `SNOWFLAKE.CORTEX_USER` or `SNOWFLAKE_LEARNING_ROLE` on PUBLIC |
| G. One signed-in session for persistence | **Pending: sign in once (below)** |

### The remaining checklist (one sitting, about five minutes)

1. **Snowsight, as ACCOUNTADMIN: run the cleanup script.**
   ```bash
   pbcopy < ~/Revora/snowflake/admin/012_credential_cleanup.sql
   ```
   Paste into a worksheet and choose **Run All**. It removes the key pair `REVORA_RECON_KEY` from
   your user, drops `REVORA_RECON_RO`, and unsets the RSA keys of the disabled `REVORA_API_SVC`.
   It does not touch `REVORA_API_DEV_SVC`, the reader role, the warehouse or the monitor.
   **Expected:** `SHOW ROLES LIKE 'REVORA_RECON_RO'` returns no rows; `DESC USER REVORA_API_SVC`
   shows `DISABLED = true` and empty `RSA_PUBLIC_KEY_FP`; `DESC USER REVORA_API_DEV_SVC` still
   shows `DISABLED = false` and a fingerprint.
   **Claude then:** confirms the inspection key no longer logs in, confirms the app still reads
   live data, and deletes only these local files: `~/.snowflake/revora_recon.json`,
   `~/.snowflake/keys/revora_recon_rsa.p8` and `.pub`, `~/.revora/keys/revora_api_svc.p8` and
   `.pub`, and the Keychain items `revora-snowflake-key` / `revora-recon` and
   `revora-snowflake-key` / `revora-api-svc`. The development key and `backend/.env` stay.
   If the production private key was ever uploaded to Render, unsetting its public key here
   makes that copy useless; deleting the Render service itself is optional.
2. **Sign in once** at http://localhost:3000/signin with your administrator email, open the
   magic link in the same browser, and tell Claude. Claude then saves one clearly labelled
   synthetic proposal and a preference as you, and checks they survive refresh, navigation,
   sign-out and sign-in, and a restart of both servers.
3. **Optional:** a second test account, only if you want the live review step shown (authors
   cannot review their own proposals). The automated tests already cover that rule.

---


## A. Snowflake: create the two read-only service identities

**Done 2026-12-14 22:10 PST and verified** (`docs/SNOWFLAKE_RECONCILIATION.md` §8).

**What it does.** Runs one worksheet that:

- creates the role `REVORA_API_READER`;
- creates two key-pair `SERVICE` users: `REVORA_API_SVC` for production (Render) and
  `REVORA_API_DEV_SVC` for local development.

The role is read-only:

- `USAGE` on the warehouse, database and schemas;
- `SELECT` on the eight CORE views;
- `REFERENCES` on the six semantic views;
- `SELECT` on the semantic view `SERVICE_HEALTH_V2`.

No `ON ALL` or `ON FUTURE` grants, no write privileges, secondary roles disabled. Re-running the
worksheet is safe. It is not the Section D promotion worksheet, which must never be rerun.

**Cost.** Users and roles are free. Queries run on `REVORA_DEV_WH`, which is capped by
`REVORA_DEV_MONITOR` (5 credits a month, suspended at 100 %).

1. Copy the filled worksheet. It holds two public keys, which are not secret:
   ```bash
   pbcopy < ~/.revora/010_revora_api_svc.sql
   ```
2. In Snowsight (https://app.snowflake.com, signed in as your admin user), open a new SQL worksheet, paste it and choose **Run All**. It switches to
   `USERADMIN` and `SECURITYADMIN` itself. The backend never uses either role.

**Success check:**

- The `DESC USER` grids show these values for `RSA_PUBLIC_KEY_FP`:
  - `REVORA_API_SVC`: `SHA256:2Kegle0THIYAydMoVguCn+fwapzmdaq80aw6fcV5ats=`
  - `REVORA_API_DEV_SVC`: `SHA256:kHlj95uc4BlPkdjcbP/PEpsc4vELvSes34SgGsjnhSM=`
- The last grid (`SHOW GRANTS TO ROLE REVORA_API_READER`) lists USAGE ×7, SELECT ×8 and
  REFERENCES ×6, and no other privileges.

**Claude then verifies** with the development key:

- the identity and role;
- every API query;
- the native semantic-view metrics against the CORE calculation (5/4/1/2/1/1/1/2);
- that writes, DDL and other roles are denied, using statements that cannot change anything;
- the effective privileges.

---

## B. Supabase: free project for sign-in and proposal storage

**Done 2026-12-15** (steps 1–6; checks in `docs/SUPABASE_AUTH.md`). Step 7 follows your first sign-in.

1. Create a project at https://supabase.com/dashboard/new on the **Free** plan, in region *West US (Oregon)*.
2. **SQL Editor:** paste and run the migration:
   ```bash
   pbcopy < ~/Revora/supabase/migrations/0001_revora_core.sql
   ```
3. **Authentication → Hooks → Customize Access Token (JWT) Claims:** enable it, type *Postgres*,
   schema `public`, function `revora_access_token_hook`.
4. **Project Settings → JWT Keys (signing keys):** make sure the current key is asymmetric, ES256
   preferred. Not the legacy HS256 secret.
5. **Authentication → URL Configuration:**
   - Site URL: the Vercel URL from step D. Until then, use `http://localhost:3000`.
   - Redirect URLs: `http://localhost:3000/auth/callback`. After step D, also add
     `https://<vercel-domain>/auth/callback`.
6. Send Claude two values from **Project Settings → API Keys**: the **project URL** and the
   **publishable key** (`sb_publishable_…`). Never send the secret or service-role key. Revora
   does not use it.
7. After your first sign-in, make yourself administrator (SQL Editor; your address stays in
   Supabase only):
   ```sql
   insert into public.user_roles (user_id, role)
   select id, 'administrator' from auth.users where email = '<your sign-in email>'
   on conflict (user_id) do update set role = excluded.role;
   ```
   Then sign out and back in, so the new token carries the role.

**Success checks:**

- `https://<ref>.supabase.co/auth/v1/.well-known/jwks.json` returns at least one key, with
  `"alg":"ES256"` or `"RS256"`.
- After step 7, `/account` shows the role `administrator`.

**Note.** Supabase's built-in email sender is rate-limited on the free plan, to a few emails an
hour. That is fine for a demo; custom SMTP is optional.

---

## C. Render: backend web service (free)

**Public deployment, so it needs your explicit go-ahead.**

1. Open https://dashboard.render.com/blueprint/new (**New → Blueprint**). Connect the GitHub repository `Sreevarshann/Revora`;
   Render reads `render.yaml` (one free web service, `revora-api`, Oregon).
2. Fill in the `sync: false` values:

   | Variable | How to get it |
   |---|---|
   | `REVORA_SNOWFLAKE_ACCOUNT` | `grep '^REVORA_SNOWFLAKE_ACCOUNT' ~/Revora/backend/.env` (same account as development) |
   | `REVORA_SNOWFLAKE_PRIVATE_KEY_PASSPHRASE` | `security find-generic-password -a revora-api-svc -s revora-snowflake-key -w \| pbcopy` |
   | `REVORA_PROXY_SHARED_SECRET` | `security find-generic-password -a revora-proxy-secret -s revora-deploy -w \| pbcopy` |
   | `REVORA_OIDC_ISSUER` | `grep '^REVORA_OIDC_ISSUER' ~/Revora/backend/.env` (same project as local) |
   | `REVORA_OIDC_JWKS_URL` | `grep '^REVORA_OIDC_JWKS_URL' ~/Revora/backend/.env` |
   | `REVORA_SUPABASE_URL` | `grep '^REVORA_SUPABASE_URL' ~/Revora/backend/.env` |
   | `REVORA_SUPABASE_PUBLISHABLE_KEY` | `grep '^REVORA_SUPABASE_PUBLISHABLE_KEY' ~/Revora/backend/.env` |
   | `REVORA_CORS_ORIGINS` | `["https://<vercel-domain>"]`. Use your best guess (for example `https://revora.vercel.app`) and correct it after step D |

3. **Environment → Secret Files:** add a file named `revora_api_svc.p8` and upload or paste
   `~/.revora/keys/revora_api_svc.p8`. It is the encrypted production key; the passphrase is
   separate.
4. Choose **Manual Deploy → Deploy latest commit**. Send Claude the service URL
   (`https://revora-api-….onrender.com`).

**Success check:** `https://<render-url>/health` returns `"status":"ok"`. It can take about a
minute after a cold start.

**Claude then verifies:**

- readiness;
- live Snowflake data through the production identity;
- anonymous viewer access versus 401 for a bad token;
- 404 for `/docs`;
- the security headers;
- cold-start time.

---

## D. Vercel: web frontend (Hobby, free)

**Public deployment, so it needs your explicit go-ahead.**

1. Open https://vercel.com/new (**Add New → Project**), import `Sreevarshann/Revora`, project name `revora`,
   **Root Directory `web`**. The framework is detected as Next.js.
2. Environment variables (Production). All are server-only:

   | Variable | Value |
   |---|---|
   | `REVORA_API_URL` | The Render URL from step C |
   | `REVORA_PROXY_SHARED_SECRET` | The same value as on Render (copy command above) |
   | `SUPABASE_URL` | `grep '^SUPABASE_URL' ~/Revora/web/.env.local` |
   | `SUPABASE_PUBLISHABLE_KEY` | `grep '^SUPABASE_PUBLISHABLE_KEY' ~/Revora/web/.env.local` |
   | `REVORA_SITE_URL` | `https://<vercel-domain>`. Use the domain Vercel assigns, then redeploy |

3. Deploy. Then finish the steps that need the final domain:
   - Supabase step B5: set the Site URL and add the redirect URL.
   - Render: correct `REVORA_CORS_ORIGINS` and redeploy.

**Success check:** `https://<vercel-domain>/` shows the Overview with the chip *Live · Snowflake*.
A magic-link sign-in returns to `/account`.

**Claude then verifies** every page in a browser and runs the production smoke checks
(`docs/LIVE_DEPLOYMENT_SEQUENCE.md` stage 7).

---

## E. Snowflake: remove the temporary inspection key (superseded by script 012, above)

**No longer needed (checked 2026-12-15).** Its last duties are done: the `ACCOUNT_USAGE` recheck (Q47, Q48), the PUBLIC impact analysis (§9) and the monitor reading (0.97 of 5 credits). Everything the app needs runs as `REVORA_API_DEV_SVC`. Later `ACCOUNT_USAGE` readings, such as credits for the final report, will be a Snowsight query that you run. The role would expire on 2026-12-21 anyway.

Once Claude confirms the service identities work, run the removal SQL from
`docs/LIVE_DEPLOYMENT_SEQUENCE.md` (end of stage 2). It removes only `REVORA_RECON_KEY` and drops
`REVORA_RECON_RO`. Claude then deletes the local inspection key files and their Keychain entry.

**Success check:** `SHOW ROLES LIKE 'REVORA_RECON_RO'` returns no rows.

---

## F. Optional: harden the PUBLIC role (done, verified 2026-12-16)

Every Snowflake role inherits `PUBLIC`. On this trial account `PUBLIC` holds Cortex access and
the learning role, so the service role inherits them (§8 S9). The measured impact is in
`docs/SNOWFLAKE_RECONCILIATION.md` §9:

- Only your user and the two Revora service users exist.
- ACCOUNTADMIN keeps its Cortex access; the script makes sure of `CORTEX_USER`.
- The learning database is empty.

```bash
pbcopy < ~/Revora/snowflake/admin/011_public_role_hardening.sql
```

Paste it into Snowsight and choose **Run All**. **Success:** the second `SHOW GRANTS TO ROLE
PUBLIC` no longer lists `USE AI FUNCTIONS`, `CORTEX_USER` or `SNOWFLAKE_LEARNING_ROLE`, and the
final grid lists `CORTEX_USER` for ACCOUNTADMIN. **Rollback** (all three, as ACCOUNTADMIN):

```sql
GRANT USE AI FUNCTIONS ON ACCOUNT TO ROLE PUBLIC;
GRANT DATABASE ROLE SNOWFLAKE.CORTEX_USER TO ROLE PUBLIC;
GRANT ROLE SNOWFLAKE_LEARNING_ROLE TO ROLE PUBLIC;
```
