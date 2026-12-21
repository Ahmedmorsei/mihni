// Professional Stories v1: familiar 24-hour image/text stories.
//
// The database (20261219211000_professional_stories.sql) is the source
// of truth: it stamps created_at/expires_at from the server clock,
// hides expired stories and blocked pairs in RLS, keeps the
// `story-media` bucket private, and rate-limits publishing. This
// module mirrors those bounds for UX and orchestrates the client
// flows (fetch + signed URLs, publish with rollback, owner delete).
// No view counts or seen-by state exist in v1.

import {
  extensionForMime,
  type PostMediaMime,
} from "./postMedia";

export const STORY_BUCKET = "story-media";
export const STORY_TTL_HOURS = 24;
export const STORY_TEXT_MAX = 280;
export const STORY_ALT_MAX = 300;
export const STORY_FETCH_LIMIT = 100;
/** Signed URLs never outlive the story they were minted for (see
 *  signedUrlTtlSeconds) and never exceed this cap. */
export const STORY_SIGNED_URL_MAX_TTL_SECONDS = 3600;

export const STORY_KINDS = ["image", "text"] as const;
export type StoryKind = (typeof STORY_KINDS)[number];

/** Fixed background palette keys; the DB rejects anything else, so no
 *  client-supplied colors/CSS can reach the viewer. */
export const STORY_BACKGROUNDS = ["sky", "cream", "mint", "lavender", "pink"] as const;
export type StoryBackground = (typeof STORY_BACKGROUNDS)[number];

export type Story = {
  id: string;
  authorId: string;
  authorName: string;
  authorUsername: string;
  authorAvatar: string | null;
  kind: StoryKind;
  body: string | null;
  /** Signed URL for image stories; null for text stories. */
  imageUrl: string | null;
  altText: string | null;
  storagePath: string | null;
  background: StoryBackground;
  createdAt: string;
  expiresAt: string;
};

export type StoryGroup = {
  authorId: string;
  authorName: string;
  authorUsername: string;
  authorAvatar: string | null;
  /** Oldest first: the viewer plays a group in publish order. */
  stories: Story[];
  latestAt: string;
};

export type StoryErrorCode =
  | "kind"
  | "text_required"
  | "text_too_long"
  | "alt_required"
  | "alt_too_long"
  | "background"
  | "upload"
  | "publish"
  | "delete";

export class StoryError extends Error {
  code: StoryErrorCode;
  constructor(code: StoryErrorCode) {
    super(code);
    this.code = code;
  }
}

export function isStoryBackground(value: unknown): value is StoryBackground {
  return typeof value === "string" && (STORY_BACKGROUNDS as readonly string[]).includes(value);
}

/** Mirror of the stories_shape_check / length checks for UX. */
export function validateStoryInput(input: {
  kind: string;
  body: string;
  altText?: string;
  background: string;
}): StoryErrorCode | null {
  if (!(STORY_KINDS as readonly string[]).includes(input.kind)) return "kind";
  if (!isStoryBackground(input.background)) return "background";
  const body = input.body.trim();
  if (input.kind === "text" && body.length < 1) return "text_required";
  if (body.length > STORY_TEXT_MAX) return "text_too_long";
  if (input.kind === "image") {
    const alt = (input.altText ?? "").trim();
    if (alt.length < 1) return "alt_required";
    if (alt.length > STORY_ALT_MAX) return "alt_too_long";
  }
  return null;
}

export function isStoryActive(expiresAt: string, now: Date = new Date()): boolean {
  const expiry = new Date(expiresAt).getTime();
  return Number.isFinite(expiry) && expiry > now.getTime();
}

/** Whole hours/minutes left, for the honest "expires in …" label. */
export function storyTimeLeft(
  expiresAt: string,
  now: Date = new Date()
): { hours: number; minutes: number } {
  const ms = new Date(expiresAt).getTime() - now.getTime();
  if (!Number.isFinite(ms) || ms <= 0) return { hours: 0, minutes: 0 };
  const totalMinutes = Math.floor(ms / 60000);
  return { hours: Math.floor(totalMinutes / 60), minutes: totalMinutes % 60 };
}

/**
 * TTL for a batch of signed URLs: capped at one hour and never past
 * the soonest expiry in the batch, so a minted URL cannot keep an
 * expired story readable.
 */
export function signedUrlTtlSeconds(
  expiresAts: readonly string[],
  now: Date = new Date()
): number {
  let soonest = Number.POSITIVE_INFINITY;
  for (const value of expiresAts) {
    const ms = new Date(value).getTime() - now.getTime();
    if (Number.isFinite(ms)) soonest = Math.min(soonest, ms);
  }
  if (!Number.isFinite(soonest)) return STORY_SIGNED_URL_MAX_TTL_SECONDS;
  return Math.max(60, Math.min(STORY_SIGNED_URL_MAX_TTL_SECONDS, Math.floor(soonest / 1000)));
}

/** Path convention enforced by storage RLS: first folder is the author. */
export function storyStoragePath(
  authorId: string,
  objectId: string,
  mime: PostMediaMime
): string {
  return `${authorId}/${objectId}.${extensionForMime(mime)}`;
}

/**
 * Group flat stories by author for the tray: your own group first,
 * then groups by their latest story (newest first). Expired stories
 * are dropped here too, even though RLS already hides them.
 */
export function groupStories(
  stories: readonly Story[],
  ownId: string | null,
  now: Date = new Date()
): StoryGroup[] {
  const byAuthor = new Map<string, Story[]>();
  for (const story of stories) {
    if (!isStoryActive(story.expiresAt, now)) continue;
    const list = byAuthor.get(story.authorId) ?? [];
    list.push(story);
    byAuthor.set(story.authorId, list);
  }
  const groups: StoryGroup[] = Array.from(byAuthor.values()).map((list) => {
    const sorted = [...list].sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
    const first = sorted[0];
    return {
      authorId: first.authorId,
      authorName: first.authorName,
      authorUsername: first.authorUsername,
      authorAvatar: first.authorAvatar,
      stories: sorted,
      latestAt: sorted[sorted.length - 1].createdAt,
    };
  });
  return groups.sort((a, b) => {
    if (ownId && a.authorId === ownId) return -1;
    if (ownId && b.authorId === ownId) return 1;
    return new Date(b.latestAt).getTime() - new Date(a.latestAt).getTime();
  });
}

// ------------------------------------------------------- supabase surface
// Minimal structural surface so orchestration is unit-testable with a
// fake and the real browser client satisfies it (same approach as
// postMedia.ts).

export type StoriesClient = {
  from: (table: string) => any;
  storage: {
    from: (bucket: string) => {
      upload: (
        path: string,
        body: Blob,
        options: { contentType: string; upsert: boolean; cacheControl: string }
      ) => Promise<{ error: unknown }>;
      remove: (paths: string[]) => Promise<{ error: unknown }>;
      createSignedUrls: (
        paths: string[],
        expiresIn: number
      ) => Promise<{
        data: Array<{ path: string | null; signedUrl: string | null; error: string | null }> | null;
        error: unknown;
      }>;
    };
  };
};

type StoryRow = {
  id: string;
  author_id: string;
  kind: string;
  body: string | null;
  storage_path: string | null;
  alt_text: string | null;
  background: string;
  created_at: string;
  expires_at: string;
};

const STORY_SELECT =
  "id,author_id,kind,body,storage_path,alt_text,background,created_at,expires_at";

/**
 * Load active stories with author identity and signed image URLs.
 * Any failure (including the table not existing yet pre-migration)
 * returns `error: true` with no stories, so Home can show an honest
 * unavailable state instead of invented content. Image stories whose
 * object cannot be signed are omitted, never guessed.
 */
export async function fetchStories(
  client: StoriesClient,
  now: Date = new Date()
): Promise<{ stories: Story[]; error: boolean }> {
  try {
    const { data, error } = await client
      .from("stories")
      .select(STORY_SELECT)
      .gt("expires_at", now.toISOString())
      .order("created_at", { ascending: false })
      .limit(STORY_FETCH_LIMIT);
    if (error) return { stories: [], error: true };
    const rows = ((data ?? []) as StoryRow[]).filter(
      (row) =>
        (row.kind === "image" || row.kind === "text") &&
        isStoryActive(row.expires_at, now)
    );
    if (!rows.length) return { stories: [], error: false };

    const authorIds = Array.from(new Set(rows.map((row) => row.author_id)));
    const { data: authors, error: authorsError } = await client
      .from("profiles")
      .select("id,full_name,username,avatar_url")
      .in("id", authorIds)
      .not("username", "is", null);
    if (authorsError) return { stories: [], error: true };
    const byId = new Map(
      ((authors ?? []) as Array<{
        id: string;
        full_name: string | null;
        username: string | null;
        avatar_url: string | null;
      }>).map((author) => [author.id, author])
    );

    const imageRows = rows.filter((row) => row.kind === "image" && row.storage_path);
    const urlByPath = new Map<string, string>();
    if (imageRows.length) {
      const paths = Array.from(new Set(imageRows.map((row) => row.storage_path as string)));
      const ttl = signedUrlTtlSeconds(imageRows.map((row) => row.expires_at), now);
      const { data: signed, error: signError } = await client.storage
        .from(STORY_BUCKET)
        .createSignedUrls(paths, ttl);
      if (signError || !signed) return { stories: [], error: true };
      for (const entry of signed) {
        if (entry.path && entry.signedUrl && !entry.error) {
          urlByPath.set(entry.path, entry.signedUrl);
        }
      }
    }

    const stories = rows.flatMap((row): Story[] => {
      const author = byId.get(row.author_id);
      if (!author?.username) return [];
      const imageUrl =
        row.kind === "image" && row.storage_path
          ? urlByPath.get(row.storage_path) ?? null
          : null;
      if (row.kind === "image" && !imageUrl) return [];
      return [
        {
          id: row.id,
          authorId: row.author_id,
          authorName: author.full_name || author.username,
          authorUsername: author.username,
          authorAvatar: author.avatar_url,
          kind: row.kind as StoryKind,
          body: row.body,
          imageUrl,
          altText: row.alt_text,
          storagePath: row.storage_path,
          background: isStoryBackground(row.background) ? row.background : "sky",
          createdAt: row.created_at,
          expiresAt: row.expires_at,
        },
      ];
    });
    return { stories, error: false };
  } catch {
    return { stories: [], error: true };
  }
}

export async function publishTextStory(
  client: StoriesClient,
  input: { authorId: string; body: string; background: StoryBackground }
): Promise<{ storyId: string }> {
  const problem = validateStoryInput({
    kind: "text",
    body: input.body,
    background: input.background,
  });
  if (problem) throw new StoryError(problem);
  const { data, error } = await client
    .from("stories")
    .insert({
      author_id: input.authorId,
      kind: "text",
      body: input.body.trim(),
      background: input.background,
    })
    .select("id")
    .single();
  if (error || !data?.id) throw new StoryError("publish");
  return { storyId: data.id as string };
}

/**
 * Publish an image story: upload the (already re-encoded, EXIF-free)
 * object under {author}/, then insert the row. On row failure the
 * uploaded object is removed again, so no orphan is left readable --
 * it would be owner-only anyway, but cleanup keeps storage honest.
 */
export async function publishImageStory(
  client: StoriesClient,
  input: {
    authorId: string;
    blob: Blob;
    mimeType: PostMediaMime;
    width: number;
    height: number;
    altText: string;
    caption: string;
    background: StoryBackground;
    newObjectId?: () => string;
  }
): Promise<{ storyId: string }> {
  const problem = validateStoryInput({
    kind: "image",
    body: input.caption,
    altText: input.altText,
    background: input.background,
  });
  if (problem) throw new StoryError(problem);
  const objectId = input.newObjectId ? input.newObjectId() : crypto.randomUUID();
  const path = storyStoragePath(input.authorId, objectId, input.mimeType);
  const { error: uploadError } = await client.storage
    .from(STORY_BUCKET)
    .upload(path, input.blob, {
      contentType: input.mimeType,
      upsert: false,
      cacheControl: "3600",
    });
  if (uploadError) throw new StoryError("upload");
  const { data, error } = await client
    .from("stories")
    .insert({
      author_id: input.authorId,
      kind: "image",
      body: input.caption.trim() || null,
      storage_path: path,
      alt_text: input.altText.trim(),
      mime_type: input.mimeType,
      byte_size: input.blob.size,
      width: input.width,
      height: input.height,
      background: input.background,
    })
    .select("id")
    .single();
  if (error || !data?.id) {
    await client.storage.from(STORY_BUCKET).remove([path]).catch(() => undefined);
    throw new StoryError("publish");
  }
  return { storyId: data.id as string };
}

/**
 * Owner delete: row first (RLS restricts to the author), then the
 * storage object. If object removal fails the orphan stays owner-only
 * and unreadable; the story itself is gone either way.
 */
export async function deleteStory(
  client: StoriesClient,
  story: Pick<Story, "id" | "storagePath">
): Promise<{ objectRemoved: boolean }> {
  const { error } = await client.from("stories").delete().eq("id", story.id);
  if (error) throw new StoryError("delete");
  if (!story.storagePath) return { objectRemoved: true };
  try {
    const { error: removeError } = await client.storage
      .from(STORY_BUCKET)
      .remove([story.storagePath]);
    return { objectRemoved: !removeError };
  } catch {
    return { objectRemoved: false };
  }
}
