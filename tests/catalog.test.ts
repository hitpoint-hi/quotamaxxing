import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import {
  catalog,
  verifiedSourceCount,
  filter,
  isSharedThread,
  categories,
  agents,
  sizes,
  modes,
} from "../src/catalog.ts";
import {
  catalog as browserCatalog,
  filter as browserFilter,
  isSharedThread as browserIsSharedThread,
  verifiedSourceCount as browserVerifiedSourceCount,
} from "../src/browser-catalog.ts";
import {
  dispatch,
  ordered,
  parseFilters,
  phase,
  wrap,
  wrappers,
} from "../src/engine.ts";

const community = catalog.filter((p) => p.origin === "X adaptation");
const pick = (id: string) => catalog.find((p) => p.id === id)!;
test("At least 113 complete, unique, linkable playbooks", () => {
  assert.ok(catalog.length >= 113);
  const xAdaptationSources = new Set(
    catalog
      .filter((p) => p.origin === "X adaptation")
      .map((p) => p.sourceUrl),
  ).size;
  const allSourced = new Set(
    catalog.flatMap((p) =>
      p.origin !== "Personal HQ Playbook" && p.sourceUrl ? [p.sourceUrl] : [],
    ),
  ).size;
  assert.equal(verifiedSourceCount, xAdaptationSources + 3);
  assert.equal(verifiedSourceCount, 50);
  assert.ok(verifiedSourceCount < allSourced);
  assert.equal(new Set(catalog.map((p) => p.id)).size, catalog.length);
  assert.equal(new Set(catalog.map((p) => p.prompt)).size, catalog.length);
  for (const p of catalog) {
    assert.match(p.id, /^[a-z0-9-]+$/);
    for (const field of [p.title, p.summary, p.prompt])
      assert.ok(field.trim().length);
    if (p.origin !== "Community")
      assert.ok(p.prompt.split("\n\n")[1]?.length > 60);
    assert.ok(
      agents.includes(p.agent) &&
        modes.includes(p.safety) &&
        sizes.includes(p.size) &&
        categories.includes(p.category),
    );
  }
});
test("47 community cards, 48 community sections and eight HQ originals", () => {
  assert.equal(community.length, 47);
  assert.equal(new Set(community.flatMap((p) => p.refs)).size, 48);
  assert.deepEqual(
    catalog
      .filter((p) => p.origin === "Personal HQ Playbook" && !p.posts.length)
      .flatMap((p) => p.refs)
      .sort(),
    Array.from({ length: 8 }, (_, i) => "9." + (i + 1)),
  );
});
test("each status is attributed to its URL owner and primary posts have dated metrics", () => {
  for (const p of community) {
    assert.match(p.posts[0].date!, /^2026-12-2[1-7]$/);
    assert.ok(p.posts[0].engagement);
    for (const post of p.posts) {
      assert.match(post.url, /^https:\/\/x\.com\/\w+\/status\/\d{19}$/);
      assert.equal(post.author, "@" + new URL(post.url).pathname.split("/")[1]);
    }
  }
  assert.equal(
    pick("slop-audit").posts[0].url,
    "https://x.com/theo/status/2136193762397438207",
  );
  assert.equal(pick("skills-provenance").posts[0].author, "@bobopig57");
});
const file = "docs/source-catalog.md";
test(
  "all numbered sources, related links and verbatim snippets match the local research",
  { skip: !existsSync(file) },
  () => {
    const raw = readFileSync(file, "utf8");
    const sections = raw
      .split(/^### /m)
      .slice(1)
      .filter((section) => /^[1-9]\.\d+ /.test(section));
    assert.equal(sections.length, 56);
    for (const section of sections) {
      const ref = section.split(" ")[0];
      const items = catalog.filter((p) => p.refs.some((key) => key === ref));
      assert.equal(items.length, 1);
      const [p] = items;
      if (ref.startsWith("9.")) continue;
      const links = section.match(/https:\/\/x\.com\/\w+\/status\/\d+/g)!;
      for (const url of links) assert.ok(p.posts.some((s) => s.url === url));
      const post = p.posts.find((s) => s.url === links[0])!;
      assert.ok(section.startsWith(ref + " `" + post.author + "`"));
      assert.ok(section.includes(post.date!));
      for (const metric of post.engagement!.match(
        /[\d,.]+K? (likes|reposts|bookmarks|views|replies)/g,
      ) ?? [])
        assert.ok(section.includes(metric));
      for (const snippet of p.excerpts) assert.ok(section.includes(snippet));
      for (const m of section.matchAll(/^  > .*?\*"(.*)"\*$/gm))
        assert.ok(p.excerpts.includes(m[1]));
    }
  },
);
test("all eight category filters are exhaustive and disjoint", () => {
  assert.equal(categories.length, 8);
  const counts = categories.map((category) => filter({ category }).length);
  assert.ok(counts.every(Boolean));
  assert.equal(
    counts.reduce((a, b) => a + b),
    catalog.length,
  );
});
test("search combines words and all four dimensions", () => {
  const filters = {
    category: categories[0],
    size: sizes[1],
    agent: agents[1],
    safety: modes[0],
    q: "  @THEO   defend ",
  };
  assert.deepEqual(filter(filters), [pick("slop-audit")]);
  assert.equal(filter({ ...filters, agent: agents[0] }).length, 0);
  assert.equal(filter({ q: "personal HQ" }).length, 8);
  assert.equal(filter({ q: "  " }).length, catalog.length);
  assert.deepEqual(filter({ q: "@at56_" }), [pick("token-overhead")]);
});
test("shareable query parameters round-trip and ignore unknown values", () => {
  const values = {
    category: categories[0],
    safety: modes[0],
    q: "@theo & UI",
    size: sizes[0],
    agent: agents[1],
  };
  assert.deepEqual(parseFilters(new URLSearchParams(values)), values);
  assert.deepEqual(
    parseFilters(new URLSearchParams("category=fake&agent=none")),
    {},
  );
});
test("plan sorts stably by phase without mutating selections", () => {
  const selected = [
    "small-cleanup",
    "regression-guards",
    "slop-audit",
    "compute-audit",
    "context-budget",
    "launch-review",
  ].map(pick);
  const sorted = ordered([...selected, selected[0]]);
  assert.deepEqual(sorted.map(phase), [0, 0, 1, 1, 2, 3]);
  assert.deepEqual(
    sorted.map((p) => p.id),
    [
      "compute-audit",
      "context-budget",
      "slop-audit",
      "launch-review",
      "regression-guards",
      "small-cleanup",
    ],
  );
  assert.equal(selected[0].id, "small-cleanup");
});
test("dispatcher includes every prompt once, with safety and stop conditions", () => {
  const prompt = dispatch([...catalog, catalog[0]]);
  for (const p of catalog) assert.equal(prompt.split(p.prompt).length, 2);
  for (const rule of [
    "read-only",
    "before editing",
    "independent reviewer",
    "Stop on the budget limit",
    "serialize overlapping",
  ])
    assert.ok(prompt.includes(rule));
  assert.equal(dispatch([]), "");
});
test("all wrapper choices are distinct and Claude mode suppresses implementation", () => {
  const p = pick("small-cleanup");
  assert.equal(wrap(p, wrappers[0]), p.prompt);
  assert.equal(new Set(wrappers.map((w) => wrap(p, w))).size, 4);
  assert.match(wrap(p, wrappers[1]), /Report only/);
  assert.doesNotMatch(wrap(p, wrappers[1]), /Work on a separate local branch/);
});
test("T3 Code Orchestrator wrapper adapts instructions to Single Prompt vs Multi-Agent", () => {
  const single = pick("small-cleanup");
  const multi = pick("slop-audit");
  assert.equal(single.agent, agents[0]);
  assert.equal(multi.agent, agents[1]);
  const singleWrapped = wrap(single, "T3 Code Orchestrator");
  const multiWrapped = wrap(multi, "T3 Code Orchestrator");
  assert.match(singleWrapped, /single task without subagents/i);
  assert.doesNotMatch(singleWrapped, /bounded workers/i);
  assert.match(multiWrapped, /bounded workers/i);
  assert.doesNotMatch(multiWrapped, /without subagents/i);
});
test("read-only wrapper keeps a task without a separate preamble", () => {
  for (const prompt of ["Check the docs.", "Check the docs.\n\n  "]) {
    const p = { ...pick("small-cleanup"), prompt };
    assert.ok(wrap(p, wrappers[1]).includes("Check the docs."));
  }
});
test("local MCP resolves search, wrapper and ordered plan with the same engine", () => {
  const input =
    [
      ["search", { q: "@theo slop" }],
      ["playbook", { id: "slop-audit", wrapper: wrappers[2] }],
      ["burn_plan", { ids: ["small-cleanup", "compute-audit"] }],
    ]
      .map(([name, args], id) =>
        JSON.stringify({
          jsonrpc: "2.0",
          method: "tools/call",
          id,
          params: { name, arguments: args },
        }),
      )
      .join("\n") + "\n";
  const results = execFileSync(process.execPath, ["scripts/mcp.ts"], {
    input,
    encoding: "utf8",
  })
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line).result.content[0].text);
  assert.equal(JSON.parse(results[0])[0].id, "slop-audit");
  assert.equal(
    JSON.parse(results[1]).prompt,
    wrap(pick("slop-audit"), wrappers[2]),
  );
  assert.equal(
    results[2],
    dispatch([pick("compute-audit"), pick("small-cleanup")]),
  );
});

test("MCP rejects malformed requests and arguments without losing framing", () => {
  const invalidRequests = [
    null,
    [],
    {},
    { jsonrpc: "2.0", id: {}, method: "ping" },
  ];
  const invalidParams = [
    null,
    [],
    "search",
    {},
    { name: "search", arguments: null },
    ...[
      [],
      false,
      { q: null },
      { q: 0 },
      { q: ["a"] },
      { category: "other" },
      { unknown: "value" },
    ].map((args) => ({ name: "search", arguments: args })),
    { name: "playbook", arguments: { id: ["slop-audit"] } },
    { name: "playbook", arguments: { id: "slop-audit", wrapper: null } },
    { name: "burn_plan", arguments: { ids: [] } },
    { name: "burn_plan", arguments: { ids: [null] } },
  ];
  const lines = [
    ...invalidRequests,
    { jsonrpc: "2.0", method: "notifications/initialized" },
    ...invalidParams.map((params, id) => ({
      jsonrpc: "2.0",
      id,
      method: "tools/call",
      params,
    })),
    { jsonrpc: "2.0", id: "end", method: "ping" },
  ];
  const stdout = execFileSync(process.execPath, ["scripts/mcp.ts"], {
    input: lines.map((line) => JSON.stringify(line)).join("\n") + "\n",
    encoding: "utf8",
  });
  const replies = stdout
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.deepEqual(replies.pop(), { jsonrpc: "2.0", id: "end", result: {} });
  assert.deepEqual(
    replies.map(({ id, error }) => [id, error.code]),
    [
      ...invalidRequests.map(() => [null, -32600]),
      ...invalidParams.map((_, id) => [id, -32602]),
    ],
  );
});

test("compact browser catalog preserves every UI field, search result and source stat", () => {
  assert.equal(browserCatalog.length, catalog.length);
  assert.equal(browserVerifiedSourceCount, verifiedSourceCount);
  for (let i = 0; i < catalog.length; i++) {
    const full = catalog[i];
    const compact = browserCatalog[i];
    assert.equal(compact.id, full.id);
    assert.equal(compact.slug, full.slug);
    assert.equal(compact.title, full.title);
    assert.equal(compact.summary, full.summary);
    assert.equal(compact.prompt, full.prompt);
    assert.equal(compact.category, full.category);
    assert.equal(compact.size, full.size);
    assert.equal(compact.safety, full.safety);
    assert.equal(compact.agent, full.agent);
    assert.equal(compact.origin, full.origin);
    assert.equal(compact.why, full.why);
    assert.deepEqual(compact.posts, full.posts);
    assert.deepEqual(compact.excerpts, full.excerpts);
    for (const post of full.posts) {
      if (post.url) {
        assert.equal(browserIsSharedThread(post.url), isSharedThread(post.url));
      }
    }
  }
  for (const query of [
    {},
    { category: categories[0] },
    { q: "defend" },
    { q: "@theo slop" },
    { q: "a11y" },
    { q: "UI cleanup" },
  ]) {
    assert.deepEqual(
      browserFilter(query).map((p) => p.id),
      filter(query).map((p) => p.id),
    );
  }
});
