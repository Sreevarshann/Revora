# Mission 8: live Snowflake integration runbook

**Status (2026-12-14):** step 1 is **done and verified in Snowflake**: worksheet `m8-r1` ran
at 20:19 PST with 9/9 PASS, read back over a role-restricted read-only connection
(`docs/SNOWFLAKE_RECONCILIATION.md` §6). Steps 2–4 (the backend service user) are separate and
need their own approval. No backend credentials exist yet.

**Resource monitor outcome:** `REVORA_DEV_MONITOR` already existed (since 2026-12-10) and was
already attached, so M01 and C01 changed nothing. Its triggers are NOTIFY 50 % and
SUSPEND_IMMEDIATE 100 %, not the proposed NOTIFY 75 % and SUSPEND 100 %. Left unmodified by your
instruction; details in the reconciliation §6.

There are four manual operations in total:

| # | Where | What | Time |
|---|---|---|---|
| 1 | Snowsight | Paste `snowflake/worksheets/mission8_controlled_execution.sql`, then **Run All**. Download the last result grid | ~1 min |
| 2 | Terminal | Generate a key pair (three commands, below) | ~1 min |
| 3 | Snowsight | Paste the filled copy of `snowflake/admin/010_revora_api_readonly_service_user.sql` written by `tools/snowflake_service_user_setup.sh` (no placeholders left), then **Run All** | ~1 min |
| 4 | Terminal | Fill in `backend/.env` and run the live harness | ~2 min |

Order matters: script 010 names each semantic view, including `SEMANTICS.SERVICE_HEALTH_V2`,
so it runs after the Mission 9 promotion. A view created later needs its own reviewed grant.

---

## Step 1: Resource monitor and batch 003 rehearsal (ACCOUNTADMIN, one time)

File: [`snowflake/worksheets/mission8_controlled_execution.sql`](../snowflake/worksheets/mission8_controlled_execution.sql)

Copy it to the clipboard:

```bash
pbcopy < ~/Revora/snowflake/worksheets/mission8_controlled_execution.sql
```

1. In Snowsight, open **Projects → Worksheets → + SQL Worksheet** and paste the whole file.
2. Click **Run All**. The worksheet sets its own role, warehouse, query tag and timeout.
3. The last grid is the report. Download it as CSV to
   `snowflake/captures/m8/controlled_execution_report.csv`, or paste it back into the session.

**Expected result:** a `VERDICT` row that says `VERIFIED: 9/9 (C01, P00, V00-V05, R01) passed`,
followed by one row per check.

### What runs

| Step | What it checks or does | Writes |
|---|---|---|
| S0 | Sets the session to `USE ROLE ACCOUNTADMIN`, `USE WAREHOUSE REVORA_DEV_WH`, a query tag and a 600 s statement timeout | Nothing persistent |
| M01 | `CREATE RESOURCE MONITOR IF NOT EXISTS REVORA_DEV_MONITOR`: 5 credits, monthly, starting immediately, NOTIFY at 75 %, SUSPEND at 100 %. An existing monitor of that name is never replaced | The monitor (approved) |
| C01 | Verifies the monitor's quota and frequency, then attaches it to `REVORA_DEV_WH` only if the warehouse has no monitor. A warehouse on a different monitor is left unchanged and C01 fails. Re-reads the warehouse and requires `resource_monitor = REVORA_DEV_MONITOR` | The attachment, 1 log row (`m8-ws`) |
| P00 | Preflight: the role is ACCOUNTADMIN. Exactly one registry row exists for `SERVICE_HEALTH_V2`/`003-r1`. Its stored SHA-256 equals the hash of the Git model (`ac7bfc9f…7b84`) and equals a hash recomputed from the stored text. `SEMANTICS.SERVICE_HEALTH` and `SERVICE_HEALTH_OSSIE_TEST` exist. If the rehearsal view already exists, ACCOUNTADMIN owns it, because replacing it needs ownership. It also records a fingerprint: the DDL hash of `SERVICE_HEALTH` plus the `created_on` of every semantic view in `REVORA_DB` | 1 log row |
| V00 | Protected-view baseline (refreshed) | 1 log row |
| V01 | Source-data contract on `CORE.INCIDENTS` (refreshed): 5 columns, a temporal `OPENED_AT`, unique non-null ids, the severity and status vocabularies, 5 total and 4 unresolved | 1 log row |
| V02 | Imports the registered YAML, renamed to `OSSIE_RT_SERVICE_HEALTH_V2`, into `REVORA_DB.QUALITY` only. Gates: the latest C01, P00 and V01 passed, the registry hash checks pass, and the rename guard matches exactly one name line | 1 log row, plus the one rehearsal view |
| V03 | All 8 metrics are native `METRIC`/`DERIVED_METRIC` objects | 1 log row |
| V04 | All 8 metrics equal a direct query on `CORE.INCIDENTS`. Invariants: crit+high+med+low = total and resolved+unresolved = total. Also requires the exact documented vector total/unresolved/resolved/critical/high/medium/low/unresolved-critical = 5/4/1/2/1/1/1/2 | 1 log row |
| V05 | Queries every `SERVICE_HEALTH` metric and requires the V2 total and unresolved values to appear among them | 1 log row |
| R01 | Rebuilds the P00 fingerprint and requires it to be unchanged: no pre-existing semantic view was replaced, and `SERVICE_HEALTH`'s definition did not change. Also requires both protected views to match the **original** 2026-12-10 V00 baseline | 1 log row |
| RPT | Read-only report: the latest row of each of the 9 checks, with run time and role. `VERIFIED` only if all 9 passed | Nothing |

**Not run:** Section B (the registry row already exists, and P00 verifies it byte for byte),
Section D (promotion into `SEMANTICS`) and Section E. The worksheet contains no DROP, GRANT,
CREATE OR REPLACE statement, DELETE, UPDATE, MERGE, user change or role change. Its only ALTER
statements are `ALTER SESSION` and the one conditional `ALTER WAREHOUSE … SET RESOURCE_MONITOR`.
Static tests and `make ossie-check` enforce this: the rehearsal part must pass the Ossie
`sql-safety` check, and the whole file may trip it only for the monitor's two statements.

From `snowflake/admin/005_reconciliation_corrections.sql`, only the resource monitor is included.
This run does not need the other corrections: ACCOUNTADMIN owns `QUALITY`, so the `REVORA_DEV_ROLE`
grants are not prerequisites, and your default warehouse is left unchanged.

### What the resource monitor does not cover

From Snowflake's [resource monitor documentation](https://docs.snowflake.com/en/user-guide/resource-monitors):

- **Serverless features and AI services** (for example Cortex) are not controlled by resource
  monitors. Use a budget for those.
- **Other warehouses** (`SNOWFLAKE_LEARNING_WH`, `SYSTEM$STREAMLIT_NOTEBOOK_WH`) are not covered;
  the monitor is attached to `REVORA_DEV_WH` only.
- **Cloud services** supporting the warehouse count toward the quota, but a monitor never
  suspends cloud services.
- **SUSPEND** lets running statements finish, so usage can end slightly above 5 credits.
- **NOTIFY** emails only account administrators who verified their email address and turned on
  resource-monitor notifications in their Snowsight profile. It is off by default.

### Why Run All is safe here

The original batch raised an error on each failure, so it had to be run one statement at a time.
The worksheet logs and *returns* each failure instead. Every step that acts first reads its
prerequisite from the append-only log. So:

- If C01, P00 or V01 fails, V02 records `BLOCKED` and never imports. V03–V05 then record `BLOCKED`.
- R01 and the report always run, so a single Run All always ends with the full picture.

Correctness does not depend on Snowsight stopping or continuing after an error. If Run All ever
splits the `$$` blocks wrongly, the fallback is to put the cursor in each statement and press
Cmd+Enter, top to bottom. The result is the same.

### Log compatibility

V00–V05 log under `batch_version = '003-r1'` with the same test names. That way the existing
Section D gates (V06 needs the latest V01–V05 = PASS) and the backend's round-trip page read them
unchanged. P00 and R01 log under `'003-r1-ws'` and C01 under `'m8-ws'`, so Section E's 11-test
verdict is not disturbed.
Every row records `run_by_role` automatically (ACCOUNTADMIN for this run).

### Differences from 003-r1 (review recommendations 1, 2 and 4 from `docs/SNOWFLAKE_INTEGRATION.md`)

- V02 refuses a missing registry row explicitly (recommendation 1). It recomputes `SHA2(yaml_text)`
  and requires it to equal the stored and Git hashes (recommendation 2). It also gates on C01 and P00.
- V04 also requires the exact documented vector, not only equality with `CORE.INCIDENTS`.
- V05 doubles embedded double quotes in metric identifiers (recommendation 4).
- Recommendation 3 is unchanged: V05 is still a value-coincidence check. Its detail lists every
  `SERVICE_HEALTH` metric and value. Confirming that the 5 and 4 belong to the matching metrics is
  a human step.
- Recommendation 5 is resolved by the docs: the import procedure replaces an existing view of
  the same name, and that requires OWNERSHIP of it
  ([docs](https://docs.snowflake.com/en/sql-reference/stored-procedures/system_create_semantic_view_from_ossie_yaml)).
  P00 checks the owner before V02 runs.

### If something fails

Send the report grid. Each failing row's detail says what differed. The checks are designed so
that you never have to debug an individual statement:

| Row | Likely cause | What happens next |
|---|---|---|
| C01 `monitor or warehouse not as approved` | A monitor named `REVORA_DEV_MONITOR` already existed with other settings | Nothing was attached. Claude prepares a correction for your approval |
| C01 `warehouse already uses a different monitor` | Another monitor is attached to `REVORA_DEV_WH` | Nothing changed. You decide which monitor applies |
| P00 `stored_sha_not_git` / `registry_text_hash_mismatch` | The registry row differs from Git | Re-register through Section B. This needs your approval; the worksheet will not do it |
| P00 `rehearsal_view_owned_by=…` | A previous attempt created the view under another role | Claude prepares a one-line ownership transfer for your approval |
| V01 FAIL | The source data changed (not 5/4, or a new status value) | The data contract and expected values need a review, not a retry |
| V02 ERROR | Snowflake rejected the import. The detail holds its message | Claude reads the message and revises the worksheet |
| V05 FAIL or ERROR | First use of the cursor plus dynamic `SEMANTIC_VIEW` in this project | V02–V04 already establish V2 correctness. The listing shows the values |

---

## Step 2: Generate the service key pair (your terminal)

**One-command alternative (recommended):** `tools/snowflake_service_user_setup.sh <account-identifier>`
performs steps 2 and 4's `.env` and fills step 3's placeholder (copied to your clipboard). It
refuses to overwrite an existing key. See `docs/LIVE_DEPLOYMENT_SEQUENCE.md` stage 2. The manual
commands below remain valid.

These commands follow Snowflake's key-pair guide
([docs](https://docs.snowflake.com/en/user-guide/key-pair-auth)). The private key stays on your
machine, outside the repository, encrypted with a passphrase you choose.

```bash
mkdir -p ~/.revora/keys && chmod 700 ~/.revora/keys
```

```bash
openssl genrsa 2048 | openssl pkcs8 -topk8 -v2 aes-256-cbc -inform PEM -out ~/.revora/keys/revora_api_svc.p8 && chmod 600 ~/.revora/keys/revora_api_svc.p8
```

```bash
openssl rsa -in ~/.revora/keys/revora_api_svc.p8 -pubout -out ~/.revora/keys/revora_api_svc.pub
```

The public key body (step 3's paste) is the lines between `-----BEGIN PUBLIC KEY-----` and
`-----END PUBLIC KEY-----`, joined into one line:

```bash
grep -v "PUBLIC KEY" ~/.revora/keys/revora_api_svc.pub | tr -d '\n'
```

Fingerprint, which should match `RSA_PUBLIC_KEY_FP` in step 3's verification output (without the
`SHA256:` prefix):

```bash
openssl rsa -pubin -in ~/.revora/keys/revora_api_svc.pub -outform DER | openssl dgst -sha256 -binary | openssl enc -base64
```

## Step 3: Read-only role and service users (USERADMIN and SECURITYADMIN)

File: [`snowflake/admin/010_revora_api_readonly_service_user.sql`](../snowflake/admin/010_revora_api_readonly_service_user.sql)

1. Paste the filled copy (`~/.revora/010_revora_api_svc.sql`, on your clipboard after the setup
   script) into a new worksheet. The two key placeholders are already replaced.
2. Click **Run All**. Every statement is idempotent.

The script uses `USERADMIN` (role and user) and `SECURITYADMIN` (grants). Your login can switch to
both because it holds ACCOUNTADMIN. **ACCOUNTADMIN itself is not used, and the backend never gets
it.** The backend's settings validator refuses ACCOUNTADMIN, SECURITYADMIN, ORGADMIN and USERADMIN.

### What the backend role gets, and why

The grants are derived from every statement in `backend/src/revora_api/data/snowflake.py`.
`backend/tests/test_snowflake_admin_scripts.py` fails if the grants and the backend's table list
drift apart.

| Grant | Needed by |
|---|---|
| `USAGE` on warehouse `REVORA_DEV_WH` | Running any query (auto-resume needs only USAGE) |
| `USAGE` on `REVORA_DB` and schemas `CORE`, `ONTOLOGY`, `GOVERNANCE`, `SEMANTICS`, `QUALITY` | Name resolution, `INFORMATION_SCHEMA.COLUMNS`, `SHOW SEMANTIC VIEWS` |
| `SELECT` on `CORE.DEPARTMENTS`, `CORE.APPLICATIONS`, `CORE.CLOUD_RESOURCES`, `CORE.INCIDENTS`, `ONTOLOGY.ENTITY_RELATIONSHIPS` | Entity graph, incidents and incident summary |
| `SELECT` on `GOVERNANCE.OSSIE_MODEL_REGISTRY` and `GOVERNANCE.OSSIE_RT_TEST_LOG` | Model library and round-trip evidence |
| `REFERENCES` on each of the six existing semantic views (`SEMANTICS.SERVICE_HEALTH`, `SERVICE_HEALTH_OSSIE_TEST`, `SERVICE_HEALTH_V2`; `QUALITY.OSSIE_RT_FIXTURE`, `OSSIE_RT_FIXTURE_GEN2`, `OSSIE_RT_SERVICE_HEALTH_V2`), named one by one | `SHOW SEMANTIC VIEWS` and `DESCRIBE SEMANTIC VIEW`, which need "any" privilege on the view ([SHOW](https://docs.snowflake.com/en/sql-reference/sql/show-semantic-views), [DESCRIBE](https://docs.snowflake.com/en/sql-reference/sql/desc-semantic-view)). REFERENCES exposes the definition, not the data |
| `SELECT` on `SEMANTICS.SERVICE_HEALTH_V2` only | `GET /api/v1/incidents/summary/native`: `SELECT * FROM SEMANTIC_VIEW(… METRICS …)`. Querying a semantic view needs SELECT on the view and not on its base tables ([querying](https://docs.snowflake.com/en/user-guide/views-semantic/querying)) |

**Not granted:**
- any grant `ON ALL` or `ON FUTURE` objects (a new view stays invisible until a reviewed grant names it);
- SELECT on any other semantic view;
- any write or CREATE privilege;
- OWNERSHIP or `ALL PRIVILEGES`;
- warehouse `OPERATE`/`MODIFY`/`MONITOR`;
- future grants on tables;
- `SNOWFLAKE` database access.

Two users share the role, so production and development credentials are separate and can be
revoked independently: `REVORA_API_SVC` (production, Render) and `REVORA_API_DEV_SVC` (local
development). Both are `TYPE = SERVICE`: they cannot use a password or MFA
([docs](https://docs.snowflake.com/en/user-guide/admin-user-management)). Both have
`DEFAULT_SECONDARY_ROLES = ()`, so sessions run only as `REVORA_API_READER` (plus `PUBLIC`).

## Step 4: Connect the backend and run the live harness (your terminal)

Put these values in `backend/.env`. That file is gitignored (`.env`, `*.p8` and `*.pem` are all
ignored).

```
REVORA_DATA_SOURCE=snowflake
REVORA_SNOWFLAKE_ACCOUNT=<your account identifier>
REVORA_SNOWFLAKE_USER=REVORA_API_DEV_SVC
REVORA_SNOWFLAKE_ROLE=REVORA_API_READER
REVORA_SNOWFLAKE_WAREHOUSE=REVORA_DEV_WH
REVORA_SNOWFLAKE_DATABASE=REVORA_DB
REVORA_SNOWFLAKE_PRIVATE_KEY_PATH=~/.revora/keys/revora_api_dev_svc.p8
REVORA_SNOWFLAKE_PRIVATE_KEY_PASSPHRASE=<written by the setup script>
```

```bash
cd backend && REVORA_SNOWFLAKE_IT=1 uv run pytest -m snowflake tests/test_snowflake_live.py -v
```

The harness checks:
- the role is not an admin role;
- incident totals are 5/4;
- the contract tables are visible and every entity table is readable;
- bounded reads repeat exactly;
- the semantic-view listing is complete.

A green run is the first real evidence of live integration. After that, `make backend` serves the
app from Snowflake.

---

## Security considerations

- **ACCOUNTADMIN in step 1.** It is used for one supervised session, because no lower role you
  can use today holds both `CREATE SEMANTIC VIEW` on `QUALITY` and read access to the sources.
  The worksheet's writes are limited to log rows and the one rehearsal view, and the static
  tests enforce that limit. The rehearsal view will be owned by ACCOUNTADMIN; it is a disposable
  QUALITY artefact. The backend reads it through `REFERENCES` only.
- **The private key** never enters the repository, a worksheet or a chat. Only the public key
  body is pasted. It is encrypted at rest (AES-256-CBC PKCS#8) with mode 600.
- **No network policy yet.** A user-level policy would restrict only `REVORA_API_SVC`, so it
  cannot lock you out. Render's free plan uses shared regional egress ranges, so a policy would
  admit every Render service in the region; it is documented, not part of script 010.
- **Warehouse sharing.** The backend uses `REVORA_DEV_WH`, covered by `REVORA_DEV_MONITOR`
  (5 credits monthly, NOTIFY 50 %, SUSPEND_IMMEDIATE 100 %; verified 2026-12-14). A dedicated warehouse would isolate cost but adds a billable object, so it
  was not created.
- **Rotation.** Set `RSA_PUBLIC_KEY_2`, switch the backend to the new key, then
  `UNSET RSA_PUBLIC_KEY`.

## Blockers and open items

| Item | Status |
|---|---|
| V02 privilege blocker | Bypassed for the rehearsal by running as ACCOUNTADMIN, at your direction. The privilege question for a non-admin migration role is still open. Section D should get the same decision before it runs |
| `REVORA_DEV_ROLE` grant to your user | Investigated live on 2026-12-14 (`docs/SNOWFLAKE_RECONCILIATION.md`): never granted; the user name must be double-quoted. Not a prerequisite for step 1, so deferred by your decision. The prepared grant stays in `snowflake/admin/005_reconciliation_corrections.sql` (not run) |
| Snowsight Run All with `$$` blocks | Not verified by Claude (no account access). The per-statement fallback is documented above |
| Semantic-view grants | Script 010 uses explicit `GRANT … ON SEMANTIC VIEW <name>` per view. `GRANT SELECT ON SEMANTIC VIEW` appears verbatim in the docs; `REFERENCES` is listed for semantic views but no example statement is shown, so its form follows the SELECT pattern |
| `ALTER USER … SET RSA_PUBLIC_KEY` with a wrong paste | The docs don't say whether the key is validated. A wrong paste shows up as a fingerprint mismatch in step 3 and a login failure in step 4. It does not create a security risk |
| Section D (promotion to `SEMANTICS.SERVICE_HEALTH_V2`) | Not part of this mission. Needs your explicit approval after the rehearsal report is reviewed |
