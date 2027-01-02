import assert from "node:assert/strict";
import test, { after, before } from "node:test";
import { createServer, type ViteDevServer } from "vite";
import { catalog, filter, type Playbook } from "../src/catalog.ts";
import type { BrowserPlaybook } from "../src/schema.ts";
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

test("reconcileThemeOnSubscribe adopts authoritative storage changes made before hydration", () => {
  const { reconcileThemeOnSubscribe } = mainModule;
  // Another tab switched to dark while JS was loading; reconcile adopts dark.
  assert.deepEqual(
    reconcileThemeOnSubscribe({ lastStored: "light", unsaved: false }, () => "dark", false),
    { apply: true, dark: true, state: { lastStored: "dark", unsaved: false } },
  );
  // Another tab cleared storage; reconcile falls back to OS preference.
  assert.deepEqual(
    reconcileThemeOnSubscribe({ lastStored: "light", unsaved: false }, () => null, true),
    { apply: true, dark: true, state: { lastStored: null, unsaved: false } },
  );
  // If local tab has an unsaved quota-failed change against unchanged storage, preserve it.
  assert.deepEqual(
    reconcileThemeOnSubscribe({ lastStored: "light", unsaved: true }, () => "light", false),
    { apply: false },
  );
});

test("resolveStorageSync and quota-failed baseline preserve unsaved plan and theme across delayed events", () => {
  const { resolveStorageSync, commitPlanStep, commitThemeStep } = mainModule;
  const [playA, playB, playC] = catalog;

  // Exact P1 #2 reproduction for plan:
  // 1. Tab B writes [B] to storage before its storage event arrives in Tab A.
  let sharedPlan: string | null = JSON.stringify([playB.id]);
  const tabAInitialState = { lastStored: "[]", unsaved: false };

  // 2. Tab A reads [B], adds A -> [B, A], and setItem throws QuotaExceededError.
  const failedPlan = commitPlanStep(
    { type: "add", playbook: playA },
    [],
    tabAInitialState,
    () => sharedPlan,
    () => false,
  );
  assert.deepEqual(failedPlan.list.map((p) => p.id), [playB.id, playA.id]);
  assert.deepEqual(failedPlan.state, { lastStored: sharedPlan, unsaved: true });

  // 3. Tab B's delayed storage event arrives in Tab A while storage is still [B].
  // Because baseline equals current storage, Tab A MUST retain [B, A].
  assert.deepEqual(
    resolveStorageSync(
      "plan",
      "plan",
      () => sharedPlan,
      failedPlan.state.lastStored,
      failedPlan.state.unsaved,
    ),
    { apply: false },
  );

  // 4. Later Tab C writes [B, C]; storage changed from baseline, so Tab A adopts [B, C].
  sharedPlan = JSON.stringify([playB.id, playC.id]);
  assert.deepEqual(
    resolveStorageSync(
      "plan",
      "plan",
      () => sharedPlan,
      failedPlan.state.lastStored,
      failedPlan.state.unsaved,
    ),
    { apply: true, raw: sharedPlan },
  );

  // Exact P1 #2 reproduction for theme:
  let sharedTheme: string | null = "dark";
  const failedTheme = commitThemeStep(false, () => sharedTheme, () => false);
  assert.equal(failedTheme.dark, false);
  assert.deepEqual(failedTheme.state, { lastStored: "dark", unsaved: true });
  // Delayed storage event from Tab B's "dark" write does not discard Tab A's unsaved "light".
  assert.deepEqual(
    resolveStorageSync(
      "theme",
      "theme",
      () => sharedTheme,
      failedTheme.state.lastStored,
      failedTheme.state.unsaved,
    ),
    { apply: false },
  );
  // New external write ("light") changes storage vs baseline -> adopted.
  sharedTheme = "light";
  assert.deepEqual(
    resolveStorageSync(
      "theme",
      "theme",
      () => sharedTheme,
      failedTheme.state.lastStored,
      failedTheme.state.unsaved,
    ),
    { apply: true, raw: "light" },
  );
});

test("synchronous Burn Plan mutations reconcile authoritative storage across sequential tabs", () => {
  const { commitPlanStep } = mainModule;
  const [playA, playB] = catalog;

  let sharedPlan: string | null = null;
  let stateA = { lastStored: null as string | null, unsaved: false };
  let stateB = { lastStored: null as string | null, unsaved: false };
  let listA: BrowserPlaybook[] = [];
  let listB: BrowserPlaybook[] = [];

  // Tab A writes [A].
  const resA = commitPlanStep(
    { type: "add", playbook: playA },
    listA,
    stateA,
    () => sharedPlan,
    (v) => {
      sharedPlan = v;
      return true;
    },
  );
  listA = resA.list;
  stateA = resA.state;

  // Before Tab B's storage listener fires, Tab B toggles B and reconciles [A] -> [A, B].
  const resB = commitPlanStep(
    { type: "add", playbook: playB },
    listB,
    stateB,
    () => sharedPlan,
    (v) => {
      sharedPlan = v;
      return true;
    },
  );
  listB = resB.list;
  stateB = resB.state;

  assert.deepEqual(JSON.parse(sharedPlan!), [playA.id, playB.id]);
  assert.deepEqual(listB.map((p) => p.id), [playA.id, playB.id]);

  // Clear writes [] cleanly.
  const cleared = commitPlanStep(
    { type: "clear" },
    listB,
    stateB,
    () => sharedPlan,
    (v) => {
      sharedPlan = v;
      return true;
    },
  );
  assert.deepEqual(cleared.list, []);
  assert.equal(sharedPlan, "[]");
});

test("planToggleMutation and commitPlanStep honor rendered button intent across pre-commit storage events", () => {
  const { applyPlanMutation, planToggleMutation, commitPlanStep } = mainModule;
  const [first, second] = catalog;

  // Pure idempotent mutation checks without mutating input.
  const initial = [first];
  const added = applyPlanMutation(initial, { type: "add", playbook: second });
  assert.deepEqual(initial.map((p) => p.id), [first.id]);
  assert.deepEqual(added.map((p) => p.id), [first.id, second.id]);
  const removedByCopy = applyPlanMutation(added, { type: "remove", playbook: { ...first } });
  assert.deepEqual(removedByCopy.map((p) => p.id), [second.id]);

  // Direction 1: Tab A clears storage while Tab B's button still says Remove (renderedList has first).
  let sharedPlan: string | null = "[]";
  const removeIntent = planToggleMutation([first], first);
  assert.equal(removeIntent.type, "remove");
  const afterRemove = commitPlanStep(
    removeIntent,
    [],
    { lastStored: "[]", unsaved: false },
    () => sharedPlan,
    (v) => {
      sharedPlan = v;
      return true;
    },
  );
  assert.deepEqual(afterRemove.list, []);
  assert.equal(sharedPlan, "[]");

  // Direction 2: Tab A adds first while Tab B's button still says Add (renderedList is empty).
  sharedPlan = JSON.stringify([first.id]);
  const addIntent = planToggleMutation([], first);
  assert.equal(addIntent.type, "add");
  const afterAdd = commitPlanStep(
    addIntent,
    [first],
    { lastStored: sharedPlan, unsaved: false },
    () => sharedPlan,
    (v) => {
      sharedPlan = v;
      return true;
    },
  );
  assert.deepEqual(afterAdd.list.map((p) => p.id), [first.id]);
  assert.deepEqual(JSON.parse(sharedPlan!), [first.id]);
});

test("clicking Switch to dark mode persists dark even if storage already switched before commit", () => {
  const { commitThemeStep } = mainModule;
  let sharedTheme: string | null = "dark";
  // Visible button is "Switch to dark mode" (rendered dark === false), so target is nextDark = true.
  const renderedDark = false;
  const outcome = commitThemeStep(
    !renderedDark,
    () => sharedTheme,
    (v) => {
      sharedTheme = v;
      return true;
    },
  );
  assert.equal(outcome.dark, true);
  assert.equal(sharedTheme, "dark");
  assert.deepEqual(outcome.state, { lastStored: "dark", unsaved: false });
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
  assert.deepEqual(
    mergeOmittedQuery(
      { category: "Hardening & Security" },
      "/?category=Hardening+%26+Security",
      omitted,
    ),
    { category: "Hardening & Security", q: omitted.q },
  );
  assert.deepEqual(
    mergeOmittedQuery(
      { category: "Hardening & Security", q: "other" },
      "/?category=Hardening+%26+Security",
      omitted,
    ),
    { category: "Hardening & Security", q: "other" },
  );
  assert.deepEqual(mergeOmittedQuery({}, "/", omitted), {});
  assert.deepEqual(
    mergeOmittedQuery(
      { category: "Hardening & Security" },
      "/?category=Hardening+%26+Security",
      null,
    ),
    { category: "Hardening & Security" },
  );
});

test("copyText guards fallback against newer copies, cross-tab tokens, blur/hidden, unmount, and invalidateCopies", async (t) => {
  const { copyText, invalidateCopies, StaleCopyError, COPY_TOKEN_KEY } = actionsModule;
  const prevNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const prevDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
  const prevWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const prevStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  t.after(() => {
    for (const [key, desc] of [
      ["navigator", prevNavigator],
      ["document", prevDocument],
      ["window", prevWindow],
      ["localStorage", prevStorage],
    ] as const) {
      if (desc) Object.defineProperty(globalThis, key, desc);
      else Reflect.deleteProperty(globalThis, key);
    }
  });

  const pending: Array<{ resolve: () => void; reject: (err: Error) => void }> = [];
  let execCalls = 0;
  let lastCopiedFallback = "";
  const store = new Map<string, string>();
  const winListeners = new Map<string, Set<() => void>>();
  const docListeners = new Map<string, Set<() => void>>();
  const mockDoc = {
    hidden: false,
    activeElement: null,
    body: { append() {} },
    querySelector: () => null,
    addEventListener(type: string, fn: () => void) {
      if (!docListeners.has(type)) docListeners.set(type, new Set());
      docListeners.get(type)!.add(fn);
    },
    removeEventListener(type: string, fn: () => void) {
      docListeners.get(type)?.delete(fn);
    },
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
  };
  const mockWin = {
    addEventListener(type: string, fn: () => void) {
      if (!winListeners.has(type)) winListeners.set(type, new Set());
      winListeners.get(type)!.add(fn);
    },
    removeEventListener(type: string, fn: () => void) {
      winListeners.get(type)?.delete(fn);
    },
  };
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    },
  });
  Object.defineProperty(globalThis, "window", { configurable: true, value: mockWin });
  Object.defineProperty(globalThis, "document", { configurable: true, value: mockDoc });
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      clipboard: {
        writeText: () =>
          new Promise<void>((resolve, reject) => pending.push({ resolve, reject })),
      },
    },
  });

  // 1. Copy #1 rejects after Copy #2 succeeds -> fallback must NOT run.
  const first = copyText("old-content");
  const second = copyText("new-content");
  pending[1].resolve();
  await second;
  pending[0].reject(new Error("delayed failure"));
  await assert.rejects(first, StaleCopyError);
  assert.equal(execCalls, 0);

  // 2. Copy rejects after caller unmounts -> fallback must NOT run.
  let mounted = true;
  const unmountedCopy = copyText("unmounted-content", () => mounted);
  mounted = false;
  pending[2].reject(new Error("post-unmount failure"));
  await assert.rejects(unmountedCopy, StaleCopyError);
  assert.equal(execCalls, 0);

  // 3. Cross-tab token overwrite -> both late reject and late resolve throw StaleCopyError without fallback.
  const crossTabReject = copyText("tabA-content");
  store.set(COPY_TOKEN_KEY, "tabB-newer-token");
  pending[3].reject(new Error("tabA reject"));
  await assert.rejects(crossTabReject, StaleCopyError);
  assert.equal(execCalls, 0);
  assert.equal(store.get(COPY_TOKEN_KEY), "tabB-newer-token");

  const crossTabResolve = copyText("tabA-late-resolve");
  store.set(COPY_TOKEN_KEY, "tabB-token-2");
  pending[4].resolve();
  await assert.rejects(crossTabResolve, StaleCopyError);

  // 4. Window blur during copy prevents fallback.
  const blurredCopy = copyText("blurred-content");
  for (const fn of winListeners.get("blur") ?? []) fn();
  pending[5].reject(new Error("after blur"));
  await assert.rejects(blurredCopy, StaleCopyError);
  assert.equal(execCalls, 0);

  // 5. Document hidden during copy prevents fallback.
  const hiddenCopy = copyText("hidden-content");
  mockDoc.hidden = true;
  for (const fn of docListeners.get("visibilitychange") ?? []) fn();
  mockDoc.hidden = false;
  pending[6].reject(new Error("after hidden"));
  await assert.rejects(hiddenCopy, StaleCopyError);
  assert.equal(execCalls, 0);

  // 6. invalidateCopies() (called on drawer close before async popstate) blocks fallback.
  const closedDrawerCopy = copyText("drawer-content");
  invalidateCopies();
  pending[7].reject(new Error("after close"));
  await assert.rejects(closedDrawerCopy, StaleCopyError);
  assert.equal(execCalls, 0);

  // 7. Current active copy rejects -> fallback runs and cleans up listeners + copy token.
  const currentCopy = copyText("fallback-content", () => true);
  pending[8].reject(new Error("clipboard denied"));
  await currentCopy;
  assert.equal(execCalls, 1);
  assert.equal(lastCopiedFallback, "fallback-content");
  assert.equal(store.has(COPY_TOKEN_KEY), false);
  assert.equal(winListeners.get("blur")?.size ?? 0, 0);
  assert.equal(docListeners.get("visibilitychange")?.size ?? 0, 0);
});

test("runPasteCopy clears prior feedback on start and silently cancels on StaleCopyError", async () => {
  const { StaleCopyError } = actionsModule;
  const { runPasteCopy } = submitModule;
  const href = "https://github.com/hitpoint-hi/quotamaxxing/new/main?filename=playbooks/x.json";
  const json = '{"slug":"x"}\n';

  // Starting a new export clears any previous "JSON copied" feedback even if it ends stale.
  let feedback: { href: string; copied: boolean } | undefined = { href, copied: true };
  assert.deepEqual(
    await runPasteCopy(
      href,
      json,
      () => Promise.reject(new StaleCopyError("superseded")),
      () => true,
      () => {
        feedback = undefined;
      },
    ),
    { status: "stale" },
  );
  assert.equal(feedback, undefined);
  // Real clipboard error while current -> status: "done", copied: false.
  assert.deepEqual(
    await runPasteCopy(href, json, () => Promise.reject(new Error("denied")), () => true),
    { status: "done", result: { href, copied: false } },
  );
  // Success while current -> status: "done", copied: true.
  assert.deepEqual(
    await runPasteCopy(href, json, () => Promise.resolve(), () => true),
    { status: "done", result: { href, copied: true } },
  );
  // Stale caller token even after resolve -> status: "stale".
  assert.deepEqual(
    await runPasteCopy(href, json, () => Promise.resolve(), () => false),
    { status: "stale" },
  );
});

test("isDuplicatePasteLaunch tracks independent (href, json) cooldowns, prunes expired entries, and resets on edits", () => {
  const { isDuplicatePasteLaunch, recordPasteLaunch, PASTE_COOLDOWN_MS } = submitModule;
  const prHref = "https://github.com/hitpoint-hi/quotamaxxing/new/main?filename=playbooks/x.json";
  const issueHref = "https://github.com/hitpoint-hi/quotamaxxing/issues/new?title=Test";
  const json = '{"slug":"x"}\n';
  const recent = new Map<string, number>();

  // First PR launch is allowed and recorded.
  assert.equal(isDuplicatePasteLaunch(recent, prHref, json, 1000), false);
  recordPasteLaunch(recent, prHref, json, 1000);

  // Switching to Issue within cooldown is allowed independently.
  assert.equal(isDuplicatePasteLaunch(recent, issueHref, json, 1060), false);
  recordPasteLaunch(recent, issueHref, json, 1060);
  assert.equal(recent.size, 2);

  // Clicking PR -> Issue -> PR within 800ms suppresses the duplicate PR launch.
  assert.equal(isDuplicatePasteLaunch(recent, prHref, json, 1156), true);
  assert.equal(isDuplicatePasteLaunch(recent, prHref, json, 1000 + PASTE_COOLDOWN_MS - 1), true);
  assert.equal(isDuplicatePasteLaunch(recent, issueHref, json, 1156), true);

  // At PR cooldown expiry, PR is pruned and allowed again while Issue remains on cooldown.
  assert.equal(isDuplicatePasteLaunch(recent, prHref, json, 1000 + PASTE_COOLDOWN_MS), false);
  assert.equal(recent.size, 1);
  assert.equal(isDuplicatePasteLaunch(recent, issueHref, json, 1000 + PASTE_COOLDOWN_MS), true);

  // At Issue cooldown expiry, Issue is also pruned and allowed again.
  assert.equal(isDuplicatePasteLaunch(recent, issueHref, json, 1060 + PASTE_COOLDOWN_MS), false);
  assert.equal(recent.size, 0);

  // Different JSON payload or clearing the map on draft edit immediately allows retry.
  recordPasteLaunch(recent, prHref, json, 2000);
  assert.equal(isDuplicatePasteLaunch(recent, prHref, '{"slug":"y"}\n', 2045), false);
  recent.clear();
  assert.equal(isDuplicatePasteLaunch(recent, prHref, json, 2045), false);
});

test("computeOpenerScrollDelta preserves scroll when visible and clears sticky mast/plan-bar when clipped", async () => {
  const { computeOpenerScrollDelta } = (await server.ssrLoadModule(
    "/src/Drawer.tsx",
  )) as typeof import("../src/Drawer.tsx");

  // Unchanged viewport with opener flush at bottom -> exact scroll preserved.
  assert.equal(
    computeOpenerScrollDelta({
      openerTop: 768,
      openerBottom: 812,
      topBound: 0,
      bottomBound: 812,
      requireBottomClearance: false,
    }),
    0,
  );
  assert.equal(
    computeOpenerScrollDelta({
      openerTop: 790,
      openerBottom: 834,
      topBound: 0,
      bottomBound: 844,
      requireBottomClearance: false,
    }),
    0,
  );

  // 390x844 and 375x812: .plan-bar mounts while drawer is open -> scrolls opener strictly clear with 12px buffer.
  assert.equal(
    computeOpenerScrollDelta({
      openerTop: 790,
      openerBottom: 834,
      topBound: 0,
      bottomBound: 780,
      requireBottomClearance: true,
    }),
    66,
  );
  assert.equal(
    computeOpenerScrollDelta({
      openerTop: 768,
      openerBottom: 812,
      topBound: 0,
      bottomBound: 748,
      requireBottomClearance: true,
    }),
    76,
  );

  // Viewport shrunk while opener is well clear of both edges -> zero scroll jump.
  assert.equal(
    computeOpenerScrollDelta({
      openerTop: 220,
      openerBottom: 264,
      topBound: 73,
      bottomBound: 736,
      requireBottomClearance: true,
    }),
    0,
  );

  // Opener sits within the 12px bottom focus-ring buffer after .plan-bar appears -> nudges cleanly.
  assert.equal(
    computeOpenerScrollDelta({
      openerTop: 730,
      openerBottom: 774,
      topBound: 0,
      bottomBound: 780,
      requireBottomClearance: true,
    }),
    6,
  );

  // Opener obscured behind sticky .mast -> scrolls up with 12px clearance.
  assert.equal(
    computeOpenerScrollDelta({
      openerTop: 65,
      openerBottom: 109,
      topBound: 73,
      bottomBound: 736,
      requireBottomClearance: false,
    }),
    -20,
  );
});

test("createLoader retries after offline/network failures and caches resolved modules", async (t) => {
  const { createLoader } = (await server.ssrLoadModule(
    "/src/Drawer.tsx",
  )) as typeof import("../src/Drawer.tsx");
  const prevNavigator = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  t.after(() => {
    if (prevNavigator)
      Object.defineProperty(globalThis, "navigator", prevNavigator);
    else Reflect.deleteProperty(globalThis, "navigator");
  });

  let calls = 0;
  let shouldFail = true;
  const loader = createLoader(async () => {
    calls += 1;
    if (shouldFail) throw new Error("network down");
    return { ok: true };
  });

  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { onLine: false },
  });
  await assert.rejects(loader.load(), /Offline/);
  assert.equal(calls, 0);
  assert.equal(loader.get(), null);

  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { onLine: true },
  });
  await assert.rejects(loader.load(), /network down/);
  assert.equal(calls, 1);
  assert.equal(loader.get(), null);

  // Subsequent retry succeeds and caches synchronously.
  shouldFail = false;
  const [a, b] = await Promise.all([loader.load(), loader.load()]);
  assert.equal(calls, 2);
  assert.deepEqual(a, { ok: true });
  assert.equal(a, b);
  assert.equal(loader.get(), a);
  assert.equal(await loader.load(), a);
  assert.equal(calls, 2);
});

test("shouldHandleSearchShortcut ignores inputs, textareas, selects, contenteditable, modifiers, and open dialogs", () => {
  const { shouldHandleSearchShortcut } = mainModule;
  const target = (
    tagName: string,
    extra: { isContentEditable?: boolean; contenteditable?: string | null } = {},
  ) =>
    ({
      tagName,
      isContentEditable: extra.isContentEditable ?? false,
      getAttribute: (name: string) =>
        name === "contenteditable" ? (extra.contenteditable ?? null) : null,
    }) as unknown as EventTarget;

  assert.equal(shouldHandleSearchShortcut({ key: "/", target: target("BUTTON") }), true);
  assert.equal(shouldHandleSearchShortcut({ key: "/", target: target("A") }), true);
  assert.equal(shouldHandleSearchShortcut({ key: "/", target: target("BODY") }), true);
  assert.equal(shouldHandleSearchShortcut({ key: "/", target: null }), true);
  assert.equal(
    shouldHandleSearchShortcut({
      key: "/",
      target: target("DIV", { isContentEditable: false, contenteditable: "false" }),
    }),
    true,
  );

  for (const tag of ["INPUT", "TEXTAREA", "SELECT"]) {
    assert.equal(
      shouldHandleSearchShortcut({ key: "/", target: target(tag) }),
      false,
      tag,
    );
  }
  assert.equal(
    shouldHandleSearchShortcut({
      key: "/",
      target: target("DIV", { isContentEditable: true }),
    }),
    false,
  );
  assert.equal(
    shouldHandleSearchShortcut({
      key: "/",
      target: target("DIV", { contenteditable: "true" }),
    }),
    false,
  );
  assert.equal(
    shouldHandleSearchShortcut({
      key: "/",
      target: target("DIV", { contenteditable: "" }),
    }),
    false,
  );
  assert.equal(
    shouldHandleSearchShortcut({ key: "/", target: target("BUTTON") }, true),
    false,
  );
  assert.equal(
    shouldHandleSearchShortcut({ key: "/", metaKey: true, target: target("BUTTON") }),
    false,
  );
  assert.equal(
    shouldHandleSearchShortcut({ key: "/", ctrlKey: true, target: target("BUTTON") }),
    false,
  );
  assert.equal(
    shouldHandleSearchShortcut({ key: "/", altKey: true, target: target("BUTTON") }),
    false,
  );
  assert.equal(
    shouldHandleSearchShortcut({ key: "/", defaultPrevented: true, target: target("BUTTON") }),
    false,
  );
  assert.equal(
    shouldHandleSearchShortcut({ key: "k", target: target("BUTTON") }),
    false,
  );
});

test("getTabbableElements excludes :disabled, visibility:hidden/collapse, and closed <details> bodies", async (t) => {
  const { getTabbableElements, isInsideClosedDetails } = (await server.ssrLoadModule(
    "/src/Drawer.tsx",
  )) as typeof import("../src/Drawer.tsx");
  const prevGetComputedStyle = Object.getOwnPropertyDescriptor(
    globalThis,
    "getComputedStyle",
  );
  t.after(() => {
    if (prevGetComputedStyle) {
      Object.defineProperty(globalThis, "getComputedStyle", prevGetComputedStyle);
    } else {
      Reflect.deleteProperty(globalThis, "getComputedStyle");
    }
  });

  type MockEl = {
    id: string;
    tabIndex: number;
    disabled?: boolean;
    hidden?: boolean;
    visibility?: string;
    rects?: number;
    details?: { open: boolean; summary?: MockEl; parentDetails?: MockEl["details"] };
    parentElement?: { closest: (sel: string) => unknown } | null;
    matches: (sel: string) => boolean;
    closest: (sel: string) => unknown;
    getClientRects: () => unknown[];
  };
  const makeDetails = (
    open: boolean,
    summary?: MockEl,
    outer?: MockEl["details"],
  ) => {
    const detailsObj = {
      open,
      summary,
      parentDetails: outer,
      parentElement: outer ? { closest: (s: string) => (s === "details" ? outer : null) } : null,
      querySelector: (s: string) => (s === ":scope > summary" ? detailsObj.summary ?? null : null),
    };
    return detailsObj;
  };
  const makeEl = (opts: {
    id: string;
    tabIndex?: number;
    disabled?: boolean;
    hidden?: boolean;
    visibility?: string;
    rects?: number;
    details?: ReturnType<typeof makeDetails>;
  }): MockEl => {
    const el: MockEl = {
      id: opts.id,
      tabIndex: opts.tabIndex ?? 0,
      disabled: opts.disabled,
      hidden: opts.hidden,
      visibility: opts.visibility ?? "visible",
      rects: opts.rects ?? 1,
      matches: (sel: string) => sel === ":disabled" && Boolean(opts.disabled),
      closest: (sel: string) => {
        if (sel === "details") return opts.details ?? null;
        if (sel === "[hidden], [inert]") return opts.hidden ? el : null;
        return null;
      },
      getClientRects: () => Array.from({ length: opts.rects ?? 1 }),
    };
    return el;
  };

  Object.defineProperty(globalThis, "getComputedStyle", {
    configurable: true,
    value: (el: MockEl) => ({ visibility: el.visibility ?? "visible" }),
  });

  const closedDetails = makeDetails(false);
  const closedSummary = makeEl({ id: "closed-summary", details: closedDetails });
  (closedSummary as unknown as { contains: (n: unknown) => boolean }).contains = (n) =>
    n === closedSummary;
  closedDetails.summary = closedSummary;
  const closedBodyLink = makeEl({ id: "closed-body-link", details: closedDetails });

  const nestedDetails = makeDetails(false, undefined, closedDetails);
  const nestedSummary = makeEl({ id: "nested-summary", details: nestedDetails });
  (nestedSummary as unknown as { contains: (n: unknown) => boolean }).contains = (n) =>
    n === nestedSummary;
  nestedDetails.summary = nestedSummary;

  const openDetails = makeDetails(true);
  const openBodyLink = makeEl({ id: "open-body-link", details: openDetails });

  assert.equal(isInsideClosedDetails(closedSummary as unknown as HTMLElement), false);
  assert.equal(isInsideClosedDetails(closedBodyLink as unknown as HTMLElement), true);
  assert.equal(isInsideClosedDetails(nestedSummary as unknown as HTMLElement), true);
  assert.equal(isInsideClosedDetails(openBodyLink as unknown as HTMLElement), false);

  const elements = [
    makeEl({ id: "ok-btn" }),
    makeEl({ id: "disabled-tabindex0", tabIndex: 0, disabled: true }),
    makeEl({ id: "fieldset-disabled-btn", disabled: true }),
    makeEl({ id: "visibility-hidden", visibility: "hidden" }),
    makeEl({ id: "visibility-collapse", visibility: "collapse" }),
    makeEl({ id: "negative-tabindex", tabIndex: -1 }),
    makeEl({ id: "zero-rects", rects: 0 }),
    closedSummary,
    closedBodyLink,
    nestedSummary,
    openBodyLink,
  ];
  const container = {
    querySelectorAll: () => elements,
  } as unknown as HTMLElement;

  assert.deepEqual(
    getTabbableElements(container).map((el) => (el as unknown as MockEl).id),
    ["ok-btn", "closed-summary", "open-body-link"],
  );
});
