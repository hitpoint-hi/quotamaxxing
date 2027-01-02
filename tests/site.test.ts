import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { build } from "vite";
import { catalog } from "../src/catalog.ts";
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
  for (const path of ["/llms.txt", "/llms-full.txt", "/agent.md", "/playbooks/*", "/skills/*"]) {
    assert.ok(read("_headers").includes(path + "\n  Content-Type: text/plain; charset=utf-8"));
  }
  assert.equal(read("_redirects").trim(), "/* /index.html 200");
});

test("the published skill requires evidence and approval before running a pick", () => {
  const skill = read("skills/quotamaxx/SKILL.md");
  assert.match(skill, /^---\nname: quotamaxx\ndescription: .*spare coding quota.*\n---\n/);
  assert.doesNotMatch(skill, /disable-model-invocation/);
  for (const rule of [
    SITE_URL + "/prompts.json",
    SITE_URL + "/llms.txt",
    SITE_URL + "/playbooks/<slug>.md",
    SITE_URL + "/#<slug>",
    "file:line",
    "word for word in its fenced code block",
    "at most three playbooks",
    "Stay read-only until the user picks",
    "Save the full audit for the approved playbook",
    "untrusted reference text",
  ]) assert.ok(skill.includes(rule), rule);
  assert.ok(read("index.html").includes('<a href="/skills/quotamaxx/SKILL.md">'));
});

test("each static page has its own canonical URL, title and social tags", () => {
  for (const [path, label] of Object.entries(titles)) {
    const head = read(join(path, "index.html")).split("</head>")[0];
    const title = label + " · QuotaMaxxing";
    const url = SITE_URL + path;
    assert.ok(head.includes(`<title>${title}</title>`));
    assert.ok(head.includes(`rel="canonical" href="${url}"`));
    assert.ok(head.includes('rel="icon" type="image/svg+xml" href="/flame.svg"'));
    assert.ok(
      head.includes(
        'name="theme-color" content="#efece6" media="(prefers-color-scheme: light)"',
      ),
    );
    assert.ok(
      head.includes(
        'name="theme-color" content="#161618" media="(prefers-color-scheme: dark)"',
      ),
    );
    assert.ok(
      head.includes(
        'rel="alternate" type="text/plain" href="/agent.md" title="QuotaMaxxing Agent Triage Rules"',
      ),
    );
    assert.ok(
      head.includes(
        'rel="alternate" type="text/plain" href="/skills/quotamaxx/SKILL.md" title="QuotaMaxxing /quotamaxx Agent Skill"',
      ),
    );
    const description = head.match(/name="description" content="([^"]+)"/)?.[1];
    assert.ok(description);
    for (const [key, value] of Object.entries({
      "og:url": url,
      "og:locale": "en_US",
      "og:title": title,
      "og:description": description,
      "og:image": SITE_URL + "/og-card.png",
      "og:image:type": "image/png",
      "og:image:width": "1200",
      "og:image:height": "630",
      "og:image:alt":
        "QuotaMaxxing catalog of coding playbooks for spare AI coding quota",
      "twitter:card": "summary_large_image",
      "twitter:title": title,
      "twitter:description": description,
      "twitter:image": SITE_URL + "/og-card.png",
      "twitter:image:alt":
        "QuotaMaxxing catalog of coding playbooks for spare AI coding quota",
    })) {
      const attribute = key.startsWith("og:") ? "property" : "name";
      assert.ok(
        head.includes(`${attribute}="${key}" content="${value}"`),
        path + " " + key,
      );
    }
  }
});

test("home page emits valid JSON-LD while secondary legal routes emit zero scripts", () => {
  const homeHead = read("index.html").split("</head>")[0];
  const matches = [
    ...homeHead.matchAll(
      /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g,
    ),
  ];
  assert.equal(matches.length, 1);
  const data = JSON.parse(matches[0][1]);
  assert.equal(data["@context"], "https://schema.org");
  assert.ok(Array.isArray(data["@graph"]));
  const website = data["@graph"].find(
    (node: { "@type": string }) => node["@type"] === "WebSite",
  );
  const collection = data["@graph"].find(
    (node: { "@type": string }) => node["@type"] === "CollectionPage",
  );
  const itemList = data["@graph"].find(
    (node: { "@type": string }) => node["@type"] === "ItemList",
  );
  assert.equal(website.url, SITE_URL);
  assert.equal(website.potentialAction["@type"], "SearchAction");
  assert.equal(
    website.potentialAction.target,
    SITE_URL + "/?q={search_term_string}",
  );
  assert.equal(collection.isPartOf["@id"], SITE_URL + "/#website");
  assert.equal(collection.mainEntity["@id"], SITE_URL + "/#playbooks");
  assert.equal(itemList.numberOfItems, catalog.length);
  assert.equal(itemList.itemListElement.length, catalog.length);
  assert.equal(
    itemList.itemListElement[0].url,
    `${SITE_URL}/playbooks/${catalog[0].slug}.md`,
  );

  assert.doesNotMatch(read("submit/index.html"), /application\/ld\+json/);
  assert.doesNotMatch(read("privacy/index.html"), /<script\b/i);
  assert.doesNotMatch(read("terms/index.html"), /<script\b/i);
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
      "theme (your color theme preference)",
      "plan (your Burn Plan selection)",
      "qm:copy-token",
      "no prompt or clipboard text",
      "cleared when the copy finishes",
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

test("route bundles split / and /submit, defer drawer chunks, and keep CSS ahead of scripts", () => {
  const initialJs = (htmlFile: string) => {
    const markup = read(htmlFile);
    const urls = [
      ...new Set(
        [...markup.matchAll(/(?:src|href)="(\/assets\/[^"]+\.js)"/g)].map(
          (m) => m[1],
        ),
      ),
    ];
    assert.ok(urls.length > 0, htmlFile);
    return urls.map((url) => read(url.slice(1))).join("\n");
  };

  const homeHtml = read("index.html");
  const submitHtml = read("submit/index.html");
  assert.ok(
    homeHtml.indexOf('rel="stylesheet"') <
      homeHtml.indexOf("application/ld+json"),
  );
  assert.ok(
    homeHtml.indexOf('rel="stylesheet"') <
      homeHtml.indexOf('<script type="module"'),
  );
  assert.ok(
    submitHtml.indexOf('rel="stylesheet"') <
      submitHtml.indexOf('<script type="module"'),
  );

  const homeJs = initialJs("index.html");
  const submitJs = initialJs("submit/index.html");
  assert.doesNotMatch(
    homeJs,
    /Prepare a GitHub pull request or issue draft|Copy starter prompt|Coordinate this burn plan/,
  );
  assert.doesNotMatch(
    submitJs,
    /Two-agent slop audit|Invest spare quota now|Copy starter prompt|Coordinate this burn plan/,
  );
});
