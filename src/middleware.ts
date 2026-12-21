import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

type CookieToSet = { name: string; value: string; options: CookieOptions };

// Two kinds of matched routes:
// - Protected routes (dashboard, profile, ...): fail closed. An
//   unauthenticated visitor is redirected to /login before the page
//   renders, and a configuration error returns 503 instead of ever
//   turning a protected route into a public one.
// - Refresh-only routes (/pro/:path*): public profile pages that read
//   through the viewer's session (see createSupabaseServerSessionClient).
//   Server Components cannot persist a refreshed session cookie, so
//   middleware runs here only to let @supabase/ssr refresh an expired
//   access token and write the rotated cookies onto the response.
//   Guests (and any auth failure) pass through untouched; they are
//   never redirected to /login.
function isRefreshOnlyPath(pathname: string) {
  return pathname === "/pro" || pathname.startsWith("/pro/");
}

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({
    request: { headers: request.headers },
  });

  const refreshOnly = isRefreshOnlyPath(request.nextUrl.pathname);

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseKey) {
    // Refresh-only pages stay public even when auth is not configured;
    // protected pages must fail closed.
    if (refreshOnly) return response;
    return new NextResponse("Authentication is not configured.", { status: 503 });
  }

  const supabase = createServerClient(supabaseUrl, supabaseKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: CookieToSet[]) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        response = NextResponse.next({ request: { headers: request.headers } });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options)
        );
      },
    },
  });

  // getClaims verifies the JWT signature and, when the access token has
  // expired, refreshes the session through setAll above; cookie contents
  // alone are not sufficient to authorize access to protected pages.
  let claims: unknown = null;
  try {
    const { data, error } = await supabase.auth.getClaims();
    if (!error) claims = data?.claims ?? null;
  } catch {
    // A refresh/verification failure must not break a public page, and
    // must not open a protected one: claims stays null either way.
    claims = null;
  }

  if (!claims && !refreshOnly) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("redirectTo", request.nextUrl.pathname);
    return NextResponse.redirect(loginUrl);
  }

  // For refresh-only routes this response carries any rotated (or
  // cleared) session cookies setAll wrote, for guests and signed-in
  // viewers alike.
  return response;
}

export const config = {
  matcher: ["/dashboard/:path*", "/profile/:path*", "/create/:path*", "/messages/:path*", "/notifications/:path*", "/learn/manage/:path*", "/saved/:path*", "/settings/:path*", "/onboarding/:path*", "/pro/:path*"],
};
