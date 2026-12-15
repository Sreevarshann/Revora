import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { mockFetch, renderWithQuery } from "@/test/utils";

import { PreferencesPanel } from "../auth/Account";

describe("preferences", () => {
  it("loads the saved preferences and posts a change", async () => {
    const { fn } = mockFetch({ "me/preferences": { theme: "system", explorer_mode: "simple" } });
    renderWithQuery(<PreferencesPanel />);
    const theme = await screen.findByLabelText("Theme");
    expect(theme).toHaveValue("system");
    expect(screen.getByRole("button", { name: "Save preferences" })).toBeDisabled();
    await userEvent.selectOptions(theme, "dark");
    await userEvent.selectOptions(screen.getByLabelText("Explorer mode"), "expert");
    await userEvent.click(screen.getByRole("button", { name: "Save preferences" }));
    await waitFor(() => {
      const calls = fn.mock.calls as unknown as [RequestInfo | URL, RequestInit | undefined][];
      const post = calls.find(([, init]) => init?.method === "POST");
      expect(post).toBeDefined();
      expect(JSON.parse(String(post![1]!.body))).toEqual({ theme: "dark", explorer_mode: "expert" });
    });
  });
});
