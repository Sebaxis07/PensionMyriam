/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        marca: {
          50: "#FFFBEB",
          100: "#FEF3C7",
          200: "#FDE68A",
          500: "#D97706",
          600: "#B45309",
          700: "#92400E",
          800: "#78350F",
          900: "#451A03"
        }
      },
      fontFamily: {
        sans: ["'Segoe UI'", "Inter", "system-ui", "-apple-system", "sans-serif"]
      }
    }
  },
  plugins: []
};
