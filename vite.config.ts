import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// base "./" permite publicarlo en GitHub Pages, Vercel o cualquier hosting estático
export default defineConfig({
  plugins: [react()],
  base: "./",
});
