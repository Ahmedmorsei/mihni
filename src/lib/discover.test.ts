import { describe, expect, it } from "vitest";
import {
  buildDiscoverHref,
  escapeIlikeTerm,
  parseDiscoverParams,
  splitVisibleSkills,
} from "./discover";

const slugs = ["web-development", "plumbing"];

describe("parseDiscoverParams", () => {
  it("keeps valid parameters", () => {
    const params = parseDiscoverParams(
      {
        q: "  Ahmed ",
        skill: "plumbing",
        location: "القاهرة",
        availability: "available",
        account_type: "company",
        batches: "2",
      },
      slugs
    );
    expect(params).toEqual({
      q: "Ahmed",
      skill: "plumbing",
      location: "القاهرة",
      availability: "available",
      accountType: "company",
      batches: 2,
    });
  });

  it("ignores invalid availability, account type, and skill values", () => {
    const params = parseDiscoverParams(
      { availability: "online", account_type: "admin", skill: "unknown" },
      slugs
    );
    expect(params.availability).toBe("");
    expect(params.accountType).toBe("");
    expect(params.skill).toBe("");
  });

  it("clamps the batch count to a valid range", () => {
    expect(parseDiscoverParams({ batches: "0" }, slugs).batches).toBe(1);
    expect(parseDiscoverParams({ batches: "999" }, slugs).batches).toBe(50);
    expect(parseDiscoverParams({ batches: "abc" }, slugs).batches).toBe(1);
  });
});

describe("buildDiscoverHref", () => {
  it("preserves other filters when one is removed", () => {
    const params = parseDiscoverParams(
      { q: "Ahmed", skill: "plumbing", availability: "busy", batches: "3" },
      slugs
    );
    expect(buildDiscoverHref(params, { skill: "", batches: 1 })).toBe(
      "/discover?q=Ahmed&availability=busy"
    );
  });

  it("returns the bare path when no filters are active", () => {
    const params = parseDiscoverParams({}, slugs);
    expect(buildDiscoverHref(params)).toBe("/discover");
  });
});

describe("escapeIlikeTerm", () => {
  it("escapes ilike wildcards and quotes", () => {
    expect(escapeIlikeTerm('a%b_c"d')).toBe('a\\%b\\_c\\"d');
  });
});

describe("splitVisibleSkills", () => {
  it("shows at most 3 skills and counts the actual remainder", () => {
    const { visible, remaining } = splitVisibleSkills(["a", "b", "c", "d", "e"]);
    expect(visible).toEqual(["a", "b", "c"]);
    expect(remaining).toBe(2);
  });

  it("handles profiles without skills", () => {
    expect(splitVisibleSkills([])).toEqual({ visible: [], remaining: 0 });
  });
});
