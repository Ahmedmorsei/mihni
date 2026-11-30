export const listingCategories = ["Technology", "Technical Trades", "Business"] as const;
export type ListingCategory = (typeof listingCategories)[number];

export const categoryLabels: Record<ListingCategory, string> = {
  Technology: "تقنية",
  "Technical Trades": "حرف تقنية",
  Business: "أعمال",
};

export type ServiceRow = {
  id: string;
  provider_id: string;
  title: string;
  description: string;
  category: ListingCategory;
  price_note: string | null;
  status: "open" | "closed";
  created_at: string;
};

export type RequestRow = {
  id: string;
  requester_id: string;
  title: string;
  description: string;
  category: ListingCategory;
  location: string | null;
  status: "open" | "closed";
  created_at: string;
};

export type ReviewRow = {
  id: string;
  reviewer_id: string;
  reviewee_id: string;
  rating: number;
  body: string | null;
  created_at: string;
};

export type ListingParams = { q: string; category: ListingCategory | ""; location: string };

type RawParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

export function parseListingParams(raw: RawParams): ListingParams {
  const categoryRaw = first(raw.category);
  return {
    q: first(raw.q).trim().slice(0, 100),
    category: (listingCategories as readonly string[]).includes(categoryRaw)
      ? (categoryRaw as ListingCategory)
      : "",
    location: first(raw.location).trim().slice(0, 120),
  };
}

export type ListingInput = { title: string; description: string; category: string; extra: string };

export type ListingValidation =
  | { ok: true; value: { title: string; description: string; category: ListingCategory; extra: string | null } }
  | { ok: false; error: string };

// Mirrors the database check constraints. `extra` is the price note for
// services and the location for requests; both are optional free text.
export function validateListingInput(input: ListingInput): ListingValidation {
  const title = input.title.trim();
  const description = input.description.trim();
  const extra = input.extra.trim();
  if (title.length < 3 || title.length > 120)
    return { ok: false, error: "العنوان يجب أن يكون بين 3 و120 حرفاً." };
  if (description.length < 10 || description.length > 2000)
    return { ok: false, error: "الوصف يجب أن يكون بين 10 و2000 حرف." };
  if (!(listingCategories as readonly string[]).includes(input.category))
    return { ok: false, error: "اختر التصنيف." };
  if (extra.length > 120) return { ok: false, error: "النص الإضافي أطول من 120 حرفاً." };
  return {
    ok: true,
    value: { title, description, category: input.category as ListingCategory, extra: extra || null },
  };
}

export type ReviewValidation =
  | { ok: true; value: { rating: number; body: string | null } }
  | { ok: false; error: string };

export function validateReviewInput(rating: number, body: string): ReviewValidation {
  if (!Number.isInteger(rating) || rating < 1 || rating > 5)
    return { ok: false, error: "اختر تقييماً من 1 إلى 5." };
  const trimmed = body.trim();
  if (trimmed.length > 500) return { ok: false, error: "نص التقييم أطول من 500 حرف." };
  return { ok: true, value: { rating, body: trimmed || null } };
}

// Average over real rows only; null when there are no reviews.
export function averageRating(reviews: readonly { rating: number }[]): number | null {
  if (!reviews.length) return null;
  return reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length;
}
