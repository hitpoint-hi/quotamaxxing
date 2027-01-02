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
      transformIndexHtml: {
        order: "post",
        handler(html) {
          // Keep the built stylesheet in the early <head> so CSS starts downloading before JSON-LD and module scripts.
          const match = html.match(/^\s*<link rel="stylesheet"[^>]+>\r?\n/m);
          if (!match) return html;
          const without = html.replace(match[0], "");
          const anchor = without.indexOf('<link rel="icon"');
          return anchor === -1
            ? html
            : without.slice(0, anchor) + match[0].trimStart() + "    " + without.slice(anchor);
        },
      },
    },
  ],
  json: {
    stringify: true,
  },
  build: {
    modulePreload: { polyfill: false },
    rolldownOptions: {
      input: Object.keys(pages).map((route) =>
        route === "/" ? "index.html" : route.slice(1) + "/index.html",
      ),
    },
  },
});
