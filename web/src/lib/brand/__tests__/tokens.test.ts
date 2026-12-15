import { describe, expect, it } from "vitest";

import { cssTokens } from "../tokens";

describe("cssTokens", () => {
  it("reads the light and dark palettes from globals.css", () => {
    const light = cssTokens("light");
    const dark = cssTokens("dark");
    for (const t of ["text", "bg", "bg-recessed", "text-body", "accent"]) expect(light[t]).toMatch(/^#[0-9a-f]{6}$/i);
    expect(dark.path).toMatch(/^#[0-9a-f]{6}$/i);
    expect(dark.path).not.toBe(light.path);
  });
});
