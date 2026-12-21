import { beforeEach, describe, expect, it, vi } from "vitest";
import PublicProfessionalProfile from "./page";

// Regression test for the public-profile block defect: the page used
// the anonymous server client, so RLS always ran as anon
// (auth.uid() = null), pair_blocked() never matched, and a signed-in
// viewer in a blocked pair with the profile owner still saw the full
// profile. The page must read through the viewer's session (guests
// have no session cookie and stay anon), with the same public columns.

const state = vi.hoisted(() => ({
  // Cookie store handed to the session client; a guest's store has no
  // Supabase auth cookie, a signed-in viewer's does.
  cookieStore: {
    getAll: () => [] as { name: string; value: string }[],
    set: () => undefined,
  },
  // What RLS returns for the profile lookup: the row for a guest or an
  // unblocked viewer, null when pair_blocked hides it from a signed-in
  // viewer in a blocked pair (either direction).
  profileRow: null as Record<string, unknown> | null,
  selects: [] as { table: string; columns: string }[],
  eqFilters: [] as { table: string; column: string; value: unknown }[],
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

// Child components render client-side; this test only exercises the
// server read path, so they are inert placeholders.
vi.mock("@/components/DeletePostButton", () => ({ default: () => null }));
vi.mock("@/components/PostMediaCarousel", () => ({
  PostMediaForPost: () => null,
}));
vi.mock("@/components/StartConversationButton", () => ({
  default: () => null,
}));
vi.mock("@/components/ReviewForm", () => ({ default: () => null }));
vi.mock("@/components/BlockButton", () => ({ default: () => null }));
vi.mock("@/components/ReportButton", () => ({ default: () => null }));
vi.mock("@/components/PostSocialBar", () => ({ default: () => null }));
vi.mock("@/components/FollowButton", () => ({ default: () => null }));
vi.mock("@/components/ProfileStats", () => ({ default: () => null }));
vi.mock("@/components/OwnProfileActions", () => ({ default: () => null }));
vi.mock("@/components/ProfilePostGrid", () => ({ default: () => null }));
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
        eq(column: string, value: unknown) {
          state.eqFilters.push({ table, column, value });
          return builder;
        },
        order: () => builder,
        limit: () => builder,
        in: () => builder,
        maybeSingle: async () => ({ data: state.profileRow, error: null }),
        // Every list/count query resolves empty; the profile gate is
        // what decides whether the page renders at all.
        then: (
          resolve: (value: {
            data: never[];
            error: null;
            count: number;
          }) => void,
        ) => resolve({ data: [], error: null, count: 0 }),
      };
      return builder;
    },
  };
}

const publicProfile = {
  id: "profile-1",
  full_name: "Ahmed",
  username: "ahmed",
  avatar_url: null,
  cover_url: null,
  headline: null,
  bio: null,
  location: null,
  account_type: "professional",
  availability_status: "available",
};

beforeEach(() => {
  state.cookieStore = { getAll: () => [], set: () => undefined };
  state.profileRow = null;
  state.selects = [];
  state.eqFilters = [];
  state.sessionClientCalls = [];
  state.anonClientCalls = 0;
});

describe("PublicProfessionalProfile read identity", () => {
  it("reads through the signed-in viewer's session and 404s when RLS hides a blocked pair's profile", async () => {
    state.cookieStore = {
      getAll: () => [
        { name: "sb-example-auth-token", value: "blocked-viewer-session" },
      ],
      set: () => undefined,
    };
    // pair_blocked(auth.uid()) filtered the row out for this viewer.
    state.profileRow = null;

    await expect(
      PublicProfessionalProfile({
        params: Promise.resolve({ username: "ahmed" }),
      }),
    ).rejects.toThrow("NEXT_NOT_FOUND");

    // The session (not the anonymous client) backed the read, so the
    // viewer's JWT reached RLS; the blocked profile never rendered
    // and no section queries ran behind it.
    expect(state.sessionClientCalls).toEqual([state.cookieStore]);
    expect(state.anonClientCalls).toBe(0);
    expect(state.selects).toHaveLength(1);
    expect(state.eqFilters).toContainEqual({
      table: "profiles",
      column: "username",
      value: "ahmed",
    });
  });

  it("still serves the profile to a guest with no session cookie", async () => {
    state.profileRow = publicProfile;

    const element = await PublicProfessionalProfile({
      params: Promise.resolve({ username: "ahmed" }),
    });

    expect(element.type).toBe("main");
    expect(state.sessionClientCalls).toEqual([state.cookieStore]);
    expect(state.cookieStore.getAll()).toEqual([]);
    expect(state.anonClientCalls).toBe(0);
  });

  it("keeps selecting exactly the current public profile columns", async () => {
    state.profileRow = publicProfile;

    await PublicProfessionalProfile({
      params: Promise.resolve({ username: "ahmed" }),
    });

    const profileSelect = state.selects.find(
      (select) => select.table === "profiles",
    );
    expect(profileSelect?.columns).toBe(
      "id,full_name,username,avatar_url,cover_url,headline,bio,location,account_type,availability_status",
    );
    // No section query may widen into private profile data.
    for (const select of state.selects) {
      expect(select.columns).not.toMatch(/phone|email/);
    }
  });
});
