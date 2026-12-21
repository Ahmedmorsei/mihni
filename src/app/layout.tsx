import "./globals.css";
import Navbar from "@/components/Navbar";
import SiteFooter from "@/components/SiteFooter";
import Providers from "@/components/Providers";
import type { Metadata } from "next";
import { Manrope, Noto_Sans_Arabic } from "next/font/google";

const notoSansArabic = Noto_Sans_Arabic({
  subsets: ["arabic"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-noto-arabic",
  display: "swap",
});

const manrope = Manrope({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-manrope",
  display: "swap",
});

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://mihni.work";
const siteName = "مِهني | Mihni";
const siteDescription = "مِهني منصة للعمل الحقيقي تجمع أصحاب المهارات والشركات والعملاء بثقة.";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: siteName,
    template: `%s | ${siteName}`,
  },
  description: siteDescription,
  keywords: ["مِهني", "عمل", "محترفون", "فرص عمل"],
  authors: [{ name: "Mihni" }],
  icons: {
    icon: "/icon.svg",
    shortcut: "/icon.svg",
    apple: "/icon.svg",
  },
  openGraph: {
    type: "website",
    url: siteUrl,
    title: siteName,
    description: siteDescription,
    siteName,
  },
  twitter: {
    card: "summary_large_image",
    title: siteName,
    description: siteDescription,
  },
};

// Applied before hydration so the correct theme is set on first paint and
// there's no light -> dark (or dark -> light) flash for returning visitors.
// Owner visual reference is a light cream canvas: visitors without a
// stored preference get light, while a stored choice always wins.
const themeInitScript = `
(function () {
  try {
    var stored = localStorage.getItem("theme");
    var isDark = stored ? stored === "dark" : false;
    if (isDark) {
      document.documentElement.classList.add("dark");
    }
  } catch (e) {}
  try {
    var storedLocale = localStorage.getItem("locale");
    var locale = storedLocale === "ar" || storedLocale === "en" ? storedLocale : null;
    if (!locale) {
      var languages = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || ""];
      var arabicRegions = ["EG","SA","AE","KW","QA","BH","OM","JO","LB","SY","IQ","YE","PS","SD","LY","TN","DZ","MA","MR","SO","DJ","KM"];
      var arabic = languages.some(function (language) {
        var parts = String(language).toLowerCase().split("-");
        return parts[0] === "ar" || (parts[1] && arabicRegions.indexOf(parts[1].toUpperCase()) !== -1);
      });
      if (!arabic) {
        var timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
        arabic = ["Africa/Cairo","Africa/Algiers","Africa/Casablanca","Africa/Khartoum","Africa/Tripoli","Africa/Tunis","Africa/Nouakchott","Africa/Mogadishu","Africa/Djibouti","Indian/Comoro","Asia/Riyadh","Asia/Dubai","Asia/Kuwait","Asia/Qatar","Asia/Bahrain","Asia/Muscat","Asia/Amman","Asia/Beirut","Asia/Damascus","Asia/Baghdad","Asia/Aden","Asia/Gaza","Asia/Hebron"].indexOf(timeZone) !== -1;
      }
      locale = arabic ? "ar" : "en";
    }
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === "ar" ? "rtl" : "ltr";
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="ar" dir="rtl" suppressHydrationWarning className={`${notoSansArabic.variable} ${manrope.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body>
        <Providers>
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:start-2 focus:z-50 focus:bg-brand-solid focus:text-white focus:px-4 focus:py-2 focus:rounded-md"
          >
            Skip to main content
          </a>
          <Navbar />
          {/* Reserve space for the mobile bottom nav (+ safe area). */}
          <div className="pb-[calc(92px+env(safe-area-inset-bottom))] lg:pb-0">
            <main id="main-content" className="min-h-[80vh]">
              {children}
            </main>
            <SiteFooter />
          </div>
        </Providers>
      </body>
    </html>
  );
}
