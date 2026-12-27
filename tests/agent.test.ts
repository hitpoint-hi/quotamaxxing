import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { catalog, categories } from "../src/catalog.ts";
import { HANDOFF, REPO_URL, SITE_URL } from "../src/config.ts";
import { safetyNotice } from "../scripts/guide.ts";
import { loadEntries } from "../scripts/validate.ts";
import { toPlaybook } from "../src/schema.ts";

const read = (file: string) => readFileSync(file, "utf8");
const paths = catalog.map((p) => "/playbooks/" + p.slug + ".md");
test("structured agent catalog and app agree with all canonical files", () => {
  assert.deepEqual(catalog, loadEntries().map(toPlaybook));
  const feed = JSON.parse(read("public/prompts.json"));
  assert.deepEqual(feed, {
    schemaVersion: 1,
    siteUrl: SITE_URL,
    repoUrl: REPO_URL,
    safetyNotice,
    count: catalog.length,
    categories,
    playbooks: catalog.map((p, i) => ({
      ...p,
      publisher: "QuotaMaxxing",
      url: SITE_URL + "/#" + p.id,
      markdownUrl: SITE_URL + paths[i],
    })),
  });
});
test("zero-JS HTML includes discovery, guardrails and every categorized entry", () => {
  const html = read("index.html").replace(
    /<script[^>]*>[\s\S]*?<\/script>/g,
    "",
  );
  for (const path of ["/llms.txt", "/llms-full.txt", "/prompts.json"]) {
    const type = path.endsWith(".json") ? "application/json" : "text/plain";
    assert.ok(
      html
        .split("</head>")[0]
        .includes(`rel="alternate" type="${type}" href="${path}"`),
    );
  }
  assert.ok(
    html.includes(HANDOFF) &&
      html.includes(safetyNotice) &&
      html.includes("/agent.md"),
  );
  assert.equal(html.match(/href="\/playbooks\//g)?.length, catalog.length);
  for (const [i, p] of catalog.entries()) {
    const group = html
      .split("<h3>" + p.category.replaceAll("&", "&amp;") + "</h3>")[1]
      .split("</ul>")[0];
    const line = group
      .split("\n")
      .find((row) => row.includes('href="' + paths[i] + '"'))!;
    assert.ok(line.includes(p.size) && line.includes(p.safety));
  }
});
test("routing guide and triage instructions set the approval gate before execution", () => {
  for (const file of ["llms.txt", "agent.md"]) {
    const text = read("public/" + file);
    for (const rule of [
      "2–4",
      "/playbooks/<slug>.md",
      "read-only",
      "defender",
      "npx skills find",
      "Never push, merge or deploy",
      "Wait for the user's OK",
    ])
      assert.ok(text.includes(rule));
  }
  const guide = read("public/llms.txt");
  for (const [i, p] of catalog.entries()) {
    const group = guide.split("## " + p.category + "\n")[1].split("\n## ")[0];
    assert.ok(group.includes("](" + paths[i] + ")"));
    assert.ok(!guide.includes(p.prompt));
  }
});
test("individual Markdown files and full catalog retain exact prompts and every credit", () => {
  assert.equal(readdirSync("public/playbooks").length, catalog.length);
  const full = read("public/llms-full.txt");
  for (const [i, p] of catalog.entries()) {
    const text = read("public" + paths[i]);
    assert.ok(full.includes(text));
    for (const s of [
      p.prompt,
      p.origin,
      p.size,
      p.safety,
      safetyNotice,
      ...p.excerpts,
      ...p.posts.flatMap((post) => Object.values(post)),
    ])
      if (s) assert.ok(text.includes(s), p.slug);
  }
});
