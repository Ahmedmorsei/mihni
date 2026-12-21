"use client";

import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/lib/auth/AuthContext";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import { supabase } from "@/lib/supabaseClient";
import { normalizeSearchText } from "@/lib/learning";
import {
  MAX_INTERESTS,
  isMissingTableError,
  validateTopic,
} from "@/lib/learningSpace";
import { useInterests } from "./useInterests";
import Spinner from "@/components/Spinner";

// Learning interests editor (Settings + optional Onboarding section).
// Interests are private rows in user_interests; add/remove apply
// immediately (optimistic, reverted on error). Suggestions come only
// from real data: skill names/categories and categories of published
// learning series — nothing is invented when those tables are empty.
// When the learning-space migration is not applied yet the editor
// degrades honestly to the "unavailable" note instead of a dead form.

const MAX_SUGGESTIONS = 18;

function fold(value: string): string {
  return normalizeSearchText(value).replace(/ة/g, "ه");
}

export default function InterestsEditor({
  titleKey = "interests.title",
}: {
  titleKey?: string;
}) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const { status, topics, reload } = useInterests();
  // Optimistic copy; null means "mirror the loaded rows".
  const [local, setLocal] = useState<string[] | null>(null);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState(false);
  const [becameUnavailable, setBecameUnavailable] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>([]);

  const chosen = local ?? topics;
  const atLimit = chosen.length >= MAX_INTERESTS;

  // Real suggestions only: skills (name + category) and published
  // series categories. Failures just leave the list empty.
  useEffect(() => {
    if (status !== "ready") return;
    let live = true;
    void (async () => {
      const [skillsResult, seriesResult] = await Promise.all([
        supabase.from("skills").select("name,category").order("name").limit(200),
        supabase
          .from("content_series")
          .select("category")
          .eq("status", "published")
          .limit(200),
      ]);
      if (!live) return;
      const seen = new Set<string>();
      const pool: string[] = [];
      const push = (raw: unknown) => {
        if (typeof raw !== "string") return;
        const value = raw.trim().replace(/\s+/g, " ");
        if (!value || value.length > 80) return;
        const key = fold(value);
        if (seen.has(key)) return;
        seen.add(key);
        pool.push(value);
      };
      for (const row of skillsResult.data ?? []) {
        push(row.name);
        push(row.category);
      }
      for (const row of seriesResult.data ?? []) push(row.category);
      setSuggestions(pool);
    })();
    return () => {
      live = false;
    };
  }, [status]);

  const visibleSuggestions = useMemo(() => {
    const chosenKeys = new Set(chosen.map(fold));
    const query = fold(input);
    return suggestions
      .filter((suggestion) => !chosenKeys.has(fold(suggestion)))
      .filter((suggestion) => !query || fold(suggestion).includes(query))
      .slice(0, MAX_SUGGESTIONS);
  }, [suggestions, chosen, input]);

  async function add(raw: string) {
    if (!user || busy || atLimit) return;
    const validated = validateTopic(raw);
    if (!validated.ok) return;
    const topic = validated.value;
    if (chosen.some((existing) => fold(existing) === fold(topic))) {
      setInput("");
      return;
    }
    const previous = chosen;
    setLocal([topic, ...previous]);
    setInput("");
    setBusy(topic);
    setActionError(false);
    const { error } = await supabase
      .from("user_interests")
      .insert({ user_id: user.id, topic });
    setBusy(null);
    if (error) {
      setLocal(previous);
      if (isMissingTableError(error)) setBecameUnavailable(true);
      else setActionError(true);
    }
  }

  async function remove(topic: string) {
    if (!user || busy) return;
    const previous = chosen;
    setLocal(previous.filter((existing) => existing !== topic));
    setBusy(topic);
    setActionError(false);
    const { error } = await supabase
      .from("user_interests")
      .delete()
      .eq("user_id", user.id)
      .eq("topic", topic);
    setBusy(null);
    if (error) {
      setLocal(previous);
      if (isMissingTableError(error)) setBecameUnavailable(true);
      else setActionError(true);
    }
  }

  if (status === "guest") return null;

  return (
    <section
      aria-labelledby="interests-editor-title"
      className="mt-5 rounded-[18px] border border-line bg-surface p-5 shadow-card sm:p-6"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="interests-editor-title" className="text-lg font-extrabold">
          {t(titleKey)}
        </h2>
        {status === "ready" && !becameUnavailable && (
          <span className="text-sm font-extrabold tabular-nums text-ink-2">
            {chosen.length}/{MAX_INTERESTS}
          </span>
        )}
      </div>
      <p className="mt-1 text-sm leading-7 text-ink-2">{t("interests.subtitle")}</p>

      {status === "loading" ? (
        <div className="flex min-h-24 items-center justify-center" aria-busy="true">
          <Spinner className="h-6 w-6 text-brand" />
        </div>
      ) : status === "unavailable" || becameUnavailable ? (
        <p className="mt-4 rounded-[12px] bg-canvas px-4 py-3 text-sm font-semibold text-ink-2">
          {t("interests.unavailable")}
        </p>
      ) : status === "error" ? (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <p role="alert" className="text-sm font-bold text-coral-text">
            {t("interests.error")}
          </p>
          <button
            type="button"
            onClick={reload}
            className="min-h-11 rounded-full bg-true-black px-5 text-sm font-extrabold text-soft-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
          >
            {t("learn.retry")}
          </button>
        </div>
      ) : (
        <>
          {chosen.length ? (
            <ul className="mt-4 flex flex-wrap gap-2">
              {chosen.map((topic) => (
                <li
                  key={topic}
                  className="inline-flex min-h-11 items-center gap-1 rounded-full bg-brand-soft py-1 pe-1.5 ps-4 text-sm font-extrabold text-ink ring-1 ring-line"
                >
                  <span>{topic}</span>
                  <button
                    type="button"
                    onClick={() => void remove(topic)}
                    disabled={busy !== null}
                    aria-label={`${t("interests.remove")}: ${topic}`}
                    className="flex h-8 w-8 items-center justify-center rounded-full text-base leading-none transition hover:bg-surface disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                  >
                    <span aria-hidden="true">×</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-sm font-semibold text-ink-2">
              {t("interests.empty")}
            </p>
          )}

          {atLimit ? (
            <p role="status" className="mt-4 text-sm font-bold text-ink-2">
              {t("interests.limit")}
            </p>
          ) : (
            <form
              className="mt-4 flex gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                void add(input);
              }}
            >
              <label htmlFor="interests-editor-input" className="sr-only">
                {t("interests.placeholder")}
              </label>
              <input
                id="interests-editor-input"
                type="text"
                value={input}
                onChange={(event) => setInput(event.target.value)}
                placeholder={t("interests.placeholder")}
                maxLength={80}
                autoComplete="off"
                className="min-h-11 min-w-0 flex-1 rounded-full border border-line bg-canvas px-4 text-sm font-semibold text-ink placeholder:text-ink-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              />
              <button
                type="submit"
                disabled={busy !== null || !input.trim()}
                className="min-h-11 shrink-0 rounded-full bg-true-black px-5 text-sm font-extrabold text-soft-white disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              >
                {t("interests.add")}
              </button>
            </form>
          )}

          {!atLimit && visibleSuggestions.length > 0 && (
            <div className="mt-5">
              <h3 className="text-sm font-extrabold text-ink-2">
                {t("interests.suggestions")}
              </h3>
              <ul className="mt-2 flex flex-wrap gap-2">
                {visibleSuggestions.map((suggestion) => (
                  <li key={suggestion}>
                    <button
                      type="button"
                      onClick={() => void add(suggestion)}
                      disabled={busy !== null}
                      aria-label={`${t("interests.add")}: ${suggestion}`}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-canvas px-4 py-1.5 text-sm font-bold text-ink ring-1 ring-line transition hover:bg-brand-soft disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                    >
                      <span aria-hidden="true">+</span>
                      {suggestion}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {actionError && (
            <p role="alert" className="mt-4 text-sm font-bold text-coral-text">
              {t("interests.error")}
            </p>
          )}
        </>
      )}
    </section>
  );
}
