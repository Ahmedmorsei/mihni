"use client";

import { useEffect, useState } from "react";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import type { LessonProgressRow, ProgressAction } from "@/lib/learning";
import { inputClasses, primaryButtonClasses, secondaryButtonClasses } from "./formStyles";

/**
 * Private per-learner progress for one lesson: start, save percent +
 * resume position, complete, or reset. The row is only ever read/written
 * for the signed-in learner (RLS: user_id = auth.uid()); nothing here is
 * shown to the series author or other learners.
 */
export default function LessonProgressControls({
  progress,
  busy,
  onAction,
}: {
  progress: LessonProgressRow | null;
  busy: boolean;
  onAction: (
    action: ProgressAction,
    input: { percent: number; positionSeconds: number }
  ) => Promise<void>;
}) {
  const { t } = useLanguage();
  const [percent, setPercent] = useState(progress?.progress_percent ?? 0);
  const [position, setPosition] = useState(progress?.last_position_seconds ?? 0);

  useEffect(() => {
    setPercent(progress?.progress_percent ?? 0);
    setPosition(progress?.last_position_seconds ?? 0);
  }, [progress?.lesson_id, progress?.progress_percent, progress?.last_position_seconds]);

  const completed = progress?.status === "completed";
  const statusLabel = completed
    ? t("learn.completed")
    : progress
      ? t("learn.inProgress")
      : t("learn.notStarted");

  return (
    <section
      aria-label={t("learn.progressTitle")}
      className="mt-4 rounded-3xl bg-ref-mint p-5 text-black dark:bg-night-raised dark:text-white"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-extrabold">{t("learn.progressTitle")}</h3>
        <span className="rounded-full bg-white/85 px-3 py-1 text-xs font-extrabold text-black">
          {statusLabel}
          {progress ? ` · ${progress.progress_percent}%` : ""}
        </span>
      </div>
      {progress && (progress.last_position_seconds ?? 0) > 0 && !completed && (
        <p className="mt-2 text-sm font-semibold">
          {t("learn.resumeAt")} {progress.last_position_seconds}
        </p>
      )}
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1.5 text-sm font-bold">
          {t("learn.percentLabel")}
          <input
            type="number"
            min={0}
            max={100}
            value={percent}
            onChange={(e) => setPercent(Number(e.target.value))}
            className={inputClasses}
          />
        </label>
        <label className="grid gap-1.5 text-sm font-bold">
          {t("learn.positionLabel")}
          <input
            type="number"
            min={0}
            max={86400}
            value={position}
            onChange={(e) => setPosition(Number(e.target.value))}
            className={inputClasses}
          />
        </label>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {!progress && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void onAction("start", { percent: 0, positionSeconds: 0 })}
            className={primaryButtonClasses}
          >
            {t("learn.startLesson")}
          </button>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() => void onAction("save", { percent, positionSeconds: position })}
          className={progress ? primaryButtonClasses : secondaryButtonClasses}
        >
          {t("learn.saveProgress")}
        </button>
        {!completed && (
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void onAction("complete", { percent: 100, positionSeconds: position })
            }
            className={secondaryButtonClasses}
          >
            {t("learn.completeLesson")}
          </button>
        )}
        {progress && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void onAction("reset", { percent: 0, positionSeconds: 0 })}
            className={secondaryButtonClasses}
          >
            {t("learn.resetProgress")}
          </button>
        )}
      </div>
    </section>
  );
}
