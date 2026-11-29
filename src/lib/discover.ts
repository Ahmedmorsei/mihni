import { availabilityStatuses, type AvailabilityStatus } from "@/lib/profileIdentity";

export const DISCOVER_PAGE_SIZE = 24;
export const MAX_DISCOVER_BATCHES = 50;

export const accountTypes = ["professional", "company"] as const;
export type AccountType = (typeof accountTypes)[number];

export type DiscoverParams = {
  q: string;
  skill: string;
  location: string;
  availability: AvailabilityStatus | "";
  accountType: AccountType | "";
  batches: number;
};

type RawParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

// Invalid URL parameters are normalized or safely ignored: availability and
// account type must match their allowlists, the skill must exist in the
// catalog, and the batch count is clamped to a valid range.
export function parseDiscoverParams(
  raw: RawParams,
  validSkillSlugs: readonly string[]
): DiscoverParams {
  const availabilityRaw = first(raw.availability);
  const accountTypeRaw = first(raw.account_type);
  const skillRaw = first(raw.skill).trim();
  const batchesRaw = Number.parseInt(first(raw.batches), 10);
  return {
    q: first(raw.q).trim().slice(0, 100),
    skill: validSkillSlugs.includes(skillRaw) ? skillRaw : "",
    location: first(raw.location).trim().slice(0, 120),
    availability: (availabilityStatuses as readonly string[]).includes(availabilityRaw)
      ? (availabilityRaw as AvailabilityStatus)
      : "",
    accountType: (accountTypes as readonly string[]).includes(accountTypeRaw)
      ? (accountTypeRaw as AccountType)
      : "",
    batches: Number.isFinite(batchesRaw)
      ? Math.min(Math.max(batchesRaw, 1), MAX_DISCOVER_BATCHES)
      : 1,
  };
}

// Builds a shareable /discover URL. Overrides let callers remove a single
// filter while preserving every other active filter.
export function buildDiscoverHref(
  params: DiscoverParams,
  overrides: Partial<DiscoverParams> = {}
): string {
  const merged = { ...params, ...overrides };
  const search = new URLSearchParams();
  if (merged.q) search.set("q", merged.q);
  if (merged.skill) search.set("skill", merged.skill);
  if (merged.location) search.set("location", merged.location);
  if (merged.availability) search.set("availability", merged.availability);
  if (merged.accountType) search.set("account_type", merged.accountType);
  if (merged.batches > 1) search.set("batches", String(merged.batches));
  const query = search.toString();
  return query ? `/discover?${query}` : "/discover";
}

// Escapes a user term for safe use inside a quoted PostgREST ilike pattern.
export function escapeIlikeTerm(term: string): string {
  return term
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/%/g, "\\%")
    .replace(/_/g, "\\_");
}

export function splitVisibleSkills<T>(
  skills: readonly T[],
  max = 3
): { visible: T[]; remaining: number } {
  return {
    visible: skills.slice(0, max),
    remaining: Math.max(skills.length - max, 0),
  };
}
