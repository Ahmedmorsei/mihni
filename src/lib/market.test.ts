import { describe, expect, it } from "vitest";
import { averageRating, parseListingParams, validateListingInput, validateReviewInput } from "./market";

describe("parseListingParams", () => {
  it("keeps valid category and trims text", () => {
    expect(parseListingParams({ q: " سباك ", category: "Technical Trades", location: " الجيزة " })).toEqual({
      q: "سباك",
      category: "Technical Trades",
      location: "الجيزة",
    });
  });

  it("ignores unknown categories", () => {
    expect(parseListingParams({ category: "Health" }).category).toBe("");
  });
});

describe("validateListingInput", () => {
  const base = { title: "صيانة سباكة", description: "صيانة وتركيب جميع أعمال السباكة المنزلية.", category: "Technical Trades", extra: "" };

  it("accepts a valid listing", () => {
    expect(validateListingInput(base).ok).toBe(true);
  });

  it("rejects bad titles, descriptions, and categories", () => {
    expect(validateListingInput({ ...base, title: "ab" }).ok).toBe(false);
    expect(validateListingInput({ ...base, description: "قصير" }).ok).toBe(false);
    expect(validateListingInput({ ...base, category: "Health" }).ok).toBe(false);
  });
});

describe("validateReviewInput", () => {
  it("accepts ratings 1..5 with optional text", () => {
    expect(validateReviewInput(5, "ممتاز")).toEqual({ ok: true, value: { rating: 5, body: "ممتاز" } });
    expect(validateReviewInput(3, "")).toEqual({ ok: true, value: { rating: 3, body: null } });
  });

  it("rejects out-of-range ratings and long text", () => {
    expect(validateReviewInput(0, "").ok).toBe(false);
    expect(validateReviewInput(6, "").ok).toBe(false);
    expect(validateReviewInput(4, "a".repeat(501)).ok).toBe(false);
  });
});

describe("averageRating", () => {
  it("returns null without reviews", () => {
    expect(averageRating([])).toBeNull();
  });

  it("averages real ratings", () => {
    expect(averageRating([{ rating: 5 }, { rating: 3 }])).toBe(4);
  });
});
