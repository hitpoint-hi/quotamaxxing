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
  const lastStoredThemeRef = useRef<string | null>(local("theme"));
  const unsavedThemeRef = useRef(false);
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? "dark" : "light";
  }, [dark]);
  useEffect(() => {
    const syncStorage = (e: StorageEvent) => {
      const sync = resolveStorageSync(
        e.key,
        "theme",
        () => local("theme"),
        lastStoredThemeRef.current,
        unsavedThemeRef.current,
      );
      if (!sync.apply) return;
      lastStoredThemeRef.current = sync.raw;
      unsavedThemeRef.current = false;
      const saved = parseTheme(sync.raw);
      set(saved ? saved === "dark" : Boolean(media?.matches));
    };
    window.addEventListener("storage", syncStorage);
    const change = () => {
      if (!unsavedThemeRef.current && !parseTheme(local("theme")))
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
          const next = !prev;
          const value = next ? "dark" : "light";
          if (save("theme", value)) {
            lastStoredThemeRef.current = value;
            unsavedThemeRef.current = false;
          } else {
            unsavedThemeRef.current = true;
          }
          return next;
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

export function togglePlan(list: Playbook[], p: Playbook) {
  return list.some((row) => row.id === p.id)
    ? list.filter((row) => row.id !== p.id)
    : [...list, p];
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
  const listRef = useRef(list);
  const lastStoredPlanRef = useRef<string | null>(local("plan"));
  const unsavedPlanRef = useRef(false);
  const closingDetailRef = useRef(false);
  const omittedQueryRef = useRef<{ key: string; q: string } | null>(null);
  function savePlan(next: Playbook[]) {
    listRef.current = next;
    setList(next);
    const serialized = JSON.stringify(next.map((row) => row.id));
    if (save("plan", serialized)) {
      lastStoredPlanRef.current = serialized;
      unsavedPlanRef.current = false;
    } else {
      unsavedPlanRef.current = true;
    }
  }
  const plan = {
    clear: () => savePlan([]),
    list,
    toggle(p: Playbook) {
      const stored = local("plan");
      const base =
        stored !== lastStoredPlanRef.current
          ? restorePlan(stored)
          : listRef.current;
      savePlan(togglePlan(base, p));
    },
  };
  const path = location.pathname.replace(/\/(?:index\.html)?$/, "");
  const page = path === "/submit" ? path : "/";
  const submit = page === "/submit";
  const current = !submit && catalog.find((p) => p.id === id);
  const matches = filter(filters);
  useEffect(() => {
    const syncStorage = (e: StorageEvent) => {
      const sync = resolveStorageSync(
        e.key,
        "plan",
        () => local("plan"),
        lastStoredPlanRef.current,
        unsavedPlanRef.current,
      );
      if (!sync.apply) return;
      lastStoredPlanRef.current = sync.raw;
      unsavedPlanRef.current = false;
      const restored = restorePlan(sync.raw);
      listRef.current = restored;
      setList(restored);
    };
    window.addEventListener("storage", syncStorage);
    return () => window.removeEventListener("storage", syncStorage);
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
