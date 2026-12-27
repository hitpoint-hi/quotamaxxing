import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { pages } from "./src/pages.ts";

export default defineConfig({
  plugins: [
    react(),
    {
      name: "page-routes",
      configureServer(server) {
        // Vite otherwise serves the homepage for slashless directory URLs.
        server.middlewares.use((req, _res, next) => {
          const url = req.url ?? "";
          const path = url.split("?")[0];
          if (path !== "/" && Object.hasOwn(pages, path))
            req.url = url.replace(path, path + "/index.html");
          next();
        });
      },
    },
  ],
  build: {
    rolldownOptions: {
      input: Object.keys(pages).map((route) =>
        route === "/" ? "index.html" : route.slice(1) + "/index.html",
      ),
    },
  },
});
