"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { supabase } from "@/lib/supabaseClient";
import { splitVisibleSkills } from "@/lib/discover";

type AvailableProfile = {
  id: string;
  full_name: string | null;
  username: string;
  avatar_url: string | null;
  headline: string | null;
  location: string | null;
  skills: string[];
};

function AvailableProfessionals() {
  const { t } = useLanguage();
  const [profiles, setProfiles] = useState<AvailableProfile[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { data, error } = await supabase
          .from("profiles")
          .select("id,full_name,username,avatar_url,headline,location")
          .not("username", "is", null)
          .eq("availability_status", "available")
          .order("full_name", { ascending: true, nullsFirst: false })
          .order("username", { ascending: true })
          .limit(6);
        if (error) throw error;
        const rows = (data ?? []) as Omit<AvailableProfile, "skills">[];
        const skillsByProfile = new Map<string, string[]>();
        if (rows.length) {
          const { data: assignments, error: assignmentsError } = await supabase
            .from("profile_skills")
            .select("profile_id,skill_id")
            .in("profile_id", rows.map((row) => row.id));
          if (assignmentsError) throw assignmentsError;
          const skillIds = Array.from(new Set((assignments ?? []).map((a) => a.skill_id)));
          const namesById = new Map<string, string>();
          if (skillIds.length) {
            const { data: skills, error: skillsError } = await supabase
              .from("skills")
              .select("id,name")
              .in("id", skillIds);
            if (skillsError) throw skillsError;
            for (const skill of skills ?? []) namesById.set(skill.id, skill.name);
          }
          for (const assignment of assignments ?? []) {
            const name = namesById.get(assignment.skill_id);
            if (!name) continue;
            const list = skillsByProfile.get(assignment.profile_id) ?? [];
            list.push(name);
            skillsByProfile.set(assignment.profile_id, list);
          }
        }
        if (!cancelled) {
          setProfiles(rows.map((row) => ({ ...row, skills: skillsByProfile.get(row.id) ?? [] })));
        }
      } catch {
        // The landing page stays usable if live data cannot load.
        if (!cancelled) setProfiles([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <section className="px-4 py-16 sm:py-20">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-primary">{t("home.availableLabel")}</p>
            <h2 className="mt-2 text-3xl font-bold">{t("home.availableTitle")}</h2>
          </div>
          <Link href="/discover" className="text-sm font-semibold text-primary hover:underline">
            {t("home.availableViewAll")}
          </Link>
        </div>

        {profiles === null ? (
          <p role="status" className="mt-8 text-gray-500">{t("home.availableLoading")}</p>
        ) : profiles.length === 0 ? (
          <p className="mt-8 text-gray-500">{t("home.availableEmpty")}</p>
        ) : (
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {profiles.map((profile) => {
              const { visible, remaining } = splitVisibleSkills(profile.skills);
              return (
                <li key={profile.id}>
                  <Link
                    href={`/pro/${profile.username}`}
                    className="block h-full rounded-2xl border border-gray-200 bg-white p-5 transition hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:border-gray-800 dark:bg-night-raised"
                  >
                    <span className="flex items-center gap-3">
                      {profile.avatar_url ? (
                        <Image src={profile.avatar_url} alt="" width={48} height={48} unoptimized className="h-12 w-12 rounded-full object-cover" />
                      ) : (
                        <span aria-hidden="true" className="flex h-12 w-12 items-center justify-center rounded-full bg-gray-100 text-gray-400 dark:bg-night">م</span>
                      )}
                      <span className="min-w-0">
                        <span className="block truncate font-bold">{profile.full_name || profile.username}</span>
                        {profile.location && <span className="block truncate text-sm text-gray-500">{profile.location}</span>}
                      </span>
                    </span>
                    {profile.headline && <span className="mt-3 block text-sm text-gray-600 dark:text-gray-300">{profile.headline}</span>}
                    {visible.length > 0 && (
                      <span className="mt-3 flex flex-wrap gap-1.5">
                        {visible.map((skill) => (
                          <span key={skill} className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary">{skill}</span>
                        ))}
                        {remaining > 0 && (
                          <span className="rounded-full bg-gray-100 px-2.5 py-1 text-xs font-medium text-gray-600 dark:bg-night dark:text-gray-300">+{remaining}</span>
                        )}
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}

export default function HomePage() {
  const { t, locale } = useLanguage();
  const steps = [1, 2, 3];
  const categories = [1, 2, 3, 4];
  return (
    <div dir={locale === "ar" ? "rtl" : "ltr"} className={locale === "ar" ? "text-right" : "text-left"}>
      <section className="border-b border-gray-200 bg-white px-4 py-20 dark:border-gray-800 dark:bg-night sm:py-28">
        <div className="mx-auto max-w-6xl">
          <p className="mb-5 text-sm font-semibold text-primary">{t("home.brandLine")}</p>
          <h1 className="max-w-3xl text-4xl font-extrabold leading-tight text-gray-950 dark:text-white sm:text-6xl">
            {t("home.titleLead")} <span className="text-primary">{t("home.titleHighlight")}</span>
          </h1>
          <p className="mt-6 max-w-2xl text-lg leading-8 text-gray-600 dark:text-gray-300">
            {t("home.description")}
          </p>
          <div className="mt-9 flex flex-col gap-3 sm:flex-row">
            <Link href="/discover" className="rounded-lg bg-primary px-6 py-3 text-center font-semibold text-white hover:bg-primary/90">{t("home.findProfessional")}</Link>
            <Link href="/signup" className="rounded-lg border border-gray-300 px-6 py-3 text-center font-semibold text-gray-800 hover:border-primary hover:text-primary dark:border-gray-700 dark:text-gray-100">{t("home.ctaButton")}</Link>
          </div>
          <p className="mt-5 text-sm text-gray-500">{t("home.tagline")}</p>
        </div>
      </section>

      <AvailableProfessionals />

      <section id="how-it-works" className="px-4 py-16 sm:py-20">
        <div className="mx-auto max-w-6xl">
          <p className="text-sm font-semibold text-primary">{t("home.howLabel")}</p>
          <h2 className="mt-2 text-3xl font-bold">{t("home.howTitle")}</h2>
          <div className="mt-8 grid gap-6 sm:grid-cols-3">
            {steps.map((step) => (
              <article key={step} className="border-t-2 border-primary pt-5">
                <span className="text-sm font-bold text-primary">{new Intl.NumberFormat(locale).format(step)}</span>
                <h3 className="mt-2 text-lg font-bold">{t(`home.step${step}Title`)}</h3>
                <p className="mt-2 leading-7 text-gray-600 dark:text-gray-300">{t(`home.step${step}Description`)}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-gray-50 px-4 py-16 dark:bg-night-raised/50 sm:py-20">
        <div className="mx-auto max-w-6xl">
          <p className="text-sm font-semibold text-primary">{t("home.categoriesLabel")}</p>
          <h2 className="mt-2 text-3xl font-bold">{t("home.categoriesTitle")}</h2>
          <ul className="mt-7 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {categories.map((category) => (
              <li key={category}>
                <Link href="/discover" className="block rounded-lg border border-gray-200 bg-white p-5 font-semibold transition hover:border-primary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:border-gray-800 dark:bg-night">
                  {t(`home.category${category}`)}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="px-4 py-16 sm:py-20">
        <div className="mx-auto grid max-w-6xl gap-10 md:grid-cols-2 md:items-center">
          <div>
            <p className="text-sm font-semibold text-primary">{t("home.trustLabel")}</p>
            <h2 className="mt-2 text-3xl font-bold">{t("home.trustTitle")}</h2>
          </div>
          <p className="leading-8 text-gray-600 dark:text-gray-300">{t("home.trustDescription")}</p>
        </div>
      </section>

      <section className="bg-night px-4 py-16 text-white sm:py-20">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-3xl font-bold">{t("home.ctaTitle")}</h2>
            <p className="mt-2 text-gray-300">{t("home.ctaDescription")}</p>
          </div>
          <Link href="/signup" className="rounded-lg bg-white px-6 py-3 text-center font-semibold text-gray-950 hover:bg-gray-100">{t("home.ctaButton")}</Link>
        </div>
      </section>
    </div>
  );
}
