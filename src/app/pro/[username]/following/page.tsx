import Link from "next/link";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { createSupabaseServerSessionClient } from "@/lib/supabaseServer";
import FollowList from "@/components/FollowList";
import { LocaleShell, LocalizedText } from "@/components/Localized";

export const dynamic = "force-dynamic";

// Following list for a published profile. The list itself loads
// client-side with the viewer's session (profile_follow_list RPC),
// so blocked pairs are excluded by the database.
export default async function Page({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const { username } = await params;
  // Session-aware client, created per request like the profile page
  // (never module-level): profiles RLS hides a blocked pair via
  // pair_blocked(auth.uid()), which only works when a signed-in
  // viewer's JWT reaches Postgres. The previous anonymous client
  // always ran as anon, so a blocked signed-in viewer still got
  // this page header even though the profile itself was hidden.
  // Guests have no session cookie and keep reading as anon; the
  // selected columns below are unchanged public fields and no
  // Service Role key is involved. Middleware refreshes the
  // session cookie on /pro/:path* so a rotated refresh token is
  // persisted instead of being lost in this Server Component.
  const supabase = createSupabaseServerSessionClient(await cookies());
  const { data: profile, error } = await supabase
    .from("profiles")
    .select("id,full_name,username")
    .eq("username", username)
    .maybeSingle();
  if (error) throw error;
  if (!profile?.username) notFound();

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-12">
      <LocaleShell>
        <Link
          href={`/pro/${encodeURIComponent(profile.username)}`}
          className="inline-flex min-h-11 items-center text-sm font-extrabold underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
        >
          ← <LocalizedText k="profileSocial.backToProfile" />
        </Link>
        <h1 className="mt-2 text-[28px] font-extrabold leading-[1.35] text-ink">
          <LocalizedText k="profileSocial.followingTitle" />
        </h1>
        <p className="mt-1 font-semibold text-ink-2">
          {profile.full_name || profile.username}{" "}
          <span dir="ltr">@{profile.username}</span>
        </p>
        <FollowList profileId={profile.id} kind="following" />
      </LocaleShell>
    </main>
  );
}
