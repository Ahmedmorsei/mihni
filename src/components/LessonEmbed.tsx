"use client";

import { useState } from "react";
import { buildEmbedUrl, parseEmbedUrl } from "@/lib/embeds";
import type { LessonRow } from "@/lib/learning";
import { useLanguage } from "@/lib/i18n/LanguageContext";

/**
 * Official-embed player with a click-to-load facade: no third-party
 * iframe (and no provider tracking) loads until the learner presses play.
 * The iframe src is rebuilt from the validated provider + id; a tampered
 * row renders an honest fallback link instead of an arbitrary frame.
 * Attribution and the original source link are always shown.
 */
export default function LessonEmbed({
  lesson,
  startSeconds,
  onPlay,
}: {
  lesson: LessonRow;
  /** Learner's own saved resume position; clamped inside buildEmbedUrl. */
  startSeconds?: number | null;
  onPlay?: () => void;
}) {
  const { t } = useLanguage();
  const [playing, setPlaying] = useState(false);
  const parsed = lesson.media_url ? parseEmbedUrl(lesson.media_url) : null;
  const embedUrl = parsed?.ok
    ? buildEmbedUrl(parsed.value.provider, parsed.value.externalId, startSeconds)
    : null;
  // Autoplay goes before any #t= fragment (Vimeo resume), never inside it.
  const autoplayUrl = embedUrl
    ? embedUrl.includes("#")
      ? embedUrl.replace("#", "&autoplay=1#")
      : `${embedUrl}&autoplay=1`
    : null;

  return (
    <figure className="overflow-hidden rounded-3xl bg-white shadow-sm dark:bg-night-raised">
      <div className="relative aspect-video w-full bg-ref-lavender dark:bg-night">
        {embedUrl && playing ? (
          <iframe
            src={autoplayUrl ?? undefined}
            title={lesson.title}
            className="absolute inset-0 h-full w-full"
            loading="lazy"
            referrerPolicy="strict-origin-when-cross-origin"
            sandbox="allow-scripts allow-same-origin allow-presentation allow-popups"
            allow="accelerometer; autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
          />
        ) : embedUrl ? (
          <button
            type="button"
            onClick={() => { setPlaying(true); onPlay?.(); }}
            className="absolute inset-0 flex min-h-[44px] w-full flex-col items-center justify-center gap-3 p-6 text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black"
            aria-label={`${t("learn.watch")}: ${lesson.title}`}
          >
            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-black text-white">
              <svg viewBox="0 0 24 24" className="h-7 w-7 fill-current" aria-hidden="true">
                <path d="M8 5v14l11-7z" />
              </svg>
            </span>
            <span className="max-w-md text-sm leading-6 text-gray-700 dark:text-gray-200">
              {t("learn.playHint")}
            </span>
          </button>
        ) : (
          <p className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm leading-6 text-gray-700 dark:text-gray-200">
            {t("learn.embedUnavailable")}
          </p>
        )}
      </div>
      <figcaption className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-4 text-sm text-gray-600 dark:text-gray-300">
        {parsed?.ok && (
          <a
            href={parsed.value.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold text-black underline-offset-4 hover:underline dark:text-white"
        >
            {t("learn.source")}
          </a>
        )}
      </figcaption>
    </figure>
  );
}
