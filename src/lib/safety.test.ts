import { describe, expect, it } from "vitest";
import { MAX_REPORT_DETAILS_LENGTH, validateReportInput } from "./safety";

describe("validateReportInput", () => {
  const valid = { targetType: "profile", reason: "spam", details: "" };

  it("accepts a valid report without details", () => {
    expect(validateReportInput(valid)).toBeNull();
  });

  it("accepts comment/quiz/poll/story targets (20261219211000)", () => {
    for (const targetType of ["comment", "quiz", "poll", "story"]) {
      expect(validateReportInput({ ...valid, targetType })).toBeNull();
    }
  });

  it("rejects an unknown target type", () => {
    expect(validateReportInput({ ...valid, targetType: "message" })).not.toBeNull();
  });

  it("rejects an unknown reason", () => {
    expect(validateReportInput({ ...valid, reason: "rude" })).not.toBeNull();
  });

  it("rejects details over the limit", () => {
    expect(
      validateReportInput({ ...valid, details: "x".repeat(MAX_REPORT_DETAILS_LENGTH + 1) }),
    ).not.toBeNull();
  });
});
