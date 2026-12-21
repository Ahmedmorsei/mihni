import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  MAX_REPORT_DETAILS_LENGTH,
  REPORT_REASONS,
  REPORT_TARGET_TYPES,
  reportReasonLabels,
  validateReportInput,
} from "./safety";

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

  it("accepts series/lesson/post_media/project/skill_evidence targets", () => {
    for (const targetType of [
      "series",
      "lesson",
      "post_media",
      "project",
      "skill_evidence",
    ]) {
      expect(validateReportInput({ ...valid, targetType })).toBeNull();
    }
  });

  it("accepts the copyright reason", () => {
    expect(validateReportInput({ ...valid, reason: "copyright" })).toBeNull();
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

// The client lists must mirror the database checks exactly: a type or
// reason the DB allows but the client rejects is unreportable, and one
// the client offers but the DB rejects fails at insert time. Parse the
// latest migration that (re)defines each check and compare in order.
const migrationsDir = path.join(process.cwd(), "supabase", "migrations");

function latestCheckValues(constraint: string, column: string): string[] {
  const pattern = new RegExp(
    `${constraint} check \\(\\s*${column} in \\(([^)]*)\\)`,
  );
  let values: string[] | null = null;
  for (const name of readdirSync(migrationsDir).sort()) {
    if (!name.endsWith(".sql")) continue;
    const match = readFileSync(path.join(migrationsDir, name), "utf8").match(
      pattern,
    );
    if (match) {
      values = Array.from(match[1].matchAll(/'([a-z_]+)'/g), (m) => m[1]);
    }
  }
  if (!values) throw new Error(`no migration defines ${constraint}`);
  return values;
}

describe("safety lists mirror the database checks", () => {
  it("REPORT_TARGET_TYPES matches reports_target_type_check (14 types)", () => {
    const dbTypes = latestCheckValues("reports_target_type_check", "target_type");
    expect(dbTypes).toHaveLength(14);
    expect([...REPORT_TARGET_TYPES]).toEqual(dbTypes);
  });

  it("REPORT_REASONS matches reports_reason_check, copyright included", () => {
    const dbReasons = latestCheckValues("reports_reason_check", "reason");
    expect(dbReasons).toContain("copyright");
    expect([...REPORT_REASONS]).toEqual(dbReasons);
  });

  it("every reason has a non-empty Arabic label", () => {
    for (const reason of REPORT_REASONS) {
      expect(reportReasonLabels[reason]?.trim()).toBeTruthy();
    }
  });
});
