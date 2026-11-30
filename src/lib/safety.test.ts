import { describe, expect, it } from "vitest";
import { MAX_REPORT_DETAILS_LENGTH, validateReportInput } from "./safety";

describe("validateReportInput", () => {
  const valid = { targetType: "profile", reason: "spam", details: "" };

  it("accepts a valid report without details", () => {
    expect(validateReportInput(valid)).toBeNull();
  });

  it("rejects an unknown target type", () => {
    expect(validateReportInput({ ...valid, targetType: "comment" })).not.toBeNull();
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
