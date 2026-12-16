// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

import { EMAIL, authConfig, safeNext, sameOrigin } from "../config";

afterEach(() => vi.unstubAllEnvs());

describe("auth config", () => {
  it("is off unless URL, publishable key and site URL are all set", () => {
    vi.stubEnv("SUPABASE_URL", "https://ref.supabase.co");
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "");
    vi.stubEnv("REVORA_SITE_URL", "https://revora.example");
    expect(authConfig()).toBeNull();
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "sb_publishable_x");
    expect(authConfig()).toEqual({ url: "https://ref.supabase.co", key: "sb_publishable_x", siteUrl: "https://revora.example" });
  });

  it("refuses a secret key in place of the publishable key", () => {
    vi.stubEnv("SUPABASE_URL", "https://ref.supabase.co");
    vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "sb_secret_x");
    vi.stubEnv("REVORA_SITE_URL", "https://revora.example");
    expect(() => authConfig()).toThrow(/secret key/);
  });

  it("returns only same-site relative paths after sign-in", () => {
    expect(safeNext("/studio?model=a")).toBe("/studio?model=a");
    for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example", "javascript:alert(1)", "", null, "/" + "a".repeat(300)]) {
      expect(safeNext(bad)).toBe("/account");
    }
  });

  it("accepts form posts only from the configured origin", () => {
    const req = (origin?: string) => new Request("https://revora.example/auth/signin", { method: "POST", headers: origin ? { origin } : {} });
    expect(sameOrigin(req("https://revora.example"), "https://revora.example")).toBe(true);
    expect(sameOrigin(req("https://evil.example"), "https://revora.example")).toBe(false);
    expect(sameOrigin(req(), "https://revora.example")).toBe(false);
    // what browsers send for a same-origin form POST under Referrer-Policy: no-referrer; it stays
    // refused, which is why the web app serves Referrer-Policy: same-origin (next.config.ts)
    expect(sameOrigin(req("null"), "https://revora.example")).toBe(false);
  });

  it("validates email shape", () => {
    expect(EMAIL.test("a@b.co")).toBe(true);
    expect(EMAIL.test("not an email")).toBe(false);
    expect(EMAIL.test("a@b")).toBe(false);
  });
});
