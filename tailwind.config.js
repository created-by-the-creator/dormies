/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        canvas: "#F8F7F2",
        pine: "#29483E",
        sage: "#789A87",
        ink: "#18241F",
        muted: "#53685D",
        subtle: "#7D9186",
        line: "#E2E9E4",
      },
      fontFamily: { sans: ["Inter", "ui-sans-serif", "system-ui", "sans-serif"] },
      boxShadow: { card: "0 2px 12px rgba(32, 54, 43, .035)" },
    },
  },
  plugins: [],
};
