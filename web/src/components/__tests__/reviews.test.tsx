import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import type { Proposal, WhoAmI } from "@/lib/api/types";
import { mockFetch, renderWithQuery } from "@/test/utils";

import { Reviews } from "../studio/ModelInspector";

const proposal: Proposal = {
  id: "prop_abc",
  author: "user-author",
  created: true,
  created_at: "2026-12-15T10:00:00Z",
  generation: 0,
  message: "Tighten severity",
  parent_id: "semantic/service_health_v2.ossie.yaml",
  parent_sha256: "a".repeat(64),
  root_model_id: "semantic/service_health_v2.ossie.yaml",
  sha256: "b".repeat(64),
  storage: "supabase",
  validation: { status: "pass", error_count: 0, warning_count: 0 },
};

function who(subject: string, roles: string[], method: WhoAmI["method"] = "oidc"): WhoAmI {
  return { auth_mode: "oidc", display_name: null, expires_at: null, highest_role: roles.at(-1) ?? null, method, roles, subject };
}

const pending = { proposal_id: "prop_abc", reviews: [], state: "pending" };

describe("proposal reviews", () => {
  it("lets an administrator who is not the author record a decision", async () => {
    const { fn } = mockFetch({ "system/whoami": who("user-admin", ["viewer", "administrator"]), "prop_abc/reviews": pending });
    renderWithQuery(<Reviews p={proposal} />);
    expect(await screen.findByText("Awaiting review")).toBeInTheDocument();
    await userEvent.selectOptions(await screen.findByLabelText("Decision"), "changes_requested");
    await userEvent.type(screen.getByLabelText("Review comment"), "Add a description");
    await userEvent.click(screen.getByRole("button", { name: "Record decision" }));
    await waitFor(() => {
      const calls = fn.mock.calls as unknown as [RequestInfo | URL, RequestInit | undefined][];
      const post = calls.find(([, init]) => init?.method === "POST");
      expect(post).toBeDefined();
      expect(String(post![0])).toContain("semantic/proposals/prop_abc/reviews");
      expect(JSON.parse(String(post![1]!.body))).toEqual({ decision: "changes_requested", comment: "Add a description" });
    });
  });

  it("never offers the author a review of their own proposal", async () => {
    mockFetch({ "system/whoami": who("user-author", ["administrator"]), "prop_abc/reviews": pending });
    renderWithQuery(<Reviews p={proposal} />);
    expect(await screen.findByText(/someone else must review it/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Record decision" })).not.toBeInTheDocument();
  });

  it("shows anonymous visitors the history but no decision form", async () => {
    const history = {
      proposal_id: "prop_abc",
      state: "approved",
      reviews: [{ proposal_id: "prop_abc", decision: "approved", comment: "Looks right", reviewer: "user-admin", created_at: "2026-12-15T11:00:00Z" }],
    };
    mockFetch({ "system/whoami": who("anonymous", ["viewer"], "anonymous"), "prop_abc/reviews": history });
    renderWithQuery(<Reviews p={proposal} />);
    expect(await screen.findByText("Looks right")).toBeInTheDocument();
    expect(screen.getAllByText("Approved").length).toBeGreaterThan(0);
    expect(screen.getByText(/Sign in with an administrator account/)).toBeInTheDocument();
    expect(screen.queryByLabelText("Decision")).not.toBeInTheDocument();
  });
});
