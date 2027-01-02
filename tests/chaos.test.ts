import assert from "node:assert/strict";
import test, { after, before } from "node:test";
import { createServer, type ViteDevServer } from "vite";
import { catalog, filter, type Playbook } from "../src/catalog.ts";

let server: ViteDevServer;
let mainModule: typeof import("../src/main.tsx");

before(async () => {
  server = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  mainModule = (await server.ssrLoadModule("/src/main.tsx")) as typeof import("../src/main.tsx");
});

after(() => server.close());

test("repeated search terms are deduplicated and match single-term results quickly", () => {
  const single = filter({ q: "audit" });
  const start = performance.now();
  const repeated = filter({ q: "audit ".repeat(15_000) });
  const elapsedMs = performance.now() - start;
  assert.deepEqual(repeated, single);
  assert.ok(elapsedMs < 250, `Expected deduplicated search < 250ms, got ${elapsedMs}ms`);
});

test("parseTheme accepts only light and dark and rejects corrupted storage values", () => {
  const { parseTheme } = mainModule;
  assert.equal(parseTheme("light"), "light");
  assert.equal(parseTheme("dark"), "dark");
  for (const invalid of [null, undefined, "", "DARK", "system", "corrupted"])
    assert.equal(parseTheme(invalid), null);
});

test("togglePlan adds and removes playbooks by id without mutating input", () => {
  const { togglePlan } = mainModule;
  const [first, second] = catalog;
  const initial = [first];
  const added: Playbook[] = togglePlan(initial, second);
  assert.deepEqual(initial.map((p) => p.id), [first.id]);
  assert.deepEqual(added.map((p) => p.id), [first.id, second.id]);
  const removedByCopy: Playbook[] = togglePlan(added, { ...first });
  assert.deepEqual(removedByCopy.map((p) => p.id), [second.id]);
});

test("buildFilterUrl keeps normal queries and omits oversized q while preserving facets", () => {
  const { buildFilterUrl } = mainModule;
  assert.equal(
    buildFilterUrl("/", { q: "ui audit", category: "Hardening & Security" }),
    "/?q=ui+audit&category=Hardening+%26+Security",
  );
  const huge = buildFilterUrl("/", {
    q: "word ".repeat(6000),
    category: "Hardening & Security",
  });
  assert.equal(huge, "/?category=Hardening+%26+Security");
  assert.equal(buildFilterUrl("/", { q: "word ".repeat(6000) }), "/");
});
