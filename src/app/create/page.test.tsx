import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import CreatePage from "./page";

// Mutable session so tests can cover both guest and signed-in states.
const session = vi.hoisted(() => ({
  user: null as { id: string } | null,
}));

vi.mock("@/lib/supabaseClient", () => ({
  supabase: {
    auth: {
      getUser: () => Promise.resolve({ data: { user: session.user } }),
    },
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: () =>
            Promise.resolve({
              data: table === "profiles" ? { username: "ahmed" } : null,
            }),
        }),
      }),
      insert: () => ({
        select: () => ({
          single: () =>
            Promise.resolve({ data: { id: "post-123" }, error: null }),
        }),
      }),
    }),
  },
}));

beforeEach(() => {
  session.user = null;
});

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

  it("links straight to the new post after publishing", async () => {
    session.user = { id: "user-1" };
    const user = userEvent.setup();
    render(<CreatePage />);
    const body = await screen.findByLabelText("نص المنشور");
    await user.type(body, "منشور مهني جديد");
    await user.click(screen.getByRole("button", { name: "انشر المنشور" }));
    expect(
      await screen.findByRole("link", { name: "فتح المنشور" }),
    ).toHaveAttribute("href", "/posts/post-123");
    expect(screen.getByRole("link", { name: "عرض ملفي" })).toHaveAttribute(
      "href",
      "/pro/ahmed",
    );
  });
});
