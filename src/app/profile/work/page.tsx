"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth/AuthContext";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import Spinner from "@/components/Spinner";
import ProjectsManager from "@/components/portfolio/ProjectsManager";
import EvidenceManager from "@/components/portfolio/EvidenceManager";
import type { ProjectRow, SkillEvidenceRow } from "@/lib/learningSpace";

// Owner workspace for portfolio projects and skill work-links.
// Signed-in only: guests go to login and return here afterwards.
//
// The two managers stay in sync through this page, without a reload:
// ProjectsManager reports its authoritative project list after load
// and every create/edit/publish/delete, and EvidenceManager derives
// its project options, labels, and availability from that list.
// EvidenceManager reports its rows back so ProjectsManager can warn
// before deleting a project whose evidence would cascade away.
// null means "not reported yet" on both sides, distinct from an
// empty list: unknown projects are never treated as none, and
// unknown evidence is never treated as zero linked rows.
export default function ProfileWorkPage() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const router = useRouter();
  const [sharedProjects, setSharedProjects] = useState<ProjectRow[] | null>(
    null,
  );
  // null until EvidenceManager's first successful load reports its
  // rows; a delayed or failed load stays unknown, never zero.
  const [evidence, setEvidence] = useState<SkillEvidenceRow[] | null>(null);

  const handleProjectsChange = useCallback((projects: ProjectRow[]) => {
    setSharedProjects(projects);
  }, []);
  const handleEvidenceChange = useCallback((rows: SkillEvidenceRow[]) => {
    setEvidence(rows);
  }, []);
  const linkedEvidenceCountByProjectId = useMemo(() => {
    if (evidence === null) return null;
    const counts = new Map<string, number>();
    for (const row of evidence) {
      if (row.project_id) {
        counts.set(row.project_id, (counts.get(row.project_id) ?? 0) + 1);
      }
    }
    return counts;
  }, [evidence]);

  // Never carry one account's shared lists into another's session.
  const userId = user?.id;
  useEffect(() => {
    setSharedProjects(null);
    setEvidence(null);
  }, [userId]);

  useEffect(() => {
    if (user === null) {
      router.replace("/login?redirectTo=%2Fprofile%2Fwork");
    }
  }, [router, user]);

  if (!user) {
    return (
      <div className="flex min-h-80 items-center justify-center">
        <Spinner className="h-6 w-6 text-brand" />
      </div>
    );
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
      <p className="text-sm font-semibold text-brand">
        {t("profileEdit.eyebrow")}
      </p>
      <h1 className="mt-2 text-[28px] font-extrabold leading-[1.35] text-ink">
        {t("portfolio.manage")}
      </h1>
      <p className="mt-2 text-sm leading-6 text-ink-2">
        {t("portfolio.subtitle")}
      </p>
      <nav className="mt-4 flex flex-wrap gap-2">
        <Link
          href="/profile"
          className="inline-flex min-h-11 items-center rounded-full bg-surface px-4 text-sm font-extrabold text-true-black ring-1 ring-border-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
        >
          {t("profileEdit.title")}
        </Link>
      </nav>
      <div className="mt-7 space-y-5">
        <ProjectsManager
          onProjectsChange={handleProjectsChange}
          linkedEvidenceCountByProjectId={linkedEvidenceCountByProjectId}
        />
        <EvidenceManager
          sharedProjects={sharedProjects}
          onEvidenceChange={handleEvidenceChange}
        />
      </div>
    </main>
  );
}
