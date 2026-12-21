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
import InterestsEditor from "@/components/learningSpace/InterestsEditor";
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
      className="mihni-rise mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-12"
    >
      <h1 className="text-[28px] font-extrabold leading-[1.35] text-ink">{t("onboarding.title")}</h1>
      <p className="mt-2 text-sm leading-7 text-ink-2">
        {t("onboarding.subtitle")}
      </p>

      {loading ? (
        <div className="flex min-h-60 items-center justify-center" aria-busy="true">
          <Spinner className="h-6 w-6 text-brand" />
        </div>
      ) : loadError ? (
        <p role="alert" className="mt-8 rounded-[18px] bg-coral-soft p-6 text-center font-semibold text-coral-text">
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
              className="mihni-progress flex-1"
            >
              <div
                className="h-full rounded-full bg-brand-solid transition-[width]"
                style={{ width: `${progress.percent}%` }}
              />
            </div>
            <span className="text-sm font-extrabold tabular-nums">
              {progress.done}/{progress.total} {t("onboarding.progress")}
            </span>
          </div>

          {progress.complete ? (
            <div className="mt-8 rounded-panel bg-surface p-8 text-center text-true-black shadow-card ring-1 ring-line">
              <p className="text-2xl font-extrabold text-brand">{t("onboarding.allDoneTitle")}</p>
              <p className="mx-auto mt-2 max-w-md text-sm leading-7 text-ink-2">
                {t("onboarding.allDoneHint")}
              </p>
              <Link
                href="/explore"
                className="mt-5 inline-flex min-h-11 items-center rounded-full bg-true-black px-6 text-sm font-extrabold text-soft-white hover:bg-brand-solid hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              >
                {t("onboarding.exploreCta")}
              </Link>
            </div>
          ) : (
            <ol className="mt-6 space-y-3">
              {steps.map((step, index) => (
                <li
                  key={step.key}
                  className="flex items-center gap-4 rounded-[18px] bg-surface p-4 text-true-black shadow-card ring-1 ring-line"
                >
                  <span
                    aria-hidden="true"
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-extrabold ${
                      step.done ? "bg-brand-solid text-white" : "bg-canvas text-true-black ring-1 ring-line"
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
                    <span className="mt-0.5 block text-sm leading-6 text-ink-2">
                      {t(stepTextKeys[step.key].hint)}
                    </span>
                  </span>
                  {!step.done && (
                    <Link
                      href={step.href}
                      className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-true-black px-5 text-sm font-extrabold text-soft-white hover:bg-brand-solid hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                    >
                      {t("onboarding.doIt")}
                    </Link>
                  )}
                </li>
              ))}
            </ol>
          )}

          {/* Optional: choosing interests never affects checklist progress. */}
          <InterestsEditor titleKey="interests.choose" />

          <p className="mt-8 text-center">
            <Link
              href="/dashboard"
              className="inline-flex min-h-11 items-center text-sm font-extrabold underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            >
              {t("onboarding.skip")}
            </Link>
          </p>
        </>
      )}
    </main>
  );
}
