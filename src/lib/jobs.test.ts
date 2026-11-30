import { describe, expect, it } from "vitest";
import { buildJobsHref, parseJobParams, validateJobInput } from "./jobs";

describe("parseJobParams", () => {
  it("keeps valid filters and trims text", () => {
    expect(parseJobParams({ q: "  مصمم ", type: "freelance", mode: "remote", location: " القاهرة " })).toEqual({
      q: "مصمم",
      jobType: "freelance",
      workMode: "remote",
      location: "القاهرة",
    });
  });

  it("ignores invalid enum values", () => {
    expect(parseJobParams({ type: "contract", mode: "anywhere" })).toEqual({
      q: "",
      jobType: "",
      workMode: "",
      location: "",
    });
  });
});

describe("buildJobsHref", () => {
  it("omits empty filters", () => {
    expect(buildJobsHref({ q: "", jobType: "", workMode: "", location: "" })).toBe("/opportunities");
    expect(buildJobsHref({ q: "مصمم", jobType: "daily", workMode: "", location: "" })).toContain("type=daily");
  });
});

describe("validateJobInput", () => {
  const base = {
    title: "مصمم واجهات",
    description: "نبحث عن مصمم واجهات لمشروع قصير مع فريق صغير.",
    jobType: "freelance",
    workMode: "remote",
    location: "",
  };

  it("accepts a valid remote job without location", () => {
    const result = validateJobInput(base);
    expect(result.ok).toBe(true);
  });

  it("requires location for onsite work", () => {
    expect(validateJobInput({ ...base, workMode: "onsite" }).ok).toBe(false);
  });

  it("rejects short titles and descriptions", () => {
    expect(validateJobInput({ ...base, title: "ab" }).ok).toBe(false);
    expect(validateJobInput({ ...base, description: "قصير" }).ok).toBe(false);
  });
});
