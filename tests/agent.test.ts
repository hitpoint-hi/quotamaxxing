import test from "node:test";
import assert from "node:assert/strict";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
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
  for (const path of ["/llms.txt", "/llms-full.txt", "/agent.md", "/prompts.json"]) {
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
      "Never run unverified skill discovery tools or installers",
      "/skills/quotamaxx/SKILL.md",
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
  const known = new Set(paths);
  for (const [i, p] of catalog.entries()) {
    const text = read("public" + paths[i]);
    const [core, relatedSection] = text.split("\n## Related playbooks\n\n");
    assert.ok(full.includes(core), p.slug);
    assert.ok(relatedSection, p.slug);
    const relatedLinks = [
      ...relatedSection.matchAll(
        /^- \[.+\]\((\/playbooks\/[a-z0-9-]+\.md)\) — /gm,
      ),
    ].map((m) => m[1]);
    assert.equal(relatedLinks.length, 3, p.slug);
    assert.equal(new Set(relatedLinks).size, 3, p.slug);
    for (const link of relatedLinks) {
      assert.ok(known.has(link), `${p.slug} -> ${link}`);
      assert.notEqual(link, paths[i], p.slug);
    }
    assert.ok(
      relatedSection.endsWith("\n\n[All playbooks](/llms.txt)\n"),
      p.slug,
    );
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

test("a fresh catalog works over stdio and escapes HTML separately from Markdown", (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "quotamaxxing-agent-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  for (const dir of ["scripts", "src", "playbooks", "public"])
    mkdirSync(join(cwd, dir));
  for (const file of [
    "package.json",
    "scripts/generate.ts",
    "scripts/guide.ts",
    "scripts/theme.ts",
    "scripts/mcp.ts",
    "scripts/validate.ts",
    "src/engine.ts",
    "src/plan-engine.ts",
    "src/config.ts",
    "src/schema.ts",
    "src/types.ts",
  ])
    copyFileSync(file, join(cwd, file));
  const value = `A & B's "<tag>"`;
  const escaped = "A &amp; B&#39;s &quot;&lt;tag&gt;&quot;";
  const entry = {
    ...loadEntries()[0],
    title: value,
    summary: value,
    why: value,
  };
  writeFileSync(
    join(cwd, "playbooks", entry.slug + ".json"),
    JSON.stringify(entry),
  );
  writeFileSync(
    join(cwd, "src/pages.ts"),
    `
    export const pages = { "/": { title: ${JSON.stringify(value)}, description: "Test" }, "/terms": { title: "Terms", description: "Test" } };
    export const legal = { "/terms": { heading: ${JSON.stringify(value)}, sections: [] } };
  `,
  );
  const stdout = execFileSync(process.execPath, ["scripts/mcp.ts"], {
    cwd,
    input:
      '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"search"}}\n',
    encoding: "utf8",
  });
  assert.equal(
    JSON.parse(JSON.parse(stdout).result.content[0].text)[0].title,
    value,
  );
  assert.deepEqual(readdirSync(join(cwd, "public")), []);
  assert.ok(!existsSync(join(cwd, "src/catalog.generated.json")));
  execFileSync(process.execPath, ["scripts/generate.ts"], { cwd });
  const singleDoc = read(join(cwd, "public/playbooks", entry.slug + ".md"));
  assert.doesNotMatch(singleDoc, /## Related playbooks/);
  assert.ok(singleDoc.endsWith("\n[All playbooks](/llms.txt)\n"));
  const original = {
    origin: "Community", slug: "original", title: "Original", authorHandle: "@example",
    category: entry.category, size: entry.size, safety: entry.safety, agent: entry.agent,
    prompt: "Check the docs.\n\nRun:\n```sh\nnpm test\n```\nReport failures.",
    summary: "Find outdated examples.",
  };
  writeFileSync(join(cwd, "playbooks/original.json"), JSON.stringify(original));
  execFileSync(process.execPath, ["scripts/generate.ts"], { cwd });
  const markdown = read(join(cwd, "public/playbooks/original.md"));
  assert.match(markdown, /Community\n- @example\n/);
  assert.doesNotMatch(markdown, /undefined|<>/);
  const [originalCore, originalRelated] = markdown.split(
    "\n## Related playbooks\n\n",
  );
  const fullCatalog = read(join(cwd, "public/llms-full.txt"));
  assert.ok(fullCatalog.includes(originalCore));
  assert.doesNotMatch(fullCatalog, /## Related playbooks/);
  assert.ok(originalRelated);
  const relatedTargets = [
    ...originalRelated.matchAll(/^- \[.+\]\((\/playbooks\/[^)]+\.md)\) — /gm),
  ].map((m) => m[1]);
  assert.deepEqual(relatedTargets, [`/playbooks/${entry.slug}.md`]);
  assert.ok(originalRelated.endsWith("\n\n[All playbooks](/llms.txt)\n"));
  function extractPromptBlock(source: string) {
    const afterPrompt = source.split("## Prompt\n\n")[1];
    assert.ok(afterPrompt);
    const open = afterPrompt.match(/^(`{3,})text\n/);
    assert.ok(open);
    const fence = open[1];
    const body = afterPrompt.slice(open[0].length);
    const close = body.indexOf("\n" + fence + "\n");
    assert.notEqual(close, -1);
    return { fence, prompt: body.slice(0, close) };
  }
  const mdBlock = extractPromptBlock(markdown);
  assert.ok(mdBlock.fence.length >= 4);
  assert.equal(mdBlock.prompt, original.prompt);
  const fullOriginalSection = fullCatalog.slice(fullCatalog.indexOf("# Original\n"));
  const fullBlock = extractPromptBlock(fullOriginalSection);
  assert.ok(fullBlock.fence.length >= 4);
  assert.equal(fullBlock.prompt, original.prompt);
  const feed = JSON.parse(read(join(cwd, "public/prompts.json")));
  assert.deepEqual(feed.playbooks.at(-1).posts, [
    { author: "@example", date: null, engagement: null },
  ]);
  const home = read(join(cwd, "index.html"));
  assert.ok(
    home.includes(`property="og:title" content="${escaped} · QuotaMaxxing"`),
  );
  assert.ok(home.includes(`>${escaped}</a>`));
  const ldRaw = home.match(
    /<script type="application\/ld\+json">([\s\S]*?)<\/script>/,
  )?.[1];
  assert.ok(ldRaw);
  assert.doesNotMatch(ldRaw, /<tag>/);
  const ld = JSON.parse(ldRaw);
  assert.equal(ld["@graph"][2].itemListElement[0].name, value);
  assert.ok(
    read(join(cwd, "terms/index.html")).includes(`<h1>${escaped}</h1>`),
  );
  const doc = read(join(cwd, "public/playbooks", entry.slug + ".md"));
  const text = `A & B's "\\<tag\\>"`;
  assert.ok(read(join(cwd, "public/llms.txt")).includes(`[${text}]`));
  assert.ok(doc.includes("# " + text));
  assert.ok(doc.includes("## Why it helps\n\n" + text));
});
