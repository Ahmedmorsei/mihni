"use client";

// Professional Stories tray + viewer + composer for Home.
//
// Familiar shape (ring avatars, full-screen viewer, progress
// segments, tap/keyboard navigation, 24-hour expiry) with Mihni's
// pastel identity and real data only: no view counts, no seen-by
// list, no fake rings. Visibility, expiry, blocks, and reports are
// enforced by RLS (20261219211000); this component only renders what
// the database returns.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { supabase } from "@/lib/supabaseClient";
import { avatarInitial } from "@/lib/avatarInitial";
import { PlusIcon, CloseIcon } from "@/components/icons";
import ReportButton from "@/components/ReportButton";
import BlockButton from "@/components/BlockButton";
import {
  POST_MEDIA_ACCEPT,
  reencodePostImage,
  type PostMediaDraft,
} from "@/lib/postMedia";
import {
  STORY_BACKGROUNDS,
  STORY_TEXT_MAX,
  StoryError,
  deleteStory,
  fetchStories,
  groupStories,
  publishImageStory,
  publishTextStory,
  storyTimeLeft,
  validateStoryInput,
  type StoriesClient,
  type Story,
  type StoryBackground,
  type StoryGroup,
} from "@/lib/stories";

const client = supabase as unknown as StoriesClient;
const STORY_VIEW_MS = 5000;

const backgroundClasses: Record<StoryBackground, string> = {
  sky: "bg-ref-sky",
  cream: "bg-ref-cream",
  mint: "bg-ref-mint",
  lavender: "bg-ref-lavender",
  pink: "bg-pastel-pink",
};

type OwnProfile = {
  id: string;
  full_name: string | null;
  username: string | null;
  avatar_url: string | null;
};

function StoryAvatar({
  src,
  name,
  size = 64,
}: {
  src: string | null;
  name: string;
  size?: number;
}) {
  if (src) {
    return (
      <Image
        src={src}
        alt=""
        width={size}
        height={size}
        unoptimized
        className="shrink-0 rounded-full object-cover ring-4 ring-white dark:ring-night-raised"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className="flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-pastel-sage via-pastel-sky to-pastel-lavender text-xl font-extrabold text-true-black ring-4 ring-white dark:ring-night-raised"
      style={{ width: size, height: size }}
    >
      {avatarInitial(name)}
    </span>
  );
}

export default function StoriesBar() {
  const { t, locale } = useLanguage();
  const [me, setMe] = useState<string | null | undefined>(undefined);
  const [ownProfile, setOwnProfile] = useState<OwnProfile | null>(null);
  const [groups, setGroups] = useState<StoryGroup[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [viewer, setViewer] = useState<{ authorId: string; index: number } | null>(null);
  const [paused, setPaused] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);

  const load = useCallback(async () => {
    const { data: auth } = await supabase.auth.getUser();
    const userId = auth.user?.id ?? null;
    setMe(userId);
    if (userId) {
      const { data } = await supabase
        .from("profiles")
        .select("id,full_name,username,avatar_url")
        .eq("id", userId)
        .maybeSingle();
      setOwnProfile((data as OwnProfile | null) ?? null);
    } else {
      setOwnProfile(null);
    }
    const { stories, error } = await fetchStories(client);
    setLoadError(error);
    setGroups(error ? [] : groupStories(stories, userId));
  }, []);

  useEffect(() => {
    load();
    const { data: sub } = supabase.auth.onAuthStateChange(() => load());
    return () => sub.subscription.unsubscribe();
  }, [load]);

  const ownGroup = useMemo(
    () => (me ? groups?.find((group) => group.authorId === me) ?? null : null),
    [groups, me]
  );
  const otherGroups = useMemo(
    () => (groups ?? []).filter((group) => group.authorId !== me),
    [groups, me]
  );
  const canPublish = Boolean(me && ownProfile?.username);

  const timeLeftLabel = useCallback(
    (expiresAt: string) => {
      const { hours, minutes } = storyTimeLeft(expiresAt);
      const format = (value: number) =>
        new Intl.NumberFormat(locale === "ar" ? "ar-EG" : "en").format(value);
      if (hours >= 1) return t("stories.hoursLeft").replace("{count}", format(hours));
      if (minutes >= 1) return t("stories.minutesLeft").replace("{count}", format(minutes));
      return t("stories.expiresSoon");
    },
    [locale, t]
  );

  const openViewer = (authorId: string) => {
    setPaused(false);
    setViewer({ authorId, index: 0 });
  };

  const addTile = (
    <li className="w-20 shrink-0 text-center">
      {me === undefined ? (
        <span className="block py-6 text-xs text-gray-600" role="status">
          {t("stories.loading")}
        </span>
      ) : canPublish ? (
        <button
          type="button"
          onClick={() => setComposerOpen(true)}
          className="block w-full rounded-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <span className="relative mx-auto block w-fit">
            <StoryAvatar
              src={ownProfile?.avatar_url ?? null}
              name={ownProfile?.full_name || ownProfile?.username || ""}
            />
            <span
              aria-hidden="true"
              className="absolute -bottom-1 -end-1 flex h-6 w-6 items-center justify-center rounded-full bg-true-black text-soft-white ring-2 ring-white dark:ring-night-raised"
            >
              <PlusIcon className="h-4 w-4" />
            </span>
          </span>
          <span className="mt-2 block text-xs font-bold leading-5">{t("stories.addYours")}</span>
        </button>
      ) : (
        <Link
          href={me ? "/profile" : "/login"}
          className="block rounded-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-pastel-yellow text-true-black ring-4 ring-white dark:bg-coral/20 dark:text-soft-white dark:ring-night-raised">
            <PlusIcon />
          </span>
          <span className="mt-2 block text-xs font-bold leading-5">
            {me ? t("stories.completeProfileToShare") : t("stories.signInToShare")}
          </span>
        </Link>
      )}
    </li>
  );

  const groupTile = (group: StoryGroup, label?: string) => (
    <li key={group.authorId} className="w-20 shrink-0 text-center">
      <button
        type="button"
        onClick={() => openViewer(group.authorId)}
        aria-label={t("stories.openStory").replace("{name}", group.authorName)}
        className="block w-full rounded-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <span className="mx-auto block w-fit rounded-full bg-gradient-to-br from-ref-pink via-ref-purple to-pastel-sky p-1">
          <StoryAvatar src={group.authorAvatar} name={group.authorName} size={60} />
        </span>
        <span className="mt-2 block truncate text-xs font-bold">
          {label ?? group.authorName}
        </span>
        <span className="block text-[11px] font-semibold text-gray-600 dark:text-gray-300">
          {timeLeftLabel(group.stories[group.stories.length - 1].expiresAt)}
        </span>
      </button>
    </li>
  );

  return (
    <section aria-labelledby="home-stories-bar-title" className="mt-9">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h2 id="home-stories-bar-title" className="text-xl font-extrabold">
          {t("stories.title")}
        </h2>
        <p className="text-sm font-semibold text-gray-600 dark:text-gray-300">
          {t("stories.subtitle")}
        </p>
      </div>

      {notice && (
        <p role="status" className="mt-3 rounded-soft bg-pastel-mint px-5 py-3 text-sm font-bold text-true-black dark:bg-turquoise/20 dark:text-soft-white">
          {notice}
        </p>
      )}

      {loadError ? (
        <div role="alert" className="mt-4 rounded-[2rem] bg-pastel-pink px-6 py-5 text-sm font-semibold text-true-black dark:bg-coral/20 dark:text-soft-white">
          <p>{t("stories.loadError")}</p>
          <button
            type="button"
            onClick={() => load()}
            className="mt-3 min-h-11 rounded-full bg-true-black px-5 font-extrabold text-soft-white hover:bg-feed-blue"
          >
            {t("stories.retry")}
          </button>
        </div>
      ) : groups === null ? (
        <p role="status" className="mt-4 text-sm text-gray-600 dark:text-gray-300">
          {t("stories.loading")}
        </p>
      ) : (
        <>
          <ul className="mt-4 flex gap-4 overflow-x-auto pb-2">
            {addTile}
            {ownGroup && groupTile(ownGroup, t("stories.yourStory"))}
            {otherGroups.map((group) => groupTile(group))}
          </ul>
          {!ownGroup && otherGroups.length === 0 && (
            <p className="mt-2 rounded-soft bg-pastel-yellow px-5 py-4 text-sm leading-7 text-gray-700 dark:bg-coral/15 dark:text-gray-200">
              {t("stories.empty")}
            </p>
          )}
        </>
      )}

      {viewer && groups && (
        <StoryViewer
          groups={groups}
          viewer={viewer}
          setViewer={setViewer}
          paused={paused}
          setPaused={setPaused}
          me={me ?? null}
          timeLeftLabel={timeLeftLabel}
          onChanged={async (message) => {
            setNotice(message);
            await load();
          }}
          onBlocked={async () => {
            setViewer(null);
            await load();
          }}
        />
      )}

      {composerOpen && me && (
        <StoryComposer
          authorId={me}
          onClose={() => setComposerOpen(false)}
          onPublished={async () => {
            setComposerOpen(false);
            setNotice(t("stories.published"));
            await load();
          }}
        />
      )}
    </section>
  );
}

// ------------------------------------------------------------------ viewer

function StoryViewer({
  groups,
  viewer,
  setViewer,
  paused,
  setPaused,
  me,
  timeLeftLabel,
  onChanged,
  onBlocked,
}: {
  groups: StoryGroup[];
  viewer: { authorId: string; index: number };
  setViewer: (viewer: { authorId: string; index: number } | null) => void;
  paused: boolean;
  setPaused: (paused: boolean) => void;
  me: string | null;
  timeLeftLabel: (expiresAt: string) => string;
  onChanged: (message: string) => Promise<void>;
  onBlocked: () => Promise<void>;
}) {
  const { t, locale } = useLanguage();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fill, setFill] = useState(0);
  const closeRef = useRef<HTMLButtonElement>(null);

  const groupIndex = groups.findIndex((group) => group.authorId === viewer.authorId);
  const group = groupIndex >= 0 ? groups[groupIndex] : null;
  const story: Story | null =
    group && viewer.index < group.stories.length ? group.stories[viewer.index] : null;
  const isOwn = Boolean(me && group && group.authorId === me);

  const close = useCallback(() => setViewer(null), [setViewer]);

  const goNext = useCallback(() => {
    if (!group) return close();
    if (viewer.index + 1 < group.stories.length) {
      setViewer({ authorId: group.authorId, index: viewer.index + 1 });
    } else if (groupIndex + 1 < groups.length) {
      setViewer({ authorId: groups[groupIndex + 1].authorId, index: 0 });
    } else {
      close();
    }
    setConfirmDelete(false);
    setError(null);
  }, [close, group, groupIndex, groups, setViewer, viewer.index]);

  const goPrevious = useCallback(() => {
    if (!group) return close();
    if (viewer.index > 0) {
      setViewer({ authorId: group.authorId, index: viewer.index - 1 });
    } else if (groupIndex > 0) {
      const previous = groups[groupIndex - 1];
      setViewer({ authorId: previous.authorId, index: previous.stories.length - 1 });
    }
    setConfirmDelete(false);
    setError(null);
  }, [close, group, groupIndex, groups, setViewer, viewer.index]);

  const storyId = story?.id ?? null;
  // Auto-advance with a visible progress fill; pause stops both.
  useEffect(() => {
    if (!storyId || paused || confirmDelete) return;
    setFill(0);
    const frame = requestAnimationFrame(() => setFill(100));
    const timer = setTimeout(goNext, STORY_VIEW_MS);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, [storyId, paused, confirmDelete, goNext]);

  useEffect(() => {
    closeRef.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
      // In RTL, "next" is toward the left, matching reading direction.
      const nextKey = locale === "ar" ? "ArrowLeft" : "ArrowRight";
      const previousKey = locale === "ar" ? "ArrowRight" : "ArrowLeft";
      if (event.key === nextKey) goNext();
      if (event.key === previousKey) goPrevious();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close, goNext, goPrevious, locale]);

  if (!group || !story) return null;

  async function remove() {
    if (!story) return;
    setBusy(true);
    setError(null);
    try {
      await deleteStory(client, story);
      const wasLast = group!.stories.length === 1;
      await onChanged(t("stories.deleted"));
      if (wasLast) close();
      else if (viewer.index >= group!.stories.length - 1) {
        setViewer({ authorId: group!.authorId, index: Math.max(0, viewer.index - 1) });
      }
      setConfirmDelete(false);
    } catch {
      setError(t("stories.deleteError"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t("stories.viewerLabel")}
      className="fixed inset-0 z-50 flex items-center justify-center bg-true-black/80 p-3 sm:p-6"
      onClick={close}
    >
      <div
        className="relative flex max-h-full w-full max-w-md flex-col overflow-hidden rounded-[2.5rem] bg-white shadow-2xl dark:bg-night-raised"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex gap-1.5 px-4 pt-4" aria-hidden="true">
          {group.stories.map((item, index) => (
            <span key={item.id} className="h-1.5 flex-1 overflow-hidden rounded-full bg-gray-200 dark:bg-white/15">
              <span
                className="block h-full rounded-full bg-true-black dark:bg-soft-white"
                style={
                  index < viewer.index
                    ? { width: "100%" }
                    : index === viewer.index
                      ? {
                          width: `${paused || confirmDelete ? 100 : fill}%`,
                          transition:
                            paused || confirmDelete
                              ? "none"
                              : `width ${STORY_VIEW_MS}ms linear`,
                        }
                      : { width: "0%" }
                }
              />
            </span>
          ))}
        </div>

        <div className="flex items-center gap-3 px-4 py-3">
          <Link
            href={`/pro/${group.authorUsername}`}
            className="flex min-w-0 items-center gap-3 rounded-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <StoryAvatar src={group.authorAvatar} name={group.authorName} size={44} />
            <span className="min-w-0">
              <span className="block truncate font-extrabold">{group.authorName}</span>
              <span className="block text-xs font-semibold text-gray-600 dark:text-gray-300">
                {timeLeftLabel(story.expiresAt)}
              </span>
            </span>
          </Link>
          <span className="ms-auto flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setPaused(!paused)}
              aria-pressed={paused}
              className="min-h-11 rounded-full bg-pastel-blue px-4 text-sm font-extrabold text-true-black hover:bg-ref-sky focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:bg-primary/20 dark:text-soft-white"
            >
              {paused ? t("stories.play") : t("stories.pause")}
            </button>
            <button
              ref={closeRef}
              type="button"
              onClick={close}
              aria-label={t("stories.close")}
              className="flex h-11 w-11 items-center justify-center rounded-full bg-pastel-pink text-true-black hover:bg-ref-pink/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:bg-coral/20 dark:text-soft-white"
            >
              <CloseIcon className="h-5 w-5" />
            </button>
          </span>
        </div>

        <div className="relative mx-4 aspect-[4/5] max-h-[62vh] overflow-hidden rounded-[2rem] bg-ref-cream dark:bg-true-black">
          {story.kind === "image" && story.imageUrl ? (
            <>
              <Image
                src={story.imageUrl}
                alt={story.altText ?? ""}
                fill
                unoptimized
                sizes="(max-width: 640px) 100vw, 448px"
                className="object-cover"
              />
              {story.body && (
                <p className="absolute inset-x-3 bottom-3 rounded-soft bg-true-black/70 px-4 py-3 font-bold leading-7 text-soft-white">
                  {story.body}
                </p>
              )}
            </>
          ) : (
            <div className={`flex h-full items-center justify-center p-8 ${backgroundClasses[story.background]}`}>
              <p className="whitespace-pre-wrap text-center text-2xl font-extrabold leading-relaxed text-true-black">
                {story.body}
              </p>
            </div>
          )}
          <button
            type="button"
            onClick={goPrevious}
            aria-label={t("stories.previous")}
            className="absolute inset-y-0 start-0 w-1/4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
          />
          <button
            type="button"
            onClick={goNext}
            aria-label={t("stories.next")}
            className="absolute inset-y-0 end-0 w-1/4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
          />
        </div>

        <div className="px-4 py-4">
          {error && (
            <p role="alert" className="mb-3 text-sm font-semibold text-coral">
              {error}
            </p>
          )}
          {isOwn ? (
            confirmDelete ? (
              <div className="flex flex-wrap items-center gap-2">
                <p className="w-full text-sm font-bold">{t("stories.deleteConfirm")}</p>
                <button
                  type="button"
                  onClick={remove}
                  disabled={busy}
                  className="min-h-11 rounded-full bg-coral px-5 font-extrabold text-white disabled:opacity-60"
                >
                  {t("stories.deleteYes")}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="min-h-11 rounded-full bg-pastel-blue px-5 font-extrabold text-true-black dark:bg-primary/20 dark:text-soft-white"
                >
                  {t("stories.cancel")}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="min-h-11 rounded-full border border-gray-300 px-5 text-sm font-extrabold hover:border-coral hover:text-coral dark:border-gray-700"
              >
                {t("stories.deleteStory")}
              </button>
            )
          ) : me ? (
            <div className="flex flex-wrap items-start gap-3">
              <ReportButton
                targetType="story"
                targetId={story.id}
                labels={{
                  report: t("stories.report"),
                  reason: t("stories.reportReason"),
                  details: t("stories.reportDetails"),
                  send: t("stories.reportSend"),
                  sending: t("stories.reportSending"),
                  cancel: t("stories.cancel"),
                  done: t("stories.reportDone"),
                  error: t("stories.reportError"),
                  reasons: {
                    spam: t("stories.reasonSpam"),
                    abuse: t("stories.reasonAbuse"),
                    fake: t("stories.reasonFake"),
                    other: t("stories.reasonOther"),
                  },
                }}
              />
              <BlockButton
                otherUserId={group.authorId}
                onChange={(blocked) => {
                  if (blocked) void onBlocked();
                }}
                labels={{
                  block: t("stories.block"),
                  unblock: t("stories.unblock"),
                  busy: t("stories.blockBusy"),
                  blockedNote: t("stories.blockedNote"),
                  error: t("stories.blockError"),
                }}
              />
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- composer

function StoryComposer({
  authorId,
  onClose,
  onPublished,
}: {
  authorId: string;
  onClose: () => void;
  onPublished: () => Promise<void>;
}) {
  const { t } = useLanguage();
  const [tab, setTab] = useState<"text" | "image">("text");
  const [body, setBody] = useState("");
  const [caption, setCaption] = useState("");
  const [background, setBackground] = useState<StoryBackground>("sky");
  const [draft, setDraft] = useState<Omit<PostMediaDraft, "altText"> | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [altText, setAltText] = useState("");
  const [processing, setProcessing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(
    () => () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    },
    [previewUrl]
  );

  async function pickImage(file: File | undefined) {
    if (!file) return;
    setProcessing(true);
    setError(null);
    try {
      // Canvas re-encode strips EXIF/GPS before anything is uploaded.
      const processed = await reencodePostImage(file);
      setDraft(processed);
      setPreviewUrl(URL.createObjectURL(processed.blob));
    } catch {
      setDraft(null);
      setPreviewUrl(null);
      setError(t("stories.imageError"));
    } finally {
      setProcessing(false);
    }
  }

  async function publish() {
    const problem = validateStoryInput({
      kind: tab,
      body: tab === "text" ? body : caption,
      altText,
      background,
    });
    if (problem) {
      setError(
        problem === "alt_required" || problem === "alt_too_long"
          ? t("stories.altRequired")
          : problem === "text_required"
            ? t("stories.textRequired")
            : t("stories.tooLong")
      );
      return;
    }
    if (tab === "image" && !draft) {
      setError(t("stories.imageError"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (tab === "text") {
        await publishTextStory(client, { authorId, body, background });
      } else if (draft) {
        await publishImageStory(client, {
          authorId,
          blob: draft.blob,
          mimeType: draft.mimeType,
          width: draft.width,
          height: draft.height,
          altText,
          caption,
          background,
        });
      }
      await onPublished();
    } catch (caught) {
      setError(
        caught instanceof StoryError && caught.code === "upload"
          ? t("stories.imageError")
          : t("stories.publishError")
      );
    } finally {
      setBusy(false);
    }
  }

  const counter = (value: string) => (
    <span className="text-xs font-semibold text-gray-600 dark:text-gray-300">
      <bdi>
        {value.trim().length} / {STORY_TEXT_MAX}
      </bdi>{" "}
      {t("stories.chars")}
    </span>
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t("stories.createTitle")}
      className="fixed inset-0 z-50 flex items-center justify-center bg-true-black/70 p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        className="max-h-full w-full max-w-md overflow-y-auto rounded-[2.5rem] bg-white p-6 shadow-2xl dark:bg-night-raised"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-2xl font-extrabold">{t("stories.createTitle")}</h2>
            <p className="mt-1 text-sm font-semibold text-gray-600 dark:text-gray-300">
              {t("stories.createHint")}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("stories.close")}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-pastel-pink text-true-black hover:bg-ref-pink/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:bg-coral/20 dark:text-soft-white"
          >
            <CloseIcon className="h-5 w-5" />
          </button>
        </div>

        <div role="group" aria-label={t("stories.createTitle")} className="mt-5 flex rounded-full bg-ref-sky p-1 dark:bg-night">
          {(
            [
              ["text", t("stories.tabText")],
              ["image", t("stories.tabImage")],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={tab === value}
              onClick={() => setTab(value)}
              className={`min-h-11 flex-1 rounded-full text-sm font-extrabold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                tab === value
                  ? "bg-true-black text-soft-white shadow"
                  : "text-gray-600 hover:text-true-black dark:text-gray-300"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "text" ? (
          <div className="mt-5">
            <div className={`flex min-h-44 items-center justify-center rounded-[2rem] p-6 ${backgroundClasses[background]}`}>
              <p className="whitespace-pre-wrap text-center text-xl font-extrabold leading-relaxed text-true-black">
                {body.trim() || t("stories.textPlaceholder")}
              </p>
            </div>
            <label className="mt-4 block text-sm font-extrabold" htmlFor="story-text">
              {t("stories.textLabel")}
            </label>
            <textarea
              id="story-text"
              value={body}
              onChange={(event) => setBody(event.target.value)}
              rows={3}
              maxLength={STORY_TEXT_MAX + 50}
              placeholder={t("stories.textPlaceholder")}
              className="mt-2 w-full rounded-soft border border-gray-300 px-4 py-3 leading-7 dark:border-gray-700 dark:bg-night"
            />
            <div className="mt-1 text-end">{counter(body)}</div>
            <fieldset className="mt-3">
              <legend className="text-sm font-extrabold">{t("stories.backgroundLabel")}</legend>
              <div className="mt-2 flex gap-2">
                {STORY_BACKGROUNDS.map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={background === value}
                    aria-label={`${t("stories.backgroundLabel")}: ${value}`}
                    onClick={() => setBackground(value)}
                    className={`h-11 w-11 rounded-full ring-2 ring-offset-2 focus-visible:outline-none focus-visible:ring-primary dark:ring-offset-night-raised ${backgroundClasses[value]} ${
                      background === value ? "ring-true-black dark:ring-soft-white" : "ring-transparent"
                    }`}
                  />
                ))}
              </div>
            </fieldset>
          </div>
        ) : (
          <div className="mt-5">
            <label className="block text-sm font-extrabold" htmlFor="story-image">
              {t("stories.imageLabel")}
            </label>
            <p className="mt-1 text-sm leading-6 text-gray-600 dark:text-gray-300">
              {t("stories.imageHint")}
            </p>
            <input
              id="story-image"
              type="file"
              accept={POST_MEDIA_ACCEPT}
              disabled={processing || busy}
              onChange={(event) => pickImage(event.target.files?.[0])}
              className="mt-3 w-full rounded-soft border border-gray-300 px-4 py-3 text-sm dark:border-gray-700 dark:bg-night"
            />
            {processing && (
              <p role="status" className="mt-3 text-sm font-semibold text-gray-600 dark:text-gray-300">
                {t("stories.imageProcessing")}
              </p>
            )}
            {previewUrl && (
              <div className="relative mt-4 aspect-[4/5] max-h-72 overflow-hidden rounded-[2rem]">
                {/* Local object-URL preview of the re-encoded file. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={previewUrl} alt={altText} className="h-full w-full object-cover" />
              </div>
            )}
            {draft && (
              <>
                <label className="mt-4 block text-sm font-extrabold" htmlFor="story-alt">
                  {t("stories.imageAltLabel")}
                </label>
                <input
                  id="story-alt"
                  value={altText}
                  onChange={(event) => setAltText(event.target.value)}
                  placeholder={t("stories.imageAltPlaceholder")}
                  className="mt-2 w-full rounded-soft border border-gray-300 px-4 py-3 dark:border-gray-700 dark:bg-night"
                />
                <label className="mt-4 block text-sm font-extrabold" htmlFor="story-caption">
                  {t("stories.captionLabel")}
                </label>
                <textarea
                  id="story-caption"
                  value={caption}
                  onChange={(event) => setCaption(event.target.value)}
                  rows={2}
                  maxLength={STORY_TEXT_MAX + 50}
                  placeholder={t("stories.captionPlaceholder")}
                  className="mt-2 w-full rounded-soft border border-gray-300 px-4 py-3 leading-7 dark:border-gray-700 dark:bg-night"
                />
                <div className="mt-1 text-end">{counter(caption)}</div>
              </>
            )}
          </div>
        )}

        {error && (
          <p role="alert" className="mt-4 rounded-soft bg-pastel-pink px-4 py-3 text-sm font-bold text-true-black dark:bg-coral/20 dark:text-soft-white">
            {error}
          </p>
        )}

        <button
          type="button"
          onClick={publish}
          disabled={busy || processing || (tab === "image" && !draft)}
          className="mt-5 min-h-12 w-full rounded-full bg-true-black px-6 font-extrabold text-soft-white transition hover:bg-feed-blue disabled:opacity-50"
        >
          {busy ? t("stories.publishing") : t("stories.publish")}
        </button>
      </div>
    </div>
  );
}
