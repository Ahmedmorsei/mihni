import { describe, expect, it } from "vitest";
import {
  isUnread,
  orderPair,
  otherParticipant,
  validateMessageBody,
  type ConversationRow,
} from "./messages";

describe("orderPair", () => {
  it("sorts the pair regardless of input order", () => {
    expect(orderPair("b-id", "a-id")).toEqual({ user_a: "a-id", user_b: "b-id" });
    expect(orderPair("a-id", "b-id")).toEqual({ user_a: "a-id", user_b: "b-id" });
  });
});

describe("conversation helpers", () => {
  const conversation: ConversationRow = {
    id: "c1",
    user_a: "a-id",
    user_b: "b-id",
    created_at: "2026-11-30T10:00:00Z",
    last_message_at: "2026-11-30T11:00:00Z",
    a_last_read_at: "2026-11-30T10:30:00Z",
    b_last_read_at: "2026-11-30T11:30:00Z",
  };

  it("finds the other participant", () => {
    expect(otherParticipant(conversation, "a-id")).toBe("b-id");
    expect(otherParticipant(conversation, "b-id")).toBe("a-id");
  });

  it("computes unread per participant", () => {
    expect(isUnread(conversation, "a-id")).toBe(true);
    expect(isUnread(conversation, "b-id")).toBe(false);
  });

  it("treats empty conversations as read", () => {
    expect(isUnread({ ...conversation, last_message_at: null }, "a-id")).toBe(false);
  });
});

describe("validateMessageBody", () => {
  it("trims and accepts normal messages", () => {
    expect(validateMessageBody("  أهلاً  ")).toEqual({ ok: true, value: "أهلاً" });
  });

  it("rejects empty and overlong messages", () => {
    expect(validateMessageBody("   ")).toEqual({ ok: false, error: "empty" });
    expect(validateMessageBody("a".repeat(2001))).toEqual({ ok: false, error: "too_long" });
  });
});
