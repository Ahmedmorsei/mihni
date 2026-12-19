// Official-embed validation for learning lessons (Phase 1B).
//
// Mihni never stores, downloads, or re-hosts lesson video. A lesson keeps
// only a provider + external id + canonical source URL, and the iframe
// src is constructed here from the validated id -- never from raw user
// input, and never from user-supplied HTML.
//
// Providers: YouTube and Vimeo only. Both provide official iframe embeds
// with stable id formats, so CSP frame-src can stay narrow:
//   frame-src https://www.youtube-nocookie.com https://player.vimeo.com
// Instagram/TikTok require their JavaScript SDKs (script-src widening and
// third-party tracking) and are deliberately not accepted here.
//
// The rules below mirror the database checks in
// supabase/migrations/20261219120000_learning_series_lessons.sql. If one
// changes, change both.

export const EMBED_PROVIDERS = ["youtube", "vimeo"] as const;
export type EmbedProvider = (typeof EMBED_PROVIDERS)[number];

export type ParsedEmbed = {
  provider: EmbedProvider;
  externalId: string;
  /** Canonical public source URL, used for attribution links. */
  sourceUrl: string;
  /** Official embed URL constructed by Mihni, safe for iframe src. */
  embedUrl: string;
};

export type EmbedParseResult =
  | { ok: true; value: ParsedEmbed }
  | {
      ok: false;
      error: "empty" | "invalid_url" | "unsupported_provider" | "invalid_id";
    };

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const VIMEO_ID = /^[0-9]{6,12}$/;

const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtube-nocookie.com",
  "www.youtube-nocookie.com",
]);
const YOUTUBE_SHORT_HOSTS = new Set(["youtu.be", "www.youtu.be"]);
const VIMEO_HOSTS = new Set(["vimeo.com", "www.vimeo.com"]);
const VIMEO_PLAYER_HOSTS = new Set(["player.vimeo.com"]);

export function isValidExternalId(
  provider: EmbedProvider,
  externalId: string
): boolean {
  return provider === "youtube"
    ? YOUTUBE_ID.test(externalId)
    : VIMEO_ID.test(externalId);
}

/**
 * Build the official embed URL from a validated provider + id.
 * Returns null for anything that does not pass the id format check, so a
 * malformed or tampered database row can never become an iframe src.
 */
export function buildEmbedUrl(
  provider: string,
  externalId: string,
  startSeconds?: number | null
): string | null {
  // Resume position comes from the learner's own private progress row; it
  // is clamped here so a tampered value can never inject extra parameters.
  const start =
    startSeconds != null && Number.isFinite(startSeconds) && startSeconds > 0
      ? Math.min(86400, Math.floor(startSeconds))
      : 0;
  if (provider === "youtube" && YOUTUBE_ID.test(externalId)) {
    // Privacy-enhanced host; rel=0 keeps end-screen suggestions to the
    // same channel where the provider honours it.
    return `https://www.youtube-nocookie.com/embed/${externalId}?rel=0${start ? `&start=${start}` : ""}`;
  }
  if (provider === "vimeo" && VIMEO_ID.test(externalId)) {
    // dnt=1 asks Vimeo not to track the viewer for analytics/ads.
    return `https://player.vimeo.com/video/${externalId}?dnt=1${start ? `#t=${start}s` : ""}`;
  }
  return null;
}

export function canonicalSourceUrl(
  provider: EmbedProvider,
  externalId: string
): string | null {
  if (!isValidExternalId(provider, externalId)) return null;
  return provider === "youtube"
    ? `https://www.youtube.com/watch?v=${externalId}`
    : `https://vimeo.com/${externalId}`;
}

function youtubeIdFromUrl(url: URL): string | null {
  if (YOUTUBE_SHORT_HOSTS.has(url.hostname)) {
    const [id] = url.pathname.split("/").filter(Boolean);
    return id ?? null;
  }
  const parts = url.pathname.split("/").filter(Boolean);
  if (parts[0] === "watch") return url.searchParams.get("v");
  if (parts[0] === "shorts" || parts[0] === "live" || parts[0] === "embed") {
    return parts[1] ?? null;
  }
  return null;
}

function vimeoIdFromUrl(url: URL): string | null {
  const parts = url.pathname.split("/").filter(Boolean);
  if (VIMEO_PLAYER_HOSTS.has(url.hostname)) {
    return parts[0] === "video" ? parts[1] ?? null : null;
  }
  // vimeo.com/{id} and vimeo.com/channels/.../{id}: the id is the last
  // all-numeric segment. Private/unlisted hash suffixes (vimeo.com/id/hash)
  // are rejected: Mihni lessons must be publicly embeddable.
  const numeric = parts.filter((part) => /^[0-9]+$/.test(part));
  if (parts.length === 1 && numeric.length === 1) return parts[0];
  return null;
}

/**
 * Parse a user-pasted lesson URL into a validated official embed.
 * Rejects non-HTTPS, URLs with credentials, non-allowlisted hosts
 * (including lookalikes), playlists, and malformed ids.
 */
export function parseEmbedUrl(input: string): EmbedParseResult {
  const raw = input.trim();
  if (!raw) return { ok: false, error: "empty" };

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return { ok: false, error: "invalid_url" };
  }

  if (url.protocol !== "https:" || url.username || url.password) {
    return { ok: false, error: "invalid_url" };
  }

  let provider: EmbedProvider;
  let externalId: string | null;
  if (YOUTUBE_HOSTS.has(url.hostname) || YOUTUBE_SHORT_HOSTS.has(url.hostname)) {
    provider = "youtube";
    externalId = youtubeIdFromUrl(url);
  } else if (VIMEO_HOSTS.has(url.hostname) || VIMEO_PLAYER_HOSTS.has(url.hostname)) {
    provider = "vimeo";
    externalId = vimeoIdFromUrl(url);
  } else {
    return { ok: false, error: "unsupported_provider" };
  }

  if (!externalId || !isValidExternalId(provider, externalId)) {
    return { ok: false, error: "invalid_id" };
  }

  const sourceUrl = canonicalSourceUrl(provider, externalId);
  const embedUrl = buildEmbedUrl(provider, externalId);
  if (!sourceUrl || !embedUrl) return { ok: false, error: "invalid_id" };

  return { ok: true, value: { provider, externalId, sourceUrl, embedUrl } };
}
