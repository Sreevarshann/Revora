import { describe, expect, it } from "vitest";

import { mockFetch } from "@/test/utils";

import { ApiError, apiGet, buildUrl } from "../client";
import { allowedPath } from "../proxy";

describe("api client", () => {
  it("builds same-origin proxy URLs and encodes entity ids", () => {
    expect(buildUrl("api/v1/graph/entities/Application:A 1", { q: "x y", empty: "", none: undefined }))
      .toBe("/api/revora/api/v1/graph/entities/Application%3AA%201?q=x+y");
  });

  it("raises a typed ApiError with the backend's code and request id", async () => {
    mockFetch({ "api/v1/graph": { status: 503, body: { error: { code: "DATA_SOURCE_NOT_CONFIGURED", message: "nope", request_id: "abc", details: { missing_settings: ["X"] } } } } });
    const err = (await apiGet("api/v1/graph").catch((e: unknown) => e)) as ApiError;
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 503, code: "DATA_SOURCE_NOT_CONFIGURED", requestId: "abc" });
    expect(err.details.missing_settings).toEqual(["X"]);
  });
});

describe("proxy path allow-list", () => {
  it.each([
    [["health"], "health"],
    [["health", "ready"], "health/ready"],
    [["api", "v1", "graph", "entities", "Application:A 1"], "api/v1/graph/entities/Application%3AA%201"],
  ])("allows %j", (segs, expected) => expect(allowedPath(segs)).toBe(expected));

  it.each([[["docs"]], [["openapi.json"]], [["api", "v2", "x"]], [["api", "v1", "..", "..", "docs"]], [[]], [["api", "v1", ""]]])(
    "rejects %j", (segs) => expect(allowedPath(segs)).toBeNull());

  it("rejects decoded query or fragment characters and re-encodes a decoded slash", () => {
    expect(allowedPath(["api", "v1", "graph", "entities", "a?b"])).toBeNull();
    expect(allowedPath(["api", "v1", "graph", "entities", "a#b"])).toBeNull();
    expect(allowedPath(["api", "v1", "graph", "entities", "c/d"])).toBe("api/v1/graph/entities/c%2Fd");
  });
});
