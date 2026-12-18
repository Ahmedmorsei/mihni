import { describe, expect, it, vi } from "vitest";
import { mapReviewError, submitReview } from "./reviewSubmit";

function fakeClient(insertError: { code: string } | null, updateData: unknown[] | null = [{ reviewer_id: "b", reviewee_id: "a" }]) {
  const updateSelect = vi.fn(async () => ({ data: updateData, error: null }));
  const updateEq2 = vi.fn(() => ({ select: updateSelect }));
  const updateEq1 = vi.fn(() => ({ eq: updateEq2 }));
  const update = vi.fn(() => ({ eq: updateEq1 }));
  const insert = vi.fn(async () => ({ error: insertError }));
  return { client: { from: vi.fn(() => ({ insert, update })) }, insert, update, updateEq1, updateEq2, updateSelect };
}

describe("submitReview", () => {
  it("inserts first without upsert", async () => {
    const f = fakeClient(null);
    const result = await submitReview(f.client, { reviewerId: "b", revieweeId: "a", rating: 5, body: "x" });
    expect(result.error).toBeNull();
    expect(f.insert).toHaveBeenCalledWith({ reviewer_id: "b", reviewee_id: "a", rating: 5, body: "x" });
    expect(f.update).not.toHaveBeenCalled();
  });
  it("updates only rating/body on 23505 conflict", async () => {
    const f = fakeClient({ code: "23505" });
    const result = await submitReview(f.client, { reviewerId: "b", revieweeId: "a", rating: 4, body: null });
    expect(result.error).toBeNull();
    expect(f.update).toHaveBeenCalledWith({ rating: 4, body: null });
    expect(f.updateEq1).toHaveBeenCalledWith("reviewer_id", "b");
    expect(f.updateEq2).toHaveBeenCalledWith("reviewee_id", "a");
    expect(f.updateSelect).toHaveBeenCalledWith("reviewer_id, reviewee_id");
  });
  it("errors explicitly when update matches zero rows", async () => {
    const f = fakeClient({ code: "23505" }, []);
    const result = await submitReview(f.client, { reviewerId: "b", revieweeId: "a", rating: 4, body: null });
    expect(result.error?.code).toBe("REVIEW_UPDATE_NO_ROWS");
    expect(mapReviewError(result.error)).toContain("لم يتم حفظ");
  });
  it("does not update on permission error", async () => {
    const f = fakeClient({ code: "42501" });
    const result = await submitReview(f.client, { reviewerId: "b", revieweeId: "a", rating: 5, body: null });
    expect(result.error?.code).toBe("42501");
    expect(f.update).not.toHaveBeenCalled();
    expect(mapReviewError(result.error)).toContain("حظر");
  });
});
