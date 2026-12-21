import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createSupabaseServerClient,
  createSupabaseServerSessionClient,
  noStoreFetch,
} from "./supabaseServer";

// Capture how the factories construct their clients without any network
// or real Supabase project: the defect under test is which identity
// (anon vs the viewer's session) reaches RLS, not query results.
const constructed = vi.hoisted(() => ({
  anon: [] as { url: string; key: string; options: unknown }[],
  session: [] as { url: string; key: string; options: never }[],
}));

vi.mock("@supabase/supabase-js", () => ({
  createClient: (url: string, key: string, options: unknown) => {
    constructed.anon.push({ url, key, options });
    return { kind: "anon" };
  },
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient: (url: string, key: string, options: never) => {
    constructed.session.push({ url, key, options });
    return { kind: "session" };
  },
}));

type SessionClientOptions = {
  cookies: {
    getAll: () => { name: string; value: string }[];
    setAll: (
      cookies: { name: string; value: string; options: object }[]
    ) => void;
  };
  global: { fetch: unknown };
};

const sessionOptions = () =>
  constructed.session[0].options as unknown as SessionClientOptions;

beforeEach(() => {
  constructed.anon.length = 0;
  constructed.session.length = 0;
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "publishable-key");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key");
  // Present in the environment on purpose: neither factory may use it.
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "service-role-key-must-not-leak");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("noStoreFetch", () => {
  it("forces cache no-store so server lists cannot go stale", async () => {
    const fetchMock = vi.fn(async () => new Response("ok"));
    vi.stubGlobal("fetch", fetchMock);
    await noStoreFetch("https://example.supabase.co/rest/v1/profiles", { method: "GET" });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://example.supabase.co/rest/v1/profiles",
      expect.objectContaining({ method: "GET", cache: "no-store" })
    );
    vi.unstubAllGlobals();
  });
});

describe("createSupabaseServerClient (anonymous)", () => {
  it("attaches no session and never uses the Service Role key", () => {
    createSupabaseServerClient();
    expect(constructed.session).toHaveLength(0);
    expect(constructed.anon).toHaveLength(1);
    expect(constructed.anon[0].url).toBe("https://example.supabase.co");
    expect(constructed.anon[0].key).toBe("publishable-key");
    expect(constructed.anon[0].options).toEqual({
      auth: { autoRefreshToken: false, persistSession: false },
      global: { fetch: noStoreFetch },
    });
  });
});

describe("createSupabaseServerSessionClient", () => {
  it("forwards the viewer's session cookies so RLS sees auth.uid()", () => {
    const sessionCookies = [
      { name: "sb-example-auth-token", value: "viewer-session" },
    ];
    const cookieStore = {
      getAll: vi.fn(() => sessionCookies),
      set: vi.fn(),
    };

    createSupabaseServerSessionClient(cookieStore);

    expect(constructed.anon).toHaveLength(0);
    expect(constructed.session).toHaveLength(1);
    expect(constructed.session[0].url).toBe("https://example.supabase.co");
    // Same publishable key as the anon client: the session cookie, not
    // a privileged key, is what makes RLS run as the signed-in viewer
    // (and lets pair_blocked hide a blocked pair's profile).
    expect(constructed.session[0].key).toBe("publishable-key");
    expect(sessionOptions().cookies.getAll()).toEqual(sessionCookies);
    expect(cookieStore.getAll).toHaveBeenCalled();
    expect(sessionOptions().global.fetch).toBe(noStoreFetch);
  });

  it("leaves a guest with no session cookie reading as anon", () => {
    createSupabaseServerSessionClient({ getAll: () => [], set: vi.fn() });

    expect(constructed.session[0].key).toBe("publishable-key");
    expect(sessionOptions().cookies.getAll()).toEqual([]);
  });

  it("writes refreshed session cookies through to the store", () => {
    const cookieStore = { getAll: () => [], set: vi.fn() };
    createSupabaseServerSessionClient(cookieStore);

    sessionOptions().cookies.setAll([
      { name: "sb-example-auth-token", value: "refreshed", options: { path: "/" } },
    ]);

    expect(cookieStore.set).toHaveBeenCalledWith(
      "sb-example-auth-token",
      "refreshed",
      { path: "/" }
    );
  });

  it("does not break the read when the Server Component cookie store is read-only", () => {
    const cookieStore = {
      getAll: () => [{ name: "sb-example-auth-token", value: "viewer-session" }],
      set: vi.fn(() => {
        throw new Error("Cookies can only be modified in a Server Action");
      }),
    };
    createSupabaseServerSessionClient(cookieStore);

    expect(() =>
      sessionOptions().cookies.setAll([
        { name: "sb-example-auth-token", value: "refreshed", options: {} },
      ])
    ).not.toThrow();
  });
});
