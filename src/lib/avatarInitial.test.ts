import { describe, expect, it } from "vitest";
import { avatarInitial } from "./avatarInitial";

describe("avatarInitial", () => {
  it("skips brackets and symbols", () => {
    expect(avatarInitial("[Gate 0.2 TEST] D")).toBe("G");
    expect(avatarInitial("  *** أحمد")).toBe("أ");
  });
  it("falls back safely", () => {
    expect(avatarInitial("")).toBe("م");
    expect(avatarInitial(null)).toBe("م");
    expect(avatarInitial("[]()")).toBe("م");
  });
});
