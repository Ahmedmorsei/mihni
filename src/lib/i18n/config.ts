// Supported locales for the app. Add a new code here + a matching
// src/messages/<code>.json file to add a language.
export const locales = ["ar", "en"] as const;

export type Locale = (typeof locales)[number];

export const defaultLocale: Locale = "ar";

export const localeNames: Record<Locale, string> = {
  en: "English",
  ar: "العربية",
};

// Client-side region signals only: browser languages and IANA time zone.
// No geolocation permission, IP lookup, or paid service is used.
const arabicRegions = new Set([
  "EG", "SA", "AE", "KW", "QA", "BH", "OM", "JO", "LB", "SY", "IQ",
  "YE", "PS", "SD", "LY", "TN", "DZ", "MA", "MR", "SO", "DJ", "KM",
]);

const arabicTimeZones = new Set([
  "Africa/Cairo", "Africa/Algiers", "Africa/Casablanca", "Africa/Khartoum",
  "Africa/Tripoli", "Africa/Tunis", "Africa/Nouakchott", "Africa/Mogadishu",
  "Africa/Djibouti", "Indian/Comoro", "Asia/Riyadh", "Asia/Dubai",
  "Asia/Kuwait", "Asia/Qatar", "Asia/Bahrain", "Asia/Muscat", "Asia/Amman",
  "Asia/Beirut", "Asia/Damascus", "Asia/Baghdad", "Asia/Aden", "Asia/Gaza",
  "Asia/Hebron",
]);

export function detectLocale(
  languages: readonly string[] = [],
  timeZone?: string,
): Locale {
  for (const language of languages) {
    const [primary, region] = language.toLowerCase().split("-");
    if (primary === "ar") return "ar";
    if (region && arabicRegions.has(region.toUpperCase())) return "ar";
  }
  if (timeZone && arabicTimeZones.has(timeZone)) return "ar";
  return "en";
}

export function detectBrowserLocale(): Locale {
  if (typeof window === "undefined") return defaultLocale;
  const languages = navigator.languages?.length
    ? navigator.languages
    : [navigator.language].filter(Boolean);
  let timeZone: string | undefined;
  try {
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    timeZone = undefined;
  }
  return detectLocale(languages, timeZone);
}
