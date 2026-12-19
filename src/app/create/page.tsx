"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabaseClient";
import Spinner from "@/components/Spinner";
import { MAX_POST_LENGTH, validatePostBody } from "@/lib/posts";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { BookIcon, CarouselIcon, CompassIcon, MessageIcon, PlaySeriesIcon } from "@/components/icons";

// Create hub: every option is named with what it publishes and where it
// goes. Post is composed inline; opportunity/service/request open their
// real forms; lesson series are honestly marked coming soon (disabled,
// not a link). Guests see the same named options plus a sign-in state
// instead of being bounced to login without context.
type AuthState = "loading" | "guest" | "incomplete" | "ready";

export default function CreatePage() {
  const { t, locale } = useLanguage();
  const [authState, setAuthState] = useState<AuthState>("loading");
  const [username, setUsername] = useState<string | null>(null);
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [published, setPublished] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      const { data: { user } } = await supabase.auth.getUser();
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
    return () => { active = false; };
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const validation = validatePostBody(body);
    if (!validation.ok) {
      setError(validation.error === "empty" ? t("create.writeFirst") : `${t("create.tooLong")} (${MAX_POST_LENGTH} ${t("create.chars")})`);
      return;
    }
    setSubmitting(true);
    setError(null);
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      setSubmitting(false);
      setAuthState("guest");
      return;
    }
    const { error: insertError } = await supabase
      .from("posts")
      .insert({ author_id: user.id, body: validation.value });
    setSubmitting(false);
    if (insertError) {
      setError(t("create.publishError"));
      return;
    }
    setPublished(true);
  }

  const guestHref = (href: string) =>
    authState === "guest" ? `/login?redirectTo=${encodeURIComponent(href)}` : href;

  const options = [
    { key: "job", href: guestHref("/create/job"), title: t("create.jobTitle"), text: t("create.jobText"), icon: <CompassIcon />, style: "bg-ref-cream dark:bg-coral/10" },
    { key: "service", href: guestHref("/create/service"), title: t("create.serviceTitle"), text: t("create.serviceText"), icon: <CarouselIcon />, style: "bg-ref-mint dark:bg-turquoise/10" },
    { key: "request", href: guestHref("/create/request"), title: t("create.requestTitle"), text: t("create.requestText"), icon: <MessageIcon />, style: "bg-ref-lavender dark:bg-purple/15" },
  ] as const;

  const trimmedLength = body.trim().length;
  const publishDisabled = submitting || trimmedLength === 0 || trimmedLength > MAX_POST_LENGTH;

  return (
    <div dir={locale === "ar" ? "rtl" : "ltr"} className="mx-auto my-4 max-w-3xl rounded-[2.5rem] bg-white px-4 py-10 shadow-[0_24px_80px_rgba(70,85,110,0.20)] sm:my-8 sm:px-8 sm:py-12 dark:bg-night-raised">
      <p className="text-sm font-extrabold text-gray-600 dark:text-gray-300">{t("create.eyebrow")}</p>
      <h1 className="mt-2 text-3xl font-extrabold">{t("create.title")}</h1>
      <p className="mt-2 leading-7 text-gray-600 dark:text-gray-300">{t("create.subtitle")}</p>

      <ul aria-label={t("create.optionsLabel")} className="mt-7 grid gap-3 sm:grid-cols-2">
        <li>
          <article aria-current="true" className="h-full rounded-[1.75rem] bg-ref-sky p-5 ring-2 ring-true-black dark:bg-primary/15 dark:ring-soft-white">
            <span aria-hidden="true" className="flex h-11 w-11 items-center justify-center rounded-full bg-white/85 text-true-black dark:bg-true-black/40 dark:text-soft-white"><BookIcon /></span>
            <h2 className="mt-3 font-extrabold">{t("create.postTitle")}</h2>
            <p className="mt-1 text-sm leading-6 text-gray-700 dark:text-gray-200">{t("create.postText")}</p>
            <span className="mt-2 inline-block rounded-full bg-true-black px-2.5 py-0.5 text-xs font-extrabold text-soft-white">{t("create.selected")}</span>
          </article>
        </li>
        {options.map((option) => (
          <li key={option.key}>
            <Link href={option.href} className={`mihni-card block h-full rounded-[1.75rem] p-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${option.style}`}>
              <span aria-hidden="true" className="flex h-11 w-11 items-center justify-center rounded-full bg-white/85 text-true-black dark:bg-true-black/40 dark:text-soft-white">{option.icon}</span>
              <span className="mt-3 block font-extrabold">{option.title}</span>
              <span className="mt-1 block text-sm leading-6 text-gray-700 dark:text-gray-200">{option.text}</span>
            </Link>
          </li>
        ))}
        <li>
          <article className="h-full rounded-[1.75rem] bg-ref-lavender/60 p-5 opacity-80 dark:bg-purple/10">
            <span aria-hidden="true" className="flex h-11 w-11 items-center justify-center rounded-full bg-white/85 text-true-black dark:bg-true-black/40 dark:text-soft-white"><PlaySeriesIcon /></span>
            <h2 className="mt-3 font-extrabold">{t("create.seriesTitle")}</h2>
            <p className="mt-1 text-sm leading-6 text-gray-700 dark:text-gray-200">{t("create.seriesText")}</p>
            <span className="mt-2 inline-block rounded-full bg-white/85 px-2.5 py-0.5 text-xs font-extrabold text-gray-700 ring-1 ring-border-light dark:bg-true-black/40 dark:text-gray-200">{t("create.seriesSoon")}</span>
          </article>
        </li>
      </ul>

      {authState === "loading" ? (
        <p role="status" className="mt-8 flex items-center gap-3 text-sm font-semibold text-gray-600 dark:text-gray-300">
          <Spinner className="h-5 w-5 text-primary" /> {t("create.loading")}
        </p>
      ) : published ? (
        <div role="status" className="mt-8 rounded-[1.75rem] bg-ref-mint p-6 dark:bg-turquoise/10">
          <h2 className="text-lg font-extrabold">{t("create.publishedTitle")}</h2>
          <p className="mt-1 leading-7 text-gray-700 dark:text-gray-200">{t("create.publishedText")}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {username && (
              <Link href={`/pro/${encodeURIComponent(username)}`} className="inline-flex min-h-12 items-center rounded-full bg-true-black px-6 font-extrabold text-soft-white hover:bg-ref-pink hover:text-true-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                {t("create.viewProfile")}
              </Link>
            )}
            <button type="button" onClick={() => { setPublished(false); setBody(""); }} className="inline-flex min-h-12 items-center rounded-full bg-white/85 px-6 font-extrabold text-true-black ring-1 ring-border-light hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:bg-true-black/40 dark:text-soft-white">
              {t("create.createAnother")}
            </button>
          </div>
        </div>
      ) : authState === "guest" ? (
        <div className="mt-8 rounded-[1.75rem] bg-ref-cream p-6 dark:bg-coral/10">
          <h2 className="text-lg font-extrabold">{t("create.guestTitle")}</h2>
          <p className="mt-1 leading-7 text-gray-700 dark:text-gray-200">{t("create.guestText")}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/login?redirectTo=%2Fcreate" className="inline-flex min-h-12 items-center rounded-full bg-true-black px-6 font-extrabold text-soft-white hover:bg-ref-pink hover:text-true-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
              {t("create.guestCta")}
            </Link>
            <Link href="/signup" className="inline-flex min-h-12 items-center rounded-full bg-white/85 px-6 font-extrabold text-true-black ring-1 ring-border-light hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:bg-true-black/40 dark:text-soft-white">
              {t("create.guestSignup")}
            </Link>
          </div>
        </div>
      ) : authState === "incomplete" ? (
        <div className="mt-8 rounded-[1.75rem] bg-ref-cream p-6 dark:bg-coral/10">
          <h2 className="text-lg font-extrabold">{t("create.incompleteTitle")}</h2>
          <p className="mt-1 leading-7 text-gray-700 dark:text-gray-200">{t("create.incompleteText")}</p>
          <Link href="/profile" className="mt-4 inline-flex min-h-12 items-center rounded-full bg-true-black px-6 font-extrabold text-soft-white hover:bg-ref-pink hover:text-true-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
            {t("create.incompleteCta")}
          </Link>
        </div>
      ) : (
        <form onSubmit={submit} className="mt-8">
          <label htmlFor="post-body" className="text-sm font-extrabold">{t("create.postLabel")}</label>
          <textarea
            id="post-body"
            value={body}
            onChange={(event) => setBody(event.target.value)}
            rows={5}
            maxLength={MAX_POST_LENGTH + 50}
            placeholder={t("create.postPlaceholder")}
            aria-describedby="post-body-hint"
            className="mt-2 w-full rounded-[1.5rem] border border-gray-300 bg-white p-4 leading-7 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:border-gray-700 dark:bg-night"
          />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
            <span id="post-body-hint" aria-live="polite" className="text-sm font-semibold text-gray-600 dark:text-gray-300">
              {trimmedLength} / {MAX_POST_LENGTH} {t("create.chars")}
              {trimmedLength === 0 ? ` — ${t("create.writeFirst")}` : ""}
            </span>
            <button type="submit" disabled={publishDisabled} className="inline-flex min-h-12 items-center rounded-full bg-true-black px-7 font-extrabold text-soft-white transition hover:bg-ref-pink hover:text-true-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-true-black disabled:hover:text-soft-white">
              {submitting ? t("create.publishing") : t("create.publish")}
            </button>
          </div>
          {error && <p role="alert" className="mt-3 rounded-2xl bg-pastel-pink px-4 py-3 text-sm font-bold text-true-black dark:bg-coral/20 dark:text-soft-white">{error}</p>}
        </form>
      )}
    </div>
  );
}
