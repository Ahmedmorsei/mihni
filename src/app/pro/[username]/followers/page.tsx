import Link from "next/link";
import { notFound } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabaseServer";
import FollowList from "@/components/FollowList";
import { LocaleShell, LocalizedText } from "@/components/Localized";

export const dynamic = "force-dynamic";

const supabase = createSupabaseServerClient();

// Followers list for a published profile. The list itself loads
// client-side with the viewer's session (profile_follow_list RPC),
// so blocked pairs are excluded by the database.
export default async function Page({
  params,
}: {
  params: { username: string };
}) {
  const { data: profile, error } = await supabase
    .from("profiles")
    .select("id,full_name,username")
    .eq("username", params.username)
    .maybeSingle();
  if (error) throw error;
  if (!profile?.username) notFound();

  return (
    <main className="mx-auto my-4 max-w-4xl rounded-[2.5rem] bg-white px-4 py-8 shadow-[0_24px_80px_rgba(70,85,110,0.20)] sm:my-8 sm:px-8 sm:py-12 dark:bg-night-raised">
      <LocaleShell>
        <Link
          href={`/pro/${encodeURIComponent(profile.username)}`}
          className="inline-flex min-h-11 items-center text-sm font-extrabold underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          ← <LocalizedText k="profileSocial.backToProfile" />
        </Link>
        <h1 className="mt-2 text-3xl font-extrabold">
          <LocalizedText k="profileSocial.followersTitle" />
        </h1>
        <p className="mt-1 font-semibold text-gray-600 dark:text-gray-300">
          {profile.full_name || profile.username}{" "}
          <span dir="ltr">@{profile.username}</span>
        </p>
        <FollowList profileId={profile.id} kind="followers" />
      </LocaleShell>
    </main>
  );
}
