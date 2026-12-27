import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { pages } from "./src/pages.ts";

export default defineConfig({
  plugins: [react()],
  build: {
    rolldownOptions: {
      input: Object.keys(pages).map((route) =>
        route === "/" ? "index.html" : route.slice(1) + "/index.html",
      ),
    },
  },
});
