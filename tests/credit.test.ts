import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";
import { toPlaybook, type Submission } from "../src/schema.ts";

test("Credit renders Community snapshots and unmeasured submissions", async (t) => {
  // Node's test runner needs Vite to load the TSX component.
  const server = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  t.after(() => server.close());
  const { Credit } = await server.ssrLoadModule("/src/Actions.tsx");
  const source: Submission = JSON.parse(
    readFileSync("playbooks/prune-legacy-browser-workarounds.json", "utf8"),
  );
  const { date, engagement, ...draft } = source;
  assert.ok(date && engagement);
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
  assert.ok(render(source, true).includes(date + " · " + engagement));
  assert.ok(render({ ...draft, date }, true).includes(date));
  assert.match(render(draft, true), /@kostyniuk00.*Community/);
});
