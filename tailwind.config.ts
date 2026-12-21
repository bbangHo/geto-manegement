import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        brand: {
          50: "#FFF7ED",
          100: "#FFEDD5",
          200: "#FED7AA",
          300: "#FDBA74",
          400: "#FB923C",
          500: "#F97316",
          600: "#EA580C",
          700: "#C2410C",
        },
        ink: {
          50: "#F8F8FA",
          100: "#F1F1F5",
          200: "#E4E4EC",
          300: "#C9C9D6",
          400: "#9A9AB0",
          500: "#6E6E86",
          600: "#4B4B60",
          700: "#33334A",
          800: "#222236",
          900: "#151524",
        },
      },
      boxShadow: {
        card: "0 1px 2px rgba(21,21,36,0.04), 0 4px 16px rgba(21,21,36,0.06)",
        float: "0 -4px 24px rgba(21,21,36,0.08)",
      },
      borderRadius: {
        "3xl": "1.5rem",
      },
      fontFamily: {
        sans: [
          "Pretendard",
          "-apple-system",
          "BlinkMacSystemFont",
          "Apple SD Gothic Neo",
          "Noto Sans KR",
          "Segoe UI",
          "sans-serif",
        ],
      },
    },
  },
  plugins: [],
};
export default config;
