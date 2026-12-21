import "./layers.css";
import "./globals.css";
import Navbar from "@/components/Navbar";
import SiteFooter from "@/components/SiteFooter";
import Providers from "@/components/Providers";
import type { Metadata } from "next";
import { IBM_Plex_Sans_Arabic, Plus_Jakarta_Sans } from "next/font/google";

// Prototype type system: IBM Plex Sans Arabic for Arabic, Plus Jakarta
// Sans for Latin, both geometric with heavy display weights.
const plexArabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-plex-arabic",
  display: "swap",
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-jakarta",
  display: "swap",
});

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://mihni.work";
const siteName = "مِهني | Mihni";
const siteDescription =
  "مِهني منصة للعمل الحقيقي تجمع أصحاب المهارات والشركات والعملاء بثقة.";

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
    <html
      lang="ar"
      dir="rtl"
      suppressHydrationWarning
      className={`${plexArabic.variable} ${jakarta.variable}`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body>
        <Providers>
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:start-2 focus:z-50 focus:bg-ink focus:text-on-ink focus:px-4 focus:py-2 focus:rounded-[10px]"
          >
            Skip to main content
          </a>
          {/* Floating white app frame (prototype: max 1460px, radius 20,
              12px/16px inset) on the gradient backdrop. The frame
              disappears on small screens, exactly like the prototype. */}
          <div className="min-[861px]:px-4 min-[861px]:py-3">
          <div className="mx-auto min-h-screen w-full bg-surface min-[861px]:min-h-[calc(100vh-1.5rem)] min-[861px]:max-w-[1460px] min-[861px]:rounded-[20px] min-[861px]:shadow-[0_28px_72px_rgba(24,32,48,0.12),0_4px_16px_rgba(24,32,48,0.04)] min-[861px]:ring-1 min-[861px]:ring-white/85">
            <Navbar>
              <main id="main-content" className="min-h-[70vh]">
                {children}
              </main>
              <SiteFooter />
            </Navbar>
          </div>
          </div>
        </Providers>
      </body>
    </html>
  );
}
