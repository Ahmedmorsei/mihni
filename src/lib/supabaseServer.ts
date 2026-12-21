import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";

// Server Components must never serve stale Supabase GET responses from the
// Next.js Data Cache: a cached empty list/count hid newly published
// profiles and posts even on force-dynamic pages (Gate 0.2). Force
// no-store on every request made through these server clients.
export function noStoreFetch(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  return fetch(input, { ...init, cache: "no-store" });
}

function supabaseUrlAndKey() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
  return { supabaseUrl, supabaseKey };
}

// Anonymous server client: no session is ever attached, so RLS always
// sees the anon role (auth.uid() is null). Only use it for reads that
// are intentionally identical for guests and signed-in viewers; it must
// not back a page whose RLS rules depend on the viewer (e.g. blocks).
export function createSupabaseServerClient() {
  const { supabaseUrl, supabaseKey } = supabaseUrlAndKey();
  return createClient(supabaseUrl, supabaseKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { fetch: noStoreFetch },
  });
}

// Structural subset of the Next.js cookie store (next/headers), kept as
// an injected dependency so this module stays testable and does not
// import next/headers itself.
export type ServerCookieStore = {
  getAll: () => { name: string; value: string }[];
  set?: (name: string, value: string, options: CookieOptions) => void;
};

// Session-aware server client for public pages whose RLS visibility
// depends on the viewer. It uses the same publishable/anon key as the
// anonymous client (never the Service Role key); the difference is the
// session cookie the browser client already stores via @supabase/ssr:
// - signed-in viewer: the user JWT is sent, so RLS runs as
//   `authenticated` with auth.uid() set and pair_blocked() can hide a
//   blocked pair's profile/content in either direction;
// - guest (no session cookie): no JWT is sent, so RLS runs as `anon`
//   exactly like createSupabaseServerClient().
// Column grants for the public fields read through this client are
// granted to both anon and authenticated, so switching roles does not
// widen which columns are readable.
export function createSupabaseServerSessionClient(
  cookieStore: ServerCookieStore
) {
  const { supabaseUrl, supabaseKey } = supabaseUrlAndKey();
  return createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(
        cookiesToSet: { name: string; value: string; options: CookieOptions }[]
      ) {
        // Server Components cannot set cookies (the store throws);
        // refreshed tokens are persisted by middleware on protected
        // routes. A failed write here must not break a public read:
        // the refreshed session still applies to this request.
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set?.(name, value, options)
          );
        } catch {
          // Read-only cookie store in a Server Component render.
        }
      },
    },
    global: { fetch: noStoreFetch },
  });
}
