// Quiz/poll domain logic (Phase 1E).
//
// Pure functions only. The answer key (quiz_options.is_correct) and
// explanations are never selected by the client -- column grants deny
// them -- so nothing in this file can grade locally. Grading happens in
// the grade_quiz() RPC; poll aggregates come from poll_results() /
// cast_poll_vote(). Parsers below treat RPC payloads as untrusted and
// return null on any shape mismatch so the UI hides instead of guessing.

export type QuizRow = {
  id: string;
  owner_id: string;
  lesson_id: string | null;
  title: string;
  status: "draft" | "published" | "removed";
};

export type QuizQuestionRow = {
  id: string;
  quiz_id: string;
  position: number;
  prompt: string;
};

export type QuizOptionRow = {
  id: string;
  question_id: string;
  position: number;
  label: string;
};

export type PollRow = {
  id: string;
  owner_id: string;
  lesson_id: string | null;
  question: string;
  status: "draft" | "published" | "removed";
  closes_at: string | null;
};

export type PollOptionRow = {
  id: string;
  poll_id: string;
  position: number;
  label: string;
};

export type GradeResult = {
  attemptId: string;
  score: number;
  total: number;
  results: { questionId: string; isCorrect: boolean; explanation: string | null }[];
};

export type PollResults = {
  total: number;
  myOptionId: string | null;
  options: { optionId: string; votes: number }[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

export function parseGradeResult(value: unknown): GradeResult | null {
  if (!isRecord(value)) return null;
  const { attempt_id, score, total, results } = value;
  if (typeof attempt_id !== "string" || !attempt_id) return null;
  if (!isNonNegativeInt(score) || !isNonNegativeInt(total) || total === 0) return null;
  if (score > total || !Array.isArray(results)) return null;
  const parsed: GradeResult["results"] = [];
  for (const item of results) {
    if (!isRecord(item)) return null;
    if (typeof item.question_id !== "string" || typeof item.is_correct !== "boolean") {
      return null;
    }
    if (item.explanation !== null && typeof item.explanation !== "string") return null;
    parsed.push({
      questionId: item.question_id,
      isCorrect: item.is_correct,
      explanation: item.explanation,
    });
  }
  if (parsed.length !== total) return null;
  return { attemptId: attempt_id, score, total, results: parsed };
}

export function parsePollResults(value: unknown): PollResults | null {
  if (!isRecord(value)) return null;
  const { total, my_option_id, options } = value;
  if (!isNonNegativeInt(total) || !Array.isArray(options)) return null;
  if (my_option_id !== null && typeof my_option_id !== "string") return null;
  const parsed: PollResults["options"] = [];
  let sum = 0;
  for (const item of options) {
    if (!isRecord(item)) return null;
    if (typeof item.option_id !== "string" || !isNonNegativeInt(item.votes)) return null;
    parsed.push({ optionId: item.option_id, votes: item.votes });
    sum += item.votes;
  }
  // Aggregates must add up; a mismatch means we cannot trust the payload.
  if (sum !== total) return null;
  return { total, myOptionId: my_option_id, options: parsed };
}

/**
 * Real vote share, or null when nobody voted -- the UI shows no
 * percentage instead of a fabricated 0%.
 */
export function pollPercent(votes: number, total: number): number | null {
  if (total <= 0) return null;
  return Math.round((votes / total) * 100);
}

export function isPollOpen(poll: Pick<PollRow, "status" | "closes_at">, now = new Date()): boolean {
  if (poll.status !== "published") return false;
  if (!poll.closes_at) return true;
  const closes = new Date(poll.closes_at).getTime();
  return Number.isFinite(closes) && closes > now.getTime();
}

/** Questions with their options, in authored order. Options without a
 * known question and questions without options are dropped: a published
 * quiz is guarded server-side, so either means corrupt data. */
export function groupQuizQuestions(
  questions: QuizQuestionRow[],
  options: QuizOptionRow[]
): { question: QuizQuestionRow; options: QuizOptionRow[] }[] {
  const byQuestion = new Map<string, QuizOptionRow[]>();
  for (const option of options) {
    const list = byQuestion.get(option.question_id) ?? [];
    list.push(option);
    byQuestion.set(option.question_id, list);
  }
  return [...questions]
    .sort((a, b) => a.position - b.position)
    .map((question) => ({
      question,
      options: (byQuestion.get(question.id) ?? []).sort((a, b) => a.position - b.position),
    }))
    .filter((group) => group.options.length >= 2);
}

/** Answers payload for grade_quiz(): only questions the learner actually
 * answered, mapped to option ids that belong to those questions. */
export function buildAnswersPayload(
  groups: { question: QuizQuestionRow; options: QuizOptionRow[] }[],
  selected: Record<string, string>
): Record<string, string> {
  const payload: Record<string, string> = {};
  for (const { question, options } of groups) {
    const choice = selected[question.id];
    if (choice && options.some((option) => option.id === choice)) {
      payload[question.id] = choice;
    }
  }
  return payload;
}

export function allAnswered(
  groups: { question: QuizQuestionRow }[],
  selected: Record<string, string>
): boolean {
  return groups.length > 0 && groups.every((g) => Boolean(selected[g.question.id]));
}
