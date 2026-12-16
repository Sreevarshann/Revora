import type { NextConfig } from "next";

const dev = process.env.NODE_ENV !== "production";

/*
 * Security headers for every route. Next.js App Router streams its RSC payload through inline
 * <script> tags, so script-src needs 'unsafe-inline' unless every page renders dynamically with a
 * per-request nonce. That trade-off is recorded in docs/security/AUDIT_M0.md (F-04). The browser
 * only talks to this origin (the proxy), so connect-src stays 'self'.
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self'${dev ? " ws: wss:" : ""}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

export const REFERRER_POLICY = "same-origin";

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  // same-origin, not no-referrer: other sites still get no referrer, but under no-referrer
  // browsers send `Origin: null` on this site's own form POSTs, which the sign-in and sign-out
  // CSRF check (lib/auth/config.ts sameOrigin) must reject. Exported for the regression test.
  { key: "Referrer-Policy", value: REFERRER_POLICY },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // The container build (web/Dockerfile) sets NEXT_STANDALONE=1; local `next start` is unchanged.
  ...(process.env.NEXT_STANDALONE === "1" ? { output: "standalone" as const } : {}),
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
