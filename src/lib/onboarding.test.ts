import { describe, expect, it } from "vitest";
import { getOnboardingSteps, onboardingProgress } from "./onboarding";

const empty = {
  fullName: null,
  username: null,
  avatarUrl: null,
  headline: null,
  bio: null,
  skillCount: 0,
  postCount: 0,
  followingCount: 0,
};

describe("onboarding steps", () => {
  it("nothing is done for an empty profile", () => {
    const steps = getOnboardingSteps(empty);
    expect(steps.every((s) => !s.done)).toBe(true);
    expect(onboardingProgress(steps)).toEqual({
      done: 0,
      total: 6,
      percent: 0,
      complete: false,
    });
  });

  it("identity needs both name and username; about needs headline and bio", () => {
    const steps = getOnboardingSteps({
      ...empty,
      fullName: "Maha",
      headline: "Designer",
    });
    expect(steps.find((s) => s.key === "identity")?.done).toBe(false);
    expect(steps.find((s) => s.key === "about")?.done).toBe(false);
  });

  it("complete only when every real signal exists", () => {
    const steps = getOnboardingSteps({
      fullName: "Maha",
      username: "maha",
      avatarUrl: "https://example.test/a.png",
      headline: "Designer",
      bio: "Bio",
      skillCount: 1,
      postCount: 2,
      followingCount: 1,
    });
    expect(onboardingProgress(steps).complete).toBe(true);
    expect(onboardingProgress(steps).percent).toBe(100);
  });
});
