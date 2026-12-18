import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { User } from "@supabase/supabase-js";
import BottomNav from "./BottomNav";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
vi.mock("@/lib/supabaseClient", () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: () => Promise.resolve({ data: { avatar_url: null, username: "gate02d" } }),
        }),
      }),
    }),
  },
}));

describe("BottomNav", () => {
  it("renders five destinations for guests with protected routes via login", () => {
    render(<BottomNav user={null} />);
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(5);
    expect(links[0]).toHaveAttribute("href", "/");
    expect(links[0]).toHaveAttribute("aria-current", "page");
    expect(links[1]).toHaveAttribute("href", "/discover");
    expect(links[2]).toHaveAttribute("href", "/login?redirectTo=%2Fcreate");
    expect(links[3]).toHaveAttribute("href", "/login?redirectTo=%2Fmessages");
    expect(links[4]).toHaveAttribute("href", "/login?redirectTo=%2Fprofile");
  });

  it("renders direct destinations for signed-in users", () => {
    render(<BottomNav user={{ id: "user-1" } as User} />);
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(5);
    expect(links[2]).toHaveAttribute("href", "/create");
    expect(links[3]).toHaveAttribute("href", "/messages");
    expect(links[4]).toHaveAttribute("href", "/profile");
  });

  it("reserves space without links while auth is loading", () => {
    const { container } = render(<BottomNav user={undefined} />);
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(container.querySelector("[aria-busy='true']")).not.toBeNull();
  });
});
