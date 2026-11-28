/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  darkMode: "class",
  theme: {
    extend: {
      fontFamily: { sans: ["Inter", "system-ui", "sans-serif"] },
      colors: {
        brand: {
          50: "#eef4ff", 100: "#dbe6fe", 200: "#bfd3fe", 300: "#93b4fd", 400: "#608bfa",
          500: "#3b65f5", 600: "#2546ea", 700: "#1d35d7", 800: "#1e2eae", 900: "#1e2d89",
        },
      },
    },
  },
  plugins: [],
};
