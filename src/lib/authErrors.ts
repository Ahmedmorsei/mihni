// Map raw Supabase Auth errors to persistent, honest Arabic messages.
// Never reveal whether an account exists beyond what the flow requires.
export function mapAuthError(error: { message?: string } | null | undefined): string {
  const message = (error?.message ?? "").toLowerCase();
  if (message.includes("invalid login credentials")) {
    return "بيانات الدخول غير صحيحة. تحقق من البريد وكلمة المرور ثم حاول مرة أخرى.";
  }
  if (message.includes("email not confirmed")) {
    return "لم يتم تأكيد بريدك بعد. افتح رابط التأكيد المرسل إليك أو أعد إرساله من صفحة إنشاء الحساب.";
  }
  if (message.includes("rate limit") || message.includes("too many")) {
    return "تم تجاوز حد المحاولات أو رسائل البريد مؤقتاً. انتظر قليلاً ثم حاول مرة أخرى.";
  }
  if (message.includes("already registered") || message.includes("already exists")) {
    return "إذا كان هذا البريد مسجلاً من قبل، سجّل الدخول أو استعد كلمة المرور بدل إنشاء حساب جديد.";
  }
  if (message.includes("password")) {
    return "كلمة المرور لا تستوفي المتطلبات. اختر كلمة مرور أقوى ثم حاول مرة أخرى.";
  }
  if (message.includes("fetch") || message.includes("network")) {
    return "تعذر الاتصال بالخادم. تحقق من اتصالك ثم حاول مرة أخرى.";
  }
  return "حدث خطأ غير متوقع. حاول مرة أخرى بعد قليل.";
}

export const AUTH_NETWORK_ERROR =
  "تعذر الاتصال بالخادم. تحقق من اتصالك ثم حاول مرة أخرى.";

export const SIGNUP_NEUTRAL_MESSAGE =
  "إذا كان البريد جديداً، ستصلك رسالة تأكيد. وإذا كان مسجلاً من قبل، سجّل الدخول أو استعد كلمة المرور.";

export function isAuthRateLimitError(error: { message?: string } | null | undefined): boolean {
  const message = (error?.message ?? "").toLowerCase();
  return message.includes("rate limit") || message.includes("too many");
}

// Cooldown after a resend attempt: on success and on rate-limit alike,
// so the UI cannot hammer an already-exhausted email quota.
export function resendCooldownSeconds(error: { message?: string } | null | undefined): number {
  return !error || isAuthRateLimitError(error) ? 60 : 0;
}
