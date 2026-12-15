# Cost and trial constraints

Every component runs on a free tier or inside the existing Snowflake trial. No payment method has
been added anywhere, and no step in `docs/USER_ACTIONS.md` needs one.

## Snowflake

| Item | Setting | Status |
|---|---|---|
| Warehouse | `REVORA_DEV_WH`, X-Small, auto-suspend 60 s | Verified (Q9) |
| Resource monitor | `REVORA_DEV_MONITOR`: 5 credits a month; NOTIFY at 50 %; SUSPEND_IMMEDIATE at 100 % | Verified (Q31, Q44). 0.70 credits used as of 2026-12-14. **Preserved as is**: the 2026-12-14 proposal (NOTIFY 75 %) was not applied, by your instruction |
| Who spends | Every Revora query (local development and production) runs on `REVORA_DEV_WH`, so both count against the same 5-credit cap. At 100 % the warehouse suspends, and the API returns the real Snowflake error. It does not fall back to fixture data | Designed and tested |
| Query volume | The API runs a fixed set of parameterless queries. Results are cached for 60 s (`REVORA_QUERY_CACHE_SECONDS`), and the native-metrics endpoint has its own stricter rate limit. Anonymous visitors can read, but cannot trigger writes or expensive operations | Locally tested |
| Serverless / Cortex | None used. Cortex Analyst bills per message; Agents bill per token; Cortex Search accrues serving cost continuously while resumed (`docs/SNOWFLAKE_AI_AND_ONTOLOGY.md`). Cortex AI on self-service trials needs a payment method | Not enabled |
| Trial | The account is a Snowflake trial. Its end date and remaining credit balance were not readable with the inspection role. Check the Snowsight banner or **Admin → Billing**. When the trial ends, the live demo stops working; the fixture mode keeps working locally | Not verified |

## Hosting

| Service | Plan | Limits that matter |
|---|---|---|
| Render | Free web service | Sleeps after 15 min idle (cold start of about a minute); monthly free instance hours; no persistent disk (Revora needs none) |
| Vercel | Hobby | Non-commercial use; build minutes and function invocations within Hobby limits |
| Supabase | Free | Paused after a period of inactivity; built-in email is rate-limited; 500 MB database |

Free-tier limits change over time. Check each provider's pricing page before relying on them.
