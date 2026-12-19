import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import SharePostButton from "./SharePostButton";

const POST_ID = "123e4567-e89b-42d3-a456-426614174000";

afterEach(() => {
  vi.restoreAllMocks();
  // @ts-expect-error test cleanup of stubbed navigator members
  delete navigator.share;
});

describe("SharePostButton", () => {
  it("copies the absolute post link when no native share sheet exists", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    render(<SharePostButton postId={POST_ID} />);
    fireEvent.click(screen.getByRole("button"));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(writeText.mock.calls[0][0]).toBe(
      `${window.location.origin}/posts/${POST_ID}`
    );
    expect(await screen.findByText(/copied|تم نسخ/)).toBeInTheDocument();
  });

  it("uses the native share sheet when available", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "share", { value: share, configurable: true });
    render(<SharePostButton postId={POST_ID} />);
    fireEvent.click(screen.getByRole("button"));
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    expect(share.mock.calls[0][0].url).toContain(`/posts/${POST_ID}`);
  });

  it("stays silent when the user dismisses the share sheet", async () => {
    const share = vi
      .fn()
      .mockRejectedValue(new DOMException("dismissed", "AbortError"));
    Object.defineProperty(navigator, "share", { value: share, configurable: true });
    render(<SharePostButton postId={POST_ID} />);
    fireEvent.click(screen.getByRole("button"));
    await waitFor(() => expect(share).toHaveBeenCalledTimes(1));
    expect(screen.queryByText(/Could not share|تعذر مشاركة/)).toBeNull();
  });
});
