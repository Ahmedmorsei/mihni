import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import PostMediaCarousel from "./PostMediaCarousel";
import type { PostMediaItem } from "@/lib/postMedia";

vi.mock("@/lib/supabaseClient", () => ({ supabase: {} }));

const item = (n: number): PostMediaItem => ({
  id: `media-${n}`,
  ownerId: "owner-1",
  storagePath: `owner/post/${n}.jpg`,
  url: `https://signed.example/${n}.jpg`,
  altText: `وصف الصورة ${n}`,
  width: 800,
  height: 600,
  sortOrder: n - 1,
});

describe("PostMediaCarousel", () => {
  it("renders alt text and advances with the next button", () => {
    render(<PostMediaCarousel items={[item(1), item(2)]} />);
    expect(screen.getByAltText("وصف الصورة 1")).toBeInTheDocument();
    expect(screen.getByAltText("وصف الصورة 2")).toBeInTheDocument();
    expect(screen.getByText(/1 \/ 2/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /التالي|Next/ }));
    expect(screen.getByText(/2 \/ 2/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /السابقة|Previous/ }));
    expect(screen.getByText(/1 \/ 2/)).toBeInTheDocument();
  });

  it("hides controls for a single image and renders nothing when empty", () => {
    const { rerender, container } = render(<PostMediaCarousel items={[item(1)]} />);
    expect(screen.queryByRole("button")).toBeNull();
    rerender(<PostMediaCarousel items={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
