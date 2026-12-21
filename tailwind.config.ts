import type { Config } from "tailwindcss";

// Calm Mihni identity: warm off-white canvas, white surfaces, ink text,
// one serious brand green, and small semantic softs. Colors are CSS
// variables (RGB triplets in globals.css) so dark mode flips by
// redefining the variables instead of rewriting every dark: utility.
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
        // Warm gray scale so existing gray utilities sit on the canvas.
        gray: {
          50: "#F7F5F0",
          100: "#EFEBE1",
          200: "#E3DED2",
          300: "#CFC8B8",
          400: "#8A928C",
          500: "#5F6761",
          600: "#454B47",
          700: "#333A36",
          800: "#262B27",
          900: "#1D201C",
          950: "#141612",
        },
        // Semantic scales aligned with the softs above.
        red: {
          50: "#FBE9E4",
          200: "#F0CFC7",
          300: "#E8A99B",
          500: "#C0453A",
          600: "#B23A2E",
          700: "#B23A2E",
          900: "#5C241C",
          950: "#3A211C",
        },
        green: {
          50: "#E1EFEA",
          200: "#BFE0D6",
          400: "#5EC2B0",
          500: "#12836F",
          600: "#0B6B5E",
          700: "#0B6B5E",
          900: "#17332D",
          950: "#122A25",
        },
        emerald: {
          100: "#E1EFEA",
          200: "#BFE0D6",
          400: "#5EC2B0",
          500: "#12836F",
          600: "#0B6B5E",
          700: "#0B6B5E",
          900: "#17332D",
          950: "#122A25",
        },
        amber: {
          50: "#F5ECD7",
          200: "#EAD9AE",
          300: "#E3C87E",
          400: "#D9B45C",
          500: "#B98A2E",
          800: "#75561A",
          900: "#4A3A14",
          950: "#332A15",
        },
        teal: { 700: "#0B6B5E" },
      },
      borderRadius: { soft: "1.25rem", panel: "1.75rem", bubble: "1.75rem" },
      boxShadow: {
        card: "0 10px 30px rgba(60, 52, 35, 0.07)",
        panel: "0 18px 50px rgba(60, 52, 35, 0.10)",
      },
      fontFamily: {
        sans: ["var(--font-noto-arabic)", "var(--font-manrope)", "Arial", "sans-serif"],
        latin: ["var(--font-manrope)", "Arial", "sans-serif"],
      },
    },
  },
  plugins: [],
};
export default config;
