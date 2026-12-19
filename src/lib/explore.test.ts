import { describe, expect, it } from "vitest";
import {
  buildExploreHref,
  extractHashtags,
  isHashtagQuery,
  normalizeHashtag,
  parseExploreParams,
  rankHashtags,
} from "./explore";

describe("parseExploreParams", () => {
  it("normalizes tab and trims/clamps q", () => {
    expect(parseExploreParams({ q: "  design ", tab: "people" })).toEqual({
      q: "design",
      tab: "people",
    });
    expect(parseExploreParams({ tab: "bogus" })).toEqual({ q: "", tab: "all" });
    expect(parseExploreParams({ q: ["a", "b"] }).q).toBe("a");
    expect(parseExploreParams({ q: "x".repeat(150) }).q).toHaveLength(100);
  });

  it("builds shareable hrefs", () => {
    expect(buildExploreHref({ q: "", tab: "all" })).toBe("/explore");
    expect(buildExploreHref({ q: "#تصميم", tab: "tags" })).toContain("tab=tags");
  });
});

describe("hashtags", () => {
  it("extracts Arabic and Latin tags once per post", () => {
    expect(extractHashtags("شغل #تصميم و #Design و #تصميم تاني")).toEqual([
      "تصميم",
      "design",
    ]);
  });

  it("ignores glued, numeric-only, and too-short tags", () => {
    expect(extractHashtags("a#b #123 #x https://x.test/#frag")).toEqual([]);
  });

  it("normalizes and validates", () => {
    expect(normalizeHashtag("#Design")).toBe("design");
    expect(normalizeHashtag("##تصميم")).toBe("تصميم");
    expect(normalizeHashtag("#1")).toBeNull();
    expect(normalizeHashtag("two words")).toBeNull();
    expect(isHashtagQuery("#تصميم")).toBe(true);
    expect(isHashtagQuery("تصميم")).toBe(false);
  });

  it("ranks by real per-post counts with deterministic ties", () => {
    expect(
      rankHashtags(["#a1 #b1", "#a1", "#b1 #a1 #c1", "no tags"], 2),
    ).toEqual([
      { tag: "a1", count: 3 },
      { tag: "b1", count: 2 },
    ]);
    expect(rankHashtags([])).toEqual([]);
  });
});
