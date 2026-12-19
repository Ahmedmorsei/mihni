import { describe, expect, it } from "vitest";
import {
  nextReaction,
  parseFollowCounts,
  parseFollowList,
  parsePostSocialCounts,
  validateCommentBody,
} from "./social";

describe("parsePostSocialCounts", () => {
  const valid = {
    reactions: { like: 2, insightful: 1, support: 0, total: 3 },
    comment_count: 4,
    my_reaction: "like",
    my_saved: true,
  };
  it("accepts well-formed aggregates", () => {
    expect(parsePostSocialCounts(valid)).toEqual({
      reactions: { like: 2, insightful: 1, support: 0, total: 3 },
      commentCount: 4,
      myReaction: "like",
      mySaved: true,
    });
  });
  it("rejects totals that do not add up or unknown kinds", () => {
    expect(
      parsePostSocialCounts({ ...valid, reactions: { ...valid.reactions, total: 9 } })
    ).toBeNull();
    expect(parsePostSocialCounts({ ...valid, my_reaction: "love" })).toBeNull();
    expect(parsePostSocialCounts(null)).toBeNull();
  });
});

describe("parseFollowCounts", () => {
  it("accepts and rejects by shape", () => {
    expect(parseFollowCounts({ followers: 3, following: 2, my_following: false })).toEqual({
      followers: 3,
      following: 2,
      myFollowing: false,
    });
    expect(parseFollowCounts({ followers: -1, following: 0, my_following: false })).toBeNull();
  });
});

describe("validateCommentBody", () => {
  it("mirrors the database 1..1000 trimmed check", () => {
    expect(validateCommentBody("  hello  ")).toBeNull();
    expect(validateCommentBody("   ")).toBe("empty");
    expect(validateCommentBody("x".repeat(1001))).toBe("too_long");
  });
});

describe("nextReaction", () => {
  it("toggles off the active kind and switches otherwise", () => {
    expect(nextReaction(null, "like")).toBe("like");
    expect(nextReaction("like", "like")).toBeNull();
    expect(nextReaction("like", "support")).toBe("support");
  });
});

describe("parseFollowList", () => {
  it("accepts published entries and drops username-less rows", () => {
    expect(
      parseFollowList([
        { id: "1", full_name: "Maha", username: "maha", avatar_url: null, headline: "Designer" },
        { id: "2", full_name: null, username: "  ", avatar_url: null, headline: null },
      ]),
    ).toEqual([
      { id: "1", fullName: "Maha", username: "maha", avatarUrl: null, headline: "Designer" },
    ]);
  });
  it("rejects malformed payloads instead of inventing an empty list", () => {
    expect(parseFollowList(null)).toBeNull();
    expect(parseFollowList([{ id: 3, username: "x" }])).toBeNull();
    expect(parseFollowList([])).toEqual([]);
  });
});
