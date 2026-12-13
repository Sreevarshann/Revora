import { describe, expect, it } from "vitest";

import { findingSummary, orderFindings, severityTone, type GraphFinding } from "../findings";

const f = (code: string, severity: string): GraphFinding => ({ code, severity, message: code, subject: null });

describe("graph findings", () => {
  const mixed = [f("G009", "info"), f("G003", "warning"), f("G001", "error"), f("G008", "warning")];

  it("lists errors, then warnings, then information, keeping source order within a severity", () => {
    expect(orderFindings(mixed).map((x) => x.code)).toEqual(["G001", "G003", "G008", "G009"]);
  });

  it("summarises counts by severity so an informational note is not read as a problem", () => {
    expect(findingSummary(mixed)).toBe("1 error · 2 warnings · 1 info");
    expect(findingSummary([f("G009", "info")])).toBe("1 info");
    expect(findingSummary([])).toBe("");
  });

  it("maps severities to the existing ink tokens, never to colour alone", () => {
    expect(severityTone("ERROR")).toBe("text-danger");
    expect(severityTone("warning")).toBe("text-warning");
    expect(severityTone("info")).toBe("text-muted");
    expect(severityTone("whatever")).toBe("text-muted");
  });

  it("does not mutate its input", () => {
    const copy = [...mixed];
    orderFindings(mixed);
    expect(mixed).toEqual(copy);
  });
});
