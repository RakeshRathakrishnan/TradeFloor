import type { Config } from "tailwindcss";

export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      fontFamily: {
        sans: [
          "Inter",
          "-apple-system",
          "BlinkMacSystemFont",
          "SF Pro Display",
          "SF Pro Text",
          "Segoe UI",
          "Roboto",
          "sans-serif",
        ],
        mono: [
          "JetBrains Mono",
          "SF Mono",
          "ui-monospace",
          "SFMono-Regular",
          "Menlo",
          "monospace",
        ],
      },
      colors: {
        obsidian: {
          950: "#06080A",
          900: "#0B0F14",
          850: "#10161D",
          800: "#151C25",
          700: "#1E2733",
        },
        brand: {
          400: "#22E5B5",
          500: "#10D9A5",
          600: "#0AB88B",
        },
      },
      boxShadow: {
        glow: "0 1px 2px rgba(37, 99, 235, 0.25), 0 10px 24px -10px rgba(37, 99, 235, 0.45)",
        card: "0 1px 2px rgba(0, 0, 0, 0.08), 0 8px 24px -12px rgba(0, 0, 0, 0.28)",
      },
    },
  },
  plugins: [],
} satisfies Config;
