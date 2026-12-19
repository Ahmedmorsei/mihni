import { describe, expect, it } from "vitest";
import { MAX_POST_LENGTH, isPostEdited, isPostId, postPath, postShareUrl, validatePostBody } from "./posts";

describe("validatePostBody", () => {
  it("trims surrounding whitespace", () => {
    expect(validatePostBody("  مرحباً  ")).toEqual({ ok: true, value: "مرحباً" });
  });

  it("rejects empty and whitespace-only bodies", () => {
    expect(validatePostBody("")).toEqual({ ok: false, error: "empty" });
    expect(validatePostBody("   ")).toEqual({ ok: false, error: "empty" });
  });

  it("accepts exactly the maximum length", () => {
    const body = "a".repeat(MAX_POST_LENGTH);
    expect(validatePostBody(body)).toEqual({ ok: true, value: body });
  });

  it("rejects bodies over the maximum length", () => {
    expect(validatePostBody("a".repeat(MAX_POST_LENGTH + 1))).toEqual({
      ok: false,
      error: "too_long",
    });
  });
});

describe("post links", () => {
  const id = "123e4567-e89b-42d3-a456-426614174000";
  it("accepts uuid post ids and rejects anything else", () => {
    expect(isPostId(id)).toBe(true);
    expect(isPostId("not-a-post")).toBe(false);
    expect(isPostId("../../etc")).toBe(false);
    expect(isPostId("")).toBe(false);
  });
  it("builds the canonical path and share URL", () => {
    expect(postPath(id)).toBe(`/posts/${id}`);
    expect(postShareUrl("https://mihni.work", id)).toBe(`https://mihni.work/posts/${id}`);
    expect(postShareUrl("https://mihni.work///", id)).toBe(`https://mihni.work/posts/${id}`);
  });
});

describe("isPostEdited", () => {
  it("is false for unedited, pre-migration, or invalid rows", () => {
    expect(isPostEdited("2026-12-19T10:00:00Z", "2026-12-19T10:00:00Z")).toBe(false);
    expect(isPostEdited("2026-12-19T10:00:00Z", null)).toBe(false);
    expect(isPostEdited("2026-12-19T10:00:00Z", undefined)).toBe(false);
    expect(isPostEdited("nope", "2026-12-19T10:00:00Z")).toBe(false);
  });
  it("is true only after a real later edit", () => {
    expect(isPostEdited("2026-12-19T10:00:00Z", "2026-12-19T11:00:00Z")).toBe(true);
  });
});
