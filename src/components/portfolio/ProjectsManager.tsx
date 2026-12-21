"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useAuth } from "@/lib/auth/AuthContext";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { supabase } from "@/lib/supabaseClient";
import Spinner from "@/components/Spinner";
import {
  PROJECT_SELECT,
  isMissingTableError,
  validateProjectInput,
  type ProjectRow,
} from "@/lib/learningSpace";

// Owner-only portfolio manager. Projects are self-added work with
// owner-supplied https links; nothing here verifies the work, and the
// copy says so. Until migration 20261221210000_learning_space_portfolio
// is applied on an environment the projects table does not exist, so
// that state degrades to an honest "not enabled yet" note instead of
// an error or a silently empty list.
//
// Sync contract with EvidenceManager (wired by /profile/work): this
// manager is the single writer of the project list and reports it via
// onProjectsChange after the first successful load and after every
// create/edit/publish/delete, so evidence options and labels update
// in place without a reload or refetch. In return the page passes
// linkedEvidenceCountByProjectId (from EvidenceManager's reported
// rows) so deleting a project that skill evidence points at warns
// first: the database cascades that delete to the evidence rows.
// A null/undefined count map means the evidence side has not
// reliably reported yet (still loading, or its load failed), which
// is never read as zero: the delete confirmation then shows a
// generic cascade warning instead of a count.

type Status = "loading" | "ready" | "unavailable" | "error";

type FormState = {
  title: string;
  description: string;
  url: string;
  imageUrl: string;
  isPublished: boolean;
};

const emptyForm: FormState = {
  title: "",
  description: "",
  url: "",
  imageUrl: "",
  isPublished: false,
};

const inputClasses =
  "w-full rounded-[10px] border border-line bg-surface px-3 min-h-11 py-2.5 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/50";
const buttonClasses =
  "inline-flex min-h-11 items-center rounded-full px-4 text-sm font-extrabold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-60";

function httpsUrl(value: string | null | undefined): string | null {
  return typeof value === "string" && value.startsWith("https://")
    ? value
    : null;
}

export type ProjectsManagerProps = {
  // Called with the full project list once it has loaded and after
  // every successful mutation. Not called while loading or when the
  // load failed, so the parent can tell "unknown yet" from "empty".
  onProjectsChange?: (projects: ProjectRow[]) => void;
  // How many skill-evidence rows point at each project id, used only
  // to warn before a delete that would cascade to those rows. Null
  // or undefined means "evidence not reliably reported yet", not
  // zero, and yields the generic unknown-evidence warning.
  linkedEvidenceCountByProjectId?: ReadonlyMap<string, number> | null;
};

export default function ProjectsManager({
  onProjectsChange,
  linkedEvidenceCountByProjectId,
}: ProjectsManagerProps = {}) {
  const { user } = useAuth();
  const { t } = useLanguage();
  const [status, setStatus] = useState<Status>("loading");
  const [projects, setProjects] = useState<ProjectRow[]>([]);
  // Publishing requires a username (RLS enforces it too); null means
  // the profile has none yet, undefined means not loaded.
  const [username, setUsername] = useState<string | null | undefined>(
    undefined,
  );
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    let live = true;
    setStatus("loading");
    void Promise.all([
      supabase
        .from("projects")
        .select(PROJECT_SELECT)
        .eq("owner_id", user.id)
        .order("created_at", { ascending: false }),
      supabase
        .from("profiles")
        .select("username")
        .eq("id", user.id)
        .maybeSingle(),
    ]).then(([projectsResult, profileResult]) => {
      if (!live) return;
      if (projectsResult.error) {
        setStatus(
          isMissingTableError(projectsResult.error) ? "unavailable" : "error",
        );
        return;
      }
      setProjects((projectsResult.data ?? []) as ProjectRow[]);
      setUsername(profileResult.data?.username ?? null);
      setStatus("ready");
    });
    return () => {
      live = false;
    };
  }, [user]);

  // Report the authoritative list to the parent (see sync contract
  // above). Only a successfully loaded list is reported; a later
  // "unavailable" flip keeps the last known list standing instead of
  // wiping the evidence manager's options.
  useEffect(() => {
    if (status === "ready") onProjectsChange?.(projects);
  }, [onProjectsChange, projects, status]);

  if (user === null) return null;

  function openAdd() {
    setEditingId(null);
    setForm(emptyForm);
    setError("");
    setFormOpen(true);
  }

  function openEdit(project: ProjectRow) {
    setEditingId(project.id);
    setForm({
      title: project.title,
      description: project.description ?? "",
      url: project.url ?? "",
      imageUrl: project.image_url ?? "",
      isPublished: project.is_published,
    });
    setError("");
    setFormOpen(true);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || busy) return;
    const parsed = validateProjectInput({
      title: form.title,
      description: form.description,
      url: form.url,
      imageUrl: form.imageUrl,
      isPublished: form.isPublished,
    });
    if (!parsed.ok) {
      setError(t("portfolio.error"));
      return;
    }
    if (parsed.value.is_published && !username) {
      setError(t("portfolio.needUsername"));
      return;
    }
    setBusy(true);
    setError("");
    const query = editingId
      ? supabase
          .from("projects")
          .update(parsed.value)
          .eq("id", editingId)
          .eq("owner_id", user.id)
      : supabase
          .from("projects")
          .insert({ owner_id: user.id, ...parsed.value });
    const { data, error: saveError } = await query
      .select(PROJECT_SELECT)
      .single();
    setBusy(false);
    if (saveError) {
      if (isMissingTableError(saveError)) setStatus("unavailable");
      else setError(t("portfolio.error"));
      return;
    }
    const row = data as ProjectRow;
    setProjects((current) =>
      editingId
        ? current.map((project) => (project.id === row.id ? row : project))
        : [row, ...current],
    );
    setFormOpen(false);
    setEditingId(null);
    setForm(emptyForm);
  }

  async function togglePublished(project: ProjectRow) {
    if (!user || busy) return;
    const next = !project.is_published;
    if (next && !username) {
      setError(t("portfolio.needUsername"));
      return;
    }
    setBusy(true);
    setError("");
    const { data, error: updateError } = await supabase
      .from("projects")
      .update({ is_published: next })
      .eq("id", project.id)
      .eq("owner_id", user.id)
      .select(PROJECT_SELECT)
      .single();
    setBusy(false);
    if (updateError) {
      if (isMissingTableError(updateError)) setStatus("unavailable");
      else setError(t("portfolio.error"));
      return;
    }
    const row = data as ProjectRow;
    setProjects((current) =>
      current.map((item) => (item.id === row.id ? row : item)),
    );
  }

  async function remove(project: ProjectRow) {
    if (!user || busy) return;
    setBusy(true);
    setError("");
    const { error: deleteError } = await supabase
      .from("projects")
      .delete()
      .eq("id", project.id)
      .eq("owner_id", user.id);
    setBusy(false);
    setConfirmDeleteId(null);
    if (deleteError) {
      if (isMissingTableError(deleteError)) setStatus("unavailable");
      else setError(t("portfolio.error"));
      return;
    }
    setProjects((current) => current.filter((item) => item.id !== project.id));
    if (editingId === project.id) {
      setFormOpen(false);
      setEditingId(null);
    }
  }

  return (
    <section
      aria-labelledby="portfolio-heading"
      className="rounded-[18px] border border-line bg-surface p-5 shadow-card sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2
            id="portfolio-heading"
            className="text-[17px] font-extrabold text-ink"
          >
            {t("portfolio.title")}
          </h2>
          <p className="mt-1 text-sm leading-6 text-ink-2">
            {t("portfolio.subtitle")}
          </p>
        </div>
        {status === "ready" && !formOpen && (
          <button
            type="button"
            onClick={openAdd}
            className={`${buttonClasses} bg-ink text-on-ink hover:bg-brand-solid hover:text-white`}
          >
            {t("portfolio.add")}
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
          {t("portfolio.unavailable")}
        </p>
      )}
      {status === "error" && (
        <p role="alert" className="mt-4 text-sm font-medium text-coral-text">
          {t("portfolio.error")}
        </p>
      )}

      {status === "ready" && (
        <>
          {formOpen && (
            <form
              onSubmit={save}
              noValidate
              className="mt-5 space-y-4 rounded-[14px] bg-canvas p-4"
            >
              <div>
                <label
                  htmlFor="project-title"
                  className="mb-1.5 block text-sm font-semibold"
                >
                  {t("portfolio.projectTitle")}
                </label>
                <input
                  id="project-title"
                  value={form.title}
                  onChange={(event) =>
                    setForm({ ...form, title: event.target.value })
                  }
                  required
                  maxLength={120}
                  className={inputClasses}
                />
              </div>
              <div>
                <label
                  htmlFor="project-description"
                  className="mb-1.5 block text-sm font-semibold"
                >
                  {t("portfolio.description")}
                </label>
                <textarea
                  id="project-description"
                  value={form.description}
                  onChange={(event) =>
                    setForm({ ...form, description: event.target.value })
                  }
                  rows={3}
                  maxLength={1000}
                  className={`${inputClasses} resize-y`}
                />
              </div>
              <div>
                <label
                  htmlFor="project-url"
                  className="mb-1.5 block text-sm font-semibold"
                >
                  {t("portfolio.url")}
                </label>
                <input
                  id="project-url"
                  value={form.url}
                  onChange={(event) =>
                    setForm({ ...form, url: event.target.value })
                  }
                  type="text"
                  inputMode="url"
                  dir="ltr"
                  placeholder="https://"
                  maxLength={2048}
                  className={`${inputClasses} text-start`}
                />
              </div>
              <div>
                <label
                  htmlFor="project-image-url"
                  className="mb-1.5 block text-sm font-semibold"
                >
                  {t("portfolio.imageUrl")}
                </label>
                <input
                  id="project-image-url"
                  value={form.imageUrl}
                  onChange={(event) =>
                    setForm({ ...form, imageUrl: event.target.value })
                  }
                  type="text"
                  inputMode="url"
                  dir="ltr"
                  placeholder="https://"
                  maxLength={2048}
                  className={`${inputClasses} text-start`}
                />
              </div>
              <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
                <input
                  type="checkbox"
                  checked={form.isPublished}
                  onChange={(event) =>
                    setForm({ ...form, isPublished: event.target.checked })
                  }
                  className="h-5 w-5 accent-brand"
                />
                {t("portfolio.published")}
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
                  {t("portfolio.save")}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setFormOpen(false);
                    setEditingId(null);
                    setError("");
                  }}
                  className={`${buttonClasses} bg-surface text-true-black ring-1 ring-border-light`}
                >
                  {t("portfolio.cancel")}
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

          {projects.length === 0 && !formOpen ? (
            <p className="mt-4 text-sm text-ink-2">{t("portfolio.empty")}</p>
          ) : (
            <ul className="mt-5 space-y-3">
              {projects.map((project) => {
                const href = httpsUrl(project.url);
                const image = httpsUrl(project.image_url);
                const linkedEvidenceCount =
                  linkedEvidenceCountByProjectId?.get(project.id) ?? 0;
                const linkedEvidenceUnknown = !linkedEvidenceCountByProjectId;
                return (
                  <li
                    key={project.id}
                    className="rounded-[14px] bg-brand-soft p-4"
                  >
                    {image && (
                      // eslint-disable-next-line @next/next/no-img-element -- owner-supplied https image; next/image has no remote patterns configured
                      <img
                        src={image}
                        alt=""
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="mb-3 aspect-video w-full rounded-[10px] object-cover"
                      />
                    )}
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <h3 dir="auto" className="font-bold leading-7 text-ink">
                        {project.title}
                      </h3>
                      <button
                        type="button"
                        aria-pressed={project.is_published}
                        disabled={busy}
                        onClick={() => void togglePublished(project)}
                        className="mihni-chip mihni-chip-jade min-h-11 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-60"
                      >
                        {project.is_published
                          ? t("portfolio.published")
                          : t("portfolio.draft")}
                      </button>
                    </div>
                    {project.description && (
                      <p
                        dir="auto"
                        className="mt-1 whitespace-pre-wrap text-[13px] leading-7 text-ink-2"
                      >
                        {project.description}
                      </p>
                    )}
                    {href && (
                      <a
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer nofollow"
                        className="mt-2 inline-block max-w-full truncate text-sm font-bold text-brand underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                        dir="ltr"
                      >
                        {href}
                      </a>
                    )}
                    {confirmDeleteId === project.id &&
                      (linkedEvidenceUnknown || linkedEvidenceCount > 0) && (
                        <p
                          role="alert"
                          className="mt-3 text-sm font-semibold text-coral-text"
                        >
                          {linkedEvidenceUnknown
                            ? t("portfolio.deleteUnknownLinkedEvidence")
                            : t("portfolio.deleteLinkedEvidence").replace(
                                "{count}",
                                String(linkedEvidenceCount),
                              )}
                        </p>
                      )}
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => openEdit(project)}
                        className={`${buttonClasses} bg-surface text-true-black ring-1 ring-border-light`}
                      >
                        {t("portfolio.edit")}
                      </button>
                      {confirmDeleteId === project.id ? (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void remove(project)}
                            className={`${buttonClasses} bg-coral-soft text-coral-text ring-1 ring-border-light`}
                          >
                            {t("portfolio.delete")}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setConfirmDeleteId(null)}
                            className={`${buttonClasses} bg-surface text-true-black ring-1 ring-border-light`}
                          >
                            {t("portfolio.cancel")}
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setConfirmDeleteId(project.id)}
                          className={`${buttonClasses} bg-surface text-coral-text ring-1 ring-border-light`}
                        >
                          {t("portfolio.delete")}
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
