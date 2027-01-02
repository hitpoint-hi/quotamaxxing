import { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  Search,
  Sun,
  Moon,
  Layers,
  FileText,
  LayoutGrid,
  Clock,
  ShieldCheck,
  Users,
  ChevronDown,
  X,
} from "lucide-react";
import { catalog, filter, type Playbook } from "./catalog.ts";
import { keys, parseFilters, dimensions, type Filters } from "./engine.ts";
import {
  Handoff,
  PlanBar,
  Plan,
  Detail,
  Drawer,
  invalidateCopies,
} from "./Actions.tsx";
import { Card } from "./Card.tsx";
import { Submit } from "./Submit.tsx";
import { pages } from "./pages.ts";
import { Hero } from "./Hero.tsx";

function local(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function save(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    /* Storage may be disabled. */
    return false;
  }
}
export function parseTheme(value: string | null | undefined) {
  return value === "light" || value === "dark" ? value : null;
}
export type StorageSyncState = {
  lastStored: string | null;
  unsaved: boolean;
};

export function resolveStorageSync(
  eventKey: string | null,
  targetKey: string,
  readCurrent: () => string | null,
  lastStored: string | null,
  hasUnsavedLocal: boolean,
): { apply: false } | { apply: true; raw: string | null } {
  if (eventKey !== null && eventKey !== targetKey) return { apply: false };
  const current = readCurrent();
  if (hasUnsavedLocal && current === lastStored) return { apply: false };
  return { apply: true, raw: current };
}

export function commitThemeStep(
  nextDark: boolean,
  read: () => string | null,
  write: (value: string) => boolean,
): { dark: boolean; state: StorageSyncState } {
  const stored = read();
  const value = nextDark ? "dark" : "light";
  if (write(value)) {
    return { dark: nextDark, state: { lastStored: value, unsaved: false } };
  }
  return { dark: nextDark, state: { lastStored: stored, unsaved: true } };
}

export function reconcileThemeOnSubscribe(
  state: StorageSyncState,
  read: () => string | null,
  mediaMatches: boolean,
): { apply: false } | { apply: true; dark: boolean; state: StorageSyncState } {
  const sync = resolveStorageSync(
    "theme",
    "theme",
    read,
    state.lastStored,
    state.unsaved,
  );
  if (!sync.apply) return { apply: false };
  const saved = parseTheme(sync.raw);
  return {
    apply: true,
    dark: saved ? saved === "dark" : mediaMatches,
    state: { lastStored: sync.raw, unsaved: false },
  };
}

function Theme() {
  const [media] = useState(() =>
    typeof matchMedia === "function"
      ? matchMedia("(prefers-color-scheme: dark)")
      : null,
  );
  const [dark, set] = useState(() => {
    const saved =
      parseTheme(
        typeof document !== "undefined"
          ? document.documentElement.dataset.theme
          : undefined,
      ) ?? parseTheme(local("theme"));
    return saved ? saved === "dark" : Boolean(media?.matches);
  });
  const themeSyncRef = useRef<StorageSyncState>({
    lastStored: local("theme"),
    unsaved: false,
  });
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }, [dark]);
  useEffect(() => {
    const syncFromStorage = (eventKey: string | null) => {
      const sync = resolveStorageSync(
        eventKey,
        "theme",
        () => local("theme"),
        themeSyncRef.current.lastStored,
        themeSyncRef.current.unsaved,
      );
      if (!sync.apply) return;
      themeSyncRef.current = { lastStored: sync.raw, unsaved: false };
      const saved = parseTheme(sync.raw);
      set(saved ? saved === "dark" : Boolean(media?.matches));
    };
    const initial = reconcileThemeOnSubscribe(
      themeSyncRef.current,
      () => local("theme"),
      Boolean(media?.matches),
    );
    if (initial.apply) {
      themeSyncRef.current = initial.state;
      set(initial.dark);
    }
    const syncStorage = (e: StorageEvent) => syncFromStorage(e.key);
    window.addEventListener("storage", syncStorage);
    const change = () => {
      if (!themeSyncRef.current.unsaved && !parseTheme(local("theme")))
        set(Boolean(media?.matches));
    };
    media?.addEventListener("change", change);
    return () => {
      window.removeEventListener("storage", syncStorage);
      media?.removeEventListener("change", change);
    };
  }, [media]);
  return (
    <button
      className="icon theme"
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      onClick={() => {
        set((prev) => {
          const outcome = commitThemeStep(
            !prev,
            () => local("theme"),
            (value) => save("theme", value),
          );
          themeSyncRef.current = outcome.state;
          return outcome.dark;
        });
      }}
    >
      {dark ? <Sun /> : <Moon />}
    </button>
  );
}
const facets = {
  category: ["Category", LayoutGrid],
  size: ["Time / Size", Clock],
  safety: ["Safety Mode", ShieldCheck],
  agent: ["Run Mode", Users],
} as const;

function Toolbar({
  values,
  update,
  count,
}: {
  values: Filters;
  update: (f: Filters) => void;
  count: number;
}) {
  const input = useRef<HTMLInputElement>(null);
  const query = (values.q || "").trim();
  const withoutTools = query.replace(/\b(claude|codex)\b/gi, "");
  const showHint =
    count <= 2 && query.split(/\s+/).length >= 2 && withoutTools !== query;
  useEffect(() => {
    function key(event: KeyboardEvent) {
      if (
        event.key === "/" &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !document.querySelector("dialog[open]") &&
        !(event.target instanceof HTMLInputElement) &&
        !(event.target instanceof HTMLTextAreaElement)
      ) {
        event.preventDefault();
        input.current?.focus();
      }
    }
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, []);
  return (
    <search>
      <div className="bar">
        <label className="search">
          <Search />
          <input
            type="search"
            aria-label="Search playbooks"
            placeholder="Search playbooks, prompts, @authors…"
            ref={input}
            value={values.q || ""}
            onChange={(e) => update({ ...values, q: e.target.value })}
          />
          {!values.q && <kbd>/</kbd>}
        </label>
        {keys.map((k) => {
          const [name, Icon] = facets[k];
          return (
            <label className={"facet" + (values[k] ? " active" : "")} key={k}>
              <Icon />
              <span>{values[k] || name}</span>
              <ChevronDown />
              <select
                aria-label={name}
                value={values[k] || ""}
                onChange={(e) => update({ ...values, [k]: e.target.value })}
              >
                <option value="">All</option>
                {dimensions[k].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
          );
        })}
      </div>
      <div role="status">
        {Object.values(values).some(Boolean) && (
          <div className="results">
            {count} {count === 1 ? "playbook" : "playbooks"}
            <button onClick={() => update({})}>
              Clear filters
              <X />
            </button>
          </div>
        )}
        {showHint && (
          <div className="search-hint">
            Playbooks work with Claude Code, Codex, or any other coding agent.
            <button
              onClick={() => {
                update({ ...values, q: withoutTools.trim().replace(/\s+/g, " ") });
                input.current?.focus();
              }}
            >
              Remove tool names
            </button>
          </div>
        )}
      </div>
    </search>
  );
}

const readUrl = () => ({
  filters: parseFilters(new URLSearchParams(location.search)),
  id: location.hash.slice(1),
});
export function restorePlan(saved: string | null): Playbook[] {
  try {
    const ids: unknown = JSON.parse(saved || "[]");
    return Array.isArray(ids)
      ? [...new Set(ids)].flatMap((id) => catalog.filter((p) => p.id === id))
      : [];
  } catch {
    return [];
  }
}

export type PlanMutation =
  | { type: "add"; playbook: Playbook }
  | { type: "remove"; playbook: Playbook }
  | { type: "clear" };

export function applyPlanMutation(
  list: Playbook[],
  mutation: PlanMutation,
): Playbook[] {
  if (mutation.type === "clear") return [];
  if (mutation.type === "add") {
    return list.some((row) => row.id === mutation.playbook.id)
      ? list
      : [...list, mutation.playbook];
  }
  return list.filter((row) => row.id !== mutation.playbook.id);
}

export function togglePlan(list: Playbook[], p: Playbook) {
  return list.some((row) => row.id === p.id)
    ? list.filter((row) => row.id !== p.id)
    : [...list, p];
}

export function commitPlanStep(
  mutation: PlanMutation,
  currentList: Playbook[],
  state: StorageSyncState,
  read: () => string | null,
  write: (value: string) => boolean,
): { list: Playbook[]; state: StorageSyncState } {
  const stored = read();
  const base =
    state.unsaved && stored === state.lastStored
      ? currentList
      : restorePlan(stored);
  const list = applyPlanMutation(base, mutation);
  const serialized = JSON.stringify(list.map((row) => row.id));
  if (write(serialized)) {
    return { list, state: { lastStored: serialized, unsaved: false } };
  }
  return { list, state: { lastStored: stored, unsaved: true } };
}

export function runSerializedLock(
  name: string,
  task: () => void,
  locks: {
    request?: (name: string, cb: () => void | Promise<void>) => Promise<void>;
  } | undefined = typeof navigator !== "undefined" ? navigator.locks : undefined,
): Promise<void> {
  let ran = false;
  const once = () => {
    if (ran) return;
    ran = true;
    task();
  };
  if (locks && typeof locks.request === "function") {
    try {
      return locks.request(name, once).catch(once);
    } catch {
      /* Fall back to synchronous execution if Web Locks are blocked. */
    }
  }
  once();
  return Promise.resolve();
}

const MAX_URL_QUERY = 2000;
export function buildFilterUrl(pathname: string, next: Filters) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(next))
    if (value) query.set(key, value);
  if (query.toString().length > MAX_URL_QUERY) query.delete("q");
  return pathname + (query.size ? "?" + query : "");
}

export function mergeOmittedQuery(
  nextFilters: Filters,
  pathSearch: string,
  omitted: { key: string; q: string } | null,
): Filters {
  if (!omitted || nextFilters.q || pathSearch !== omitted.key)
    return nextFilters;
  return { ...nextFilters, q: omitted.q };
}

export function App() {
  const [{ filters, id }, setUrl] = useState(readUrl);
  const [show, setShow] = useState<"plan" | "handoff" | null>(null);
  const [list, setList] = useState(() => restorePlan(local("plan")));
  const committedPlanRef = useRef(list);
  const intentListRef = useRef(list);
  const pendingMutationsRef = useRef<PlanMutation[]>([]);
  const planSyncRef = useRef<StorageSyncState>({
    lastStored: local("plan"),
    unsaved: false,
  });
  const closingDetailRef = useRef(false);
  const omittedQueryRef = useRef<{ key: string; q: string } | null>(null);
  function applyCommittedMutation(mutation: PlanMutation) {
    const idx = pendingMutationsRef.current.indexOf(mutation);
    if (idx === -1) return;
    pendingMutationsRef.current.splice(idx, 1);
    const outcome = commitPlanStep(
      mutation,
      committedPlanRef.current,
      planSyncRef.current,
      () => local("plan"),
      (value) => save("plan", value),
    );
    committedPlanRef.current = outcome.list;
    planSyncRef.current = outcome.state;
    intentListRef.current = pendingMutationsRef.current.reduce(
      applyPlanMutation,
      outcome.list,
    );
    setList(intentListRef.current);
  }
  function enqueuePlanMutation(mutation: PlanMutation) {
    pendingMutationsRef.current.push(mutation);
    intentListRef.current = applyPlanMutation(intentListRef.current, mutation);
    setList(intentListRef.current);
    if (mutation.type === "clear" && save("plan", "[]")) {
      committedPlanRef.current = [];
      planSyncRef.current = { lastStored: "[]", unsaved: false };
    }
    void runSerializedLock("quotamaxxing-plan", () => {
      applyCommittedMutation(mutation);
    });
  }
  const plan = {
    clear: () => enqueuePlanMutation({ type: "clear" }),
    list,
    toggle(p: Playbook) {
      const present = intentListRef.current.some((row) => row.id === p.id);
      enqueuePlanMutation({
        type: present ? "remove" : "add",
        playbook: p,
      });
    },
  };
  const path = location.pathname.replace(/\/(?:index\.html)?$/, "");
  const page = path === "/submit" ? path : "/";
  const submit = page === "/submit";
  const current = !submit && catalog.find((p) => p.id === id);
  const matches = filter(filters);
  useEffect(() => {
    const syncFromStorage = (eventKey: string | null) => {
      const sync = resolveStorageSync(
        eventKey,
        "plan",
        () => local("plan"),
        planSyncRef.current.lastStored,
        planSyncRef.current.unsaved,
      );
      if (!sync.apply) return;
      planSyncRef.current = { lastStored: sync.raw, unsaved: false };
      const restored = restorePlan(sync.raw);
      committedPlanRef.current = restored;
      intentListRef.current = pendingMutationsRef.current.reduce(
        applyPlanMutation,
        restored,
      );
      setList(restored);
    };
    const flushPending = () => {
      while (pendingMutationsRef.current.length) {
        const nextMutation = pendingMutationsRef.current.shift()!;
        const outcome = commitPlanStep(
          nextMutation,
          committedPlanRef.current,
          planSyncRef.current,
          () => local("plan"),
          (value) => save("plan", value),
        );
        committedPlanRef.current = outcome.list;
        planSyncRef.current = outcome.state;
      }
    };
    if (!pendingMutationsRef.current.length) syncFromStorage("plan");
    const syncStorage = (e: StorageEvent) => syncFromStorage(e.key);
    window.addEventListener("storage", syncStorage);
    window.addEventListener("pagehide", flushPending);
    return () => {
      window.removeEventListener("storage", syncStorage);
      window.removeEventListener("pagehide", flushPending);
    };
  }, []);
  useEffect(() => {
    const sync = () => {
      closingDetailRef.current = false;
      setShow(null);
      const next = readUrl();
      const merged = mergeOmittedQuery(
        next.filters,
        location.pathname + location.search,
        omittedQueryRef.current,
      );
      if (merged === next.filters) omittedQueryRef.current = null;
      setUrl({ filters: merged, id: next.id });
    };
    window.addEventListener("popstate", sync);
    window.addEventListener("hashchange", sync);
    return () => {
      window.removeEventListener("popstate", sync);
      window.removeEventListener("hashchange", sync);
    };
  }, []);
  useEffect(() => {
    document.title =
      (current ? current.title : pages[page].title) + " · QuotaMaxxing";
    const canonical = document.querySelector<HTMLLinkElement>(
      'link[rel="canonical"]',
    )!;
    canonical.href = new URL(page, canonical.href).href;
    document.querySelector<HTMLMetaElement>(
      'meta[property="og:url"]',
    )!.content = canonical.href;
    document.querySelector<HTMLMetaElement>(
      'meta[property="og:title"]',
    )!.content = document.title;
  }, [current, page]);
  function update(next: Filters) {
    closingDetailRef.current = false;
    const clean: Filters = {};
    for (const [key, value] of Object.entries(next))
      if (value) clean[key as keyof Filters] = value;
    const url = buildFilterUrl(location.pathname, clean);
    const omittedQ =
      !!clean.q && !new URLSearchParams(url.split("?")[1] || "").has("q");
    try {
      history.replaceState(null, "", url);
    } catch {
      /* History updates may be throttled or restricted. */
    }
    omittedQueryRef.current = omittedQ
      ? { key: location.pathname + location.search, q: clean.q! }
      : null;
    setUrl({ filters: clean, id: "" });
  }
  function open(p: Playbook) {
    closingDetailRef.current = false;
    const hash = "#" + p.id;
    if (location.hash !== hash) {
      try {
        history.pushState({ detail: true }, "", hash);
      } catch {
        /* History updates may be throttled or restricted. */
      }
    }
    setUrl((prev) => ({ filters: prev.filters, id: p.id }));
  }
  function close() {
    invalidateCopies();
    if (show) {
      setShow(null);
      return;
    }
    if (history.state?.detail && history.length > 1) {
      if (closingDetailRef.current) return;
      closingDetailRef.current = true;
      history.back();
    } else {
      update(filters);
    }
  }
  return (
    <>
      <div className={!submit || list.length ? "catalog-page" : undefined}>
        <a className="skip" href="#content">
          Skip to content
        </a>
        <header className="mast">
          <div className="container">
            <a href="/" className="brand">
              <img src="/flame.svg" width="24" height="32" alt="" />
              QuotaMaxxing
            </a>
            <a className="submit-link" href={submit ? "/" : "/submit"}>
              {submit ? "Back" : "Submit"}
            </a>
            {!submit && (
              <div className="handoff">
                <button
                  className="primary"
                  aria-haspopup="dialog"
                  onClick={() => setShow("handoff")}
                >
                  <FileText />
                  Hand to an agent
                </button>
              </div>
            )}
            <Theme />
            <button
              className="plan"
              aria-haspopup="dialog"
              aria-live="polite"
              aria-atomic="true"
              onClick={() => setShow("plan")}
            >
              <Layers />
              <strong><span>Burn </span>Plan</strong>{" "}
              <span>{list.length}</span>
            </button>
          </div>
        </header>
        <main className="container" id="content" tabIndex={-1}>
          {submit ? (
            <Submit />
          ) : (
            <>
              <Hero />
              <Toolbar values={filters} update={update} count={matches.length} />
              {id && !current && id !== "content" && (
                <aside className="missing-slug" role="status">
                  <p>No playbook found for <code>#{id}</code>.</p>
                  <button onClick={() => update(filters)}>Dismiss</button>
                </aside>
              )}
              <section className="grid" aria-label="Playbooks">
                {matches.map((p) => (
                  <Card key={p.id} p={p} open={() => open(p)} plan={plan} />
                ))}
              </section>
              {!matches.length && (
                <section className="empty">
                  <h2>No playbooks match</h2>
                  <p>Try a shorter search or clear a filter.</p>
                </section>
              )}
            </>
          )}
        </main>
        <footer className="container">
          <a href="/">QuotaMaxxing · quotamaxxing.dev</a>
          <a href="/submit">Submit</a>
          <a href="/privacy">Privacy</a>
          <a href="/terms">Terms</a>
          <a href="/prompts.json">prompts.json</a>
          <a href="/llms.txt">llms.txt</a>
          <a href="/llms-full.txt">llms-full.txt</a>
          <a href="/agent.md">agent.md</a>
          <a href="/skills/quotamaxx/SKILL.md">/quotamaxx skill</a>
        </footer>
      </div>
      <PlanBar count={list.length} open={() => setShow("plan")} />
      {show === "handoff" ? (
        <Handoff close={close} />
      ) : show === "plan" ? (
        <Drawer close={close} title={"Burn Plan (" + list.length + ")"}>
          <Plan plan={plan} close={close} submit={submit} />
        </Drawer>
      ) : (
        current && (
          <Drawer key={current.id} title={current.title} close={close}>
            <Detail p={current} plan={plan} />
          </Drawer>
        )
      )}
    </>
  );
}

const root =
  typeof document !== "undefined" ? document.getElementById("root") : null;
if (root) createRoot(root).render(<App />);
