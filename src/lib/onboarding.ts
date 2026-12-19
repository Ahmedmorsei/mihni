// Onboarding checklist derived only from the signed-in user's real
// profile/content rows. A step is done when the underlying data
// exists; nothing is marked complete by visiting a page.

export type OnboardingInput = {
  fullName: string | null;
  username: string | null;
  avatarUrl: string | null;
  headline: string | null;
  bio: string | null;
  skillCount: number;
  postCount: number;
  followingCount: number;
};

export type OnboardingStepKey =
  | "identity"
  | "avatar"
  | "about"
  | "skill"
  | "post"
  | "follow";

export type OnboardingStep = {
  key: OnboardingStepKey;
  done: boolean;
  href: string;
};

const hasText = (value: string | null) => Boolean(value?.trim());

export function getOnboardingSteps(input: OnboardingInput): OnboardingStep[] {
  return [
    {
      key: "identity",
      done: hasText(input.fullName) && hasText(input.username),
      href: "/profile",
    },
    { key: "avatar", done: hasText(input.avatarUrl), href: "/profile" },
    {
      key: "about",
      done: hasText(input.headline) && hasText(input.bio),
      href: "/profile",
    },
    { key: "skill", done: input.skillCount > 0, href: "/profile" },
    { key: "post", done: input.postCount > 0, href: "/create" },
    { key: "follow", done: input.followingCount > 0, href: "/explore?tab=people" },
  ];
}

export function onboardingProgress(steps: readonly OnboardingStep[]): {
  done: number;
  total: number;
  percent: number;
  complete: boolean;
} {
  const done = steps.filter((step) => step.done).length;
  const total = steps.length;
  return {
    done,
    total,
    percent: total ? Math.round((done / total) * 100) : 0,
    complete: total > 0 && done === total,
  };
}
