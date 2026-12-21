import { describe, expect, it, vi } from "vitest";
import {
  PostMediaError,
  fetchPostMedia,
  groupMediaByPost,
  postMediaStoragePath,
  publishPostWithMedia,
  reencodePostImage,
  scaledDimensions,
  validatePostMediaDrafts,
  type PostMediaClient,
  type PostMediaDraft,
  type PostMediaRow,
  type ReencodeDeps,
} from "./postMedia";

const draft = (overrides: Partial<PostMediaDraft> = {}): PostMediaDraft => ({
  blob: new Blob(["x".repeat(100)], { type: "image/jpeg" }),
  mimeType: "image/jpeg",
  width: 800,
  height: 600,
  altText: "ورشة نجارة أثناء العمل",
  ...overrides,
});

describe("post media validation", () => {
  it("requires alt text and caps slides at 10", () => {
    expect(validatePostMediaDrafts([draft()]).ok).toBe(true);
    expect(validatePostMediaDrafts([draft({ altText: "  " })])).toMatchObject({
      ok: false,
      error: "alt_text",
      index: 0,
    });
    expect(
      validatePostMediaDrafts(Array.from({ length: 11 }, () => draft()))
    ).toMatchObject({ ok: false, error: "too_many" });
  });

  it("rejects oversize blobs and bad mime types", () => {
    expect(
      validatePostMediaDrafts([
        draft({ blob: new Blob(["x".repeat(5242881)], { type: "image/jpeg" }) }),
      ])
    ).toMatchObject({ ok: false, error: "byte_size" });
    expect(
      validatePostMediaDrafts([draft({ mimeType: "image/gif" as never })])
    ).toMatchObject({ ok: false, error: "mime_type" });
  });

  it("builds owner/post storage paths and scales dimensions", () => {
    expect(postMediaStoragePath("owner-1", "post-1", "obj-1", "image/webp")).toBe(
      "owner-1/post-1/obj-1.webp"
    );
    expect(scaledDimensions(4000, 2000)).toEqual({ width: 2048, height: 1024 });
    expect(scaledDimensions(800, 600)).toEqual({ width: 800, height: 600 });
  });
});

describe("reencodePostImage (EXIF strip via canvas re-encode)", () => {
  const deps = (encode: ReencodeDeps["encode"]): ReencodeDeps => ({
    decode: vi.fn(async () => ({
      width: 4000,
      height: 2000,
      source: {} as CanvasImageSource,
    })),
    encode,
  });

  it("downscales and falls back when the browser cannot encode webp", async () => {
    const encode = vi.fn(async (_img, _w, _h, mime) =>
      mime === "image/webp"
        ? new Blob(["png-bytes"], { type: "image/png" }) // silent fallback
        : new Blob(["jpeg-bytes"], { type: "image/jpeg" })
    );
    const file = new File(["original-with-exif"], "photo.jpg", { type: "image/jpeg" });
    const result = await reencodePostImage(file, deps(encode as ReencodeDeps["encode"]));
    expect(result).toMatchObject({ mimeType: "image/jpeg", width: 2048, height: 1024 });
    expect(await result.blob.text()).toBe("jpeg-bytes");
  });

  it("steps quality down until the file fits 5 MiB", async () => {
    const encode = vi.fn(async (_img, _w, _h, mime, quality) =>
      mime === "image/png"
        ? new Blob(["x".repeat(6_000_000)], { type: mime }) // PNG cannot shrink
        : new Blob(["x".repeat(quality > 0.65 ? 6_000_000 : 1_000)], { type: mime })
    );
    const file = new File(["original"], "photo.png", { type: "image/png" });
    const result = await reencodePostImage(file, deps(encode as ReencodeDeps["encode"]));
    expect(result.mimeType).toBe("image/webp");
    expect(result.blob.size).toBeLessThanOrEqual(5242880);
  });

  it("rejects gif/svg and oversize originals before decoding", async () => {
    const decode = vi.fn();
    await expect(
      reencodePostImage(new File(["x"], "a.gif", { type: "image/gif" }), {
        decode,
        encode: vi.fn(),
      })
    ).rejects.toMatchObject({ code: "mime_type" });
    await expect(
      reencodePostImage(
        new File(["x".repeat(20 * 1024 * 1024 + 1)], "a.jpg", { type: "image/jpeg" }),
        { decode, encode: vi.fn() }
      )
    ).rejects.toMatchObject({ code: "original_too_large" });
    expect(decode).not.toHaveBeenCalled();
  });
});

function fakeClient(options: { failUploadAt?: number; failAttach?: boolean } = {}) {
  const calls = {
    uploads: [] as string[],
    removed: [] as string[],
    mediaRows: [] as Array<Record<string, unknown>>,
    deletedPosts: [] as string[],
  };
  let uploadCount = 0;
  const client: PostMediaClient = {
    from: (table: string) => {
      if (table === "posts") {
        return {
          insert: () => ({
            select: () => ({
              single: async () => ({ data: { id: "post-1" }, error: null }),
            }),
          }),
          delete: () => ({
            eq: async (_col: string, id: string) => {
              calls.deletedPosts.push(id);
              return { error: null };
            },
          }),
        };
      }
      return {
        insert: async (rows: Array<Record<string, unknown>>) => {
          calls.mediaRows = rows;
          return { error: options.failAttach ? new Error("attach") : null };
        },
      };
    },
    storage: {
      from: () => ({
        upload: async (path: string) => {
          uploadCount += 1;
          if (options.failUploadAt === uploadCount) return { error: new Error("upload") };
          calls.uploads.push(path);
          return { error: null };
        },
        remove: async (paths: string[]) => {
          calls.removed.push(...paths);
          return { error: null };
        },
        createSignedUrls: async () => ({ data: [], error: null }),
      }),
    },
  };
  return { client, calls };
}

describe("publishPostWithMedia", () => {
  it("uploads under owner/post and inserts rows with alt_text + sort_order", async () => {
    const { client, calls } = fakeClient();
    let n = 0;
    const result = await publishPostWithMedia(client, {
      authorId: "owner-1",
      body: "منشور",
      drafts: [draft(), draft({ altText: "صورة ثانية" })],
      newObjectId: () => `obj-${++n}`,
    });
    expect(result.postId).toBe("post-1");
    expect(calls.uploads).toEqual([
      "owner-1/post-1/obj-1.jpg",
      "owner-1/post-1/obj-2.jpg",
    ]);
    expect(calls.mediaRows).toMatchObject([
      { post_id: "post-1", owner_id: "owner-1", alt_text: "ورشة نجارة أثناء العمل", sort_order: 0 },
      { alt_text: "صورة ثانية", sort_order: 1 },
    ]);
    expect(calls.mediaRows[0]).not.toHaveProperty("duration_seconds");
    expect(calls.deletedPosts).toEqual([]);
  });

  it("rolls back objects and the post when an upload fails", async () => {
    const { client, calls } = fakeClient({ failUploadAt: 2 });
    await expect(
      publishPostWithMedia(client, {
        authorId: "owner-1",
        body: "منشور",
        drafts: [draft(), draft()],
        newObjectId: () => "obj",
      })
    ).rejects.toBeInstanceOf(PostMediaError);
    expect(calls.removed).toEqual(["owner-1/post-1/obj.jpg"]);
    expect(calls.deletedPosts).toEqual(["post-1"]);
  });

  it("rolls back when attaching rows fails (e.g. alt_text not migrated yet)", async () => {
    const { client, calls } = fakeClient({ failAttach: true });
    await expect(
      publishPostWithMedia(client, {
        authorId: "owner-1",
        body: "منشور",
        drafts: [draft()],
        newObjectId: () => "obj",
      })
    ).rejects.toMatchObject({ code: "attach" });
    expect(calls.removed).toEqual(["owner-1/post-1/obj.jpg"]);
    expect(calls.deletedPosts).toEqual(["post-1"]);
  });

  it("refuses to publish without alt text before touching the network", async () => {
    const { client, calls } = fakeClient();
    await expect(
      publishPostWithMedia(client, {
        authorId: "owner-1",
        body: "منشور",
        drafts: [draft({ altText: "" })],
      })
    ).rejects.toMatchObject({ code: "alt_text" });
    expect(calls.uploads).toEqual([]);
    expect(calls.deletedPosts).toEqual([]);
  });
});

const row = (overrides: Partial<PostMediaRow> = {}): PostMediaRow => ({
  id: "media-1",
  post_id: "post-1",
  owner_id: "owner-1",
  storage_path: "owner-1/post-1/a.jpg",
  alt_text: "وصف",
  mime_type: "image/jpeg",
  byte_size: 100,
  width: 800,
  height: 600,
  duration_seconds: null,
  sort_order: 0,
  ...overrides,
});

describe("fetchPostMedia / grouping", () => {
  it("sorts by sort_order, omits unsigned objects, tolerates legacy null alt", () => {
    const byPost = groupMediaByPost(
      [
        row({ storage_path: "owner-1/post-1/b.jpg", sort_order: 1, alt_text: null }),
        row({ storage_path: "owner-1/post-1/a.jpg", sort_order: 0 }),
        row({ storage_path: "owner-1/post-1/c.jpg", sort_order: 2 }),
      ],
      new Map([
        ["owner-1/post-1/a.jpg", "https://signed/a"],
        ["owner-1/post-1/b.jpg", "https://signed/b"],
      ])
    );
    expect(byPost.get("post-1")?.map((item) => item.url)).toEqual([
      "https://signed/a",
      "https://signed/b",
    ]);
    expect(byPost.get("post-1")?.[1].altText).toBe("");
    // id/owner ride along so the image itself is reportable.
    expect(byPost.get("post-1")?.[0]).toMatchObject({ id: "media-1", ownerId: "owner-1" });
  });

  it("degrades to empty + error when the query fails (pre-migration)", async () => {
    const client: PostMediaClient = {
      from: () => ({
        select: () => ({
          in: () => ({
            order: async () => ({ data: null, error: new Error("alt_text missing") }),
          }),
        }),
      }),
      storage: { from: () => ({}) as never },
    };
    const result = await fetchPostMedia(client, ["post-1"]);
    expect(result.error).toBe(true);
    expect(result.byPost.size).toBe(0);
  });

  it("mints signed URLs for the private bucket", async () => {
    const createSignedUrls = vi.fn(async (paths: string[]) => ({
      data: paths.map((path) => ({ path, signedUrl: `https://signed/${path}`, error: null })),
      error: null,
    }));
    const client: PostMediaClient = {
      from: () => ({
        select: () => ({
          in: () => ({ order: async () => ({ data: [row()], error: null }) }),
        }),
      }),
      storage: {
        from: (bucket: string) => {
          expect(bucket).toBe("post-media");
          return { createSignedUrls } as never;
        },
      },
    };
    const result = await fetchPostMedia(client, ["post-1"]);
    expect(createSignedUrls).toHaveBeenCalledWith(["owner-1/post-1/a.jpg"], 3600);
    expect(result.byPost.get("post-1")?.[0].altText).toBe("وصف");
  });
});
