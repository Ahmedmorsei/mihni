import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import LessonProgressControls from "./LessonProgressControls";
import type { LessonProgressRow } from "@/lib/learning";

const row: LessonProgressRow = {
  user_id: "learner",
  lesson_id: "l1",
  status: "started",
  progress_percent: 40,
  last_position_seconds: 95,
  started_at: "2026-12-19T00:00:00Z",
  completed_at: null,
};

describe("LessonProgressControls", () => {
  it("offers start/save/complete before any progress exists", async () => {
    const onAction = vi.fn().mockResolvedValue(undefined);
    render(<LessonProgressControls progress={null} busy={false} onAction={onAction} />);
    expect(screen.getByText("لم يبدأ")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "بدء الدرس" }));
    expect(onAction).toHaveBeenCalledWith("start", { percent: 0, positionSeconds: 0 });
  });

  it("shows saved percent/position and saves edits", async () => {
    const onAction = vi.fn().mockResolvedValue(undefined);
    render(<LessonProgressControls progress={row} busy={false} onAction={onAction} />);
    expect(screen.getByText(/قيد التقدم/)).toBeInTheDocument();
    expect(screen.getByText(/استكمل من الثانية 95/)).toBeInTheDocument();
    const percent = screen.getByLabelText("نسبة الإكمال %");
    await userEvent.clear(percent);
    await userEvent.type(percent, "60");
    await userEvent.click(screen.getByRole("button", { name: "حفظ التقدم" }));
    expect(onAction).toHaveBeenCalledWith("save", { percent: 60, positionSeconds: 95 });
    await userEvent.click(screen.getByRole("button", { name: "إكمال الدرس" }));
    expect(onAction).toHaveBeenCalledWith("complete", { percent: 100, positionSeconds: 95 });
  });

  it("completed lessons can be reset, not completed again", async () => {
    const onAction = vi.fn().mockResolvedValue(undefined);
    render(
      <LessonProgressControls
        progress={{ ...row, status: "completed", progress_percent: 100 }}
        busy={false}
        onAction={onAction}
      />
    );
    expect(screen.queryByRole("button", { name: "إكمال الدرس" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "تصفير التقدم" }));
    expect(onAction).toHaveBeenCalledWith("reset", { percent: 0, positionSeconds: 0 });
  });
});
