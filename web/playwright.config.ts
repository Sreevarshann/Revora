import { defineConfig, devices } from "@playwright/test";

import { FAKE_GOTRUE_PORT, SIGNIN_SITE } from "./e2e/helpers";

/*
 * End-to-end tests (Mission 4). Everything here runs against the labelled synthetic FIXTURE
 * data source: these runs prove the UI and API work together, never that Snowflake works.
 *
 * Three stacks run side by side on a production build (`next build` first, see `make e2e`):
 *   analyst  web :3100 → API :8100  (the default development role)
 *   editor   web :3101 → API :8101  (REVORA_DEV_ROLE=semantic_model_editor, for proposal writes)
 *   offline  web :3102 → API :8102  (REVORA_DATA_SOURCE=snowflake with no credentials: the real
 *                                     "not configured" path; nothing contacts Snowflake)
 * All use the development auth mode ("disabled"), which production settings refuse to start
 * with; no test-only auth path exists in the app.
 *
 * Browser: the installed Google Chrome (channel "chrome"), so no browser download is needed.
 */
const CI = Boolean(process.env.CI);

// Generous limits so a full run never trips the per-IP limiter; limiter behaviour itself is
// covered by backend/tests/test_ratelimit.py and one e2e check that 429s carry Retry-After.
const API_ENV = [
  "REVORA_RATE_LIMIT_IP_PER_MINUTE=20000",
  "REVORA_RATE_LIMIT_IP_BURST=5000",
  "REVORA_RATE_LIMIT_EXPENSIVE_PER_MINUTE=2000",
  "REVORA_RATE_LIMIT_EXPENSIVE_BURST=500",
].join(" ");

const api = (port: number, extra = "REVORA_DATA_SOURCE=fixture") => ({
  // Started from e2e/, which has no .env: a developer's backend/.env (Supabase sign-in, Snowflake)
  // must not leak into the fixture stacks, so a local run matches CI.
  command: `cd e2e && env -u REVORA_SNOWFLAKE_ACCOUNT -u REVORA_SNOWFLAKE_USER ${API_ENV} ${extra} uv run --project ../../backend uvicorn --factory revora_api.main:app_factory --host 127.0.0.1 --port ${port}`,
  url: `http://127.0.0.1:${port}/health`,
  reuseExistingServer: !CI,
  timeout: 60_000,
});
const web = (port: number, apiPort: number, extra = "") => ({
  command: `REVORA_API_URL=http://127.0.0.1:${apiPort} ${extra} npx next start --hostname 127.0.0.1 --port ${port}`,
  url: `http://127.0.0.1:${port}/`,
  reuseExistingServer: !CI,
  timeout: 60_000,
});

export default defineConfig({
  testDir: "./e2e",
  outputDir: "./e2e/.results",
  fullyParallel: true,
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  workers: CI ? 2 : 4,
  reporter: CI ? [["list"], ["html", { open: "never", outputFolder: "e2e/.report" }]] : [["list"]],
  timeout: 45_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: "http://127.0.0.1:3100",
    // A returning visitor: the first-visit tour invitation is tested on its own (onboarding.spec.ts).
    storageState: "e2e/state/returning-visitor.json",
    channel: "chrome",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], channel: "chrome", viewport: { width: 1440, height: 900 } } },
    {
      name: "phone",
      use: { ...devices["Pixel 7"], channel: "chrome" },
      testMatch: /(journeys|phone|responsive)\.spec\.ts/,
    },
  ],
  webServer: [api(8100), api(8101, "REVORA_DATA_SOURCE=fixture REVORA_DEV_ROLE=semantic_model_editor"),
    api(8102, "REVORA_DATA_SOURCE=snowflake"), web(3100, 8100), web(3101, 8101), web(3102, 8102),
    // Sign-in enabled against a local stand-in for Supabase Auth (e2e/fake-gotrue.mjs), for the
    // sign-in CSRF check and the sign-out lifecycle (signin.spec.ts). Nothing leaves the machine.
    { command: `node e2e/fake-gotrue.mjs ${FAKE_GOTRUE_PORT}`, url: `http://127.0.0.1:${FAKE_GOTRUE_PORT}/__state`, reuseExistingServer: !CI, timeout: 10_000 },
    web(3103, 8100, `SUPABASE_URL=http://127.0.0.1:${FAKE_GOTRUE_PORT} SUPABASE_PUBLISHABLE_KEY=sb_publishable_e2e REVORA_SITE_URL=${SIGNIN_SITE}`)],
});
