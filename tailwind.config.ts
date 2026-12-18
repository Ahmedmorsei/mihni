import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        // Mihni — Electric Social + True Black tokens (Blueprint v1).
        "true-black": "#08090D",
        electric: "#4263FF",
        coral: "#FF746C",
        purple: "#A77BFF",
        turquoise: "#38D9C0",
        "soft-white": "#F4F2EE",
        // Derived surfaces: dark cards near black; light mode is designed
        // separately with warm white surfaces, not a mechanical inversion.
        "night-raised": "#11131A",
        "border-light": "#E9E2D6",
        canvas: "#FBF7EE",
        "pastel-blue": "#DCEBFF",
        "pastel-yellow": "#FFF0C9",
        "pastel-pink": "#FFE0EA",
        "pastel-mint": "#DDF5EA",
        "pastel-lavender": "#E9E2FF",
        // Compatibility aliases so existing pages adopt the new identity
        // gradually without a whole-project rewrite.
        primary: "#4263FF",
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
