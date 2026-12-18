type ReviewError = { code?: string; message?: string } | null;

type ReviewsTable = {
  insert: (row: Record<string, unknown>) => PromiseLike<{ error: ReviewError }>;
  update: (row: Record<string, unknown>) => {
    eq: (column: string, value: string) => {
      eq: (column: string, value: string) => {
        select: (columns: string) => PromiseLike<{ data: unknown[] | null; error: ReviewError }>;
      };
    };
  };
};

export type ReviewClient = { from: (table: string) => ReviewsTable };

// Insert first; only on a unique-pair conflict (23505) update rating/body.
// An upsert would try to update reviewer_id/reviewee_id, which column
// grants correctly forbid, breaking even the first insert (Gate 0.2).
export async function submitReview(
  client: ReviewClient,
  input: { reviewerId: string; revieweeId: string; rating: number; body: string | null }
): Promise<{ error: ReviewError }> {
  const inserted = await client.from("reviews").insert({
    reviewer_id: input.reviewerId,
    reviewee_id: input.revieweeId,
    rating: input.rating,
    body: input.body,
  });
  if (!inserted.error) return { error: null };
  if (inserted.error.code !== "23505") return { error: inserted.error };
  const updated = await client
    .from("reviews")
    .update({ rating: input.rating, body: input.body })
    .eq("reviewer_id", input.reviewerId)
    .eq("reviewee_id", input.revieweeId)
    .select("reviewer_id, reviewee_id");
  if (updated.error) return { error: updated.error };
  if (!updated.data || updated.data.length === 0) {
    return {
      error: {
        code: "REVIEW_UPDATE_NO_ROWS",
        message: "Review update matched no rows (RLS may have filtered it).",
      },
    };
  }
  return { error: null };
}

export function mapReviewError(error: { code?: string } | null | undefined): string {
  if (error?.code === "42501" || error?.code === "PGRST301") {
    return "لا يمكنك تقييم هذا المهني حالياً. قد يكون السبب حظراً بين الحسابين أو أن أحد الملفين غير منشور.";
  }
  if (error?.code === "REVIEW_UPDATE_NO_ROWS") {
    return "لم يتم حفظ تعديل التقييم. قد يكون التقييم غير موجود أو لا تملك صلاحية تعديله حالياً.";
  }
  if (error?.code === "23514") {
    return "لا يمكنك تقييم نفسك، ويجب أن يكون التقييم بين 1 و5.";
  }
  return "تعذر حفظ التقييم حالياً. حاول مرة أخرى بعد قليل.";
}
