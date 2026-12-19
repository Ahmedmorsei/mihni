import { describe, it, expect } from "vitest";
import { parseEmbedUrl, buildEmbedUrl, canonicalSourceUrl } from "./embeds";

describe("parseEmbedUrl — accepted official URLs", () => {
  it("parses a YouTube watch URL and builds a nocookie embed", () => {
    const r = parseEmbedUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s");
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.provider).toBe("youtube");
      expect(r.value.externalId).toBe("dQw4w9WgXcQ");
      expect(r.value.sourceUrl).toBe("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
      expect(r.value.embedUrl).toBe(
        "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0"
      );
    }
  });

  it("parses youtu.be, shorts, live, and embed forms", () => {
    for (const url of [
      "https://youtu.be/dQw4w9WgXcQ?si=abc",
      "https://www.youtube.com/shorts/dQw4w9WgXcQ",
      "https://www.youtube.com/live/dQw4w9WgXcQ",
      "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
      "https://m.youtube.com/watch?v=dQw4w9WgXcQ",
    ]) {
      const r = parseEmbedUrl(url);
      expect(r.ok, url).toBe(true);
      if (r.ok) expect(r.value.externalId).toBe("dQw4w9WgXcQ");
    }
  });

  it("parses Vimeo page and player URLs with dnt embed", () => {
    for (const url of [
      "https://vimeo.com/76979871",
      "https://player.vimeo.com/video/76979871?h=abc",
    ]) {
      const r = parseEmbedUrl(url);
      expect(r.ok, url).toBe(true);
      if (r.ok) {
        expect(r.value.provider).toBe("vimeo");
        expect(r.value.sourceUrl).toBe("https://vimeo.com/76979871");
        expect(r.value.embedUrl).toBe("https://player.vimeo.com/video/76979871?dnt=1");
      }
    }
  });
});

describe("parseEmbedUrl — rejected input", () => {
  it("rejects empty and non-URL input", () => {
    expect(parseEmbedUrl("  ")).toEqual({ ok: false, error: "empty" });
    expect(parseEmbedUrl("not a url").ok).toBe(false);
    expect(parseEmbedUrl("<iframe src=x>").ok).toBe(false);
  });

  it("rejects http, credentials, and javascript: URLs", () => {
    expect(parseEmbedUrl("http://www.youtube.com/watch?v=dQw4w9WgXcQ").ok).toBe(false);
    expect(
      parseEmbedUrl("https://user:pass@www.youtube.com/watch?v=dQw4w9WgXcQ").ok
    ).toBe(false);
    expect(parseEmbedUrl("javascript:alert(1)").ok).toBe(false);
  });

  it("rejects lookalike and unsupported hosts (Instagram/TikTok deferred)", () => {
    for (const url of [
      "https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ",
      "https://evil-youtube.com/watch?v=dQw4w9WgXcQ",
      "https://www.instagram.com/reel/ABC123/",
      "https://www.tiktok.com/@user/video/1234567890",
      "https://vimeo.com.evil.example/76979871",
    ]) {
      const r = parseEmbedUrl(url);
      expect(r.ok, url).toBe(false);
      if (!r.ok) expect(r.error).toBe("unsupported_provider");
    }
  });

  it("rejects playlists, channels, and malformed ids", () => {
    for (const url of [
      "https://www.youtube.com/playlist?list=PL1234567890",
      "https://www.youtube.com/watch?v=short",
      "https://www.youtube.com/watch?v=dQw4w9WgXcQextra",
      "https://youtu.be/",
      "https://vimeo.com/channels/staffpicks",
      "https://vimeo.com/123",
      "https://vimeo.com/76979871/privatehash",
    ]) {
      expect(parseEmbedUrl(url).ok, url).toBe(false);
    }
  });
});

describe("buildEmbedUrl / canonicalSourceUrl", () => {
  it("returns null for tampered provider/id pairs", () => {
    expect(buildEmbedUrl("youtube", 'x" onload="alert(1)')).toBeNull();
    expect(buildEmbedUrl("vimeo", "dQw4w9WgXcQ")).toBeNull();
    expect(buildEmbedUrl("instagram", "ABC123")).toBeNull();
    expect(canonicalSourceUrl("youtube", "bad")).toBeNull();
  });

  it("adds a clamped resume position for YouTube and Vimeo", () => {
    expect(buildEmbedUrl("youtube", "dQw4w9WgXcQ", 95)).toBe(
      "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&start=95"
    );
    expect(buildEmbedUrl("vimeo", "76979871", 95)).toBe(
      "https://player.vimeo.com/video/76979871?dnt=1#t=95s"
    );
    expect(buildEmbedUrl("youtube", "dQw4w9WgXcQ", -5)).not.toContain("start=");
    expect(buildEmbedUrl("youtube", "dQw4w9WgXcQ", 999999)).toContain("start=86400");
  });
});
