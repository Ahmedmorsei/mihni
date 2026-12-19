"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabaseClient";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import ReportButton from "@/components/ReportButton";
import {
  allAnswered,
  buildAnswersPayload,
  groupQuizQuestions,
  isPollOpen,
  parseGradeResult,
  parsePollResults,
  pollPercent,
  type GradeResult,
  type PollOptionRow,
  type PollResults,
  type PollRow,
  type QuizOptionRow,
  type QuizQuestionRow,
  type QuizRow,
} from "@/lib/quizPoll";

// Published quizzes/polls attached to one lesson.
//
// Safety contract: this component never selects is_correct or
// explanation (column grants deny them anyway); grading and poll
// aggregates come from the grade_quiz / cast_poll_vote / poll_results
// RPCs. If the quiz/poll migrations are not applied yet, every query
// errors and the section renders nothing -- the lesson page must not
// break or show a half-working quiz.

type QuizData = {
  quiz: QuizRow;
  groups: { question: QuizQuestionRow; options: QuizOptionRow[] }[];
};
type PollData = { poll: PollRow; options: PollOptionRow[]; results: PollResults | null };

const cardClass =
  "mt-6 rounded-[2rem] border border-black/5 bg-white/80 p-5 shadow-[0_14px_40px_rgba(80,72,58,0.07)] dark:border-white/10 dark:bg-night-raised sm:p-6";
const optionClass =
  "flex min-h-11 cursor-pointer items-center gap-3 rounded-2xl border border-gray-200 px-4 py-2.5 text-sm font-semibold has-[:checked]:border-black has-[:checked]:bg-ref-cream dark:border-gray-700 dark:has-[:checked]:border-white dark:has-[:checked]:bg-night";
const primaryBtn =
  "inline-flex min-h-11 items-center rounded-full bg-black px-5 py-2.5 text-sm font-extrabold text-white disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black dark:bg-white dark:text-black";

function QuizCard({ data, me }: { data: QuizData; me: string | null }) {
  const { t } = useLanguage();
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [result, setResult] = useState<GradeResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { quiz, groups } = data;

  async function submit() {
    if (!allAnswered(groups, selected)) {
      setError(t("learn.quizAnswerAll"));
      return;
    }
    setBusy(true);
    setError(null);
    const { data: rpcData, error: rpcError } = await supabase.rpc("grade_quiz", {
      p_quiz_id: quiz.id,
      p_answers: buildAnswersPayload(groups, selected),
    });
    setBusy(false);
    const parsed = rpcError ? null : parseGradeResult(rpcData);
    if (!parsed) {
      setError(
        rpcError?.message?.includes("rate_limited")
          ? t("learn.quizRateLimited")
          : t("learn.quizError")
      );
      return;
    }
    setResult(parsed);
  }

  const resultByQuestion = new Map(result?.results.map((r) => [r.questionId, r]) ?? []);

  return (
    <section className={cardClass} aria-label={quiz.title}>
      <p className="text-xs font-extrabold uppercase tracking-wide text-gray-500">
        {t("learn.quizTitle")}
      </p>
      <h3 className="mt-1 text-lg font-extrabold">{quiz.title}</h3>
      <ol className="mt-4 space-y-5">
        {groups.map(({ question, options }, index) => {
          const graded = resultByQuestion.get(question.id);
          return (
            <li key={question.id}>
              <p className="font-bold leading-7">
                {index + 1}. {question.prompt}
              </p>
              <div className="mt-2 space-y-2" role="radiogroup" aria-label={question.prompt}>
                {options.map((option) => (
                  <label key={option.id} className={optionClass}>
                    <input
                      type="radio"
                      name={`quiz-${quiz.id}-${question.id}`}
                      value={option.id}
                      checked={selected[question.id] === option.id}
                      disabled={busy || result !== null}
                      onChange={() =>
                        setSelected((prev) => ({ ...prev, [question.id]: option.id }))
                      }
                      className="h-4 w-4 shrink-0 accent-black"
                    />
                    <span>{option.label}</span>
                  </label>
                ))}
              </div>
              {graded && (
                <p
                  className={`mt-2 text-sm font-bold ${graded.isCorrect ? "text-emerald-700 dark:text-emerald-400" : "text-coral"}`}
                  role="status"
                >
                  {graded.isCorrect ? t("learn.quizCorrect") : t("learn.quizWrong")}
                  {graded.explanation ? (
                    <span className="block font-semibold text-gray-600 dark:text-gray-300">
                      {graded.explanation}
                    </span>
                  ) : null}
                </p>
              )}
            </li>
          );
        })}
      </ol>
      {error && (
        <p role="alert" className="mt-3 text-sm font-bold text-coral">
          {error}
        </p>
      )}
      <div className="mt-5 flex flex-wrap items-center gap-3">
        {result ? (
          <>
            <p className="text-base font-extrabold" role="status">
              {t("learn.quizScore")}: {result.score}/{result.total}
            </p>
            <button
              type="button"
              className={primaryBtn}
              onClick={() => {
                setResult(null);
                setSelected({});
                setError(null);
              }}
            >
              {t("learn.quizRetry")}
            </button>
          </>
        ) : me ? (
          <button type="button" className={primaryBtn} onClick={submit} disabled={busy}>
            {busy ? t("learn.quizGrading") : t("learn.quizSubmit")}
          </button>
        ) : (
          <Link href="/login" className={primaryBtn}>
            {t("learn.quizLogin")}
          </Link>
        )}
        {me && me !== quiz.owner_id && <ReportButton targetType="quiz" targetId={quiz.id} />}
      </div>
    </section>
  );
}

function PollCard({ data, me }: { data: PollData; me: string | null }) {
  const { t } = useLanguage();
  const [results, setResults] = useState<PollResults | null>(data.results);
  const [choice, setChoice] = useState<string | null>(data.results?.myOptionId ?? null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { poll, options } = data;
  const open = isPollOpen(poll);
  const votesByOption = new Map(results?.options.map((o) => [o.optionId, o.votes]) ?? []);
  const showResults = results !== null && (results.myOptionId !== null || !open);

  async function vote(optionId: string | null) {
    setBusy(true);
    setError(null);
    const { data: rpcData, error: rpcError } = await supabase.rpc("cast_poll_vote", {
      p_poll_id: poll.id,
      p_option_id: optionId,
    });
    setBusy(false);
    const parsed = rpcError ? null : parsePollResults(rpcData);
    if (!parsed) {
      setError(
        rpcError?.message?.includes("rate_limited")
          ? t("learn.pollRateLimited")
          : t("learn.pollError")
      );
      return;
    }
    setResults(parsed);
    setChoice(parsed.myOptionId);
  }

  return (
    <section className={cardClass} aria-label={poll.question}>
      <p className="text-xs font-extrabold uppercase tracking-wide text-gray-500">
        {t("learn.pollTitle")}
      </p>
      <h3 className="mt-1 text-lg font-extrabold">{poll.question}</h3>
      <div className="mt-4 space-y-2" role="radiogroup" aria-label={poll.question}>
        {options.map((option) => {
          const votes = votesByOption.get(option.id) ?? 0;
          const percent = results ? pollPercent(votes, results.total) : null;
          return (
            <label key={option.id} className={optionClass}>
              <input
                type="radio"
                name={`poll-${poll.id}`}
                value={option.id}
                checked={choice === option.id}
                disabled={busy || !open || !me}
                onChange={() => setChoice(option.id)}
                className="h-4 w-4 shrink-0 accent-black"
              />
              <span className="flex-1">{option.label}</span>
              {showResults && percent !== null && (
                <span className="text-xs font-extrabold text-gray-500">
                  {percent}% · {votes} {t("learn.pollVotes")}
                </span>
              )}
            </label>
          );
        })}
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm font-bold text-coral">
          {error}
        </p>
      )}
      <div className="mt-5 flex flex-wrap items-center gap-3">
        {!open ? (
          <p className="text-sm font-bold text-gray-500" role="status">
            {t("learn.pollClosed")}
            {results && results.total > 0 ? ` · ${results.total} ${t("learn.pollVotes")}` : ""}
          </p>
        ) : me ? (
          <>
            <button
              type="button"
              className={primaryBtn}
              disabled={busy || !choice || choice === results?.myOptionId}
              onClick={() => choice && vote(choice)}
            >
              {busy ? t("learn.pollVoting") : t("learn.pollVote")}
            </button>
            {results?.myOptionId && (
              <button
                type="button"
                className="text-sm font-bold text-gray-500 hover:text-coral disabled:opacity-50"
                disabled={busy}
                onClick={() => vote(null)}
              >
                {t("learn.pollRetract")}
              </button>
            )}
          </>
        ) : (
          <Link href="/login" className={primaryBtn}>
            {t("learn.pollLogin")}
          </Link>
        )}
        {me && me !== poll.owner_id && <ReportButton targetType="poll" targetId={poll.id} />}
      </div>
    </section>
  );
}

export default function QuizPollSection({ lessonId }: { lessonId: string }) {
  const [quizzes, setQuizzes] = useState<QuizData[]>([]);
  const [polls, setPolls] = useState<PollData[]>([]);
  const [me, setMe] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data: auth } = await supabase.auth.getUser();
    setMe(auth.user?.id ?? null);

    const { data: quizRows, error: quizError } = await supabase
      .from("quizzes")
      .select("id, owner_id, lesson_id, title, status")
      .eq("lesson_id", lessonId)
      .eq("status", "published");
    if (!quizError && quizRows?.length) {
      const loaded: QuizData[] = [];
      for (const quiz of quizRows as QuizRow[]) {
        const { data: questions, error: qError } = await supabase
          .from("quiz_questions")
          .select("id, quiz_id, position, prompt")
          .eq("quiz_id", quiz.id)
          .order("position", { ascending: true });
        if (qError || !questions?.length) continue;
        const { data: options, error: oError } = await supabase
          .from("quiz_options")
          .select("id, question_id, position, label")
          .in("question_id", questions.map((q) => q.id))
          .order("position", { ascending: true });
        if (oError || !options) continue;
        const groups = groupQuizQuestions(
          questions as QuizQuestionRow[],
          options as QuizOptionRow[]
        );
        // A published quiz with no complete question is corrupt data;
        // hide it rather than render a broken half.
        if (groups.length === questions.length) loaded.push({ quiz, groups });
      }
      setQuizzes(loaded);
    }

    const { data: pollRows, error: pollError } = await supabase
      .from("polls")
      .select("id, owner_id, lesson_id, question, status, closes_at")
      .eq("lesson_id", lessonId)
      .eq("status", "published");
    if (!pollError && pollRows?.length) {
      const loaded: PollData[] = [];
      for (const poll of pollRows as PollRow[]) {
        const { data: options, error: oError } = await supabase
          .from("poll_options")
          .select("id, poll_id, position, label")
          .eq("poll_id", poll.id)
          .order("position", { ascending: true });
        if (oError || !options || options.length < 2) continue;
        const { data: rpcData, error: rpcError } = await supabase.rpc("poll_results", {
          p_poll_id: poll.id,
        });
        loaded.push({
          poll,
          options: options as PollOptionRow[],
          results: rpcError ? null : parsePollResults(rpcData),
        });
      }
      setPolls(loaded);
    }
  }, [lessonId]);

  useEffect(() => {
    let cancelled = false;
    load().catch(() => {
      // Migrations not applied / offline: render nothing.
      if (!cancelled) {
        setQuizzes([]);
        setPolls([]);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [load]);

  if (quizzes.length === 0 && polls.length === 0) return null;
  return (
    <>
      {quizzes.map((data) => (
        <QuizCard key={data.quiz.id} data={data} me={me} />
      ))}
      {polls.map((data) => (
        <PollCard key={data.poll.id} data={data} me={me} />
      ))}
    </>
  );
}
