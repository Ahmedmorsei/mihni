import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        // Mihni — Electric Social + True Black tokens (Blueprint v1).
        "true-black": "#08090D",
        electric: "#5568B8",
        coral: "#FF746C",
        purple: "#A77BFF",
        turquoise: "#38D9C0",
        "soft-white": "#F4F2EE",
        // Derived surfaces: dark cards near black; light mode is designed
        // separately with warm white surfaces, not a mechanical inversion.
        "night-raised": "#11131A",
        "border-light": "#E9E2D6",
        canvas: "#F7F7F5",
        "pastel-rose": "#E8B7B0",
        "ref-outer": "#9298AE",
        "ref-outer-mid": "#B9C0D2",
        "ref-outer-end": "#CBD8E4",
        "ref-sky": "#D9E8F8",
        "ref-cream": "#FFF0D2",
        "ref-mint": "#DDF2E4",
        "ref-lavender": "#EADCF8",
        "ref-pink": "#FF8FB8",
        "ref-purple": "#C493F2",
        "ref-green": "#A8DFC5",
        "ref-container": "#FFFFFF",
        "pastel-sky": "#B9CBE8",
        "pastel-sage": "#BFD8D2",
        "pastel-violet": "#CFC4E8",
        "feed-blue": "#5568B8",
        "pastel-blue": "#D9E8F8",
        "pastel-yellow": "#FFF0D2",
        "pastel-pink": "#FFD9E7",
        "pastel-mint": "#DDF2E4",
        "pastel-lavender": "#EADCF8",
        // Compatibility aliases so existing pages adopt the new identity
        // gradually without a whole-project rewrite.
        primary: "#5568B8",
        "primary-light": "#7C93FF",
        violet: "#A77BFF",
        night: "#08090D",
        mist: "#F4F2EE",
      },
      borderRadius: { soft: "1.5rem", panel: "2.25rem", bubble: "2.75rem" },
      fontFamily: {
        sans: ["var(--font-noto-arabic)", "var(--font-manrope)", "Arial", "sans-serif"],
        latin: ["var(--font-manrope)", "Arial", "sans-serif"],
      },
    },
  },
  plugins: [],
};
export default config;
