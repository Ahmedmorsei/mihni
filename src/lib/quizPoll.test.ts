import { describe, expect, it } from "vitest";
import {
  allAnswered,
  buildAnswersPayload,
  groupQuizQuestions,
  isPollOpen,
  parseGradeResult,
  parsePollResults,
  pollPercent,
  type QuizOptionRow,
  type QuizQuestionRow,
} from "./quizPoll";

const questions: QuizQuestionRow[] = [
  { id: "q2", quiz_id: "quiz", position: 2, prompt: "second" },
  { id: "q1", quiz_id: "quiz", position: 1, prompt: "first" },
  { id: "q3", quiz_id: "quiz", position: 3, prompt: "incomplete" },
];
const options: QuizOptionRow[] = [
  { id: "o2", question_id: "q1", position: 2, label: "b" },
  { id: "o1", question_id: "q1", position: 1, label: "a" },
  { id: "o3", question_id: "q2", position: 1, label: "c" },
  { id: "o4", question_id: "q2", position: 2, label: "d" },
  { id: "o5", question_id: "q3", position: 1, label: "only" },
  { id: "o6", question_id: "unknown", position: 1, label: "orphan" },
];

describe("groupQuizQuestions", () => {
  it("orders questions/options and drops incomplete or orphan data", () => {
    const groups = groupQuizQuestions(questions, options);
    expect(groups.map((g) => g.question.id)).toEqual(["q1", "q2"]);
    expect(groups[0].options.map((o) => o.id)).toEqual(["o1", "o2"]);
  });
});

describe("answers payload", () => {
  const groups = groupQuizQuestions(questions, options);
  it("includes only valid answered pairs", () => {
    expect(buildAnswersPayload(groups, { q1: "o1", q2: "o1" })).toEqual({ q1: "o1" });
    expect(allAnswered(groups, { q1: "o1" })).toBe(false);
    expect(allAnswered(groups, { q1: "o1", q2: "o3" })).toBe(true);
  });
});

describe("parseGradeResult", () => {
  const valid = {
    attempt_id: "a1",
    score: 1,
    total: 2,
    results: [
      { question_id: "q1", is_correct: true, explanation: "why" },
      { question_id: "q2", is_correct: false, explanation: null },
    ],
  };
  it("accepts a well-formed RPC payload", () => {
    expect(parseGradeResult(valid)).toEqual({
      attemptId: "a1",
      score: 1,
      total: 2,
      results: [
        { questionId: "q1", isCorrect: true, explanation: "why" },
        { questionId: "q2", isCorrect: false, explanation: null },
      ],
    });
  });
  it("rejects mismatched totals and malformed rows", () => {
    expect(parseGradeResult({ ...valid, score: 3 })).toBeNull();
    expect(parseGradeResult({ ...valid, results: valid.results.slice(1) })).toBeNull();
    expect(parseGradeResult(null)).toBeNull();
    expect(parseGradeResult({ ...valid, total: 0, score: 0, results: [] })).toBeNull();
  });
});

describe("parsePollResults / pollPercent", () => {
  it("accepts aggregates that add up", () => {
    expect(
      parsePollResults({
        total: 3,
        my_option_id: "o1",
        options: [
          { option_id: "o1", votes: 2 },
          { option_id: "o2", votes: 1 },
        ],
      })
    ).toEqual({
      total: 3,
      myOptionId: "o1",
      options: [
        { optionId: "o1", votes: 2 },
        { optionId: "o2", votes: 1 },
      ],
    });
  });
  it("rejects aggregates that do not add up", () => {
    expect(
      parsePollResults({ total: 5, my_option_id: null, options: [{ option_id: "o1", votes: 1 }] })
    ).toBeNull();
  });
  it("never fabricates a percentage with zero votes", () => {
    expect(pollPercent(0, 0)).toBeNull();
    expect(pollPercent(1, 4)).toBe(25);
  });
});

describe("isPollOpen", () => {
  const now = new Date("2026-12-19T12:00:00Z");
  it("requires published and unexpired", () => {
    expect(isPollOpen({ status: "published", closes_at: null }, now)).toBe(true);
    expect(isPollOpen({ status: "draft", closes_at: null }, now)).toBe(false);
    expect(isPollOpen({ status: "published", closes_at: "2026-12-19T11:00:00Z" }, now)).toBe(false);
    expect(isPollOpen({ status: "published", closes_at: "not-a-date" }, now)).toBe(false);
  });
});
