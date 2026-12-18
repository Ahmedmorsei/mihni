import { describe, expect, it } from "vitest";
import { isAuthRateLimitError, mapAuthError, resendCooldownSeconds } from "./authErrors";

describe("mapAuthError", () => {
  it("maps invalid credentials to Arabic without revealing account existence", () => {
    expect(mapAuthError({ message: "Invalid login credentials" })).toContain("غير صحيحة");
  });
  it("maps unconfirmed email and rate limit", () => {
    expect(mapAuthError({ message: "Email not confirmed" })).toContain("تأكيد");
    expect(mapAuthError({ message: "email rate limit exceeded" })).toContain("حد");
  });
  it("cools down resend on success and rate limit, not other errors", () => {
    expect(resendCooldownSeconds(null)).toBe(60);
    expect(resendCooldownSeconds({ message: "email rate limit exceeded" })).toBe(60);
    expect(isAuthRateLimitError({ message: "Too many requests" })).toBe(true);
    expect(resendCooldownSeconds({ message: "network down" })).toBe(0);
  });
  it("falls back honestly", () => {
    expect(mapAuthError({ message: "something else" })).toContain("غير متوقع");
    expect(mapAuthError(null)).toContain("غير متوقع");
  });
});
