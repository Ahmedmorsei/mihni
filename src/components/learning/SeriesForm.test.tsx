import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import SeriesForm from "./SeriesForm";
import LessonForm from "./LessonForm";

describe("SeriesForm", () => {
  it("submits draft by default and published via the publish button", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<SeriesForm busy={false} onSubmit={onSubmit} />);
    await userEvent.type(screen.getByLabelText("عنوان السلسلة"), "أساسيات النجارة");
    await userEvent.type(screen.getByLabelText("التصنيف"), "حرف");
    await userEvent.click(screen.getByRole("button", { name: "حفظ كمسودة" }));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ title: "أساسيات النجارة", category: "حرف", status: "draft" })
    );
    await userEvent.click(screen.getByRole("button", { name: "نشر السلسلة" }));
    expect(onSubmit).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: "published" })
    );
  });

  it("rejects a non-https cover without submitting", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<SeriesForm busy={false} onSubmit={onSubmit} />);
    await userEvent.type(screen.getByLabelText("عنوان السلسلة"), "سلسلة");
    await userEvent.type(
      screen.getByLabelText(/رابط صورة الغلاف/),
      "http://example.com/x.jpg"
    );
    await userEvent.click(screen.getByRole("button", { name: "حفظ كمسودة" }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });
});

describe("LessonForm", () => {
  it("canonicalises an official embed and rejects other providers", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<LessonForm sortOrder={3} busy={false} onSubmit={onSubmit} />);
    await userEvent.type(screen.getByLabelText("عنوان الدرس"), "الدرس الأول");
    await userEvent.type(
      screen.getByLabelText(/رابط فيديو/),
      "https://www.tiktok.com/@u/video/1"
    );
    await userEvent.click(screen.getByRole("button", { name: "نشر الدرس" }));
    expect(onSubmit).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toBeInTheDocument();

    const media = screen.getByLabelText(/رابط فيديو/);
    await userEvent.clear(media);
    await userEvent.type(media, "https://youtu.be/dQw4w9WgXcQ");
    await userEvent.click(screen.getByRole("button", { name: "نشر الدرس" }));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        media_url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        sort_order: 3,
        status: "published",
      })
    );
  });
});
