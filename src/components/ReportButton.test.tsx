import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import ReportButton from "./ReportButton";

vi.mock("@/lib/supabaseClient", () => ({
  supabase: {
    auth: {
      getUser: async () => ({ data: { user: { id: "me" } } }),
    },
    from: () => ({
      insert: async () => ({ error: null }),
    }),
  },
}));

describe("ReportButton owner hiding (L3)", () => {
  it("hides itself from the owner", async () => {
    const { container } = render(
      <ReportButton targetType="series" targetId="s1" ownerId="me" />,
    );
    // Let the auth lookup resolve; the button must never appear.
    await act(async () => {});
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByRole("button", { name: "إبلاغ" })).toBeNull();
  });

  it("shows for a non-owner and offers the copyright reason", async () => {
    render(
      <ReportButton targetType="lesson" targetId="l1" ownerId="someone-else" />,
    );
    fireEvent.click(await screen.findByRole("button", { name: "إبلاغ" }));
    expect(
      screen.getByRole("option", { name: "انتهاك حقوق نشر أو ملكية" }),
    ).toBeInTheDocument();
  });

  it("still shows when ownerId is unknown (legacy call sites)", async () => {
    render(<ReportButton targetType="post_media" targetId="m1" />);
    expect(
      await screen.findByRole("button", { name: "إبلاغ" }),
    ).toBeInTheDocument();
  });
});
