"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { avatarInitial } from "@/lib/avatarInitial";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import ThemeToggle from "@/components/ThemeToggle";
import Spinner from "@/components/Spinner";

// Settings: account, privacy (what is public + blocked accounts with
// unblock), preferences, and account deletion through the existing
// authenticated /api/account/delete route (two-step confirm).

type BlockedEntry = {
  id: string;
  fullName: string | null;
  username: string | null;
  avatarUrl: string | null;
};

const sectionClasses =
  "mt-6 rounded-[1.75rem] bg-pastel-sky/60 p-5 ring-1 ring-border-light sm:p-6 dark:bg-night dark:ring-white/10";
const rowLink =
  "flex min-h-11 items-center justify-between gap-3 rounded-2xl bg-white/80 px-4 py-2.5 text-sm font-extrabold text-true-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:bg-white/5 dark:text-soft-white";

export default function SettingsPage() {
  const { t, locale } = useLanguage();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [email, setEmail] = useState<string | null>(null);
  const [username, setUsername] = useState<string | null>(null);
  const [availability, setAvailability] = useState<string | null>(null);
  const [blocked, setBlocked] = useState<BlockedEntry[]>([]);
  const [unblocking, setUnblocking] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      const { data: userData } = await supabase.auth.getUser();
      const user = userData.user;
      if (!user) {
        router.replace("/login?redirectTo=%2Fsettings");
        return;
      }
      try {
        const [profileResult, blocksResult] = await Promise.all([
          supabase
            .from("profiles")
            .select("username,availability_status")
            .eq("id", user.id)
            .maybeSingle(),
          supabase
            .from("blocks")
            .select("blocked_id,created_at")
            .eq("blocker_id", user.id)
            .order("created_at", { ascending: false }),
        ]);
        if (profileResult.error) throw profileResult.error;
        if (blocksResult.error) throw blocksResult.error;

        const blockedIds = (blocksResult.data ?? []).map((row) => row.blocked_id);
        const byId = new Map<string, BlockedEntry>();
        if (blockedIds.length) {
          // Only published profiles are readable; an unpublished
          // blocked account stays an unnamed row you can still unblock.
          const { data: profiles } = await supabase
            .from("profiles")
            .select("id,full_name,username,avatar_url")
            .in("id", blockedIds);
          for (const profile of profiles ?? []) {
            byId.set(profile.id, {
              id: profile.id,
              fullName: profile.full_name,
              username: profile.username,
              avatarUrl: profile.avatar_url,
            });
          }
        }
        if (!active) return;
        setEmail(user.email ?? null);
        setUsername(profileResult.data?.username ?? null);
        setAvailability(profileResult.data?.availability_status ?? null);
        setBlocked(
          blockedIds.map(
            (id) =>
              byId.get(id) ?? { id, fullName: null, username: null, avatarUrl: null },
          ),
        );
      } catch {
        if (active) setLoadError(true);
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [router]);

  async function unblock(id: string) {
    setUnblocking(id);
    setActionError(null);
    const { data: userData } = await supabase.auth.getUser();
    if (!userData.user) return;
    const { error } = await supabase
      .from("blocks")
      .delete()
      .eq("blocker_id", userData.user.id)
      .eq("blocked_id", id);
    setUnblocking(null);
    if (error) {
      setActionError(t("settings.unblockError"));
      return;
    }
    setBlocked((current) => current.filter((entry) => entry.id !== id));
  }

  async function signOut() {
    await supabase.auth.signOut();
    window.location.href = "/";
  }

  async function deleteAccount() {
    setDeleting(true);
    setActionError(null);
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) throw new Error("no session");
      const response = await fetch("/api/account/delete", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) throw new Error("delete failed");
      await supabase.auth.signOut();
      window.location.href = "/";
    } catch {
      setDeleting(false);
      setConfirmDelete(false);
      setActionError(t("settings.deleteError"));
    }
  }

  const availabilityLabel =
    availability === "available"
      ? t("settings.available")
      : availability === "busy"
        ? t("settings.busy")
        : availability === "unavailable"
          ? t("settings.unavailable")
          : null;

  return (
    <main
      dir={locale === "ar" ? "rtl" : "ltr"}
      className="mihni-rise mx-auto my-4 max-w-3xl rounded-[2.5rem] bg-white px-4 py-8 shadow-[0_24px_80px_rgba(70,85,110,0.20)] sm:my-8 sm:px-8 sm:py-12 dark:bg-night-raised"
    >
      <h1 className="text-3xl font-extrabold">{t("settings.title")}</h1>
      <p className="mt-2 text-sm leading-7 text-gray-600 dark:text-gray-300">
        {t("settings.subtitle")}
      </p>

      {loading ? (
        <div className="flex min-h-60 items-center justify-center" aria-busy="true">
          <Spinner className="h-6 w-6 text-primary" />
        </div>
      ) : loadError ? (
        <p role="alert" className="mt-8 rounded-[1.5rem] bg-pastel-pink p-6 text-center font-semibold text-true-black dark:bg-coral/20 dark:text-soft-white">
          {t("settings.loadError")}
        </p>
      ) : (
        <>
          <section aria-labelledby="settings-account" className={sectionClasses}>
            <h2 id="settings-account" className="text-lg font-extrabold">
              {t("settings.account")}
            </h2>
            <dl className="mt-4 space-y-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <dt className="font-bold text-gray-600 dark:text-gray-300">{t("settings.email")}</dt>
                <dd dir="ltr" className="font-semibold">{email ?? "—"}</dd>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <dt className="font-bold text-gray-600 dark:text-gray-300">{t("settings.username")}</dt>
                <dd className="font-semibold">
                  {username ? (
                    <span dir="ltr">@{username}</span>
                  ) : (
                    t("settings.noUsername")
                  )}
                </dd>
              </div>
              {availabilityLabel && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <dt className="font-bold text-gray-600 dark:text-gray-300">{t("settings.availability")}</dt>
                  <dd className="font-semibold">{availabilityLabel}</dd>
                </div>
              )}
            </dl>
            <div className="mt-5 grid gap-2 sm:grid-cols-2">
              <Link href="/profile" className={rowLink}>{t("settings.editProfile")}</Link>
              {username && (
                <Link href={`/pro/${encodeURIComponent(username)}`} className={rowLink}>
                  {t("settings.publicProfile")}
                </Link>
              )}
              <Link href="/update-password" className={rowLink}>{t("settings.changePassword")}</Link>
              <Link href="/onboarding" className={rowLink}>{t("settings.onboarding")}</Link>
              <Link href="/saved" className={rowLink}>{t("settings.saved")}</Link>
            </div>
          </section>

          <section aria-labelledby="settings-privacy" className={`${sectionClasses} !bg-pastel-lavender/60 dark:!bg-night`}>
            <h2 id="settings-privacy" className="text-lg font-extrabold">
              {t("settings.privacy")}
            </h2>
            <p className="mt-3 text-sm leading-7 text-gray-700 dark:text-gray-200">
              {t("settings.privacyText")}
            </p>

            <h3 className="mt-6 font-extrabold">{t("settings.blocked")}</h3>
            <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">
              {t("settings.blockedHint")}
            </p>
            {blocked.length ? (
              <ul className="mt-4 space-y-2">
                {blocked.map((entry) => (
                  <li
                    key={entry.id}
                    className="flex items-center gap-3 rounded-2xl bg-white/80 p-3 dark:bg-white/5"
                  >
                    {entry.avatarUrl ? (
                      <Image
                        src={entry.avatarUrl}
                        alt=""
                        width={40}
                        height={40}
                        unoptimized
                        className="h-10 w-10 rounded-full object-cover"
                      />
                    ) : (
                      <span
                        aria-hidden="true"
                        className="flex h-10 w-10 items-center justify-center rounded-full bg-pastel-pink font-extrabold text-true-black"
                      >
                        {avatarInitial(entry.fullName || entry.username || "؟")}
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-bold">
                        {entry.fullName || entry.username || t("settings.blockedAccount")}
                      </span>
                      {entry.username && (
                        <span dir="ltr" className="block truncate text-start text-sm text-gray-600 dark:text-gray-300">
                          @{entry.username}
                        </span>
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={() => void unblock(entry.id)}
                      disabled={unblocking === entry.id}
                      className="min-h-11 shrink-0 rounded-full bg-true-black px-4 text-sm font-extrabold text-soft-white disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      {t("settings.unblock")}
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm font-semibold text-gray-600 dark:text-gray-300">
                {t("settings.blockedEmpty")}
              </p>
            )}
          </section>

          <section aria-labelledby="settings-preferences" className={`${sectionClasses} !bg-pastel-mint/60 dark:!bg-night`}>
            <h2 id="settings-preferences" className="text-lg font-extrabold">
              {t("settings.preferences")}
            </h2>
            <div className="mt-4 space-y-3">
              <div className="flex min-h-11 items-center justify-between gap-3">
                <span className="text-sm font-extrabold">{t("settings.language")}</span>
                <LanguageSwitcher />
              </div>
              <div className="flex min-h-11 items-center justify-between gap-3">
                <span className="text-sm font-extrabold">{t("settings.theme")}</span>
                <ThemeToggle />
              </div>
            </div>
          </section>

          <section aria-labelledby="settings-danger" className={`${sectionClasses} !bg-pastel-pink/60 dark:!bg-night`}>
            <h2 id="settings-danger" className="text-lg font-extrabold">
              {t("settings.danger")}
            </h2>
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void signOut()}
                className="min-h-11 rounded-full bg-white px-5 text-sm font-extrabold text-true-black ring-1 ring-border-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:bg-white/5 dark:text-soft-white"
              >
                {t("settings.signOut")}
              </button>
              {!confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="min-h-11 rounded-full bg-coral px-5 text-sm font-extrabold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  {t("settings.deleteAccount")}
                </button>
              ) : (
                <span className="flex flex-wrap items-center gap-2">
                  <span role="alert" className="w-full text-sm font-bold">
                    {t("settings.deleteWarning")}
                  </span>
                  <button
                    type="button"
                    onClick={() => void deleteAccount()}
                    disabled={deleting}
                    className="min-h-11 rounded-full bg-coral px-5 text-sm font-extrabold text-white disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    {t("settings.deleteConfirm")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    disabled={deleting}
                    className="min-h-11 rounded-full bg-white px-5 text-sm font-extrabold text-true-black ring-1 ring-border-light disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:bg-white/5 dark:text-soft-white"
                  >
                    {t("settings.cancel")}
                  </button>
                </span>
              )}
            </div>
          </section>

          {actionError && (
            <p role="alert" className="mt-4 text-sm font-bold text-coral">
              {actionError}
            </p>
          )}
        </>
      )}
    </main>
  );
}
