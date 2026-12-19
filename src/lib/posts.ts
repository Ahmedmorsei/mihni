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

const POST_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Post ids are database uuids; anything else is not a real post link. */
export function isPostId(value: string): boolean {
  return POST_ID_PATTERN.test(value);
}

/** Canonical in-app path for one post (used by feed cards and sharing). */
export function postPath(postId: string): string {
  return `/posts/${postId}`;
}

/** Absolute shareable URL for a post, given the current site origin. */
export function postShareUrl(origin: string, postId: string): string {
  return `${origin.replace(/\/+$/, "")}${postPath(postId)}`;
}

/**
 * True only when the post was actually edited after creation.
 * Tolerates rows from before the updated_at migration (null/undefined)
 * and unparseable timestamps instead of inventing an "edited" badge.
 */
export function isPostEdited(
  createdAt: string,
  updatedAt: string | null | undefined
): boolean {
  if (!updatedAt) return false;
  const created = Date.parse(createdAt);
  const updated = Date.parse(updatedAt);
  if (Number.isNaN(created) || Number.isNaN(updated)) return false;
  // The backfill sets updated_at = created_at; allow 1s of clock slack.
  return updated - created > 1000;
}
