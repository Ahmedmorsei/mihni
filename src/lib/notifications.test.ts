import { describe, expect, it } from "vitest";
import {
  notificationHref,
  notificationText,
  unreadCount,
  type NotificationRow,
} from "./notifications";

const base: NotificationRow = {
  id: "n1",
  user_id: "me",
  actor_id: "other",
  type: "message",
  target_id: "c1",
  read_at: null,
  created_at: "2026-11-30T00:00:00Z",
};

describe("notifications helpers", () => {
  it("links message notifications to the thread", () => {
    expect(notificationHref(base, "ahmed")).toBe("/messages/c1");
  });

  it("links review notifications to the own profile, falling back to dashboard", () => {
    const review = { ...base, type: "review" as const };
    expect(notificationHref(review, "ahmed")).toBe("/pro/ahmed");
    expect(notificationHref(review, null)).toBe("/dashboard");
  });

  it("builds Arabic text with the actor name", () => {
    expect(notificationText(base, "سارة")).toContain("سارة");
  });

  it("describes and links social notifications", () => {
    for (const type of ["comment", "reaction", "follow"] as const) {
      const row = { ...base, type };
      expect(notificationText(row, "سارة")).toContain("سارة");
    }
    // target_id is the post id for comment/reaction notifications.
    expect(notificationHref({ ...base, type: "comment", target_id: "p1" }, "ahmed")).toBe("/posts/p1");
    expect(notificationHref({ ...base, type: "reaction", target_id: "p1" }, "ahmed")).toBe("/posts/p1");
    expect(notificationHref({ ...base, type: "follow" }, "ahmed", "sara")).toBe("/pro/sara");
    expect(notificationHref({ ...base, type: "follow" }, "ahmed", null)).toBe("/explore?tab=people");
  });

  it("counts only unread rows", () => {
    expect(unreadCount([base, { ...base, id: "n2", read_at: "2026-11-30T01:00:00Z" }])).toBe(1);
  });
});
