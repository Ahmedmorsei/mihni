import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { config, middleware } from "./middleware";

// M1 regression test: /pro pages read through the viewer's session, but
// middleware did not match /pro/:path*, so a refresh-token rotation
// triggered during the Server Component render could not be persisted
// (Server Components cannot set cookies). /pro must run middleware in
// refresh-only mode: rotated cookies land on the response, guests pass
// through, and nobody is redirected to /login. Every pre-existing
// protected route keeps failing closed.

type CookieToSet = {
  name: string;
  value: string;
  options: Record<string, unknown>;
};

const state = vi.hoisted(() => ({
  // What supabase.auth.getClaims() does on the next call.
  claimsResult: { data: null, error: { message: "no session" } } as {
    data: { claims: Record<string, unknown> } | null;
    error: { message: string } | null;
  },
  claimsThrows: false,
  // Cookies @supabase/ssr writes through setAll during getClaims(),
  // e.g. a rotated refresh token, or a cleared session on failure.
  cookiesToSet: [] as CookieToSet[],
  createClientCalls: 0,
}));

vi.mock("@supabase/ssr", () => ({
  createServerClient: (
    _url: string,
    _key: string,
    options: {
      cookies: {
        getAll: () => { name: string; value: string }[];
        setAll: (cookies: CookieToSet[]) => void;
      };
    }
  ) => {
    state.createClientCalls += 1;
    return {
      auth: {
        getClaims: async () => {
          if (state.cookiesToSet.length > 0) {
            options.cookies.setAll(state.cookiesToSet);
          }
          if (state.claimsThrows) throw new Error("refresh failed");
          return state.claimsResult;
        },
      },
    };
  },
}));

const ENV_KEYS = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
] as const;
const savedEnv = new Map<string, string | undefined>();

function request(path: string) {
  return new NextRequest(`https://mihni.work${path}`);
}

beforeEach(() => {
  for (const key of ENV_KEYS) savedEnv.set(key, process.env[key]);
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "publishable-test-key";
  delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  state.claimsResult = { data: null, error: { message: "no session" } };
  state.claimsThrows = false;
  state.cookiesToSet = [];
  state.createClientCalls = 0;
});

afterEach(() => {
  for (const key of ENV_KEYS) {
    const value = savedEnv.get(key);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("middleware matcher", () => {
  it("includes /pro/:path* alongside every protected route", () => {
    expect(config.matcher).toContain("/pro/:path*");
    for (const route of [
      "/dashboard/:path*",
      "/profile/:path*",
      "/create/:path*",
      "/messages/:path*",
      "/notifications/:path*",
      "/learn/manage/:path*",
      "/saved/:path*",
      "/settings/:path*",
      "/onboarding/:path*",
    ]) {
      expect(config.matcher).toContain(route);
    }
  });
});

describe("middleware refresh-only /pro routes", () => {
  it("lets a guest through without redirecting to /login", async () => {
    const response = await middleware(request("/pro/ahmed"));
    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
  });

  it("lets a guest through the followers/following subroutes", async () => {
    for (const path of ["/pro/ahmed/followers", "/pro/ahmed/following"]) {
      const response = await middleware(request(path));
      expect(response.status).toBe(200);
      expect(response.headers.get("location")).toBeNull();
    }
  });

  it("persists a rotated refresh-token cookie on the response", async () => {
    state.claimsResult = {
      data: { claims: { sub: "user-1" } },
      error: null,
    };
    state.cookiesToSet = [
      {
        name: "sb-example-auth-token",
        value: "rotated-session",
        options: { path: "/", httpOnly: true },
      },
    ];
    const response = await middleware(request("/pro/ahmed"));
    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
    expect(response.cookies.get("sb-example-auth-token")?.value).toBe(
      "rotated-session"
    );
  });

  it("still passes through (with cleared cookies) when refresh fails", async () => {
    state.cookiesToSet = [
      { name: "sb-example-auth-token", value: "", options: { path: "/" } },
    ];
    const response = await middleware(request("/pro/ahmed"));
    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
    expect(response.cookies.get("sb-example-auth-token")?.value).toBe("");
  });

  it("does not 500 a public page when getClaims throws", async () => {
    state.claimsThrows = true;
    const response = await middleware(request("/pro/ahmed"));
    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
  });

  it("stays public when auth is not configured", async () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    const response = await middleware(request("/pro/ahmed"));
    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
    expect(state.createClientCalls).toBe(0);
  });
});

describe("middleware protected routes stay fail-closed", () => {
  it("redirects a guest from /dashboard to /login with redirectTo", async () => {
    const response = await middleware(request("/dashboard"));
    expect(response.status).toBeGreaterThanOrEqual(300);
    expect(response.status).toBeLessThan(400);
    const location = new URL(response.headers.get("location") ?? "");
    expect(location.pathname).toBe("/login");
    expect(location.searchParams.get("redirectTo")).toBe("/dashboard");
  });

  it("does not treat /profile (protected) as refresh-only /pro", async () => {
    const response = await middleware(request("/profile"));
    const location = new URL(response.headers.get("location") ?? "");
    expect(location.pathname).toBe("/login");
    expect(location.searchParams.get("redirectTo")).toBe("/profile");
  });

  it("does not treat a /pro-prefixed lookalike as refresh-only", async () => {
    const response = await middleware(request("/profoo"));
    const location = new URL(response.headers.get("location") ?? "");
    expect(location.pathname).toBe("/login");
  });

  it("lets a signed-in viewer through and keeps rotated cookies", async () => {
    state.claimsResult = {
      data: { claims: { sub: "user-1" } },
      error: null,
    };
    state.cookiesToSet = [
      {
        name: "sb-example-auth-token",
        value: "rotated-session",
        options: { path: "/", httpOnly: true },
      },
    ];
    const response = await middleware(request("/dashboard"));
    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
    expect(response.cookies.get("sb-example-auth-token")?.value).toBe(
      "rotated-session"
    );
  });

  it("redirects to /login (not through) when getClaims throws", async () => {
    state.claimsThrows = true;
    const response = await middleware(request("/dashboard"));
    const location = new URL(response.headers.get("location") ?? "");
    expect(location.pathname).toBe("/login");
  });

  it("returns 503 when auth is not configured", async () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    const response = await middleware(request("/dashboard"));
    expect(response.status).toBe(503);
  });
});
