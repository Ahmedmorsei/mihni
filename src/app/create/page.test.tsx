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

  it("marks lesson series as coming soon, not as a link", () => {
    render(<CreatePage />);
    expect(screen.getByRole("heading", { name: "سلسلة دروس" })).toBeInTheDocument();
    expect(screen.getByText(/قريبًا/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /سلسلة دروس/ })).toBeNull();
  });

  it("shows an honest sign-in state for guests instead of a dead form", async () => {
    render(<CreatePage />);
    expect(await screen.findByRole("heading", { name: "سجّل الدخول للنشر" })).toBeInTheDocument();
    expect(screen.queryByLabelText("نص المنشور")).toBeNull();
  });
});
