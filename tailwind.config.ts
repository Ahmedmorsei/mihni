import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        // Electric Social tokens. Electric blue is the primary action
        // color; coral, violet, and turquoise are restrained accents.
        primary: "#2E6BFF",
        "primary-light": "#6EA8FF",
        coral: "#FF6B5E",
        violet: "#8B5CF6",
        turquoise: "#2DD4BF",
        night: "#0B1220",
        "night-raised": "#111A2E",
        mist: "#F6F8FC",
      },
    },
  },
  plugins: [],
};
export default config;
