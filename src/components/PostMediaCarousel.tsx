"use client";

import { useEffect, useState } from "react";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { supabase } from "@/lib/supabaseClient";
import { fetchPostMedia, type PostMediaItem } from "@/lib/postMedia";
import ReportButton from "@/components/ReportButton";

// Accessible image carousel for a post. The track is internally LTR so the
// translate math is identical in Arabic RTL and English LTR; labels and
// the counter follow the active locale. Every slide carries the author's
// mandatory alt text (legacy pre-migration rows may have none yet and
// render alt="" rather than a fabricated description).
export default function PostMediaCarousel({
  items,
  showReport = false,
}: {
  items: PostMediaItem[];
  /**
   * Offer reporting the visible image (target_type='post_media').
   * Opt-in: only the standalone post page enables it, so feed cards
   * stay uncluttered. ReportButton hides itself for the owner.
   */
  showReport?: boolean;
}) {
  const { t } = useLanguage();
  const [index, setIndex] = useState(0);

  useEffect(() => {
    setIndex((current) => Math.min(current, Math.max(0, items.length - 1)));
  }, [items.length]);

  if (!items.length) return null;
  const multiple = items.length > 1;
  const go = (next: number) =>
    setIndex(((next % items.length) + items.length) % items.length);

  return (
    <div
      role="region"
      aria-roledescription="carousel"
      aria-label={t("media.carouselLabel")}
      className="mt-5 overflow-hidden rounded-[1.75rem] bg-canvas ring-1 ring-border-light dark:bg-canvas dark:ring-line"
    >
      <div dir="ltr" className="overflow-hidden">
        <div
          className="flex transition-transform duration-300 motion-reduce:transition-none"
          style={{ transform: `translateX(-${index * 100}%)` }}
        >
          {items.map((item, slide) => (
            <figure
              key={item.storagePath}
              role="group"
              aria-roledescription="slide"
              aria-label={`${slide + 1} / ${items.length}`}
              aria-hidden={slide !== index}
              className="w-full shrink-0"
            >
              {/* Signed URLs expire, so next/image optimization/caching is
                  deliberately bypassed with a plain img. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={item.url}
                alt={item.altText}
                width={item.width ?? undefined}
                height={item.height ?? undefined}
                loading={slide === 0 ? "eager" : "lazy"}
                draggable={false}
                className="max-h-[32rem] w-full object-contain"
                style={
                  item.width && item.height
                    ? { aspectRatio: `${item.width} / ${item.height}` }
                    : undefined
                }
              />
            </figure>
          ))}
        </div>
      </div>
      {multiple && (
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <button
            type="button"
            onClick={() => go(index - 1)}
            aria-label={t("media.previous")}
            className="inline-flex min-h-11 items-center rounded-full bg-canvas px-4 text-sm font-extrabold text-true-black ring-1 ring-border-light hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:bg-canvas dark:text-ink"
          >
            {t("media.previous")}
          </button>
          <span className="flex items-center gap-2">
            <span aria-live="polite" className="text-sm font-extrabold">
              <bdi>
                {index + 1} / {items.length}
              </bdi>
            </span>
            <span aria-hidden="true" className="flex gap-1.5">
              {items.map((item, slide) => (
                <span
                  key={item.storagePath}
                  className={`h-2 w-2 rounded-full ${slide === index ? "bg-true-black dark:bg-soft-white" : "bg-gray-300 dark:bg-gray-600"}`}
                />
              ))}
            </span>
          </span>
          <button
            type="button"
            onClick={() => go(index + 1)}
            aria-label={t("media.next")}
            className="inline-flex min-h-11 items-center rounded-full bg-canvas px-4 text-sm font-extrabold text-true-black ring-1 ring-border-light hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand dark:bg-canvas dark:text-ink"
          >
            {t("media.next")}
          </button>
        </div>
      )}
      {showReport && items[index] && (
        <div className="px-4 py-3">
          <ReportButton
            key={items[index].id}
            targetType="post_media"
            targetId={items[index].id}
            ownerId={items[index].ownerId}
          />
        </div>
      )}
    </div>
  );
}

/**
 * Client-side loader for server-rendered pages (public profile). Fetching
 * with the browser client means the viewer's session applies, so RLS
 * block enforcement holds for media rows and signed URLs alike — an
 * anonymous server fetch would bypass the block check. Failures render
 * nothing; the post text above stays visible.
 */
export function PostMediaForPost({ postId }: { postId: string }) {
  const [items, setItems] = useState<PostMediaItem[]>([]);
  useEffect(() => {
    let active = true;
    fetchPostMedia(supabase, [postId]).then(({ byPost }) => {
      if (active) setItems(byPost.get(postId) ?? []);
    });
    return () => {
      active = false;
    };
  }, [postId]);
  return <PostMediaCarousel items={items} />;
}
