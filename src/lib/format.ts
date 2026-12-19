import type { Locale } from "@/lib/i18n/config";

// Date/time formatting that stays readable inside mixed-direction text.
//
// Why not `new Intl.DateTimeFormat(locale, { dateStyle: "medium" })`?
// With the bare "ar" locale that yields a numeric date such as
// "18/12/2026". Joined after a Latin place name inside an RTL line
// ("Cairo · 18/12/2026") the bidi algorithm reorders the neutral
// separators and digit runs, rendering as "2026/12/Cairo · 18".
//
// Fixes applied here:
// 1. Explicit regional locales (ar-EG / en-US) with a spelled-out month,
//    so the date is anchored by Arabic/Latin letters, not bare digits.
// 2. `formatLocationDate` wraps each part in Unicode bidi isolates
//    (FSI … PDI) so a Latin place name and an Arabic date can never
//    reorder each other, whichever direction the surrounding UI uses.
//    Prefer rendering the parts in separate <bdi> elements when possible;
//    this helper covers plain-string contexts.

const intlLocale: Record<Locale, string> = {
  ar: "ar-EG",
  en: "en-US",
};

const FSI = "⁦"; // FIRST STRONG ISOLATE
const PDI = "⁩"; // POP DIRECTIONAL ISOLATE

export function isolateBidi(text: string): string {
  return `${FSI}${text}${PDI}`;
}

/** "١٨ ديسمبر ٢٠٢٦" (ar) / "December 18, 2026" (en). Empty string for invalid input. */
export function formatDate(locale: Locale, value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(intlLocale[locale] ?? intlLocale.ar, {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}

/** Short time such as "٣:٤٥ م" (ar) / "3:45 PM" (en), bidi-isolated. */
export function formatTime(locale: Locale, value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return isolateBidi(
    new Intl.DateTimeFormat(intlLocale[locale] ?? intlLocale.ar, {
      hour: "numeric",
      minute: "2-digit",
    }).format(date),
  );
}

/**
 * "⁦Cairo⁩ · ⁦١٨ ديسمبر ٢٠٢٦⁩" — place and date each isolated so the
 * visual order always matches the logical order in RTL and LTR alike.
 * Either part may be omitted.
 */
export function formatLocationDate(
  locale: Locale,
  location: string | null | undefined,
  value: string | Date,
): string {
  const parts = [location?.trim(), formatDate(locale, value)].filter(
    (part): part is string => Boolean(part),
  );
  return parts.map(isolateBidi).join(" · ");
}
