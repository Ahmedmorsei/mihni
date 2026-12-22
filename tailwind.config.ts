import type { Config } from "tailwindcss";

// Mihni app-frame identity: white frame on a blue-to-lavender
// gradient, ink #111318, cool hairlines, five structural semantic
// hues. Colors are CSS variables (RGB triplets in globals.css) so
// dark mode flips by redefining the variables instead of rewriting
// every dark: utility.
const v = (name: string) => `rgb(var(--${name}) / <alpha-value>)`;

const config: Config = {
  darkMode: "class",
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        canvas: v("canvas"),
        surface: v("surface"),
        ink: v("ink"),
        "ink-2": v("ink-2"),
        "ink-3": v("ink-3"),
        line: v("line"),
        "line-strong": v("line-strong"),
        brand: v("brand"),
        "brand-solid": v("brand-solid"),
        "brand-soft": v("brand-soft"),
        "brand-chip": v("brand-chip"),
        "coral-soft": v("coral-soft"),
        "coral-text": v("coral-text"),
        "coral-solid": v("coral-solid"),
        "lavender-soft": v("lavender-soft"),
        "lavender-text": v("lavender-text"),
        "sand-soft": v("sand-soft"),
        "sand-text": v("sand-text"),
        "info-soft": v("info-soft"),
        "info-text": v("info-text"),
        "on-ink": v("on-ink"),
        "danger-soft": v("danger-soft"),
        "danger-text": v("danger-text"),
        "danger-solid": v("danger-solid"),
        // Compatibility aliases: older class names now resolve to the
        // calm tokens and flip with the variables in dark mode.
        "true-black": v("ink"),
        "soft-white": v("on-ink"),
        primary: v("brand"),
        electric: v("brand"),
        "feed-blue": v("brand"),
        turquoise: v("brand"),
        coral: v("coral-text"),
        purple: v("lavender-text"),
        violet: v("lavender-text"),
        night: v("canvas"),
        "night-raised": v("surface"),
        mist: v("canvas"),
        "border-light": v("line"),
        // Cool gray scale aligned with the frame hairlines/fields.
        gray: {
          50: "#F3F5F9",
          100: "#E9EDF3",
          200: "#E4E8EE",
          300: "#CBD3DE",
          400: "#949EAC",
          500: "#5B6270",
          600: "#454D5C",
          700: "#2E3440",
          800: "#1D2129",
          900: "#14171D",
          950: "#0E1014",
        },
        // Semantic scales aligned with the softs above.
        red: {
          50: "#FBE5EB",
          200: "#F3CBD6",
          300: "#E79DB2",
          500: "#C2435E",
          600: "#A93A54",
          700: "#A93A54",
          900: "#5C241C",
          950: "#3A211C",
        },
        green: {
          50: "#E9F6F0",
          200: "#D1EBDF",
          400: "#6ED3B2",
          500: "#1E8560",
          600: "#176B4D",
          700: "#176B4D",
          900: "#17332D",
          950: "#122A25",
        },
        emerald: {
          100: "#E9F6F0",
          200: "#D1EBDF",
          400: "#6ED3B2",
          500: "#1E8560",
          600: "#176B4D",
          700: "#176B4D",
          900: "#17332D",
          950: "#122A25",
        },
        amber: {
          50: "#FDEFD3",
          200: "#F6DCAC",
          300: "#E3C87E",
          400: "#D9B45C",
          500: "#B98A2E",
          800: "#8A5E14",
          900: "#4A3A14",
          950: "#332A15",
        },
        teal: { 700: "#176B4D" },
      },
      borderRadius: { soft: "1rem", panel: "1.125rem", bubble: "1.125rem" },
      boxShadow: {
        card: "0 8px 24px rgba(47, 64, 96, 0.06)",
        panel: "0 18px 50px rgba(47, 64, 96, 0.12)",
      },
      fontFamily: {
        sans: [
          "var(--font-plex-arabic)",
          "var(--font-jakarta)",
          "Arial",
          "sans-serif",
        ],
        latin: ["var(--font-jakarta)", "Arial", "sans-serif"],
      },
    },
  },
  plugins: [],
};
export default config;
