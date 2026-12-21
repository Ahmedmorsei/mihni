"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabaseClient";
import Spinner from "@/components/Spinner";
import { MAX_POST_LENGTH, postPath, validatePostBody } from "@/lib/posts";
import {
  POST_MEDIA_ACCEPT,
  POST_MEDIA_ALT_MAX,
  POST_MEDIA_MAX_IMAGES,
  PostMediaError,
  publishPostWithMedia,
  reencodePostImage,
  type PostMediaDraft,
} from "@/lib/postMedia";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import {
  BookIcon,
  CarouselIcon,
  CompassIcon,
  MessageIcon,
  PlaySeriesIcon,
} from "@/components/icons";

// Create hub: every option is named with what it publishes and where it
// goes. Post is composed inline; opportunity/service/request open their
// real forms; lesson series open the author workspace at /learn/manage.
// Guests see the same named options plus a sign-in state
// instead of being bounced to login without context.
type AuthState = "loading" | "guest" | "incomplete" | "ready";

type ImageDraft = PostMediaDraft & { id: string; previewUrl: string };

export default function CreatePage() {
  const { t, locale } = useLanguage();
  const [authState, setAuthState] = useState<AuthState>("loading");
  const [username, setUsername] = useState<string | null>(null);
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [publishedPostId, setPublishedPostId] = useState<string | null>(null);
  const [images, setImages] = useState<ImageDraft[]>([]);
  const [processingImages, setProcessingImages] = useState(0);
  const imagesRef = useRef<ImageDraft[]>([]);
  imagesRef.current = images;

  useEffect(
    () => () => {
      for (const image of imagesRef.current)
        URL.revokeObjectURL(image.previewUrl);
    },
    [],
  );

  useEffect(() => {
    let active = true;
    async function load() {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!active) return;
      if (!user) {
        setAuthState("guest");
        return;
      }
      const { data } = await supabase
        .from("profiles")
        .select("username")
        .eq("id", user.id)
        .maybeSingle();
      if (!active) return;
      setUsername(data?.username ?? null);
      setAuthState(data?.username ? "ready" : "incomplete");
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const validation = validatePostBody(body);
    if (!validation.ok) {
      setError(
        validation.error === "empty"
          ? t("create.writeFirst")
          : `${t("create.tooLong")} (${MAX_POST_LENGTH} ${t("create.chars")})`,
      );
      return;
    }
    if (images.some((image) => image.altText.trim().length === 0)) {
      setError(t("create.imageAltRequired"));
      return;
    }
    setSubmitting(true);
    setError(null);
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      setSubmitting(false);
      setAuthState("guest");
      return;
    }
    if (images.length) {
      try {
        const { postId } = await publishPostWithMedia(supabase, {
          authorId: user.id,
          body: validation.value,
          drafts: images,
        });
        setPublishedPostId(postId);
      } catch (mediaError) {
        setSubmitting(false);
        setError(
          mediaError instanceof PostMediaError && mediaError.code === "alt_text"
            ? t("create.imageAltRequired")
            : mediaError instanceof PostMediaError &&
                mediaError.code === "too_many"
              ? t("create.imagesTooMany")
              : t("create.imagesPublishError"),
        );
        return;
      }
      setSubmitting(false);
      return;
    }
    const { data: inserted, error: insertError } = await supabase
      .from("posts")
      .insert({ author_id: user.id, body: validation.value })
      .select("id")
      .single();
    setSubmitting(false);
    if (insertError || !inserted?.id) {
      setError(t("create.publishError"));
      return;
    }
    setPublishedPostId(inserted.id as string);
  }

  async function addImages(fileList: FileList | null) {
    const files = Array.from(fileList ?? []);
    if (!files.length) return;
    if (images.length + files.length > POST_MEDIA_MAX_IMAGES) {
      setError(t("create.imagesTooMany"));
      return;
    }
    setError(null);
    setProcessingImages((count) => count + files.length);
    const added: ImageDraft[] = [];
    let failure: string | null = null;
    for (const file of files) {
      try {
        // Re-encode on-device first: strips EXIF/GPS and fits the bucket
        // limit before anything is uploaded.
        const processed = await reencodePostImage(file);
        added.push({
          ...processed,
          altText: "",
          id: crypto.randomUUID(),
          previewUrl: URL.createObjectURL(processed.blob),
        });
      } catch (imageError) {
        failure =
          imageError instanceof PostMediaError &&
          imageError.code === "mime_type"
            ? t("create.imageBadType")
            : imageError instanceof PostMediaError &&
                (imageError.code === "original_too_large" ||
                  imageError.code === "byte_size")
              ? t("create.imageTooLarge")
              : t("create.imageUnreadable");
      } finally {
        setProcessingImages((count) => Math.max(0, count - 1));
      }
    }
    if (added.length) setImages((current) => [...current, ...added]);
    if (failure) setError(failure);
  }

  function removeImage(id: string) {
    setImages((current) => {
      const target = current.find((image) => image.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return current.filter((image) => image.id !== id);
    });
  }

  function moveImage(id: string, direction: -1 | 1) {
    setImages((current) => {
      const index = current.findIndex((image) => image.id === id);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  }

  function clearImages() {
    for (const image of imagesRef.current)
      URL.revokeObjectURL(image.previewUrl);
    setImages([]);
  }

  const guestHref = (href: string) =>
    authState === "guest"
      ? `/login?redirectTo=${encodeURIComponent(href)}`
      : href;

  const options = [
    {
      key: "job",
      href: guestHref("/create/job"),
      title: t("create.jobTitle"),
      text: t("create.jobText"),
      icon: <CompassIcon />,
      style: "bg-sand-soft text-sand-text",
    },
    {
      key: "service",
      href: guestHref("/create/service"),
      title: t("create.serviceTitle"),
      text: t("create.serviceText"),
      icon: <CarouselIcon />,
      style: "bg-brand-soft text-brand",
    },
    {
      key: "request",
      href: guestHref("/create/request"),
      title: t("create.requestTitle"),
      text: t("create.requestText"),
      icon: <MessageIcon />,
      style: "bg-info-soft text-info-text",
    },
  ] as const;

  const trimmedLength = body.trim().length;
  const publishDisabled =
    submitting ||
    processingImages > 0 ||
    trimmedLength === 0 ||
    trimmedLength > MAX_POST_LENGTH ||
    images.some(
      (image) =>
        image.altText.trim().length === 0 ||
        image.altText.trim().length > POST_MEDIA_ALT_MAX,
    );

  return (
    <div className="mx-auto max-w-[1180px] px-4 py-6 sm:px-6 lg:px-7 lg:py-8">
      <p className="mihni-chip mihni-chip-lavender">{t("create.eyebrow")}</p>
      <h1 className="mt-3 text-[28px] font-extrabold leading-[1.35] text-ink">
        {t("create.title")}
      </h1>
      <p className="mt-1.5 text-sm leading-7 text-ink-3">
        {t("create.subtitle")}
      </p>

      <ul
        aria-label={t("create.optionsLabel")}
        className="mt-6 grid gap-[18px] sm:grid-cols-2 xl:grid-cols-3"
      >
        <li>
          <article
            aria-current="true"
            className="h-full rounded-[18px] bg-brand-soft p-5 shadow-card ring-2 ring-brand"
          >
            <span
              aria-hidden="true"
              className="flex h-11 w-11 items-center justify-center rounded-[12px] bg-surface text-brand"
            >
              <BookIcon />
            </span>
            <h2 className="mt-3 text-[17px] font-extrabold text-ink">
              {t("create.postTitle")}
            </h2>
            <p className="mt-1 text-[13px] leading-7 text-ink-2">
              {t("create.postText")}
            </p>
            <span className="mihni-chip mt-3 bg-ink text-on-ink">
              {t("create.selected")}
            </span>
          </article>
        </li>
        {options.map((option) => (
          <li key={option.key}>
            <Link
              href={option.href}
              className="mihni-card block h-full rounded-[18px] bg-surface p-5 shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            >
              <span
                aria-hidden="true"
                className={`flex h-11 w-11 items-center justify-center rounded-[12px] ${option.style}`}
              >
                {option.icon}
              </span>
              <span className="mt-3 block text-[17px] font-extrabold text-ink">
                {option.title}
              </span>
              <span className="mt-1 block text-[13px] leading-7 text-ink-2">
                {option.text}
              </span>
            </Link>
          </li>
        ))}
        <li>
          <Link
            href={guestHref("/learn/manage")}
            className="mihni-card block h-full rounded-[18px] bg-lavender-soft p-5 shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
          >
            <span
              aria-hidden="true"
              className="flex h-11 w-11 items-center justify-center rounded-[12px] bg-surface text-lavender-text"
            >
              <PlaySeriesIcon />
            </span>
            <span className="mt-3 block text-[17px] font-extrabold text-ink">
              {t("create.seriesTitle")}
            </span>
            <span className="mt-1 block text-[13px] leading-7 text-ink-2">
              {t("create.seriesText")}
            </span>
          </Link>
        </li>
      </ul>

      {authState === "loading" ? (
        <p
          role="status"
          className="mt-8 flex items-center gap-3 text-sm font-semibold text-ink-2"
        >
          <Spinner className="h-5 w-5 text-brand" /> {t("create.loading")}
        </p>
      ) : publishedPostId ? (
        <div
          role="status"
          className="mt-7 max-w-3xl rounded-[18px] border border-line bg-brand-soft p-6 shadow-card"
        >
          <h2 className="text-lg font-extrabold text-brand">
            {t("create.publishedTitle")}
          </h2>
          <p className="mt-1 leading-7 text-ink-2">
            {t("create.publishedText")}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link
              href={postPath(publishedPostId)}
              className="inline-flex min-h-12 items-center rounded-full bg-true-black px-6 font-extrabold text-soft-white hover:bg-brand-solid hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            >
              {t("post.viewPost")}
            </Link>
            {username && (
              <Link
                href={`/pro/${encodeURIComponent(username)}`}
                className="inline-flex min-h-12 items-center rounded-full bg-canvas px-6 font-extrabold text-true-black ring-1 ring-border-light hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:bg-canvas dark:text-ink"
              >
                {t("create.viewProfile")}
              </Link>
            )}
            <button
              type="button"
              onClick={() => {
                setPublishedPostId(null);
                setBody("");
                clearImages();
              }}
              className="inline-flex min-h-12 items-center rounded-full bg-canvas px-6 font-extrabold text-true-black ring-1 ring-border-light hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:bg-canvas dark:text-ink"
            >
              {t("create.createAnother")}
            </button>
          </div>
        </div>
      ) : authState === "guest" ? (
        <div className="mt-7 max-w-3xl rounded-[18px] border border-line bg-surface p-6 shadow-card">
          <h2 className="text-lg font-extrabold">{t("create.guestTitle")}</h2>
          <p className="mt-1 leading-7 text-ink-2">{t("create.guestText")}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link
              href="/login?redirectTo=%2Fcreate"
              className="inline-flex min-h-12 items-center rounded-full bg-true-black px-6 font-extrabold text-soft-white hover:bg-brand-solid hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            >
              {t("create.guestCta")}
            </Link>
            <Link
              href="/signup"
              className="inline-flex min-h-12 items-center rounded-full bg-canvas px-6 font-extrabold text-true-black ring-1 ring-border-light hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:bg-canvas dark:text-ink"
            >
              {t("create.guestSignup")}
            </Link>
          </div>
        </div>
      ) : authState === "incomplete" ? (
        <div className="mt-7 max-w-3xl rounded-[18px] border border-line bg-surface p-6 shadow-card">
          <h2 className="text-lg font-extrabold">
            {t("create.incompleteTitle")}
          </h2>
          <p className="mt-1 leading-7 text-ink-2">
            {t("create.incompleteText")}
          </p>
          <Link
            href="/profile"
            className="mt-4 inline-flex min-h-12 items-center rounded-full bg-true-black px-6 font-extrabold text-soft-white hover:bg-brand-solid hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
          >
            {t("create.incompleteCta")}
          </Link>
        </div>
      ) : (
        <form
          onSubmit={submit}
          className="mt-7 max-w-3xl rounded-[18px] border border-line bg-surface p-5 shadow-card sm:p-6"
        >
          <label htmlFor="post-body" className="text-sm font-extrabold">
            {t("create.postLabel")}
          </label>
          <textarea
            id="post-body"
            value={body}
            onChange={(event) => setBody(event.target.value)}
            rows={5}
            maxLength={MAX_POST_LENGTH + 50}
            placeholder={t("create.postPlaceholder")}
            aria-describedby="post-body-hint"
            className="mt-2 w-full rounded-[14px] border border-line bg-canvas p-4 leading-7 text-ink outline-none transition focus:bg-surface focus-visible:ring-2 focus-visible:ring-brand"
          />
          <div className="mt-6">
            <label htmlFor="post-images" className="text-sm font-extrabold">
              {t("create.imagesLabel")}
            </label>
            <p
              id="post-images-hint"
              className="mt-1 text-sm leading-6 text-ink-2"
            >
              {t("create.imagesHint")}{" "}
              <bdi>
                {images.length} / {POST_MEDIA_MAX_IMAGES}
              </bdi>
            </p>
            <input
              id="post-images"
              type="file"
              accept={POST_MEDIA_ACCEPT}
              multiple
              aria-describedby="post-images-hint"
              disabled={
                submitting ||
                processingImages > 0 ||
                images.length >= POST_MEDIA_MAX_IMAGES
              }
              onChange={(event) => {
                void addImages(event.target.files);
                event.target.value = "";
              }}
              className="mt-2 block w-full rounded-[14px] border border-dashed border-line-strong bg-canvas p-4 text-sm font-semibold text-ink-2 file:me-3 file:min-h-11 file:rounded-[10px] file:border-0 file:bg-ink file:px-5 file:font-extrabold file:text-on-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-50"
            />
            {processingImages > 0 && (
              <p
                role="status"
                className="mt-2 flex items-center gap-2 text-sm font-semibold text-ink-2"
              >
                <Spinner className="h-4 w-4 text-brand" />{" "}
                {t("create.imagesProcessing")}
              </p>
            )}
            {images.length > 0 && (
              <ul className="mt-4 space-y-4">
                {images.map((image, index) => (
                  <li
                    key={image.id}
                    className="flex flex-col gap-3 rounded-[14px] bg-canvas p-4 ring-1 ring-line sm:flex-row"
                  >
                    {/* Local object-URL preview of the re-encoded file. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={image.previewUrl}
                      alt={image.altText}
                      width={image.width}
                      height={image.height}
                      className="h-32 w-full shrink-0 rounded-[12px] object-cover sm:w-40"
                    />
                    <div className="min-w-0 flex-1">
                      <label
                        htmlFor={`post-image-alt-${image.id}`}
                        className="text-sm font-extrabold"
                      >
                        {t("create.imageAltLabel")}{" "}
                        <bdi>
                          {index + 1} / {images.length}
                        </bdi>
                      </label>
                      <input
                        id={`post-image-alt-${image.id}`}
                        type="text"
                        required
                        maxLength={POST_MEDIA_ALT_MAX}
                        value={image.altText}
                        placeholder={t("create.imageAltPlaceholder")}
                        aria-invalid={image.altText.trim().length === 0}
                        onChange={(event) =>
                          setImages((current) =>
                            current.map((item) =>
                              item.id === image.id
                                ? { ...item, altText: event.target.value }
                                : item,
                            ),
                          )
                        }
                        className="mt-2 w-full rounded-[10px] border border-line bg-surface p-3 leading-6 text-ink outline-none focus-visible:ring-2 focus-visible:ring-brand"
                      />
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => moveImage(image.id, -1)}
                          disabled={index === 0}
                          className="inline-flex min-h-11 items-center rounded-full bg-canvas px-4 text-sm font-extrabold text-true-black ring-1 ring-border-light disabled:opacity-40 dark:bg-canvas dark:text-ink"
                        >
                          {t("create.imageMoveUp")}
                        </button>
                        <button
                          type="button"
                          onClick={() => moveImage(image.id, 1)}
                          disabled={index === images.length - 1}
                          className="inline-flex min-h-11 items-center rounded-full bg-canvas px-4 text-sm font-extrabold text-true-black ring-1 ring-border-light disabled:opacity-40 dark:bg-canvas dark:text-ink"
                        >
                          {t("create.imageMoveDown")}
                        </button>
                        <button
                          type="button"
                          onClick={() => removeImage(image.id)}
                          className="inline-flex min-h-11 items-center rounded-full bg-coral-soft px-4 text-sm font-extrabold text-coral-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                        >
                          {t("create.imageRemove")}
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {images.some((image) => image.altText.trim().length === 0) && (
              <p className="mt-2 text-sm font-bold text-ink-2">
                {t("create.imageAltRequired")}
              </p>
            )}
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <span
              id="post-body-hint"
              aria-live="polite"
              className="text-sm font-semibold text-ink-2"
            >
              {trimmedLength} / {MAX_POST_LENGTH} {t("create.chars")}
              {trimmedLength === 0 ? ` — ${t("create.writeFirst")}` : ""}
            </span>
            <button
              type="submit"
              disabled={publishDisabled}
              className="inline-flex min-h-12 items-center rounded-full bg-true-black px-7 font-extrabold text-soft-white transition hover:bg-brand-solid hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-true-black disabled:hover:text-soft-white"
            >
              {submitting ? t("create.publishing") : t("create.publish")}
            </button>
          </div>
          {error && (
            <p
              role="alert"
              className="mt-3 rounded-[12px] bg-danger-soft px-4 py-3 text-sm font-bold text-danger-text"
            >
              {error}
            </p>
          )}
        </form>
      )}
    </div>
  );
}
