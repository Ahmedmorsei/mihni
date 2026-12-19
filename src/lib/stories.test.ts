import { describe, expect, it, vi } from "vitest";
import {
  StoryError,
  deleteStory,
  fetchStories,
  groupStories,
  isStoryActive,
  publishImageStory,
  publishTextStory,
  signedUrlTtlSeconds,
  storyStoragePath,
  storyTimeLeft,
  validateStoryInput,
  type StoriesClient,
  type Story,
} from "./stories";

const NOW = new Date("2026-12-19T18:00:00.000Z");
const hoursFromNow = (hours: number) =>
  new Date(NOW.getTime() + hours * 3600_000).toISOString();

const story = (overrides: Partial<Story>): Story => ({
  id: "s1",
  authorId: "a1",
  authorName: "Author One",
  authorUsername: "author1",
  authorAvatar: null,
  kind: "text",
  body: "hello",
  imageUrl: null,
  altText: null,
  storagePath: null,
  background: "sky",
  createdAt: hoursFromNow(-2),
  expiresAt: hoursFromNow(22),
  ...overrides,
});

describe("validateStoryInput", () => {
  it("accepts a text story and an image story with alt text", () => {
    expect(validateStoryInput({ kind: "text", body: "نصيحة اليوم", background: "mint" })).toBeNull();
    expect(
      validateStoryInput({ kind: "image", body: "", altText: "ورشة", background: "sky" })
    ).toBeNull();
  });

  it("rejects empty text, missing alt, unknown background, and overlong text", () => {
    expect(validateStoryInput({ kind: "text", body: "  ", background: "sky" })).toBe("text_required");
    expect(validateStoryInput({ kind: "image", body: "", altText: "", background: "sky" })).toBe("alt_required");
    expect(validateStoryInput({ kind: "text", body: "x", background: "red" })).toBe("background");
    expect(
      validateStoryInput({ kind: "text", body: "x".repeat(281), background: "sky" })
    ).toBe("text_too_long");
    expect(validateStoryInput({ kind: "video", body: "x", background: "sky" })).toBe("kind");
  });
});

describe("expiry helpers", () => {
  it("isStoryActive is strict about the expiry instant", () => {
    expect(isStoryActive(hoursFromNow(1), NOW)).toBe(true);
    expect(isStoryActive(NOW.toISOString(), NOW)).toBe(false);
    expect(isStoryActive(hoursFromNow(-1), NOW)).toBe(false);
    expect(isStoryActive("not-a-date", NOW)).toBe(false);
  });

  it("storyTimeLeft reports whole hours and minutes", () => {
    expect(storyTimeLeft(hoursFromNow(23.5), NOW)).toEqual({ hours: 23, minutes: 30 });
    expect(storyTimeLeft(hoursFromNow(0.5), NOW)).toEqual({ hours: 0, minutes: 30 });
    expect(storyTimeLeft(hoursFromNow(-1), NOW)).toEqual({ hours: 0, minutes: 0 });
  });

  it("signed URL TTL never outlives the soonest expiry and caps at 1h", () => {
    expect(signedUrlTtlSeconds([hoursFromNow(20)], NOW)).toBe(3600);
    expect(signedUrlTtlSeconds([hoursFromNow(20), hoursFromNow(0.25)], NOW)).toBe(900);
    expect(signedUrlTtlSeconds([], NOW)).toBe(3600);
  });

  it("storage path is under the author prefix", () => {
    expect(storyStoragePath("author-1", "obj-1", "image/webp")).toBe("author-1/obj-1.webp");
  });
});

describe("groupStories", () => {
  it("puts own group first, others by latest story, stories oldest-first", () => {
    const groups = groupStories(
      [
        story({ id: "b-old", authorId: "b", createdAt: hoursFromNow(-5), expiresAt: hoursFromNow(19) }),
        story({ id: "me-1", authorId: "me", createdAt: hoursFromNow(-9), expiresAt: hoursFromNow(15) }),
        story({ id: "b-new", authorId: "b", createdAt: hoursFromNow(-1), expiresAt: hoursFromNow(23) }),
        story({ id: "c-1", authorId: "c", createdAt: hoursFromNow(-3), expiresAt: hoursFromNow(21) }),
        story({ id: "expired", authorId: "d", createdAt: hoursFromNow(-25), expiresAt: hoursFromNow(-1) }),
      ],
      "me",
      NOW
    );
    expect(groups.map((group) => group.authorId)).toEqual(["me", "b", "c"]);
    expect(groups[1].stories.map((item) => item.id)).toEqual(["b-old", "b-new"]);
  });
});

// ------------------------------------------------------------ fake client

function makeClient(overrides: Record<string, unknown> = {}) {
  const calls: Array<{ table: string; op: string; payload?: unknown }> = [];
  const storage = {
    upload: vi.fn(async () => ({ error: null })),
    remove: vi.fn(async () => ({ error: null })),
    createSignedUrls: vi.fn(async (paths: string[]) => ({
      data: paths.map((path) => ({ path, signedUrl: `https://signed.example/${path}`, error: null })),
      error: null,
    })),
    ...(overrides.storage as object | undefined),
  };
  const rows = (overrides.rows as unknown[]) ?? [];
  const authors = (overrides.authors as unknown[]) ?? [];
  const client = {
    from: (table: string) => ({
      select: () => {
        if (table === "stories") {
          return {
            gt: () => ({
              order: () => ({
                limit: async () => ({ data: rows, error: overrides.storiesError ?? null }),
              }),
            }),
          };
        }
        return {
          in: () => ({
            not: async () => ({ data: authors, error: null }),
          }),
        };
      },
      insert: (payload: unknown) => {
        calls.push({ table, op: "insert", payload });
        return {
          select: () => ({
            single: async () => ({
              data: overrides.insertError ? null : { id: "new-story" },
              error: overrides.insertError ?? null,
            }),
          }),
        };
      },
      delete: () => ({
        eq: async (_column: string, id: string) => {
          calls.push({ table, op: "delete", payload: id });
          return { error: overrides.deleteError ?? null };
        },
      }),
    }),
    storage: { from: () => storage },
  } as unknown as StoriesClient;
  return { client, calls, storage };
}

describe("fetchStories", () => {
  it("maps rows, signs image URLs, and drops unsigned/expired/unpublished", async () => {
    const { client, storage } = makeClient({
      rows: [
        {
          id: "img1", author_id: "a1", kind: "image", body: "caption",
          storage_path: "a1/x.webp", alt_text: "alt", background: "sky",
          created_at: hoursFromNow(-1), expires_at: hoursFromNow(23),
        },
        {
          id: "txt1", author_id: "a1", kind: "text", body: "tip",
          storage_path: null, alt_text: null, background: "mint",
          created_at: hoursFromNow(-2), expires_at: hoursFromNow(22),
        },
        {
          id: "gone", author_id: "ghost", kind: "text", body: "tip",
          storage_path: null, alt_text: null, background: "sky",
          created_at: hoursFromNow(-2), expires_at: hoursFromNow(22),
        },
      ],
      authors: [{ id: "a1", full_name: "Author One", username: "author1", avatar_url: null }],
    });
    const { stories, error } = await fetchStories(client, NOW);
    expect(error).toBe(false);
    expect(stories.map((item) => item.id)).toEqual(["img1", "txt1"]);
    expect(stories[0].imageUrl).toBe("https://signed.example/a1/x.webp");
    expect(storage.createSignedUrls).toHaveBeenCalledWith(["a1/x.webp"], 3600);
  });

  it("returns error state (no invented stories) when the table is missing", async () => {
    const { client } = makeClient({ storiesError: { message: "relation does not exist" } });
    await expect(fetchStories(client, NOW)).resolves.toEqual({ stories: [], error: true });
  });
});

describe("publishing", () => {
  it("publishes a text story trimmed, without lifetime fields", async () => {
    const { client, calls } = makeClient();
    await expect(
      publishTextStory(client, { authorId: "me", body: "  hello  ", background: "cream" })
    ).resolves.toEqual({ storyId: "new-story" });
    expect(calls[0].payload).toEqual({
      author_id: "me", kind: "text", body: "hello", background: "cream",
    });
  });

  it("uploads then inserts an image story under the author prefix", async () => {
    const { client, calls, storage } = makeClient();
    const blob = new Blob(["x"], { type: "image/webp" });
    await publishImageStory(client, {
      authorId: "me", blob, mimeType: "image/webp", width: 800, height: 1000,
      altText: "ورشة", caption: "", background: "sky", newObjectId: () => "obj1",
    });
    expect(storage.upload).toHaveBeenCalledWith(
      "me/obj1.webp", blob, expect.objectContaining({ contentType: "image/webp", upsert: false })
    );
    expect(calls[0].payload).toMatchObject({
      author_id: "me", kind: "image", storage_path: "me/obj1.webp",
      alt_text: "ورشة", mime_type: "image/webp", body: null,
    });
    expect(calls[0].payload).not.toHaveProperty("expires_at");
  });

  it("removes the uploaded object when the row insert fails", async () => {
    const { client, storage } = makeClient({ insertError: { message: "rls" } });
    const blob = new Blob(["x"], { type: "image/jpeg" });
    await expect(
      publishImageStory(client, {
        authorId: "me", blob, mimeType: "image/jpeg", width: 10, height: 10,
        altText: "alt", caption: "", background: "sky", newObjectId: () => "obj2",
      })
    ).rejects.toBeInstanceOf(StoryError);
    expect(storage.remove).toHaveBeenCalledWith(["me/obj2.jpg"]);
  });

  it("rejects invalid input before any network call", async () => {
    const { client, calls } = makeClient();
    await expect(
      publishTextStory(client, { authorId: "me", body: " ", background: "sky" })
    ).rejects.toMatchObject({ code: "text_required" });
    expect(calls).toEqual([]);
  });
});

describe("deleteStory", () => {
  it("deletes the row then the object", async () => {
    const { client, calls, storage } = makeClient();
    await expect(
      deleteStory(client, { id: "s1", storagePath: "me/x.webp" })
    ).resolves.toEqual({ objectRemoved: true });
    expect(calls).toEqual([{ table: "stories", op: "delete", payload: "s1" }]);
    expect(storage.remove).toHaveBeenCalledWith(["me/x.webp"]);
  });

  it("throws when the row delete is refused (not the owner)", async () => {
    const { client, storage } = makeClient({ deleteError: { message: "rls" } });
    await expect(
      deleteStory(client, { id: "s1", storagePath: "me/x.webp" })
    ).rejects.toMatchObject({ code: "delete" });
    expect(storage.remove).not.toHaveBeenCalled();
  });
});
