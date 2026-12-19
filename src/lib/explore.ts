// Unified Explore/Search domain logic: tabs, URL params, hashtags.
//
// Pure functions only. Hashtag counts are computed from real post
// bodies fetched by the page (recent posts); nothing here invents a
// trend, a count, or a suggestion.

export const EXPLORE_TABS = ["all", "people", "posts", "tags", "skills"] as const;
export type ExploreTab = (typeof EXPLORE_TABS)[number];

export type ExploreParams = { q: string; tab: ExploreTab };

type RawParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

export function parseExploreParams(raw: RawParams): ExploreParams {
  const tabRaw = first(raw.tab).trim();
  return {
    q: first(raw.q).trim().slice(0, 100),
    tab: (EXPLORE_TABS as readonly string[]).includes(tabRaw)
      ? (tabRaw as ExploreTab)
      : "all",
  };
}

export function buildExploreHref(params: ExploreParams): string {
  const search = new URLSearchParams();
  if (params.q) search.set("q", params.q);
  if (params.tab !== "all") search.set("tab", params.tab);
  const query = search.toString();
  return query ? `/explore?${query}` : "/explore";
}

// A hashtag is `#` followed by letters/numbers/underscore (Arabic or
// Latin), at least two characters, and not purely numeric. The `#`
// must not be glued to a preceding word character or another `#`, so
// URLs and "a#b" do not produce tags. Explicit ranges instead of
// unicode property escapes keep the ES5 build target happy.
const TAG_CHARS = "A-Za-z0-9_\\u0600-\\u06FF\\u0750-\\u077F\\u08A0-\\u08FF";
const HASHTAG_PATTERN = new RegExp(
  `(^|[^${TAG_CHARS}#\/])#([${TAG_CHARS}]{2,50})`,
  "g",
);
const TAG_ONLY_PATTERN = new RegExp(`^[${TAG_CHARS}]{2,50}$`);

export function extractHashtags(body: string): string[] {
  const tags: string[] = [];
  const seen = new Set<string>();
  HASHTAG_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = HASHTAG_PATTERN.exec(body)) !== null) {
    const tag = normalizeHashtag(match[2]);
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    tags.push(tag);
  }
  return tags;
}

/** Lowercases Latin, strips a leading `#`; null when not a valid tag. */
export function normalizeHashtag(value: string): string | null {
  const cleaned = value.trim().replace(/^#+/, "").toLocaleLowerCase();
  if (!TAG_ONLY_PATTERN.test(cleaned)) return null;
  if (/^[0-9]+$/.test(cleaned)) return null;
  return cleaned;
}

export type HashtagCount = { tag: string; count: number };

/**
 * Ranks hashtags by how many of the given real post bodies contain
 * them (one vote per post per tag). Ties break alphabetically so the
 * order is deterministic.
 */
export function rankHashtags(bodies: readonly string[], limit = 12): HashtagCount[] {
  const counts = new Map<string, number>();
  for (const body of bodies) {
    for (const tag of extractHashtags(body)) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag))
    .slice(0, Math.max(0, limit));
}

/** True when the search term is a hashtag query like `#تصميم`. */
export function isHashtagQuery(q: string): boolean {
  return q.trim().startsWith("#") && normalizeHashtag(q) !== null;
}
