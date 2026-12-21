// Post media (carousel images) against the LIVE post_media shape:
//   post_id, owner_id, storage_path, mime_type, byte_size, width, height,
//   duration_seconds, sort_order   (+ alt_text after migration
//   20261219191000_post_media_alt_text_alignment.sql)
// Bucket `post-media` is PRIVATE (5 MiB, jpeg/png/webp only), so display
// always goes through short-lived signed URLs minted under storage RLS —
// never getPublicUrl. Until the alt_text migration is applied on Mihni
// Test, reads/writes that name alt_text fail; reads degrade to "no media"
// (posts still render) and writes fail closed with full rollback, because
// alt text is mandatory and must never be silently dropped.

import {
  ALT_TEXT_MAX,
  POST_MEDIA_MAX_BYTES,
  POST_MEDIA_MAX_SLIDES,
  POST_MEDIA_MIME_TYPES,
  validatePostMediaInput,
} from "./learning";

export const POST_MEDIA_BUCKET = "post-media";
export const POST_MEDIA_MAX_IMAGES = POST_MEDIA_MAX_SLIDES;
export const POST_MEDIA_MAX_UPLOAD_BYTES = POST_MEDIA_MAX_BYTES;
export const POST_MEDIA_ALT_MAX = ALT_TEXT_MAX;
export const POST_MEDIA_ACCEPT = POST_MEDIA_MIME_TYPES.join(",");
/** Originals larger than this are refused before decode (memory guard);
 *  the uploaded, re-encoded file must fit the 5 MiB bucket limit. */
export const POST_MEDIA_MAX_ORIGINAL_BYTES = 20 * 1024 * 1024;
export const POST_MEDIA_MAX_DIMENSION = 8000;
export const POST_MEDIA_TARGET_EDGE = 2048;
export const POST_MEDIA_SIGNED_URL_TTL_SECONDS = 3600;

export type PostMediaMime = (typeof POST_MEDIA_MIME_TYPES)[number];

export type PostMediaRow = {
  // Row id: the report target for target_type='post_media'.
  id: string;
  post_id: string;
  owner_id: string;
  storage_path: string;
  // Null only for rows that predate the alt_text migration; new uploads
  // are rejected by UI, this module, and a DB check constraint.
  alt_text: string | null;
  mime_type: string;
  byte_size: number;
  width: number | null;
  height: number | null;
  duration_seconds: number | null;
  sort_order: number;
};

export type PostMediaItem = {
  /** post_media row id + owner, for reporting this image. */
  id: string;
  ownerId: string;
  storagePath: string;
  url: string;
  altText: string;
  width: number | null;
  height: number | null;
  sortOrder: number;
};

/** A processed (re-encoded) image ready to upload, with its alt text. */
export type PostMediaDraft = {
  blob: Blob;
  mimeType: PostMediaMime;
  width: number;
  height: number;
  altText: string;
};

export type PostMediaErrorCode =
  | "too_many"
  | "mime_type"
  | "original_too_large"
  | "byte_size"
  | "alt_text"
  | "dimensions"
  | "decode"
  | "encode"
  | "upload"
  | "attach"
  | "post";

export class PostMediaError extends Error {
  code: PostMediaErrorCode;
  constructor(code: PostMediaErrorCode) {
    super(code);
    this.code = code;
  }
}

export function isPostMediaMime(value: string): value is PostMediaMime {
  return (POST_MEDIA_MIME_TYPES as readonly string[]).includes(value);
}

export function extensionForMime(mime: PostMediaMime): string {
  return mime === "image/jpeg" ? "jpg" : mime === "image/png" ? "png" : "webp";
}

/** Path convention enforced by storage RLS: first folder is the owner. */
export function postMediaStoragePath(
  ownerId: string,
  postId: string,
  objectId: string,
  mime: PostMediaMime
): string {
  return `${ownerId}/${postId}/${objectId}.${extensionForMime(mime)}`;
}

export function scaledDimensions(
  width: number,
  height: number,
  maxEdge: number = POST_MEDIA_TARGET_EDGE
): { width: number; height: number } {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new PostMediaError("dimensions");
  }
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/** Validate a full draft set exactly as the DB constraints will. */
export function validatePostMediaDrafts(
  drafts: readonly PostMediaDraft[]
): { ok: true; altTexts: string[] } | { ok: false; error: PostMediaErrorCode; index: number } {
  if (drafts.length > POST_MEDIA_MAX_IMAGES) {
    return { ok: false, error: "too_many", index: POST_MEDIA_MAX_IMAGES };
  }
  const altTexts: string[] = [];
  for (let index = 0; index < drafts.length; index += 1) {
    const draft = drafts[index];
    const result = validatePostMediaInput({
      altText: draft.altText,
      mimeType: draft.mimeType,
      byteSize: draft.blob.size,
      position: index,
      width: draft.width,
      height: draft.height,
    });
    if (!result.ok) {
      const error = (result.error === "position" ? "too_many" : result.error) as PostMediaErrorCode;
      return { ok: false, error, index };
    }
    altTexts.push(result.value.altText);
  }
  return { ok: true, altTexts };
}

export function groupMediaByPost(
  rows: readonly PostMediaRow[],
  urlByPath: ReadonlyMap<string, string>
): Map<string, PostMediaItem[]> {
  const byPost = new Map<string, PostMediaItem[]>();
  const sorted = [...rows].sort(
    (a, b) => a.sort_order - b.sort_order || a.storage_path.localeCompare(b.storage_path)
  );
  for (const row of sorted) {
    const url = urlByPath.get(row.storage_path);
    if (!url) continue; // unsigned/blocked object: omit, never guess a URL
    const item: PostMediaItem = {
      id: row.id,
      ownerId: row.owner_id,
      storagePath: row.storage_path,
      url,
      altText: row.alt_text?.trim() ?? "",
      width: row.width,
      height: row.height,
      sortOrder: row.sort_order,
    };
    const list = byPost.get(row.post_id) ?? [];
    list.push(item);
    byPost.set(row.post_id, list);
  }
  return byPost;
}

// ------------------------------------------------------------ re-encoding
// Canvas re-encode is what strips EXIF/GPS/device metadata: only pixels
// are drawn and a brand-new file is encoded, the original bytes are never
// uploaded. Orientation is baked in via createImageBitmap's
// imageOrientation so portrait phone photos do not end up sideways once
// their EXIF orientation tag is gone.

export type DecodedImage = {
  width: number;
  height: number;
  source: CanvasImageSource;
  close?: () => void;
};

export type ReencodeDeps = {
  decode: (file: Blob) => Promise<DecodedImage>;
  encode: (
    image: DecodedImage,
    width: number,
    height: number,
    mime: PostMediaMime,
    quality: number
  ) => Promise<Blob | null>;
};

async function decodeInBrowser(file: Blob): Promise<DecodedImage> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { width: bitmap.width, height: bitmap.height, source: bitmap, close: () => bitmap.close() };
    } catch {
      // Fall through to the <img> decoder (older Safari).
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new PostMediaError("decode"));
      img.src = url;
    });
    return { width: img.naturalWidth, height: img.naturalHeight, source: img };
  } finally {
    // The decoded pixels stay usable after revoking in modern browsers
    // once loaded; the canvas draw happens right after.
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}

async function encodeInBrowser(
  image: DecodedImage,
  width: number,
  height: number,
  mime: PostMediaMime,
  quality: number
): Promise<Blob | null> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return null;
  if (mime === "image/jpeg") {
    // JPEG has no alpha: composite onto white instead of black.
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
  }
  context.drawImage(image.source, 0, 0, width, height);
  return new Promise((resolve) => canvas.toBlob(resolve, mime, quality));
}

const defaultDeps: ReencodeDeps = { decode: decodeInBrowser, encode: encodeInBrowser };

const QUALITY_STEPS = [0.85, 0.75, 0.65, 0.55] as const;

/**
 * Validate + re-encode one picked file. PNG keeps PNG first (transparency),
 * everything else tries WebP then JPEG; some browsers silently encode a
 * different type than requested, so the produced blob type is checked and
 * the next candidate is tried. Quality, then dimensions, step down until
 * the result fits the 5 MiB bucket limit.
 */
export async function reencodePostImage(
  file: File,
  deps: ReencodeDeps = defaultDeps
): Promise<Omit<PostMediaDraft, "altText">> {
  if (!isPostMediaMime(file.type)) throw new PostMediaError("mime_type");
  if (file.size < 1) throw new PostMediaError("byte_size");
  if (file.size > POST_MEDIA_MAX_ORIGINAL_BYTES) throw new PostMediaError("original_too_large");

  let image: DecodedImage;
  try {
    image = await deps.decode(file);
  } catch {
    throw new PostMediaError("decode");
  }
  try {
    if (
      image.width < 1 || image.height < 1 ||
      image.width > POST_MEDIA_MAX_DIMENSION * 2 ||
      image.height > POST_MEDIA_MAX_DIMENSION * 2
    ) {
      throw new PostMediaError("dimensions");
    }
    const candidates: PostMediaMime[] =
      file.type === "image/png"
        ? ["image/png", "image/webp", "image/jpeg"]
        : ["image/webp", "image/jpeg"];
    let edge = POST_MEDIA_TARGET_EDGE;
    for (let shrink = 0; shrink < 4; shrink += 1) {
      const { width, height } = scaledDimensions(image.width, image.height, edge);
      for (const mime of candidates) {
        for (const quality of QUALITY_STEPS) {
          const blob = await deps.encode(image, width, height, mime, quality);
          if (!blob || blob.type !== mime || blob.size < 1) break; // unsupported here
          if (blob.size <= POST_MEDIA_MAX_UPLOAD_BYTES) {
            return { blob, mimeType: mime, width, height };
          }
          if (mime === "image/png") break; // quality does not shrink PNG
        }
      }
      edge = Math.floor(edge * 0.75);
    }
    throw new PostMediaError("byte_size");
  } finally {
    image.close?.();
  }
}

// ------------------------------------------------------- supabase surface
// Minimal structural surface so orchestration is unit-testable with a fake
// and the real browser/server clients both satisfy it.

export type PostMediaClient = {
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

const MEDIA_SELECT =
  "id,post_id,owner_id,storage_path,alt_text,mime_type,byte_size,width,height,duration_seconds,sort_order";

/**
 * Batch-load media for posts and mint signed URLs. Any failure (including
 * alt_text not existing yet pre-migration) returns an empty map with
 * `error: true` so callers keep rendering the posts themselves.
 */
export async function fetchPostMedia(
  client: PostMediaClient,
  postIds: readonly string[]
): Promise<{ byPost: Map<string, PostMediaItem[]>; error: boolean }> {
  const empty = { byPost: new Map<string, PostMediaItem[]>(), error: false };
  const ids = Array.from(new Set(postIds.filter(Boolean)));
  if (!ids.length) return empty;
  try {
    const { data, error } = await client
      .from("post_media")
      .select(MEDIA_SELECT)
      .in("post_id", ids)
      .order("sort_order", { ascending: true });
    if (error) return { ...empty, error: true };
    const rows = (data ?? []) as PostMediaRow[];
    if (!rows.length) return empty;
    const paths = Array.from(new Set(rows.map((row) => row.storage_path)));
    const { data: signed, error: signError } = await client.storage
      .from(POST_MEDIA_BUCKET)
      .createSignedUrls(paths, POST_MEDIA_SIGNED_URL_TTL_SECONDS);
    if (signError || !signed) return { ...empty, error: true };
    const urlByPath = new Map<string, string>();
    for (const entry of signed) {
      if (entry.path && entry.signedUrl && !entry.error) {
        urlByPath.set(entry.path, entry.signedUrl);
      }
    }
    return { byPost: groupMediaByPost(rows, urlByPath), error: false };
  } catch {
    return { ...empty, error: true };
  }
}

/**
 * Publish a post with its images: insert post -> upload objects under
 * {owner}/{post}/ -> insert post_media rows (alt_text included). There is
 * no draft state for posts, so on any media failure the uploaded objects
 * and the just-created post are deleted again (rollback) rather than
 * leaving a post that silently lost its images or its alt text.
 */
export async function publishPostWithMedia(
  client: PostMediaClient,
  input: {
    authorId: string;
    body: string;
    drafts: readonly PostMediaDraft[];
    newObjectId?: () => string;
  }
): Promise<{ postId: string }> {
  const validation = validatePostMediaDrafts(input.drafts);
  if (!validation.ok) throw new PostMediaError(validation.error);

  const { data: post, error: postError } = await client
    .from("posts")
    .insert({ author_id: input.authorId, body: input.body })
    .select("id")
    .single();
  if (postError || !post?.id) throw new PostMediaError("post");
  const postId = post.id as string;

  const uploadedPaths: string[] = [];
  const rollback = async () => {
    if (uploadedPaths.length) {
      await client.storage.from(POST_MEDIA_BUCKET).remove(uploadedPaths).catch(() => undefined);
    }
    await client.from("posts").delete().eq("id", postId).then(
      () => undefined,
      () => undefined
    );
  };

  try {
    const rows: Array<Record<string, unknown>> = [];
    for (let index = 0; index < input.drafts.length; index += 1) {
      const draft = input.drafts[index];
      const objectId = input.newObjectId ? input.newObjectId() : crypto.randomUUID();
      const path = postMediaStoragePath(input.authorId, postId, objectId, draft.mimeType);
      const { error: uploadError } = await client.storage
        .from(POST_MEDIA_BUCKET)
        .upload(path, draft.blob, {
          contentType: draft.mimeType,
          upsert: false,
          cacheControl: "3600",
        });
      if (uploadError) throw new PostMediaError("upload");
      uploadedPaths.push(path);
      rows.push({
        post_id: postId,
        owner_id: input.authorId,
        storage_path: path,
        alt_text: validation.altTexts[index],
        mime_type: draft.mimeType,
        byte_size: draft.blob.size,
        width: draft.width,
        height: draft.height,
        // duration_seconds is deliberately not sent and not granted for
        // insert: these are images, and the migration gives the column a
        // null default so clients cannot claim a video duration.
        sort_order: index,
      });
    }
    if (rows.length) {
      const { error: attachError } = await client.from("post_media").insert(rows);
      if (attachError) throw new PostMediaError("attach");
    }
    return { postId };
  } catch (error) {
    await rollback();
    throw error instanceof PostMediaError ? error : new PostMediaError("attach");
  }
}

/**
 * Best-effort object cleanup before a post row is deleted (SQL cascade
 * removes post_media rows but cannot remove storage objects). Failures
 * leave owner-only orphans, never public files, so deletion proceeds.
 */
export async function removePostMediaObjects(
  client: PostMediaClient,
  postId: string
): Promise<void> {
  try {
    const { data, error } = await client
      .from("post_media")
      .select("storage_path")
      .eq("post_id", postId);
    if (error || !data?.length) return;
    const paths = (data as Array<{ storage_path: string }>).map((row) => row.storage_path);
    await client.storage.from(POST_MEDIA_BUCKET).remove(paths);
  } catch {
    // Orphan cleanup is a background concern; do not block post deletion.
  }
}
