import { mkdirSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { HANDOFF, REPO_URL, SITE_URL } from "../src/config.ts";
import { categories, toPlaybook, type Playbook } from "../src/schema.ts";
import { guide, routes, safetyNotice, steps } from "./guide.ts";
import { legal, pages } from "../src/pages.ts";
import { themeInit } from "./theme.ts";
import { loadEntries } from "./validate.ts";

const catalog = loadEntries().map(toPlaybook);
const json = (value: unknown) => JSON.stringify(value, null, 2) + "\n";
const path = (p: Playbook) => `/playbooks/${p.slug}.md`;
const html = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
const md = (s: string) =>
  s.replace(/[\r\n]+/g, " ").replace(/[\\[\]*_`<>]/g, "\\$&");
const groups = categories.map((category) => ({
  category,
  items: catalog.filter((p) => p.category === category),
}));
function literal(text: string) {
  let length = 3;
  for (const match of text.matchAll(/`+/g))
    length = Math.max(length, match[0].length + 1);
  const fence = "`".repeat(length);
  return fence + "text\n" + text + "\n" + fence;
}
function markdown(p: Playbook) {
  const credits = p.posts.map(
    (s) =>
      "- " +
      [s.author, s.url && "<" + s.url + ">", s.date, s.engagement && md(s.engagement)]
        .filter(Boolean)
        .join(" · "),
  );
  return (
    [
      "# " + md(p.title),
      [p.category, p.size, p.safety, p.agent].join(" · "),
      md(p.summary),
      "## Safety",
      safetyNotice,
      "## Prompt",
      literal(p.prompt),
      ...(p.why ? ["## Why it helps", md(p.why)] : []),
      "## Attribution",
      [p.origin, ...credits].join("\n"),
      ...(p.excerpts.length
        ? ["## Source excerpts", ...p.excerpts.map(literal)]
        : []),
      SITE_URL + "/#" + p.slug,
    ].join("\n\n") + "\n"
  );
}
const index = groups
  .map(
    ({ category, items }) =>
      "## " +
      category +
      "\n\n" +
      items
        .map(
          (p) =>
            `- [${md(p.title)}](${path(p)}) · ${p.size} · ${p.safety} · ${p.agent} — ${md(p.summary)}`,
        )
        .join("\n"),
  )
  .join("\n\n");

const fallback = `<main class="agent-index">
  <h1>QuotaMaxxing agent handoff</h1>
  <p>${html(HANDOFF)}</p>
  <ol>${steps.map((s) => "<li>" + html(s) + "</li>").join("")}</ol>
  <h2>Safety</h2>
  <p>${html(safetyNotice)}</p>
  <h2>Agent files</h2>
  <ul>${routes.map(([url, label]) => `<li>${url.includes("<slug>") ? "<code>" + html(url) + "</code>" : '<a href="' + html(url) + '">' + html(url) + "</a>"} — ${html(label)}</li>`).join("")}</ul>
  <h2>${catalog.length} playbooks</h2>
${groups
  .map(
    ({ category, items }) => `  <h3>${html(category)}</h3>
  <ul>
${items.map((p) => `    <li><a href="${html(path(p))}">${html(p.title)}</a> · ${html(p.size)} · ${html(p.safety)} · ${html(p.agent)}</li>`).join("\n")}
  </ul>`,
  )
  .join("\n")}
</main>`;
function routeContent(route: Exclude<keyof typeof pages, "/">) {
  if (route === "/submit")
    return `<main class="agent-index">
  <a href="/">All playbooks</a>
  <h1>Submit a playbook</h1>
  <ol>
    <li>Describe one task, the expected result and when the agent should stop. Keep private details out of your draft.</li>
    <li>Copy the JSON example from the <a href="${REPO_URL}/blob/main/CONTRIBUTING.md">contribution guide</a>. Include the author's X or GitHub handle. Omit the source URL for an original unpublished prompt. Otherwise, include a public HTTPS link.</li>
    <li>Add one new file named <code>playbooks/&lt;slug&gt;.json</code> with <code>origin</code> set to <code>Community</code>. Use a unique lowercase slug with hyphens.</li>
    <li>Run <code>npm run validate</code>, <code>npm run typecheck</code>, <code>npm test</code> and <code>npm run build</code>. Open a <a href="${REPO_URL}/pulls">pull request</a> with only that file, or paste your JSON into a <a href="${REPO_URL}/issues/new">GitHub issue</a> for review.</li>
  </ol>
</main>`;
  const page = legal[route];
  return `<a class="skip" href="#content">Skip to content</a>
<header class="mast">
  <div class="container">
    <a href="/" class="brand"><img src="/flame.svg" width="24" height="32" alt="" />QuotaMaxxing</a>
    <a class="submit-link" href="/submit">Submit</a>
    <input type="checkbox" class="icon theme" aria-label="Invert system theme" title="Invert system theme" />
  </div>
</header>
<main class="container" id="content" tabindex="-1">
  <section class="legal">
    <a href="/">← All playbooks</a>
    <h1>${html(page.heading)}</h1>
    ${"updated" in page ? "<p>Last Updated " + html(page.updated) + "</p>" : ""}
    ${page.sections.map(({ heading, text }) => `<section><h2>${html(heading)}</h2><p>${html(text)}</p></section>`).join("\n    ")}
    ${route === "/privacy" ? `<p>For attribution or removal requests, <a href="${REPO_URL}/issues">open an issue on GitHub</a>.</p>` : ""}
  </section>
</main>
<footer class="container">
  <a href="/">QuotaMaxxing · quotamaxxing.dev</a>
  <a href="/submit">Submit</a>
  <a href="/privacy">Privacy</a>
  <a href="/terms">Terms</a>
  <a href="/prompts.json">prompts.json</a>
  <a href="/llms.txt">llms.txt</a>
</footer>`;
}

const pagePaths = Object.keys(pages) as (keyof typeof pages)[];
for (const route of pagePaths) {
  const interactive = route === "/" || route === "/submit";
  const url = html(SITE_URL + route);
  const title = html(pages[route].title + " · QuotaMaxxing");
  const description = html(pages[route].description);
  const dir = route === "/" ? "." : route.slice(1);
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    dir + "/index.html",
    `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" />
    <meta name="referrer" content="no-referrer" />
    <meta name="description" content="${description}" />
    ${interactive ? `<script>${themeInit}</script>` : ""}
    <link rel="stylesheet" href="/src/style.css" />
    <link rel="icon" href="/flame.svg" />
    <link rel="alternate" type="text/plain" href="/llms.txt" title="QuotaMaxxing Agent Index (llms.txt)">
    <link rel="alternate" type="text/plain" href="/llms-full.txt" title="QuotaMaxxing Full Playbook Catalog">
    <link rel="alternate" type="application/json" href="/prompts.json" title="QuotaMaxxing Playbooks JSON">
    <link rel="canonical" href="${url}" />
    <meta property="og:url" content="${url}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="QuotaMaxxing" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${description}" />
    <meta property="og:image" content="${SITE_URL}/og-card.png" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${title}" />
    <meta name="twitter:description" content="${description}" />
    <meta name="twitter:image" content="${SITE_URL}/og-card.png" />
    <title>${title}</title>
  </head>
  <body>
    <div id="root">${route === "/" ? fallback : routeContent(route)}</div>
    ${interactive ? '<script type="module" src="/src/main.tsx"></script>' : ""}
  </body>
</html>
`,
  );
}
writeFileSync(
  "public/sitemap.xml",
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pagePaths.map((route) => `  <url><loc>${SITE_URL}${route}</loc></url>`).join("\n")}
</urlset>
`,
);
writeFileSync("src/catalog.generated.json", json(catalog));
writeFileSync(
  "public/prompts.json",
  json({
    schemaVersion: 1,
    siteUrl: SITE_URL,
    repoUrl: REPO_URL,
    safetyNotice,
    count: catalog.length,
    categories,
    playbooks: catalog.map((p) => ({
      ...p,
      publisher: "QuotaMaxxing",
      url: SITE_URL + "/#" + p.slug,
      markdownUrl: SITE_URL + path(p),
    })),
  }),
);
writeFileSync("public/llms.txt", guide + "\n" + index + "\n");
writeFileSync("public/agent.md", guide);
mkdirSync("public/playbooks", { recursive: true });
const files = new Set(catalog.map((p) => p.slug + ".md"));
for (const file of readdirSync("public/playbooks"))
  if (file.endsWith(".md") && !files.has(file))
    unlinkSync("public/playbooks/" + file);
const docs = catalog.map((p) => {
  const text = markdown(p);
  writeFileSync("public" + path(p), text);
  return text;
});
writeFileSync("public/llms-full.txt", guide + "\n" + docs.join("\n---\n\n"));
