"use client";

import { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { postShareUrl } from "@/lib/posts";
import { ShareIcon } from "./icons";

// Share a post's public link: native share sheet when the browser
// offers one, clipboard copy otherwise. Guests can share too — the
// post page itself is public. Feedback is announced, never faked:
// "copied" shows only after the clipboard write actually resolves.
export default function SharePostButton({
  postId,
  className,
}: {
  postId: string;
  className?: string;
}) {
  const { t } = useLanguage();
  const [state, setState] = useState<"idle" | "copied" | "error">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    []
  );

  function flash(next: "copied" | "error") {
    setState(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setState("idle"), 3000);
  }

  async function share() {
    const url = postShareUrl(window.location.origin, postId);
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ url });
        return;
      } catch (error) {
        // User dismissed the share sheet: stay silent. Any other
        // failure falls through to the clipboard path.
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      flash("copied");
    } catch {
      flash("error");
    }
  }

  return (
    <span className="inline-flex items-center gap-2">
      <button
        type="button"
        onClick={share}
        className={
          className ??
          "inline-flex min-h-11 items-center gap-1.5 rounded-full bg-white/80 px-4 py-2 text-sm font-extrabold text-true-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:bg-true-black/40 dark:text-soft-white"
        }
      >
        <ShareIcon className="h-5 w-5" />
        {t("social.share")}
      </button>
      <span aria-live="polite" className="text-sm font-bold">
        {state === "copied" && t("social.shareCopied")}
        {state === "error" && <span className="text-coral">{t("social.shareError")}</span>}
      </span>
    </span>
  );
}
