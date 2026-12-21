import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import BottomNav from "./BottomNav";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

const authState = vi.hoisted(() => ({
  user: null as { id: string } | null | undefined,
  profile: null as { avatar_url: string | null; username: string | null } | null,
}));
vi.mock("@/lib/auth/AuthContext", () => ({
  useAuth: () => ({
    user: authState.user,
    profile: authState.profile,
    refreshProfile: async () => {},
  }),
}));

describe("BottomNav", () => {
  it("renders six familiar destinations for guests, public ones direct", () => {
    authState.user = null;
    authState.profile = null;
    render(<BottomNav />);
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(6);
    expect(links[0]).toHaveAttribute("href", "/");
    expect(links[0]).toHaveAttribute("aria-current", "page");
    expect(links[1]).toHaveAttribute("href", "/explore");
    expect(links[2]).toHaveAttribute("href", "/login?redirectTo=%2Fcreate");
    expect(links[3]).toHaveAttribute("href", "/learn");
    expect(links[4]).toHaveAttribute("href", "/login?redirectTo=%2Fmessages");
    expect(links[5]).toHaveAttribute("href", "/login?redirectTo=%2Fprofile");
    // Every destination carries a visible text label, not icon-only.
    for (const link of links) expect(link.textContent?.trim().length).toBeGreaterThan(0);
  });

  it("renders direct destinations for signed-in users", () => {
    authState.user = { id: "user-1" };
    authState.profile = { avatar_url: null, username: "gate02d" };
    render(<BottomNav />);
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(6);
    expect(links[2]).toHaveAttribute("href", "/create");
    expect(links[3]).toHaveAttribute("href", "/learn");
    expect(links[4]).toHaveAttribute("href", "/messages");
    expect(links[5]).toHaveAttribute("href", "/profile");
  });

  it("reserves space without links while auth is loading", () => {
    authState.user = undefined;
    authState.profile = null;
    const { container } = render(<BottomNav />);
    expect(screen.queryAllByRole("link")).toHaveLength(0);
    expect(container.querySelector("[aria-busy='true']")).not.toBeNull();
  });
});
