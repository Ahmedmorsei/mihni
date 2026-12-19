// Social graph v1 domain logic: reactions, comments, saves, follows.
//
// Pure functions only. Counts are aggregates computed server-side from
// real rows (post_social_counts / profile_follow_counts RPCs); parsers
// treat those payloads as untrusted and return null on shape mismatch
// so the UI hides instead of inventing numbers.

export const REACTION_KINDS = ["like", "insightful", "support"] as const;
export type ReactionKind = (typeof REACTION_KINDS)[number];

export const COMMENT_MAX_LENGTH = 1000;

export type PostSocialCounts = {
  reactions: Record<ReactionKind, number> & { total: number };
  commentCount: number;
  myReaction: ReactionKind | null;
  mySaved: boolean;
};

export type FollowCounts = {
  followers: number;
  following: number;
  myFollowing: boolean;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

export function isReactionKind(value: unknown): value is ReactionKind {
  return typeof value === "string" && (REACTION_KINDS as readonly string[]).includes(value);
}

export function parsePostSocialCounts(value: unknown): PostSocialCounts | null {
  if (!isRecord(value) || !isRecord(value.reactions)) return null;
  const reactions = value.reactions;
  for (const kind of [...REACTION_KINDS, "total"] as const) {
    if (!isNonNegativeInt(reactions[kind])) return null;
  }
  const sum = REACTION_KINDS.reduce((acc, kind) => acc + (reactions[kind] as number), 0);
  if (sum !== reactions.total) return null;
  if (!isNonNegativeInt(value.comment_count)) return null;
  if (value.my_reaction !== null && !isReactionKind(value.my_reaction)) return null;
  if (typeof value.my_saved !== "boolean") return null;
  return {
    reactions: {
      like: reactions.like as number,
      insightful: reactions.insightful as number,
      support: reactions.support as number,
      total: reactions.total as number,
    },
    commentCount: value.comment_count,
    myReaction: value.my_reaction,
    mySaved: value.my_saved,
  };
}

export function parseFollowCounts(value: unknown): FollowCounts | null {
  if (!isRecord(value)) return null;
  if (!isNonNegativeInt(value.followers) || !isNonNegativeInt(value.following)) return null;
  if (typeof value.my_following !== "boolean") return null;
  return {
    followers: value.followers,
    following: value.following,
    myFollowing: value.my_following,
  };
}

/** Mirrors the post_comments body check (1..1000 after trim). */
export function validateCommentBody(body: string): string | null {
  const trimmed = body.trim();
  if (trimmed.length < 1) return "empty";
  if (trimmed.length > COMMENT_MAX_LENGTH) return "too_long";
  return null;
}

/**
 * Next reaction state when a kind button is tapped: tapping the active
 * kind removes the reaction, tapping another kind switches to it.
 */
export function nextReaction(
  current: ReactionKind | null,
  tapped: ReactionKind
): ReactionKind | null {
  return current === tapped ? null : tapped;
}
