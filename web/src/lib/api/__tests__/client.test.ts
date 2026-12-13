import { describe, expect, it } from "vitest";

import { mockFetch } from "@/test/utils";

import { ApiError, apiGet, buildUrl } from "../client";
import { allowedPath, forwardedHeaders } from "../proxy";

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


describe("proxy response headers", () => {
  it("passes through what the browser needs: export filename and digest, retry hints, request id", () => {
    const out = forwardedHeaders(new Headers({
      "content-type": "application/yaml",
      "content-disposition": 'attachment; filename="service_health_v2.prop_1.yaml"',
      "x-content-sha256": "ab".repeat(32),
      "retry-after": "12",
      "cache-control": "no-store",
      "x-request-id": "r1",
      "www-authenticate": 'Bearer realm="revora"',
    }));
    expect(out.get("content-disposition")).toContain("attachment");
    expect(out.get("x-content-sha256")).toBe("ab".repeat(32));
    expect(out.get("retry-after")).toBe("12");
    expect(out.get("cache-control")).toBe("no-store");
    expect(out.get("x-request-id")).toBe("r1");
    expect(out.get("www-authenticate")).toContain("Bearer");
    expect(out.get("content-type")).toBe("application/yaml");
  });

  it("drops anything not on the list and defaults the content type", () => {
    const out = forwardedHeaders(new Headers({ "set-cookie": "a=b", server: "uvicorn", "content-security-policy": "x" }));
    expect([...out.keys()]).toEqual(["content-type"]);
    expect(out.get("content-type")).toBe("application/json");
  });
});
