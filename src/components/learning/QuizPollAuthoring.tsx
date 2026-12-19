"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import {
  dangerButtonClasses,
  inputClasses,
  secondaryButtonClasses,
} from "./formStyles";

type Activity = { id: string; title: string; status: string; kind: "quiz" | "poll" };
type DraftQuestion = { prompt: string; options: string[]; correct: number };

const labelClasses = "mb-1.5 block text-sm font-extrabold";
const primary =
  "inline-flex min-h-[44px] items-center rounded-full bg-black px-5 py-2 text-sm font-extrabold text-white disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black";

/**
 * Owner-only quiz/poll authoring for one lesson. New activities are saved
 * as drafts with their questions/options, then published explicitly.
 * Correct answers are write-only from the browser: is_correct has no
 * client SELECT grant and this component never requests it.
 */
export default function QuizPollAuthoring({ lessonId }: { lessonId: string }) {
  const { t } = useLanguage();
  const [activities, setActivities] = useState<Activity[] | null>(null);
  const [mode, setMode] = useState<"quiz" | "poll" | null>(null);
  const [title, setTitle] = useState("");
  const [questions, setQuestions] = useState<DraftQuestion[]>([
    { prompt: "", options: ["", ""], correct: 0 },
  ]);
  const [pollOptions, setPollOptions] = useState(["", ""]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data: userData } = await supabase.auth.getUser();
    const me = userData.user;
    if (!me) { setActivities([]); return; }
    const [quizzes, polls] = await Promise.all([
      supabase.from("quizzes").select("id,title,status").eq("lesson_id", lessonId).eq("owner_id", me.id).order("created_at"),
      supabase.from("polls").select("id,question,status").eq("lesson_id", lessonId).eq("owner_id", me.id).order("created_at"),
    ]);
    if (quizzes.error || polls.error) {
      setError(t("learn.activityError"));
      setActivities([]);
      return;
    }
    setError(null);
    setActivities([
      ...(quizzes.data ?? []).map((q) => ({ ...q, kind: "quiz" as const })),
      ...(polls.data ?? []).map((p) => ({ id: p.id, title: p.question, status: p.status, kind: "poll" as const })),
    ]);
  }, [lessonId, t]);

  useEffect(() => { void load(); }, [load]);

  async function createQuiz() {
    const valid = title.trim() && questions.every((q) =>
      q.prompt.trim() && q.options.length >= 2 && q.options.every((o) => o.trim()));
    if (!valid) { setError(t("learn.activityInvalid")); return; }
    setBusy(true); setError(null);
    const { data: userData } = await supabase.auth.getUser();
    const me = userData.user;
    if (!me) { setBusy(false); return; }
    const { data: quiz, error: quizError } = await supabase
      .from("quizzes")
      .insert({ owner_id: me.id, lesson_id: lessonId, title: title.trim(), status: "draft" })
      .select("id").single();
    if (quizError || !quiz) { setError(t("learn.activityError")); setBusy(false); return; }
    try {
      for (let qi = 0; qi < questions.length; qi++) {
        const q = questions[qi];
        const { data: question, error: qError } = await supabase
          .from("quiz_questions")
          .insert({ quiz_id: quiz.id, owner_id: me.id, position: qi + 1, prompt: q.prompt.trim() })
          .select("id").single();
        if (qError || !question) throw qError ?? new Error("question");
        const { error: oError } = await supabase.from("quiz_options").insert(
          q.options.map((label: string, oi: number) => ({
            question_id: question.id, owner_id: me.id, position: oi + 1,
            label: label.trim(), is_correct: oi === q.correct,
          })),
        );
        if (oError) throw oError;
      }
    } catch {
      const { error: rollbackError } = await supabase.from("quizzes").delete().eq("id", quiz.id);
      setError(t("learn.activityError"));
      if (rollbackError) await load();
      setBusy(false);
      return;
    }
    setMode(null); setTitle("");
    setQuestions([{ prompt: "", options: ["", ""], correct: 0 }]);
    setBusy(false);
    await load();
  }

  async function createPoll() {
    const valid = title.trim() && pollOptions.length >= 2 && pollOptions.every((o) => o.trim());
    if (!valid) { setError(t("learn.activityInvalid")); return; }
    setBusy(true); setError(null);
    const { data: userData } = await supabase.auth.getUser();
    const me = userData.user;
    if (!me) { setBusy(false); return; }
    const { data: poll, error: pollError } = await supabase
      .from("polls")
      .insert({ owner_id: me.id, lesson_id: lessonId, question: title.trim(), status: "draft" })
      .select("id").single();
    if (pollError || !poll) { setError(t("learn.activityError")); setBusy(false); return; }
    const { error: oError } = await supabase.from("poll_options").insert(
      pollOptions.map((label, oi) => ({
        poll_id: poll.id, owner_id: me.id, position: oi + 1, label: label.trim(),
      })),
    );
    if (oError) {
      const { error: rollbackError } = await supabase.from("polls").delete().eq("id", poll.id);
      setError(t("learn.activityError"));
      if (rollbackError) await load();
    } else {
      setMode(null); setTitle(""); setPollOptions(["", ""]);
    }
    setBusy(false);
    await load();
  }

  async function setStatus(activity: Activity, status: "draft" | "published") {
    setBusy(true); setError(null);
    const table = activity.kind === "quiz" ? "quizzes" : "polls";
    const { data, error: updateError } = await supabase.from(table).update({ status }).eq("id", activity.id).select("id");
    if (updateError || !data?.length) setError(t("learn.activityError"));
    setBusy(false);
    await load();
  }

  async function remove(activity: Activity) {
    if (!window.confirm(t("learn.deleteActivityConfirm"))) return;
    setBusy(true); setError(null);
    const table = activity.kind === "quiz" ? "quizzes" : "polls";
    const { data, error: deleteError } = await supabase.from(table).delete().eq("id", activity.id).select("id");
    if (deleteError || !data?.length) setError(t("learn.activityError"));
    setBusy(false);
    await load();
  }

  return (
    <div className="mt-5 rounded-3xl bg-ref-cream p-4 text-black dark:bg-night dark:text-white">
      <h4 className="font-extrabold">{t("learn.authoringTitle")}</h4>
      <p className="mt-1 text-sm leading-6 text-gray-700 dark:text-gray-300">{t("learn.authoringHint")}</p>
      {error && <p role="alert" className="mt-3 rounded-2xl bg-ref-pink/40 px-4 py-3 text-sm font-bold">{error}</p>}
      {activities === null ? (
        <p role="status" className="mt-3 text-sm">{t("learn.loadingActivities")}</p>
      ) : activities.length === 0 ? (
        <p className="mt-3 text-sm text-gray-600 dark:text-gray-300">{t("learn.noActivities")}</p>
      ) : (
        <ul className="mt-3 grid gap-2">
          {activities.map((activity) => (
            <li key={`${activity.kind}-${activity.id}`} className="flex flex-wrap items-center gap-2 rounded-2xl bg-white p-3 dark:bg-night-raised">
              <span className="min-w-0 flex-1 font-bold">
                {activity.kind === "quiz" ? t("learn.quizTitle") : t("learn.pollTitle")}: {activity.title}
                <span className="ms-2 rounded-full bg-ref-lavender px-2 py-0.5 text-xs text-black">
                  {activity.status === "published" ? t("learn.statusPublished") : activity.status === "removed" ? t("learn.statusRemoved") : t("learn.statusDraft")}
                </span>
              </span>
              {activity.status === "removed" ? null : activity.status === "published" ? (
                <button type="button" disabled={busy} className={secondaryButtonClasses} onClick={() => void setStatus(activity, "draft")}>{t("learn.unpublishActivity")}</button>
              ) : (
                <button type="button" disabled={busy} className={secondaryButtonClasses} onClick={() => void setStatus(activity, "published")}>{t("learn.publishActivity")}</button>
              )}
              <button type="button" disabled={busy} className={dangerButtonClasses} onClick={() => void remove(activity)}>{t("learn.deleteActivity")}</button>
            </li>
          ))}
        </ul>
      )}

      {mode === null ? (
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className={secondaryButtonClasses} onClick={() => setMode("quiz")}>{t("learn.newQuiz")}</button>
          <button type="button" className={secondaryButtonClasses} onClick={() => setMode("poll")}>{t("learn.newPoll")}</button>
        </div>
      ) : (
        <div className="mt-4 grid gap-4">
          <div>
            <label className={labelClasses} htmlFor={`activity-title-${lessonId}`}>
              {mode === "quiz" ? t("learn.quizTitleLabel") : t("learn.pollQuestionLabel")}
            </label>
            <input id={`activity-title-${lessonId}`} className={inputClasses} value={title} maxLength={mode === "quiz" ? 160 : 300} onChange={(e) => setTitle(e.target.value)} />
          </div>
          {mode === "quiz" ? questions.map((q, qi) => (
            <fieldset key={qi} className="grid gap-3 rounded-2xl bg-white p-4 dark:bg-night-raised">
              <div>
                <label className={labelClasses} htmlFor={`q-${lessonId}-${qi}`}>{t("learn.questionLabel")} {qi + 1}</label>
                <input id={`q-${lessonId}-${qi}`} className={inputClasses} value={q.prompt} maxLength={500}
                  onChange={(e) => setQuestions(questions.map((x, i) => i === qi ? { ...x, prompt: e.target.value } : x))} />
              </div>
              {q.options.map((option, oi) => (
                <div key={oi} className="flex flex-wrap items-end gap-2">
                  <div className="min-w-48 flex-1">
                    <label className={labelClasses} htmlFor={`o-${lessonId}-${qi}-${oi}`}>{t("learn.optionLabel")} {oi + 1}</label>
                    <input id={`o-${lessonId}-${qi}-${oi}`} className={inputClasses} value={option} maxLength={200}
                      onChange={(e) => setQuestions(questions.map((x, i) => i === qi ? { ...x, options: x.options.map((y, j) => j === oi ? e.target.value : y) } : x))} />
                  </div>
                  <label className="flex min-h-[44px] items-center gap-2 text-sm font-bold">
                    <input type="radio" name={`correct-${lessonId}-${qi}`} checked={q.correct === oi}
                      onChange={() => setQuestions(questions.map((x, i) => i === qi ? { ...x, correct: oi } : x))} />
                    {t("learn.correctOption")}
                  </label>
                  {q.options.length > 2 && (
                    <button type="button" className={secondaryButtonClasses}
                      onClick={() => setQuestions(questions.map((x, i) => i === qi ? { ...x, options: x.options.filter((_, j) => j !== oi), correct: oi < x.correct ? x.correct - 1 : oi === x.correct ? 0 : x.correct } : x))}>
                      {t("learn.remove")}
                    </button>
                  )}
                </div>
              ))}
              <div className="flex flex-wrap gap-2">
                {q.options.length < 6 && (
                  <button type="button" className={secondaryButtonClasses}
                    onClick={() => setQuestions(questions.map((x, i) => i === qi ? { ...x, options: [...x.options, ""] } : x))}>
                    {t("learn.addOption")}
                  </button>
                )}
                {questions.length > 1 && (
                  <button type="button" className={secondaryButtonClasses}
                    onClick={() => setQuestions(questions.filter((_, i) => i !== qi))}>
                    {t("learn.remove")} {t("learn.questionLabel")}
                  </button>
                )}
              </div>
            </fieldset>
          )) : pollOptions.map((option, oi) => (
            <div key={oi} className="flex flex-wrap items-end gap-2">
              <div className="min-w-48 flex-1">
                <label className={labelClasses} htmlFor={`p-${lessonId}-${oi}`}>{t("learn.optionLabel")} {oi + 1}</label>
                <input id={`p-${lessonId}-${oi}`} className={inputClasses} value={option} maxLength={120}
                  onChange={(e) => setPollOptions(pollOptions.map((x, i) => i === oi ? e.target.value : x))} />
              </div>
              {pollOptions.length > 2 && (
                <button type="button" className={secondaryButtonClasses}
                  onClick={() => setPollOptions(pollOptions.filter((_, i) => i !== oi))}>
                  {t("learn.remove")}
                </button>
              )}
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            {mode === "quiz" && questions.length < 20 && (
              <button type="button" className={secondaryButtonClasses}
                onClick={() => setQuestions([...questions, { prompt: "", options: ["", ""], correct: 0 }])}>
                {t("learn.addQuestion")}
              </button>
            )}
            {mode === "poll" && pollOptions.length < 6 && (
              <button type="button" className={secondaryButtonClasses}
                onClick={() => setPollOptions([...pollOptions, ""])}>
                {t("learn.addOption")}
              </button>
            )}
            <button type="button" disabled={busy} className={primary}
              onClick={() => void (mode === "quiz" ? createQuiz() : createPoll())}>
              {busy ? t("learn.saving") : t("learn.saveDraftActivity")}
            </button>
            <button type="button" disabled={busy} className={secondaryButtonClasses} onClick={() => setMode(null)}>
              {t("learn.cancel")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
