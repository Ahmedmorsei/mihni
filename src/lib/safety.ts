// Safety v1 helpers: report reasons and input validation.
// The database enforces the same bounds; these mirror them for UX.

// Mirrors reports_target_type_check (20261221220000, same 14 types as
// 20261221210000). The database also requires the target to exist, be
// published/public under its own visibility rule, not be in a blocked
// pair with the reporter, and not belong to the reporter. Keep this
// list in the migration's order; safety.test.ts pins the two together.
export const REPORT_TARGET_TYPES = [
  "profile",
  "post",
  "job",
  "service",
  "request",
  "series",
  "lesson",
  "post_media",
  "comment",
  "quiz",
  "poll",
  "story",
  "project",
  "skill_evidence",
] as const;
export type ReportTargetType = (typeof REPORT_TARGET_TYPES)[number];

// Mirrors reports_reason_check (20261219121000; later migrations do
// not change it).
export const REPORT_REASONS = [
  "spam",
  "abuse",
  "fake",
  "copyright",
  "other",
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const reportReasonLabels: Record<ReportReason, string> = {
  spam: "محتوى مزعج أو إعلاني",
  abuse: "إساءة أو مضايقة",
  fake: "حساب أو محتوى وهمي",
  copyright: "انتهاك حقوق نشر أو ملكية",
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
