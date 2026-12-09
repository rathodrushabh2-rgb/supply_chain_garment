import type { Config } from "tailwindcss";

export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        // Deep teal for actions, a nod to the green of a spreadsheet.
        brand: { 50: "#ECFDF7", 100: "#D1FAEC", 200: "#A7F0D8", 500: "#109D76", 600: "#0B7F60", 700: "#09654D", 800: "#0A503F", 900: "#073B2F" },
        ink: "#101828",
        muted: "#667085",
        line: "#EAECF0",
        grid: "#D0D5DD",
        ground: "#F9FAFB",
        faint: "#F2F4F7",
      },
      fontFamily: {
        sans: ["Inter", '"Segoe UI Variable Text"', '"Segoe UI"', "system-ui", "-apple-system", "Roboto", "sans-serif"],
      },
      fontSize: { cell: ["13.5px", "20px"] },
      boxShadow: { soft: "0 1px 2px rgba(16,24,40,0.04), 0 1px 3px rgba(16,24,40,0.03)" },
    },
  },
  plugins: [],
} satisfies Config;
