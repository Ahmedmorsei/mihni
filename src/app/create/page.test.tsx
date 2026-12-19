import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import CreatePage from "./page";

// Guest session: getUser resolves with no user.
vi.mock("@/lib/supabaseClient", () => ({
  supabase: {
    auth: { getUser: () => Promise.resolve({ data: { user: null } }) },
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: () => Promise.resolve({ data: null }) }) }),
    }),
  },
}));

describe("CreatePage", () => {
  it("names every create option and where it goes", async () => {
    render(<CreatePage />);
    expect(screen.getByRole("heading", { name: "منشور مهني" })).toBeInTheDocument();
    // Guest routing applies once the session check resolves.
    await screen.findByRole("heading", { name: "سجّل الدخول للنشر" });
    expect(screen.getByRole("link", { name: /فرصة عمل/ })).toHaveAttribute(
      "href",
      "/login?redirectTo=%2Fcreate%2Fjob",
    );
    expect(screen.getByRole("link", { name: /^خدمة/ })).toHaveAttribute(
      "href",
      "/login?redirectTo=%2Fcreate%2Fservice",
    );
    expect(screen.getByRole("link", { name: /^طلب عمل/ })).toHaveAttribute(
      "href",
      "/login?redirectTo=%2Fcreate%2Frequest",
    );
  });

  it("links lesson series to the author workspace (guest via login)", async () => {
    render(<CreatePage />);
    await screen.findByRole("heading", { name: "سجّل الدخول للنشر" });
    expect(screen.getByRole("link", { name: /سلسلة دروس/ })).toHaveAttribute(
      "href",
      "/login?redirectTo=%2Flearn%2Fmanage",
    );
    expect(screen.queryByText(/قريبًا/)).toBeNull();
  });

  it("shows an honest sign-in state for guests instead of a dead form", async () => {
    render(<CreatePage />);
    expect(await screen.findByRole("heading", { name: "سجّل الدخول للنشر" })).toBeInTheDocument();
    expect(screen.queryByLabelText("نص المنشور")).toBeNull();
  });
});
