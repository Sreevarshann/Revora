import { defineConfig, devices } from "@playwright/test";

/*
 * Acceptance checks against a running Revora on live Snowflake data: the local live stack
 * (`make backend` + `make web`) or the production deployment. Not part of CI: CI has no
 * Snowflake. Read-only for anonymous checks. The signed-in checks run only when
 * REVORA_AUTH_STATE points at a saved session (kept outside the repository), and they write one
 * clearly labelled proposal and a preference to the signed-in account.
 *
 *   REVORA_LIVE_URL=https://… npx playwright test -c playwright.acceptance.config.ts
 */
const BASE = process.env.REVORA_LIVE_URL ?? "http://localhost:3000";

export default defineConfig({
  testDir: "./acceptance",
  outputDir: "./acceptance/.results",
  timeout: 120_000,
  expect: { timeout: 45_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: { baseURL: BASE, channel: "chrome", trace: "retain-on-failure", screenshot: "only-on-failure", storageState: { cookies: [], origins: [] } },
  projects: [{ name: "desktop", use: { ...devices["Desktop Chrome"], channel: "chrome", viewport: { width: 1440, height: 900 } } }],
});
