import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { type TestContext } from "node:test";
import { HANDOFF, SITE_URL } from "../src/config.ts";
import { catalog, isSharedThread, verifiedSourceCount } from "../src/catalog.ts";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import { toPlaybook, type Submission } from "../src/schema.ts";

async function load(t: TestContext, path = "/src/Actions.tsx") {
  // Node's test runner needs Vite to load the TSX component.
  const server = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => server.close());
  return server.ssrLoadModule(path);
}

test("Credit renders Community snapshots and unmeasured submissions", async (t) => {
  const { Credit } = await load(t);
  const source: Submission = JSON.parse(
    readFileSync("playbooks/prune-legacy-browser-workarounds.json", "utf8"),
  );
  const { date, engagement, ...draft } = source;
  assert.ok(date && engagement && draft.sourceUrl);
  const [likes, bookmarks] = engagement.split(", ");
  const render = (entry: Submission, full = false) =>
    renderToStaticMarkup(createElement(Credit, { p: toPlaybook(entry), full }));
  for (const entry of [source, { ...draft, engagement }]) {
    const card = render(entry);
    assert.ok(card.includes(draft.sourceUrl));
    assert.match(card, /@kostyniuk00/);
    assert.ok(card.includes('aria-label="' + likes + '"'));
    assert.ok(card.includes('aria-label="' + bookmarks + '"'));
    assert.match(card, /lucide-heart/);
    assert.match(card, /lucide-bookmark/);
  }
  for (const entry of [draft, { ...draft, date }]) {
    const card = render(entry);
    assert.match(card, /@kostyniuk00.*Community/);
    assert.doesNotMatch(card, /lucide-heart|lucide-bookmark/);
  }
  const { sourceUrl, ...original } = draft;
  for (const full of [false, true]) {
    assert.match(render(original, full), /@kostyniuk00.*Community/);
    assert.doesNotMatch(render(original, full), /<a |lucide-arrow-up-right|undefined/);
  }
  assert.ok(render(source, true).includes(date + " · " + engagement));
  assert.ok(render({ ...draft, date }, true).includes(date));
  assert.match(render(draft, true), /@kostyniuk00.*Community/);
});

test("handoff shows the exact starter and inspectable agent files before copy", async (t) => {
  const { Handoff } = await load(t);
  const html = renderToStaticMarkup(createElement(Handoff));
  assert.match(html, /<dialog.*Hand to an agent/);
  assert.ok(html.includes("<pre>" + HANDOFF + "</pre>"));
  assert.match(html, /Copy starter prompt/);
  for (const path of ["/llms.txt", "/prompts.json", "/agent.md", "/llms-full.txt", "/skills/quotamaxx/SKILL.md"])
    assert.ok(html.includes('href="' + path + '"'));
});

test("the plan bar and Clear all are available only with selections", async (t) => {
  const { Plan, PlanBar } = await load(t);
  const render = (count: number) => renderToStaticMarkup(
    createElement(Plan, { plan: { list: catalog.slice(0, count) } }),
  );
  assert.equal(renderToStaticMarkup(createElement(PlanBar, { count: 0 })), "");
  assert.doesNotMatch(render(0), /Clear all/);
  assert.match(renderToStaticMarkup(createElement(PlanBar, { count: 2 })),
    /Burn Plan \(2\) · Review &amp; Copy/);
  const plan = render(2);
  assert.match(plan, /Clear all.*Combined Prompt Preview/s);
  for (const p of catalog.slice(0, 2)) {
    const escaped = renderToStaticMarkup(createElement("pre", null, p.prompt));
    assert.ok(plan.includes(escaped.slice("<pre>".length, -"</pre>".length)));
  }
});

test("shared X threads are identified by post URL independently of author", async (t) => {
  const { Credit, Detail } = await load(t);
  const shared = catalog.find((p) => p.slug === "ci-signal-audit")!;
  const single = catalog.find((p) => p.slug === "most-stupid-thing")!;
  assert.equal(shared.posts[0].author, single.posts[0].author);
  assert.equal(isSharedThread(shared.posts[0].url!), true);
  assert.equal(isSharedThread(single.posts[0].url!), false);
  const render = (p: typeof shared) => renderToStaticMarkup(
    createElement(Detail, { p, plan: { list: [] } }),
  );
  assert.match(render(shared), /Source.*@nachoiacovino.*from shared X thread.*<pre/s);
  assert.doesNotMatch(render(single), /shared X thread/);

  // Standalone <Credit full /> preserves shared-thread attribution without injected callbacks.
  const sharedPlaybooks = catalog.filter((p) =>
    p.posts.some((post) => post.url && isSharedThread(post.url)),
  );
  assert.ok(sharedPlaybooks.length >= 14);
  for (const p of sharedPlaybooks) {
    assert.match(
      renderToStaticMarkup(createElement(Credit, { p, full: true })),
      /from shared X thread/,
      p.slug,
    );
  }
  assert.doesNotMatch(
    renderToStaticMarkup(createElement(Credit, { p: single, full: true })),
    /shared X thread/,
  );
});

test("draft exports and saved plans only use allowed data", async (t) => {
  const { checkDraftAndPlan } = await load(t, "/tests/ui-fixtures.ts");
  checkDraftAndPlan();
});

test("Hero displays the verified X source count and the official skill", async (t) => {
  const { Hero } = await load(t, "/src/Hero.tsx");
  const html = renderToStaticMarkup(createElement(Hero));
  assert.ok(html.includes(`${verifiedSourceCount} verified X sources`));
  assert.ok(html.includes('href="/skills/quotamaxx/SKILL.md"'));
});

async function loadApp(t: TestContext) {
  const { App } = await load(t, "/src/main.tsx");
  const previousLocation = Object.getOwnPropertyDescriptor(globalThis, "location");
  t.after(() => {
    if (previousLocation)
      Object.defineProperty(globalThis, "location", previousLocation);
    else Reflect.deleteProperty(globalThis, "location");
  });
  return (path: string) => {
    Object.defineProperty(globalThis, "location", {
      configurable: true,
      value: new URL(path, SITE_URL),
    });
    return renderToStaticMarkup(createElement(App));
  };
}

test("playbook links open a drawer, unknown slugs get a notice and page anchors stay quiet", async (t) => {
  const renderAt = await loadApp(t);
  const target = catalog.find((p) => p.slug === "slop-audit")!;
  const opened = renderAt("/#slop-audit");
  assert.match(opened, /<dialog\b[^>]*>[\s\S]*Two-agent slop audit/);
  assert.match(opened, /detail-summary.*Add to Burn Plan.*Copy permalink.*<pre/s);
  const escapedPrompt = renderToStaticMarkup(
    createElement("pre", null, target.prompt),
  ).slice("<pre>".length, -"</pre>".length);
  assert.ok(opened.includes(escapedPrompt));

  const missing = renderAt("/#unknown-slug");
  assert.match(missing, /missing-slug.*No playbook found.*#unknown-slug.*Dismiss/s);
  assert.doesNotMatch(missing, /<dialog\b/);
  for (const path of ["/", "/#content", "/submit#slug"]) {
    assert.doesNotMatch(renderAt(path), /missing-slug|<dialog\b/);
  }
});

test("only sparse multi-term searches with a tool name offer to remove it", async (t) => {
  const renderAt = await loadApp(t);
  const search = (q: string) => renderAt("/?" + new URLSearchParams({ q }));
  for (const q of ["claude ui audit", "ui CODEX audit", "claude codex"])
    assert.match(search(q), /Claude Code, Codex, or any other coding agent.*Remove tool names/s);
  for (const q of ["codex", "claude code", "codexes audit", "ui audit"])
    assert.doesNotMatch(search(q), /Remove tool names/);
});
