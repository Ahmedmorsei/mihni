"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import {
  getOnboardingSteps,
  onboardingProgress,
  type OnboardingStep,
  type OnboardingStepKey,
} from "@/lib/onboarding";
import { pastelToneFor } from "@/components/PersonCard";
import Spinner from "@/components/Spinner";

// Simple onboarding checklist. Each step reflects real data (profile
// fields, skills, own posts, following rows) — visiting a page never
// marks a step done.

const stepTextKeys: Record<OnboardingStepKey, { title: string; hint: string }> = {
  identity: { title: "onboarding.stepIdentity", hint: "onboarding.stepIdentityHint" },
  avatar: { title: "onboarding.stepAvatar", hint: "onboarding.stepAvatarHint" },
  about: { title: "onboarding.stepAbout", hint: "onboarding.stepAboutHint" },
  skill: { title: "onboarding.stepSkill", hint: "onboarding.stepSkillHint" },
  post: { title: "onboarding.stepPost", hint: "onboarding.stepPostHint" },
  follow: { title: "onboarding.stepFollow", hint: "onboarding.stepFollowHint" },
};

export default function OnboardingPage() {
  const { t, locale } = useLanguage();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [steps, setSteps] = useState<OnboardingStep[]>([]);

  useEffect(() => {
    let active = true;
    async function load() {
      const { data: userData } = await supabase.auth.getUser();
      const user = userData.user;
      if (!user) {
        router.replace("/login?redirectTo=%2Fonboarding");
        return;
      }
      try {
        const [profileResult, skillsResult, postsResult, followsResult] =
          await Promise.all([
            supabase
              .from("profiles")
              .select("full_name,username,avatar_url,headline,bio")
              .eq("id", user.id)
              .maybeSingle(),
            supabase
              .from("profile_skills")
              .select("skill_id", { count: "exact", head: true })
              .eq("profile_id", user.id),
            supabase
              .from("posts")
              .select("id", { count: "exact", head: true })
              .eq("author_id", user.id),
            // Own follow edges are readable; if the social migration
            // is not applied yet this errors and the step stays todo
            // instead of failing the whole page.
            supabase
              .from("follows")
              .select("followee_id", { count: "exact", head: true })
              .eq("follower_id", user.id),
          ]);
        if (profileResult.error) throw profileResult.error;
        const profile = profileResult.data;
        if (!active) return;
        setSteps(
          getOnboardingSteps({
            fullName: profile?.full_name ?? null,
            username: profile?.username ?? null,
            avatarUrl: profile?.avatar_url ?? null,
            headline: profile?.headline ?? null,
            bio: profile?.bio ?? null,
            skillCount: skillsResult.count ?? 0,
            postCount: postsResult.count ?? 0,
            followingCount: followsResult.error ? 0 : (followsResult.count ?? 0),
          }),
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

  const progress = onboardingProgress(steps);

  return (
    <main
      dir={locale === "ar" ? "rtl" : "ltr"}
      className="mihni-rise mx-auto my-4 max-w-3xl rounded-[2.5rem] bg-white px-4 py-8 shadow-[0_24px_80px_rgba(70,85,110,0.20)] sm:my-8 sm:px-8 sm:py-12 dark:bg-night-raised"
    >
      <h1 className="text-3xl font-extrabold">{t("onboarding.title")}</h1>
      <p className="mt-2 text-sm leading-7 text-gray-600 dark:text-gray-300">
        {t("onboarding.subtitle")}
      </p>

      {loading ? (
        <div className="flex min-h-60 items-center justify-center" aria-busy="true">
          <Spinner className="h-6 w-6 text-primary" />
        </div>
      ) : loadError ? (
        <p role="alert" className="mt-8 rounded-[1.5rem] bg-pastel-pink p-6 text-center font-semibold text-true-black dark:bg-coral/20 dark:text-soft-white">
          {t("onboarding.loadError")}
        </p>
      ) : (
        <>
          <div className="mt-6 flex items-center gap-3">
            <div
              role="progressbar"
              aria-label={t("onboarding.progress")}
              aria-valuemin={0}
              aria-valuemax={progress.total}
              aria-valuenow={progress.done}
              className="h-3 flex-1 overflow-hidden rounded-full bg-gray-100 dark:bg-night"
            >
              <div
                className="h-full rounded-full bg-ref-green transition-[width]"
                style={{ width: `${progress.percent}%` }}
              />
            </div>
            <span className="text-sm font-extrabold tabular-nums">
              {progress.done}/{progress.total} {t("onboarding.progress")}
            </span>
          </div>

          {progress.complete ? (
            <div className="mt-8 rounded-[1.75rem] bg-pastel-mint p-8 text-center text-true-black dark:bg-night dark:text-soft-white">
              <p className="text-2xl font-extrabold">{t("onboarding.allDoneTitle")}</p>
              <p className="mx-auto mt-2 max-w-md text-sm leading-7 opacity-80">
                {t("onboarding.allDoneHint")}
              </p>
              <Link
                href="/explore"
                className="mt-5 inline-flex min-h-11 items-center rounded-full bg-true-black px-6 text-sm font-extrabold text-soft-white hover:bg-ref-pink hover:text-true-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                {t("onboarding.exploreCta")}
              </Link>
            </div>
          ) : (
            <ol className="mt-6 space-y-3">
              {steps.map((step, index) => (
                <li
                  key={step.key}
                  className={`flex items-center gap-4 rounded-[1.5rem] ${pastelToneFor(step.key)} p-4 text-true-black ring-1 ring-border-light dark:text-soft-white dark:ring-white/10 dark:[background:rgba(255,255,255,0.06)]`}
                >
                  <span
                    aria-hidden="true"
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-extrabold ${
                      step.done ? "bg-true-black text-soft-white" : "bg-white/80 text-true-black"
                    }`}
                  >
                    {step.done ? "✓" : index + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-extrabold">
                      {t(stepTextKeys[step.key].title)}
                      <span className="sr-only">
                        {" "}
                        — {step.done ? t("onboarding.done") : t("onboarding.todo")}
                      </span>
                    </span>
                    <span className="mt-0.5 block text-sm leading-6 opacity-75">
                      {t(stepTextKeys[step.key].hint)}
                    </span>
                  </span>
                  {!step.done && (
                    <Link
                      href={step.href}
                      className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-true-black px-5 text-sm font-extrabold text-soft-white hover:bg-ref-pink hover:text-true-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      {t("onboarding.doIt")}
                    </Link>
                  )}
                </li>
              ))}
            </ol>
          )}

          <p className="mt-8 text-center">
            <Link
              href="/dashboard"
              className="inline-flex min-h-11 items-center text-sm font-extrabold underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              {t("onboarding.skip")}
            </Link>
          </p>
        </>
      )}
    </main>
  );
}
