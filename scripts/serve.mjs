import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { themeInit } from "./theme.ts";

const themeHash = createHash("sha256").update(themeInit).digest("base64");
const types = {
  html: "text/html",
  css: "text/css",
  js: "text/javascript",
  json: "application/json",
  md: "text/plain",
  txt: "text/plain",
  png: "image/png",
  xml: "application/xml",
  svg: "image/svg+xml",
};
createServer(async (req, res) => {
  const path = req.url.split("?")[0];
  const route = path.match(/^\/(submit|privacy|terms)(?:\/(?:index\.html)?)?$/);
  const file = route
    ? "/" + route[1] + "/index.html"
    : path === "/"
      ? "/index.html"
      : path;
  const mime = types[file.split(".").pop()];
  if (
    !mime ||
    (!route &&
      !/^\/((assets|playbooks)\/)?[\w.-]+\.[a-z]+$/.test(file) &&
      !/^\/skills\/[\w-]+\/[\w-]+\.md$/.test(file))
  ) {
    res.writeHead(404).end();
    return;
  }
  try {
    const body = await readFile(new URL("../dist" + file, import.meta.url));
    res.writeHead(200, {
      "Content-Type": mime === "image/png" ? mime : mime + "; charset=utf-8",
      "Content-Length": body.length,
      "Cache-Control": file.startsWith("/assets/")
        ? "public, max-age=31536000, immutable"
        : "no-cache",
      "Referrer-Policy": "no-referrer",
      "Content-Security-Policy": `default-src 'self'; script-src 'self' 'sha256-${themeHash}'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'`,
      "X-Content-Type-Options": "nosniff",
    });
    res.end(req.method === "HEAD" ? undefined : body);
  } catch {
    res.writeHead(404).end();
  }
}).listen(Number(process.env.PORT || 5191), process.env.HOST || "127.0.0.1");
