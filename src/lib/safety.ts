// Safety v1 helpers: report reasons and input validation.
// The database enforces the same bounds; these mirror them for UX.

// Mirrors reports_target_type_check (20261219211000). The database also
// requires the target to be visible to the reporter and, for
// comment/quiz/poll, not the reporter's own content.
export const REPORT_TARGET_TYPES = [
  "profile",
  "post",
  "job",
  "service",
  "request",
  "comment",
  "quiz",
  "poll",
  "story",
] as const;
export type ReportTargetType = (typeof REPORT_TARGET_TYPES)[number];

export const REPORT_REASONS = ["spam", "abuse", "fake", "other"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const reportReasonLabels: Record<ReportReason, string> = {
  spam: "محتوى مزعج أو إعلاني",
  abuse: "إساءة أو مضايقة",
  fake: "حساب أو محتوى وهمي",
  other: "سبب آخر",
};

export const MAX_REPORT_DETAILS_LENGTH = 500;

export type ReportInput = {
  targetType: string;
  reason: string;
  details: string;
};

export function validateReportInput(input: ReportInput): string | null {
  if (!(REPORT_TARGET_TYPES as readonly string[]).includes(input.targetType)) {
    return "نوع البلاغ غير صالح.";
  }
  if (!(REPORT_REASONS as readonly string[]).includes(input.reason)) {
    return "اختر سبب البلاغ.";
  }
  if (input.details.trim().length > MAX_REPORT_DETAILS_LENGTH) {
    return `التفاصيل يجب ألا تتجاوز ${MAX_REPORT_DETAILS_LENGTH} حرف.`;
  }
  return null;
}
