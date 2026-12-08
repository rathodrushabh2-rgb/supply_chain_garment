import type { Config } from "tailwindcss";

export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Deep teal for actions, a nod to the green of a spreadsheet.
        brand: { 50: "#ECFDF7", 100: "#D1FAEC", 200: "#A7F0D8", 500: "#109D76", 600: "#0B7F60", 700: "#09654D", 800: "#0A503F", 900: "#073B2F" },
        ink: "#16202C",
        muted: "#5E6B7A",
        line: "#E2E6EB",
        grid: "#D5DBE2",
        ground: "#F5F7F9",
      },
      fontFamily: {
        sans: ['"Segoe UI Variable"', '"Segoe UI"', "Inter", "system-ui", "-apple-system", "Roboto", "sans-serif"],
      },
      fontSize: { cell: ["13px", "18px"] },
    },
  },
  plugins: [],
} satisfies Config;
