export const MAX_POST_LENGTH = 500;

export type PostRow = {
  id: string;
  author_id: string;
  body: string;
  created_at: string;
};

export type PostValidation =
  | { ok: true; value: string }
  | { ok: false; error: "empty" | "too_long" };

// Mirrors the database check constraint: trimmed length 1..500.
export function validatePostBody(input: string): PostValidation {
  const value = input.trim();
  if (value.length === 0) return { ok: false, error: "empty" };
  if (value.length > MAX_POST_LENGTH) return { ok: false, error: "too_long" };
  return { ok: true, value };
}
