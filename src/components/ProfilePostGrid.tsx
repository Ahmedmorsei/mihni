"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { formatDate } from "@/lib/format";
import { fetchPostMedia } from "@/lib/postMedia";
import { pastelToneFor } from "@/components/PersonCard";

// Familiar 3-column post grid for a profile. Tiles show the post's
// first real image when it has one, otherwise a pastel text tile with
// the post's own words — never a stock/fake image. Tapping a tile
// jumps to the full post (with reactions/comments) below.

export type GridPost = { id: string; body: string; created_at: string };

export default function ProfilePostGrid({ posts }: { posts: GridPost[] }) {
  const { t, locale } = useLanguage();
  const [thumbs, setThumbs] = useState<Map<string, { url: string; alt: string }>>(
    new Map(),
  );

  useEffect(() => {
    let active = true;
    if (!posts.length) return;
    fetchPostMedia(
      supabase,
      posts.map((post) => post.id),
    )
      .then(({ byPost }) => {
        if (!active) return;
        const next = new Map<string, { url: string; alt: string }>();
        byPost.forEach((items, postId) => {
          if (items[0]) next.set(postId, { url: items[0].url, alt: items[0].altText });
        });
        setThumbs(next);
      })
      .catch(() => {
        // Media is additive; text tiles still render.
      });
    return () => {
      active = false;
    };
  }, [posts]);

  if (!posts.length) return null;

  return (
    <div>
      <h3 className="sr-only">{t("profileSocial.postGrid")}</h3>
      <ul className="grid grid-cols-3 gap-1.5 sm:gap-2">
        {posts.map((post) => {
          const thumb = thumbs.get(post.id);
          return (
            <li key={post.id}>
              <a
                href={`#post-${post.id}`}
                className={`relative block aspect-square overflow-hidden rounded-2xl ring-1 ring-border-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:ring-white/10 ${
                  thumb ? "bg-gray-100 dark:bg-night" : `${pastelToneFor(post.id)} dark:[background:rgba(255,255,255,0.06)]`
                }`}
                aria-label={post.body.slice(0, 80)}
              >
                {thumb ? (
                  // Signed URLs expire; bypass next/image caching.
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={thumb.url}
                    alt={thumb.alt}
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span className="flex h-full flex-col justify-between p-3 text-true-black dark:text-soft-white">
                    <span className="line-clamp-4 text-xs font-semibold leading-5 sm:text-sm sm:leading-6">
                      {post.body}
                    </span>
                    <span className="text-[11px] font-bold opacity-60">
                      {formatDate(locale, post.created_at)}
                    </span>
                  </span>
                )}
              </a>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
