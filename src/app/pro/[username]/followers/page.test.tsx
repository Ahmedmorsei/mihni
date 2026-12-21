import { beforeEach, describe, expect, it, vi } from "vitest";
import Page from "./page";

// L2 regression test: this page header lookup used the anonymous
// server client (module-level), so RLS always ran as anon
// (auth.uid() = null), pair_blocked() never matched, and a signed-in
// viewer in a blocked pair with the profile owner still got the
// followers page even though the profile page itself was hidden.
// The page must read through the viewer's session, created per
// request like the profile page (guests have no session cookie and
// stay anon), with the same public columns as before.

const state = vi.hoisted(() => ({
  cookieStore: {
    getAll: () => [] as { name: string; value: string }[],
    set: () => undefined,
  },
  // What RLS returns for the profile lookup: the row for a guest or
  // an unblocked viewer, null when pair_blocked hides it from a
  // signed-in viewer in a blocked pair (either direction).
  profileRow: null as Record<string, unknown> | null,
  selects: [] as { table: string; columns: string }[],
  sessionClientCalls: [] as unknown[],
  anonClientCalls: 0,
}));

vi.mock("next/headers", () => ({
  cookies: async () => state.cookieStore,
}));

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

vi.mock("@/lib/supabaseServer", () => ({
  createSupabaseServerSessionClient: (cookieStore: unknown) => {
    state.sessionClientCalls.push(cookieStore);
    return fakeSupabase();
  },
  // The anonymous factory must never back this page again.
  createSupabaseServerClient: () => {
    state.anonClientCalls += 1;
    return fakeSupabase();
  },
}));

vi.mock("@/components/FollowList", () => ({ default: () => null }));
vi.mock("@/components/Localized", () => ({
  LocaleShell: () => null,
  LocalizedText: () => null,
}));

function fakeSupabase() {
  return {
    from(table: string) {
      const builder = {
        select(columns: string) {
          state.selects.push({ table, columns });
          return builder;
        },
        eq() {
          return builder;
        },
        maybeSingle: async () => ({ data: state.profileRow, error: null }),
      };
      return builder;
    },
  };
}

beforeEach(() => {
  state.profileRow = { id: "profile-1", full_name: "Ahmed", username: "ahmed" };
  state.selects = [];
  state.sessionClientCalls = [];
  state.anonClientCalls = 0;
});

describe("followers page session client", () => {
  it("creates a per-request session client from the cookie store", async () => {
    await Page({ params: Promise.resolve({ username: "ahmed" }) });
    expect(state.sessionClientCalls).toEqual([state.cookieStore]);
    expect(state.anonClientCalls).toBe(0);
  });

  it("selects only the same public columns as before", async () => {
    await Page({ params: Promise.resolve({ username: "ahmed" }) });
    expect(state.selects).toEqual([
      { table: "profiles", columns: "id,full_name,username" },
    ]);
  });

  it("404s when RLS hides the profile (blocked pair)", async () => {
    state.profileRow = null;
    await expect(
      Page({ params: Promise.resolve({ username: "ahmed" }) })
    ).rejects.toThrow("NEXT_NOT_FOUND");
    expect(state.sessionClientCalls).toEqual([state.cookieStore]);
    expect(state.anonClientCalls).toBe(0);
  });
});
