import { describe, expect, it } from "vitest";
import { MAX_POST_LENGTH, validatePostBody } from "./posts";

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
