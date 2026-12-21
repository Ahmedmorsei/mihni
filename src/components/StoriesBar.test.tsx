import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Story } from "@/lib/stories";

const mocks = vi.hoisted(() => ({
  fetchStories: vi.fn(),
  publishTextStory: vi.fn(),
  publishImageStory: vi.fn(),
  deleteStory: vi.fn(),
}));

vi.mock("@/lib/stories", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/stories")>();
  return {
    ...actual,
    fetchStories: mocks.fetchStories,
    publishTextStory: mocks.publishTextStory,
    publishImageStory: mocks.publishImageStory,
    deleteStory: mocks.deleteStory,
  };
});

vi.mock("@/lib/supabaseClient", () => ({
  supabase: {
    auth: {
      getUser: async () => ({ data: { user: { id: "me" } } }),
      onAuthStateChange: () => ({
        data: { subscription: { unsubscribe: () => undefined } },
      }),
    },
    from: (table: string) => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data:
              table === "profiles"
                ? { id: "me", full_name: "Me Myself", username: "me", avatar_url: null }
                : null,
            error: null,
          }),
          eq: () => ({
            maybeSingle: async () => ({ data: null, error: null }),
          }),
        }),
      }),
    }),
    storage: { from: () => ({}) },
  },
}));

vi.mock("@/lib/auth/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "me" },
    profile: { id: "me", full_name: "Me Myself", username: "me", avatar_url: null, headline: null },
    refreshProfile: async () => {},
  }),
}));

import StoriesBar from "./StoriesBar";

const inHours = (hours: number) => new Date(Date.now() + hours * 3600_000).toISOString();

const textStory = (overrides: Partial<Story>): Story => ({
  id: "s1",
  authorId: "other",
  authorName: "سارة النجار",
  authorUsername: "sara",
  authorAvatar: null,
  kind: "text",
  body: "نصيحة من الورشة",
  imageUrl: null,
  altText: null,
  storagePath: null,
  background: "mint",
  createdAt: inHours(-2),
  expiresAt: inHours(22),
  ...overrides,
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.publishTextStory.mockResolvedValue({ storyId: "new" });
  mocks.deleteStory.mockResolvedValue({ objectRemoved: true });
});

describe("StoriesBar", () => {
  it("renders the tray with add tile and real author groups", async () => {
    mocks.fetchStories.mockResolvedValue({
      stories: [textStory({})],
      error: false,
    });
    render(<StoriesBar />);
    expect(await screen.findByText("قصص مهنية")).toBeInTheDocument();
    expect(await screen.findByText("أضف قصتك")).toBeInTheDocument();
    expect(await screen.findByText("سارة النجار")).toBeInTheDocument();
  });

  it("shows the honest empty state when there are no stories", async () => {
    mocks.fetchStories.mockResolvedValue({ stories: [], error: false });
    render(<StoriesBar />);
    expect(await screen.findByText(/لا توجد قصص الآن/)).toBeInTheDocument();
  });

  it("shows a load error with retry instead of invented stories", async () => {
    mocks.fetchStories.mockResolvedValue({ stories: [], error: true });
    render(<StoriesBar />);
    expect(await screen.findByText("تعذر تحميل القصص الآن.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "إعادة المحاولة" })).toBeInTheDocument();
  });

  it("opens the viewer, navigates, and closes with Escape", async () => {
    mocks.fetchStories.mockResolvedValue({
      stories: [
        textStory({ id: "s1", body: "الأولى", createdAt: inHours(-3), expiresAt: inHours(21) }),
        textStory({ id: "s2", body: "الثانية", createdAt: inHours(-1), expiresAt: inHours(23) }),
      ],
      error: false,
    });
    render(<StoriesBar />);
    fireEvent.click(await screen.findByRole("button", { name: /افتح قصة/ }));
    expect(await screen.findByText("الأولى")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "القصة التالية" }));
    expect(await screen.findByText("الثانية")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    );
  });

  it("publishes a text story from the composer", async () => {
    mocks.fetchStories.mockResolvedValue({ stories: [], error: false });
    render(<StoriesBar />);
    fireEvent.click(await screen.findByText("أضف قصتك"));
    const textarea = await screen.findByLabelText("نص قصتك");
    fireEvent.change(textarea, { target: { value: "أنجزت أول خطوة اليوم" } });
    fireEvent.click(screen.getByRole("button", { name: "نشر القصة" }));
    await waitFor(() =>
      expect(mocks.publishTextStory).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ authorId: "me", body: "أنجزت أول خطوة اليوم" })
      )
    );
    expect(await screen.findByText("قصتك ظاهرة الآن لمدة ٢٤ ساعة.")).toBeInTheDocument();
  });

  it("lets the owner delete their own story from the viewer", async () => {
    mocks.fetchStories.mockResolvedValue({
      stories: [
        textStory({
          id: "mine",
          authorId: "me",
          authorName: "Me Myself",
          authorUsername: "me",
          body: "قصتي",
        }),
      ],
      error: false,
    });
    render(<StoriesBar />);
    fireEvent.click(await screen.findByRole("button", { name: /افتح قصة/ }));
    fireEvent.click(await screen.findByRole("button", { name: "حذف القصة" }));
    fireEvent.click(screen.getByRole("button", { name: "نعم، احذف" }));
    await waitFor(() =>
      expect(mocks.deleteStory).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ id: "mine" })
      )
    );
  });
});
