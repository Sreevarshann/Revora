import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { describe, expect, it } from "vitest";

/*
 * Visual-consistency guard: components take colour only from the tokens in app/globals.css,
 * so the monochrome system and its accents can't drift one component at a time.
 */
const ROOT = join(__dirname, "..");
const SKIP = new Set(["__tests__", "test"]);

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return SKIP.has(f) ? [] : files(p);
    return /\.(tsx?|css)$/.test(f) && !p.endsWith("schema.ts") && !p.endsWith("globals.css") ? [p] : [];
  });
}

describe("design tokens", () => {
  const sources = files(ROOT).map((p) => ({ p: relative(ROOT, p), s: readFileSync(p, "utf8") }));

  it("no component hard-codes a colour value", () => {
    const hits = sources.flatMap(({ p, s }) => [...s.matchAll(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b(?![-\w])|rgba?\(\s*\d/g)].map((m) => `${p}: ${m[0]}`));
    expect(hits).toEqual([]);
  });

  it("no component uses Tailwind's raw palette instead of a semantic token", () => {
    const re = /\b(?:bg|text|border|ring|fill|stroke|outline|decoration)-(?:red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone|white|black)(?:-\d{2,3})?\b/g;
    const hits = sources.flatMap(({ p, s }) => [...s.matchAll(re)].map((m) => `${p}: ${m[0]}`));
    expect(hits).toEqual([]);
  });
});
