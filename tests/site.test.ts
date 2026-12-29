import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { build } from "vite";
import { REPO_URL, SITE_URL } from "../src/config.ts";

const outDir = mkdtempSync(join(tmpdir(), "quotamaxxing-site-"));
const read = (file: string) => readFileSync(join(outDir, file), "utf8");
const titles = {
  "/": "Coding playbooks",
  "/submit": "Submit a playbook",
  "/privacy": "Privacy",
  "/terms": "Terms",
};

// Exercise Vite's real multi-page output, even on a fresh checkout without dist/.
before(async () => {
  await build({ logLevel: "error", build: { outDir } });
});
after(() => rmSync(outDir, { recursive: true, force: true }));

test("robots, sitemap and fallback are published at the site root", () => {
  assert.equal(
    read("robots.txt").trim(),
    "User-agent: *\nAllow: /\nSitemap: https://quotamaxxing.dev/sitemap.xml",
  );
  const urls = [...read("sitemap.xml").matchAll(/<loc>(.*?)<\/loc>/g)].map(
    (m) => m[1],
  );
  assert.deepEqual(
    urls,
    Object.keys(titles).map((path) => SITE_URL + path),
  );
  for (const path of ["/llms.txt", "/llms-full.txt", "/agent.md", "/playbooks/*"]) {
    assert.ok(read("_headers").includes(path + "\n  Content-Type: text/plain; charset=utf-8"));
  }
  assert.equal(read("_redirects").trim(), "/* /index.html 200");
});

test("each static page has its own canonical URL, title and social tags", () => {
  for (const [path, label] of Object.entries(titles)) {
    const head = read(join(path, "index.html")).split("</head>")[0];
    const title = label + " · QuotaMaxxing";
    const url = SITE_URL + path;
    assert.ok(head.includes(`<title>${title}</title>`));
    assert.ok(head.includes(`rel="canonical" href="${url}"`));
    const description = head.match(/name="description" content="([^"]+)"/)?.[1];
    assert.ok(description);
    for (const [key, value] of Object.entries({
      "og:url": url,
      "og:title": title,
      "og:description": description,
      "og:image": SITE_URL + "/og-card.png",
      "og:image:width": "1200",
      "og:image:height": "630",
      "twitter:card": "summary_large_image",
      "twitter:title": title,
      "twitter:description": description,
      "twitter:image": SITE_URL + "/og-card.png",
    })) {
      const attribute = key.startsWith("og:") ? "property" : "name";
      assert.ok(
        head.includes(`${attribute}="${key}" content="${value}"`),
        path + " " + key,
      );
    }
  }
});

test("without scripts each secondary route contains its own main content", () => {
  for (const [path, text] of Object.entries({
    submit: [
      "Submit a playbook",
      "playbooks/&lt;slug&gt;.json",
      "CONTRIBUTING.md",
      "pull request",
      "GitHub issue",
    ],
    privacy: [
      "Privacy",
      "Last Updated",
      "December 27, 2026",
      "Cloudflare Web Analytics",
      "without cookies",
      "standard edge logs",
      "localStorage only for your theme preference and Burn Plan selection",
      REPO_URL + "/issues",
    ],
    terms: [
      "Terms of use",
      "Using a playbook",
      "Sources and results",
      "authors retain their rights",
    ],
  })) {
    const main = read(path + "/index.html").match(
      /<main[^>]*>([\s\S]*?)<\/main>/,
    )?.[1];
    assert.ok(main);
    assert.ok(main.includes("<h1>" + text[0] + "</h1>"));
    for (const part of text) assert.ok(main.includes(part), part);
    assert.doesNotMatch(
      main,
      /QuotaMaxxing agent handoff|keeps no request log/,
    );
  }
});

test("social card is a 1200 × 630 PNG without EXIF or text chunks", () => {
  const png = readFileSync(join(outDir, "og-card.png"));
  assert.equal(png.toString("hex", 0, 8), "89504e470d0a1a0a");
  assert.equal(png.readUInt32BE(16), 1200);
  assert.equal(png.readUInt32BE(20), 630);
  for (
    let offset = 8;
    offset < png.length;
    offset += 12 + png.readUInt32BE(offset)
  )
    assert.doesNotMatch(
      png.toString("ascii", offset + 4, offset + 8),
      /^(eXIf|[itz]TXt)$/,
    );
});
