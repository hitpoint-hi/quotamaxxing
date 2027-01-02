import { mkdirSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { HANDOFF, REPO_URL, SITE_URL } from "../src/config.ts";
import {
  categories,
  countVerifiedSources,
  toCompactPlaybook,
  toPlaybook,
  type Playbook,
} from "../src/schema.ts";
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
const jsonLdScript = (value: unknown) =>
  `<script type="application/ld+json">${JSON.stringify(value)
    .replaceAll("<", "\\u003c")
    .replaceAll(">", "\\u003e")
    .replaceAll("&", "\\u0026")
    .replaceAll("\u2028", "\\u2028")
    .replaceAll("\u2029", "\\u2029")}</script>`;
const ogImageAlt =
  "QuotaMaxxing catalog of coding playbooks for spare AI coding quota";
const stopwords = new Set([
  "about", "after", "all", "also", "and", "any", "are", "before", "but", "can",
  "could", "each", "for", "from", "has", "have", "into", "its", "just", "keep",
  "make", "more", "most", "not", "one", "only", "our", "out", "over", "should",
  "some", "such", "than", "that", "the", "their", "them", "then", "there",
  "these", "they", "this", "those", "through", "under", "use", "using", "what",
  "when", "where", "which", "while", "who", "will", "with", "without", "would",
  "you", "your",
]);
function tokenize(text: string) {
  return (text.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter(
    (token) => token.length >= 3 && !stopwords.has(token),
  );
}
function computeRelated(items: Playbook[]) {
  const n = items.length;
  const tfs = items.map((p) => {
    const counts = new Map<string, number>();
    const add = (text: string | undefined, weight: number) => {
      if (!text) return;
      for (const token of tokenize(text))
        counts.set(token, (counts.get(token) ?? 0) + weight);
    };
    add(p.title, 3);
    add(p.slug, 3);
    add(p.summary, 2);
    add(p.why, 1);
    add(p.prompt, 1);
    return counts;
  });
  const df = new Map<string, number>();
  for (const counts of tfs)
    for (const token of counts.keys()) df.set(token, (df.get(token) ?? 0) + 1);
  const vectors = tfs.map((counts) => {
    const weights = new Map<string, number>();
    let sumSq = 0;
    for (const [token, tf] of counts) {
      const w = tf * (Math.log((n + 1) / ((df.get(token) ?? 0) + 1)) + 1);
      weights.set(token, w);
      sumSq += w * w;
    }
    return { weights, norm: Math.sqrt(sumSq) };
  });
  return items.map((p, i) => {
    const a = vectors[i];
    const scored: { item: Playbook; score: number }[] = [];
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const b = vectors[j];
      let cosine = 0;
      if (a.norm > 0 && b.norm > 0) {
        let dot = 0;
        const [smaller, larger] =
          a.weights.size <= b.weights.size
            ? [a.weights, b.weights]
            : [b.weights, a.weights];
        for (const [token, w] of smaller) {
          const other = larger.get(token);
          if (other) dot += w * other;
        }
        cosine = dot / (a.norm * b.norm);
      }
      const score = cosine + (p.category === items[j].category ? 0.04 : 0);
      scored.push({ item: items[j], score });
    }
    scored.sort((x, y) => {
      if (Math.abs(y.score - x.score) > 1e-12) return y.score - x.score;
      return x.item.slug < y.item.slug ? -1 : x.item.slug > y.item.slug ? 1 : 0;
    });
    return scored.slice(0, 3).map(({ item }) => item);
  });
}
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
function renderPlaybookMd(p: Playbook, related: Playbook[]) {
  const base = markdown(p);
  if (!related.length) return base + "\n[All playbooks](/llms.txt)\n";
  return (
    base +
    "\n## Related playbooks\n\n" +
    related
      .map((r) => `- [${md(r.title)}](${path(r)}) — ${md(r.summary)}`)
      .join("\n") +
    "\n\n[All playbooks](/llms.txt)\n"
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
  <a href="/llms-full.txt">llms-full.txt</a>
  <a href="/agent.md">agent.md</a>
  <a href="/skills/quotamaxx/SKILL.md">/quotamaxx skill</a>
</footer>`;
}

const homeJsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebSite",
      "@id": SITE_URL + "/#website",
      url: SITE_URL,
      name: "QuotaMaxxing",
      description: pages["/"].description,
      inLanguage: "en",
      potentialAction: {
        "@type": "SearchAction",
        target: SITE_URL + "/?q={search_term_string}",
        "query-input": "required name=search_term_string",
      },
    },
    {
      "@type": "CollectionPage",
      "@id": SITE_URL + "/#collection",
      url: SITE_URL,
      name: pages["/"].title + " · QuotaMaxxing",
      description: pages["/"].description,
      isPartOf: { "@id": SITE_URL + "/#website" },
      mainEntity: { "@id": SITE_URL + "/#playbooks" },
    },
    {
      "@type": "ItemList",
      "@id": SITE_URL + "/#playbooks",
      numberOfItems: catalog.length,
      itemListElement: catalog.map((p, i) => ({
        "@type": "ListItem",
        position: i + 1,
        name: p.title,
        description: p.summary,
        url: SITE_URL + path(p),
      })),
    },
  ],
};
const pagePaths = Object.keys(pages) as (keyof typeof pages)[];
for (const route of pagePaths) {
  const entryScript =
    route === "/"
      ? '<script type="module" src="/src/main.tsx"></script>'
      : route === "/submit"
        ? '<script type="module" src="/src/submit-entry.tsx"></script>'
        : "";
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
    <meta name="theme-color" content="#efece6" media="(prefers-color-scheme: light)" />
    <meta name="theme-color" content="#161618" media="(prefers-color-scheme: dark)" />
    ${entryScript ? `<script>${themeInit}</script>` : ""}
    <link rel="stylesheet" href="/src/style.css" />
    <link rel="icon" type="image/svg+xml" href="/flame.svg" />
    <link rel="alternate" type="text/plain" href="/llms.txt" title="QuotaMaxxing Agent Index (llms.txt)">
    <link rel="alternate" type="text/plain" href="/llms-full.txt" title="QuotaMaxxing Full Playbook Catalog">
    <link rel="alternate" type="text/plain" href="/agent.md" title="QuotaMaxxing Agent Triage Rules" />
    <link rel="alternate" type="text/plain" href="/skills/quotamaxx/SKILL.md" title="QuotaMaxxing /quotamaxx Agent Skill" />
    <link rel="alternate" type="application/json" href="/prompts.json" title="QuotaMaxxing Playbooks JSON">
    <link rel="canonical" href="${url}" />
    <meta property="og:url" content="${url}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="QuotaMaxxing" />
    <meta property="og:locale" content="en_US" />
    <meta property="og:title" content="${title}" />
    <meta property="og:description" content="${description}" />
    <meta property="og:image" content="${SITE_URL}/og-card.png" />
    <meta property="og:image:type" content="image/png" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="${ogImageAlt}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${title}" />
    <meta name="twitter:description" content="${description}" />
    <meta name="twitter:image" content="${SITE_URL}/og-card.png" />
    <meta name="twitter:image:alt" content="${ogImageAlt}" />
    <title>${title}</title>${route === "/" ? "\n    " + jsonLdScript(homeJsonLd) : ""}
  </head>
  <body>
    <div id="root">${route === "/" ? fallback : routeContent(route)}</div>
    ${entryScript}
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
  "src/catalog-browser.generated.json",
  JSON.stringify({
    verifiedSourceCount: countVerifiedSources(catalog),
    items: catalog.map(toCompactPlaybook),
  }) + "\n",
);
writeFileSync(
  "src/slugs.generated.json",
  JSON.stringify(catalog.map((p) => p.slug)) + "\n",
);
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
const relatedByIndex = computeRelated(catalog);
const docs = catalog.map((p, i) => {
  writeFileSync("public" + path(p), renderPlaybookMd(p, relatedByIndex[i]));
  return markdown(p);
});
writeFileSync("public/llms-full.txt", guide + "\n" + docs.join("\n---\n\n"));
