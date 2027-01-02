import assert from "node:assert/strict";
import test, { after, before } from "node:test";
import { createServer, type ViteDevServer } from "vite";
import { catalog, filter, type Playbook } from "../src/catalog.ts";
import { createFilter } from "../src/engine.ts";

let server: ViteDevServer;
let mainModule: typeof import("../src/main.tsx");
let actionsModule: typeof import("../src/Actions.tsx");
let submitModule: typeof import("../src/Submit.tsx");

before(async () => {
  server = await createServer({
    configFile: false,
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  mainModule = (await server.ssrLoadModule("/src/main.tsx")) as typeof import("../src/main.tsx");
  actionsModule = (await server.ssrLoadModule("/src/Actions.tsx")) as typeof import("../src/Actions.tsx");
  submitModule = (await server.ssrLoadModule("/src/Submit.tsx")) as typeof import("../src/Submit.tsx");
});

after(() => server.close());

test("repeated search terms are deduplicated so mixed-term ranking stays identical", () => {
  const base = catalog[0];
  const auditTitle: Playbook = {
    ...base,
    id: "audit-title",
    slug: "audit-title",
    title: "Audit guide",
    summary: "Fix bugs",
    prompt: "Check ui issues.",
    posts: [],
    excerpts: [],
  };
  const uiTitle: Playbook = {
    ...base,
    id: "ui-title",
    slug: "ui-title",
    title: "UI guide",
    summary: "Audit code",
    prompt: "Check ui layout.",
    posts: [],
    excerpts: [],
  };
  const search = createFilter([auditTitle, uiTitle]);
  const baseline = search({ q: "audit ui" }).map((p) => p.id);
  assert.deepEqual(baseline, ["ui-title", "audit-title"]);
  // Without deduplication, repeating "audit" would flip audit-title ahead of ui-title.
  assert.deepEqual(search({ q: "audit audit audit ui" }).map((p) => p.id), baseline);
  assert.deepEqual(
    search({ q: "audit ".repeat(15_000) + "ui" }).map((p) => p.id),
    baseline,
  );
  assert.deepEqual(filter({ q: "audit ".repeat(15_000) }), filter({ q: "audit" }));
});

test("parseTheme accepts only light and dark and rejects corrupted storage values", () => {
  const { parseTheme } = mainModule;
  assert.equal(parseTheme("light"), "light");
  assert.equal(parseTheme("dark"), "dark");
  for (const invalid of [null, undefined, "", "DARK", "system", "corrupted"])
    assert.equal(parseTheme(invalid), null);
});

test("resolveStorageSync reads authoritative storage and preserves unsaved local state on quota failure", () => {
  const { resolveStorageSync } = mainModule;
  // Stale event for plan or theme must read current storage instead of stale event payload.
  let storedPlan: string | null = JSON.stringify(["slop-audit", "regression-guards"]);
  assert.deepEqual(
    resolveStorageSync("plan", "plan", () => storedPlan, JSON.stringify(["slop-audit"]), false),
    { apply: true, raw: storedPlan },
  );
  let storedTheme: string | null = "dark";
  assert.deepEqual(
    resolveStorageSync("theme", "theme", () => storedTheme, "light", false),
    { apply: true, raw: "dark" },
  );
  // Unrelated storage keys are ignored.
  assert.deepEqual(
    resolveStorageSync("theme", "plan", () => storedPlan, storedPlan, false),
    { apply: false },
  );
  // QuotaExceededError: unsaved local changes are preserved when storage did not change.
  assert.deepEqual(
    resolveStorageSync("plan", "plan", () => storedPlan, storedPlan, true),
    { apply: false },
  );
  assert.deepEqual(
    resolveStorageSync(null, "theme", () => storedTheme, storedTheme, true),
    { apply: false },
  );
  // If another tab writes a genuinely new value later, sync adopts the authoritative value.
  storedPlan = JSON.stringify(["ui-slop"]);
  assert.deepEqual(
    resolveStorageSync("plan", "plan", () => storedPlan, JSON.stringify(["slop-audit"]), true),
    { apply: true, raw: storedPlan },
  );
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

test("mergeOmittedQuery preserves oversized in-memory q across drawer hash navigation only", () => {
  const { mergeOmittedQuery } = mainModule;
  const omitted = { key: "/?category=Hardening+%26+Security", q: "slop ".repeat(600) };
  // Same pathname + search (e.g. closing #slop-audit drawer) preserves in-memory q.
  assert.deepEqual(
    mergeOmittedQuery(
      { category: "Hardening & Security" },
      "/?category=Hardening+%26+Security",
      omitted,
    ),
    { category: "Hardening & Security", q: omitted.q },
  );
  // Explicit q in URL or navigation to different search/path does not restore omitted q.
  assert.deepEqual(
    mergeOmittedQuery(
      { category: "Hardening & Security", q: "other" },
      "/?category=Hardening+%26+Security",
      omitted,
    ),
    { category: "Hardening & Security", q: "other" },
  );
  assert.deepEqual(
    mergeOmittedQuery({}, "/", omitted),
    {},
  );
  assert.deepEqual(
    mergeOmittedQuery({ category: "Hardening & Security" }, "/?category=Hardening+%26+Security", null),
    { category: "Hardening & Security" },
  );
});

test("copyText skips execCommand fallback when superseded by a newer copy or unmounted", async (t) => {
  const { copyText, StaleCopyError } = actionsModule;
  const prevNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const prevDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
  t.after(() => {
    if (prevNavigator) Object.defineProperty(globalThis, "navigator", prevNavigator);
    else Reflect.deleteProperty(globalThis, "navigator");
    if (prevDocument) Object.defineProperty(globalThis, "document", prevDocument);
    else Reflect.deleteProperty(globalThis, "document");
  });

  const pending: Array<{ resolve: () => void; reject: (err: Error) => void }> = [];
  let execCalls = 0;
  let lastCopiedFallback = "";

  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      clipboard: {
        writeText: () =>
          new Promise<void>((resolve, reject) => pending.push({ resolve, reject })),
      },
    },
  });
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: {
      activeElement: null,
      body: { append() {} },
      querySelector: () => null,
      createElement: () => ({
        value: "",
        className: "",
        select() {
          lastCopiedFallback = this.value;
        },
        remove() {},
      }),
      execCommand: () => {
        execCalls += 1;
        return true;
      },
    },
  });

  // Case 1: Copy #1 rejects after Copy #2 succeeds -> fallback must NOT run.
  const first = copyText("old-content");
  const second = copyText("new-content");
  pending[1].resolve();
  await second;
  pending[0].reject(new Error("delayed failure"));
  await assert.rejects(first, StaleCopyError);
  assert.equal(execCalls, 0);

  // Case 2: Copy rejects after caller unmounts -> fallback must NOT run.
  let mounted = true;
  const unmountedCopy = copyText("unmounted-content", () => mounted);
  mounted = false;
  pending[2].reject(new Error("post-unmount failure"));
  await assert.rejects(unmountedCopy, StaleCopyError);
  assert.equal(execCalls, 0);

  // Case 3: Current copy rejects while mounted -> fallback runs normally.
  const currentCopy = copyText("fallback-content", () => true);
  pending[3].reject(new Error("clipboard denied"));
  await currentCopy;
  assert.equal(execCalls, 1);
  assert.equal(lastCopiedFallback, "fallback-content");
});

test("isDuplicatePasteLaunch blocks rapid duplicate launches and allows retries after cooldown or edits", () => {
  const { isDuplicatePasteLaunch, PASTE_COOLDOWN_MS } = submitModule;
  const href = "https://github.com/hitpoint-hi/quotamaxxing/new/main?filename=playbooks/x.json";
  const otherHref = "https://github.com/hitpoint-hi/quotamaxxing/issues/new?title=Test";
  const json = '{"slug":"x"}\n';
  const last = { href, json, at: 1000 };

  assert.equal(isDuplicatePasteLaunch(null, href, json, 1045), false);
  assert.equal(isDuplicatePasteLaunch(last, href, json, 1045), true);
  assert.equal(isDuplicatePasteLaunch(last, href, json, 1000 + PASTE_COOLDOWN_MS - 1), true);
  assert.equal(isDuplicatePasteLaunch(last, href, json, 1000 + PASTE_COOLDOWN_MS), false);
  assert.equal(isDuplicatePasteLaunch(last, otherHref, json, 1045), false);
  assert.equal(isDuplicatePasteLaunch(last, href, '{"slug":"y"}\n', 1045), false);
});
