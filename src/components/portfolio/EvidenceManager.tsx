"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useAuth } from "@/lib/auth/AuthContext";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { supabase } from "@/lib/supabaseClient";
import Spinner from "@/components/Spinner";
import {
  EVIDENCE_SELECT,
  isMissingTableError,
  validateEvidenceInput,
  type ProjectRow,
  type SkillEvidenceRow,
} from "@/lib/learningSpace";

// Owner-claimed work links for the owner's own skills. A row only
// says "the owner points at this work": there is deliberately no
// verification badge, score, or trust signal anywhere in this UI,
// and the subtitle states that plainly. Skills come only from the
// owner's profile_skills, and the target is exactly one of the
// owner's own projects or posts (validateEvidenceInput enforces the
// single target; RLS enforces own-work targets). Until migration
// 20261221210000_learning_space_portfolio is applied on an
// environment the tables do not exist, so that state degrades to an
// honest "not enabled yet" note.
//
// Sync contract with ProjectsManager (wired by /profile/work): when
// the parent passes sharedProjects (ProjectsManager's authoritative
// list, reported after load and every mutation), project options,
// row labels, draft badges, and add-availability derive from it
// immediately — no reload, no refetch. Evidence rows pointing at a
// project that disappears from that list are dropped locally,
// mirroring the database's ON DELETE CASCADE, and a form selection
// pointing at a deleted project is reconciled to a remaining one.
// The initial load reconciles against the latest shared list when
// it completes, so a project deleted while evidence was loading
// cannot leave a ghost row behind from the load's older snapshot.
// Rows are reported back via onEvidenceChange so the projects side
// can warn before a cascading delete. Without sharedProjects this
// manager falls back to its own fetched project list (standalone).

type Status = "loading" | "ready" | "unavailable" | "error";

type OwnSkill = { id: string; name: string };
type OwnProject = { id: string; title: string; is_published: boolean };
type OwnPost = { id: string; body: string; created_at: string };

const inputClasses =
  "w-full rounded-[10px] border border-line bg-surface px-3 min-h-11 py-2.5 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/50";
const buttonClasses =
  "inline-flex min-h-11 items-center rounded-full px-4 text-sm font-extrabold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-60";

function postExcerpt(body: string): string {
  const text = body.trim().replace(/\s+/g, " ");
  return text.length > 120 ? `${text.slice(0, 120)}…` : text;
}

export type EvidenceManagerProps = {
  // ProjectsManager's authoritative project list, or null/undefined
  // while it is still unknown (not loaded yet, or standalone use).
  sharedProjects?: ProjectRow[] | null;
  // Called with the full evidence list once it has successfully
  // loaded and after every change, including local cascade drops.
  // Never called for a delayed or failed load, so the parent can
  // keep its evidence state null (unknown) until this first report.
  onEvidenceChange?: (evidence: SkillEvidenceRow[]) => void;
};

export default function EvidenceManager({
  sharedProjects,
  onEvidenceChange,
}: EvidenceManagerProps = {}) {
  const { user } = useAuth();
  const { t } = useLanguage();
  const [status, setStatus] = useState<Status>("loading");
  const [evidence, setEvidence] = useState<SkillEvidenceRow[]>([]);
  const [ownSkills, setOwnSkills] = useState<OwnSkill[]>([]);
  // Names for every skill referenced by an evidence row, including
  // skills since removed from profile_skills, so old rows stay
  // readable instead of showing a raw id.
  const [skillNames, setSkillNames] = useState<Map<string, string>>(new Map());
  const [projects, setProjects] = useState<OwnProject[]>([]);
  const [posts, setPosts] = useState<OwnPost[]>([]);
  const [formOpen, setFormOpen] = useState(false);
  const [skillId, setSkillId] = useState("");
  const [targetKind, setTargetKind] = useState<"project" | "post">("project");
  const [projectId, setProjectId] = useState("");
  const [postId, setPostId] = useState("");
  const [note, setNote] = useState("");
  const [isPublished, setIsPublished] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  // Latest shared project list, readable from the async initial
  // load whose closure only sees the list from when it started.
  const sharedProjectsRef = useRef(sharedProjects);
  sharedProjectsRef.current = sharedProjects;

  useEffect(() => {
    if (!user) return;
    let live = true;
    setStatus("loading");
    void (async () => {
      const [evidenceResult, profileSkillsResult, projectsResult, postsResult] =
        await Promise.all([
          supabase
            .from("skill_evidence")
            .select(EVIDENCE_SELECT)
            .eq("owner_id", user.id)
            .order("created_at", { ascending: false }),
          supabase
            .from("profile_skills")
            .select("skill_id")
            .eq("profile_id", user.id),
          supabase
            .from("projects")
            .select("id,title,is_published")
            .eq("owner_id", user.id)
            .order("created_at", { ascending: false }),
          supabase
            .from("posts")
            .select("id,body,created_at")
            .eq("author_id", user.id)
            .order("created_at", { ascending: false })
            .limit(50),
        ]);
      if (!live) return;
      const firstError =
        evidenceResult.error ??
        profileSkillsResult.error ??
        projectsResult.error ??
        postsResult.error;
      if (firstError) {
        setStatus(isMissingTableError(firstError) ? "unavailable" : "error");
        return;
      }
      const rows = (evidenceResult.data ?? []) as SkillEvidenceRow[];
      const ownSkillIds = (profileSkillsResult.data ?? []).map(
        ({ skill_id }) => skill_id as string,
      );
      const nameIds = Array.from(
        new Set([...ownSkillIds, ...rows.map((row) => row.skill_id)]),
      );
      const names = new Map<string, string>();
      if (nameIds.length) {
        const { data: skillRows, error: skillsError } = await supabase
          .from("skills")
          .select("id,name")
          .in("id", nameIds);
        if (!live) return;
        if (skillsError) {
          setStatus("error");
          return;
        }
        for (const skill of skillRows ?? []) names.set(skill.id, skill.name);
      }
      const ownProjects = (projectsResult.data ?? []) as OwnProject[];
      const ownPosts = (postsResult.data ?? []) as OwnPost[];
      // Reconcile the loaded snapshot against the latest shared
      // project list: a project deleted while this load was in
      // flight already cascaded in the database, so its rows in
      // the older snapshot are ghosts and are dropped before the
      // first render/report. A null shared list is still unknown,
      // so nothing is filtered against it; the shared-list effect
      // below reconciles when it arrives.
      const latestSharedProjects = sharedProjectsRef.current;
      const latestProjectIds = latestSharedProjects
        ? new Set(latestSharedProjects.map((project) => project.id))
        : null;
      const reconciledRows = latestProjectIds
        ? rows.filter(
            (row) => !row.project_id || latestProjectIds.has(row.project_id),
          )
        : rows;
      const loadedProjects: OwnProject[] = latestSharedProjects ?? ownProjects;
      setEvidence(reconciledRows);
      setSkillNames(names);
      setOwnSkills(
        ownSkillIds
          .filter((id) => names.has(id))
          .map((id) => ({ id, name: names.get(id) as string })),
      );
      setProjects(ownProjects);
      setPosts(ownPosts);
      setSkillId((current) => current || ownSkillIds[0] || "");
      // Keep a selection that still exists in the latest list;
      // otherwise move it to a remaining project (or none).
      setProjectId((current) =>
        loadedProjects.some((project) => project.id === current)
          ? current
          : (loadedProjects[0]?.id ?? ""),
      );
      setPostId((current) => current || ownPosts[0]?.id || "");
      setTargetKind(loadedProjects.length ? "project" : "post");
      setStatus("ready");
    })();
    return () => {
      live = false;
    };
  }, [user]);

  // The project list every option/label below derives from: the
  // shared authoritative list when the parent provides one, else
  // this manager's own fetched copy.
  const effectiveProjects: OwnProject[] = sharedProjects ?? projects;

  // React to project-list changes from ProjectsManager: drop
  // evidence rows whose project was deleted (the database cascades
  // the delete to them) and move a form selection that pointed at a
  // deleted project to a remaining one. Deletions that happened
  // while the initial load was in flight are handled by the load's
  // own reconciliation against the latest shared list above, since
  // this effect already ran against the then-empty evidence state.
  useEffect(() => {
    if (!sharedProjects) return;
    const ids = new Set(sharedProjects.map((project) => project.id));
    setEvidence((current) => {
      const kept = current.filter(
        (row) => !row.project_id || ids.has(row.project_id),
      );
      return kept.length === current.length ? current : kept;
    });
    setProjectId((current) =>
      ids.has(current) ? current : (sharedProjects[0]?.id ?? ""),
    );
  }, [sharedProjects]);

  // Keep the target kind pointing at a kind that actually has
  // options (e.g. the last project was deleted while posts remain).
  // A kind the owner chose that still has options is never flipped.
  const projectCount = effectiveProjects.length;
  const postCount = posts.length;
  useEffect(() => {
    if (targetKind === "project" && projectCount === 0 && postCount > 0) {
      setTargetKind("post");
    } else if (targetKind === "post" && postCount === 0 && projectCount > 0) {
      setTargetKind("project");
    }
  }, [postCount, projectCount, targetKind]);

  // Report rows to the parent (see sync contract above) so the
  // projects side knows which deletes would cascade. Only a
  // successfully loaded list is reported.
  useEffect(() => {
    if (status === "ready") onEvidenceChange?.(evidence);
  }, [evidence, onEvidenceChange, status]);

  if (user === null) return null;

  const canAdd =
    ownSkills.length > 0 && (effectiveProjects.length > 0 || posts.length > 0);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || busy) return;
    // Client-side ownership guards on top of RLS: the skill must be
    // one of the owner's profile_skills and the target one of the
    // owner's own projects/posts, exactly one of them.
    const targetProjectId = targetKind === "project" ? projectId : null;
    const targetPostId = targetKind === "post" ? postId : null;
    if (
      !ownSkills.some((skill) => skill.id === skillId) ||
      (targetProjectId !== null &&
        !effectiveProjects.some((project) => project.id === targetProjectId)) ||
      (targetPostId !== null && !posts.some((post) => post.id === targetPostId))
    ) {
      setError(t("evidence.error"));
      return;
    }
    const parsed = validateEvidenceInput({
      skillId,
      projectId: targetProjectId,
      postId: targetPostId,
      note,
      isPublished,
    });
    if (!parsed.ok) {
      setError(t("evidence.error"));
      return;
    }
    setBusy(true);
    setError("");
    const { data, error: saveError } = await supabase
      .from("skill_evidence")
      .insert({ owner_id: user.id, ...parsed.value })
      .select(EVIDENCE_SELECT)
      .single();
    setBusy(false);
    if (saveError) {
      if (isMissingTableError(saveError)) setStatus("unavailable");
      else setError(t("evidence.error"));
      return;
    }
    setEvidence((current) => [data as SkillEvidenceRow, ...current]);
    setNote("");
    setIsPublished(false);
    setFormOpen(false);
  }

  async function togglePublished(row: SkillEvidenceRow) {
    if (!user || busy) return;
    setBusy(true);
    setError("");
    const { data, error: updateError } = await supabase
      .from("skill_evidence")
      .update({ is_published: !row.is_published })
      .eq("id", row.id)
      .eq("owner_id", user.id)
      .select(EVIDENCE_SELECT)
      .single();
    setBusy(false);
    if (updateError) {
      if (isMissingTableError(updateError)) setStatus("unavailable");
      else setError(t("evidence.error"));
      return;
    }
    const updated = data as SkillEvidenceRow;
    setEvidence((current) =>
      current.map((item) => (item.id === updated.id ? updated : item)),
    );
  }

  async function remove(row: SkillEvidenceRow) {
    if (!user || busy) return;
    setBusy(true);
    setError("");
    const { error: deleteError } = await supabase
      .from("skill_evidence")
      .delete()
      .eq("id", row.id)
      .eq("owner_id", user.id);
    setBusy(false);
    setConfirmDeleteId(null);
    if (deleteError) {
      if (isMissingTableError(deleteError)) setStatus("unavailable");
      else setError(t("evidence.error"));
      return;
    }
    setEvidence((current) => current.filter((item) => item.id !== row.id));
  }

  function targetLabel(row: SkillEvidenceRow): string {
    if (row.project_id) {
      const project = effectiveProjects.find(
        (item) => item.id === row.project_id,
      );
      return project ? project.title : t("evidence.project");
    }
    const post = posts.find((item) => item.id === row.post_id);
    return post ? postExcerpt(post.body) : t("evidence.post");
  }

  return (
    <section
      aria-labelledby="evidence-heading"
      className="rounded-[18px] border border-line bg-surface p-5 shadow-card sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2
            id="evidence-heading"
            className="text-[17px] font-extrabold text-ink"
          >
            {t("evidence.title")}
          </h2>
          <p className="mt-1 text-sm leading-6 text-ink-2">
            {t("evidence.subtitle")}
          </p>
        </div>
        {status === "ready" && canAdd && !formOpen && (
          <button
            type="button"
            onClick={() => {
              setError("");
              setFormOpen(true);
            }}
            className={`${buttonClasses} bg-ink text-on-ink hover:bg-brand-solid hover:text-white`}
          >
            {t("evidence.add")}
          </button>
        )}
      </div>

      {status === "loading" && (
        <div className="flex min-h-24 items-center justify-center">
          <Spinner className="h-6 w-6 text-brand" />
        </div>
      )}
      {status === "unavailable" && (
        <p role="status" className="mt-4 text-sm text-ink-2">
          {t("evidence.unavailable")}
        </p>
      )}
      {status === "error" && (
        <p role="alert" className="mt-4 text-sm font-medium text-coral-text">
          {t("evidence.error")}
        </p>
      )}

      {status === "ready" && (
        <>
          {ownSkills.length === 0 && (
            <p className="mt-4 text-sm text-ink-2">
              {t("profileEdit.addOneSkill")}
            </p>
          )}
          {ownSkills.length > 0 &&
            effectiveProjects.length === 0 &&
            posts.length === 0 && (
              <p className="mt-4 text-sm text-ink-2">{t("portfolio.empty")}</p>
            )}

          {formOpen && canAdd && (
            <form
              onSubmit={save}
              noValidate
              className="mt-5 space-y-4 rounded-[14px] bg-canvas p-4"
            >
              <div>
                <label
                  htmlFor="evidence-skill"
                  className="mb-1.5 block text-sm font-semibold"
                >
                  {t("evidence.skill")}
                </label>
                <select
                  id="evidence-skill"
                  value={skillId}
                  onChange={(event) => setSkillId(event.target.value)}
                  className={inputClasses}
                >
                  {ownSkills.map((skill) => (
                    <option key={skill.id} value={skill.id}>
                      {skill.name}
                    </option>
                  ))}
                </select>
              </div>
              <fieldset>
                <legend className="mb-1.5 text-sm font-semibold">
                  {t("evidence.target")}
                </legend>
                <div className="flex flex-wrap gap-2">
                  <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
                    <input
                      type="radio"
                      name="evidence-target-kind"
                      checked={targetKind === "project"}
                      disabled={effectiveProjects.length === 0}
                      onChange={() => setTargetKind("project")}
                      className="h-5 w-5 accent-brand"
                    />
                    {t("evidence.project")}
                  </label>
                  <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
                    <input
                      type="radio"
                      name="evidence-target-kind"
                      checked={targetKind === "post"}
                      disabled={posts.length === 0}
                      onChange={() => setTargetKind("post")}
                      className="h-5 w-5 accent-brand"
                    />
                    {t("evidence.post")}
                  </label>
                </div>
                {targetKind === "project" ? (
                  <select
                    aria-label={t("evidence.project")}
                    value={projectId}
                    onChange={(event) => setProjectId(event.target.value)}
                    className={`${inputClasses} mt-2`}
                  >
                    {effectiveProjects.map((project) => (
                      <option key={project.id} value={project.id}>
                        {project.is_published
                          ? project.title
                          : `${project.title} (${t("portfolio.draft")})`}
                      </option>
                    ))}
                  </select>
                ) : (
                  <select
                    aria-label={t("evidence.post")}
                    value={postId}
                    onChange={(event) => setPostId(event.target.value)}
                    className={`${inputClasses} mt-2`}
                  >
                    {posts.map((post) => (
                      <option key={post.id} value={post.id}>
                        {postExcerpt(post.body)}
                      </option>
                    ))}
                  </select>
                )}
              </fieldset>
              <div>
                <label
                  htmlFor="evidence-note"
                  className="mb-1.5 block text-sm font-semibold"
                >
                  {t("evidence.note")}
                </label>
                <textarea
                  id="evidence-note"
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  rows={2}
                  maxLength={500}
                  className={`${inputClasses} resize-y`}
                />
              </div>
              <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
                <input
                  type="checkbox"
                  checked={isPublished}
                  onChange={(event) => setIsPublished(event.target.checked)}
                  className="h-5 w-5 accent-brand"
                />
                {t("evidence.published")}
              </label>
              {error && (
                <p role="alert" className="text-sm font-medium text-coral-text">
                  {error}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  disabled={busy}
                  className={`${buttonClasses} bg-ink text-on-ink hover:bg-brand-solid hover:text-white`}
                >
                  {t("evidence.save")}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setFormOpen(false);
                    setError("");
                  }}
                  className={`${buttonClasses} bg-surface text-true-black ring-1 ring-border-light`}
                >
                  {t("evidence.cancel")}
                </button>
              </div>
            </form>
          )}

          {!formOpen && error && (
            <p
              role="alert"
              className="mt-4 text-sm font-medium text-coral-text"
            >
              {error}
            </p>
          )}

          {evidence.length === 0 && !formOpen ? (
            <p className="mt-4 text-sm text-ink-2">{t("evidence.empty")}</p>
          ) : (
            <ul className="mt-5 space-y-3">
              {evidence.map((row) => {
                const linkedProject = row.project_id
                  ? effectiveProjects.find((item) => item.id === row.project_id)
                  : undefined;
                return (
                  <li
                    key={row.id}
                    className="rounded-[14px] bg-lavender-soft p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <span className="mihni-chip mihni-chip-lavender">
                        {skillNames.get(row.skill_id) ?? t("evidence.skill")}
                      </span>
                      <button
                        type="button"
                        aria-pressed={row.is_published}
                        disabled={busy}
                        onClick={() => void togglePublished(row)}
                        className="mihni-chip mihni-chip-jade min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-60"
                      >
                        {row.is_published
                          ? t("evidence.published")
                          : t("portfolio.draft")}
                      </button>
                    </div>
                    <p dir="auto" className="mt-2 font-bold leading-7 text-ink">
                      {targetLabel(row)}
                    </p>
                    {linkedProject && !linkedProject.is_published && (
                      <p className="mt-1 text-xs font-semibold text-ink-2">
                        {t("evidence.project")}: {t("portfolio.draft")}
                      </p>
                    )}
                    {row.note && (
                      <p
                        dir="auto"
                        className="mt-1 whitespace-pre-wrap text-[13px] leading-7 text-ink-2"
                      >
                        {row.note}
                      </p>
                    )}
                    <div className="mt-3 flex flex-wrap gap-2">
                      {confirmDeleteId === row.id ? (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void remove(row)}
                            className={`${buttonClasses} bg-coral-soft text-coral-text ring-1 ring-border-light`}
                          >
                            {t("evidence.delete")}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setConfirmDeleteId(null)}
                            className={`${buttonClasses} bg-surface text-true-black ring-1 ring-border-light`}
                          >
                            {t("evidence.cancel")}
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirmDeleteId(row.id)}
                          className={`${buttonClasses} bg-surface text-coral-text ring-1 ring-border-light`}
                        >
                          {t("evidence.delete")}
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
