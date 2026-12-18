import { afterEach, describe, expect, it, vi } from "vitest";
import { noStoreFetch } from "./supabaseServer";

describe("noStoreFetch", () => {
  afterEach(() => vi.restoreAllMocks());
  it("forces cache no-store so server lists cannot go stale", async () => {
    const fetchMock = vi.fn(async () => new Response("ok"));
    vi.stubGlobal("fetch", fetchMock);
    await noStoreFetch("https://example.supabase.co/rest/v1/profiles", { method: "GET" });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://example.supabase.co/rest/v1/profiles",
      expect.objectContaining({ method: "GET", cache: "no-store" })
    );
  });
});
