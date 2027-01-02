import { useEffect, useRef, useState, type RefObject } from "react";
import { createRoot } from "react-dom/client";
import {
  ChevronDown,
  Clock,
  LayoutGrid,
  Search,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { catalog, filter } from "./browser-catalog.ts";
import { keys, parseFilters, dimensions, type Filters } from "./engine.ts";
import type { BrowserPlaybook } from "./types.ts";
import { invalidateCopies } from "./clipboard.tsx";
import { AsyncPanel, Drawer, createLoader } from "./Drawer.tsx";
import { Detail } from "./Detail.tsx";
import { Card } from "./Card.tsx";
import { pages } from "./pages.ts";
import { Hero } from "./Hero.tsx";
import {
  Shell,
  commitThemeStep,
  local,
  parseTheme,
  reconcileThemeOnSubscribe,
  resolveStorageSync,
  save,
  type StorageSyncState,
} from "./shell.tsx";

export {
  commitThemeStep,
  parseTheme,
  reconcileThemeOnSubscribe,
  resolveStorageSync,
  type StorageSyncState,
};

const handoffLoader = createLoader(() => import("./Handoff.tsx"));
const planLoader = createLoader(() => import("./Plan.tsx"));

const facets = {
  category: ["Category", LayoutGrid],
  size: ["Time / Size", Clock],
  safety: ["Safety Mode", ShieldCheck],
  agent: ["Run Mode", Users],
} as const;

export function shouldHandleSearchShortcut(
  event: {
    key: string;
    metaKey?: boolean;
    ctrlKey?: boolean;
    altKey?: boolean;
    defaultPrevented?: boolean;
    target: EventTarget | null;
  },
  dialogOpen = false,
): boolean {
  if (
    event.key !== "/" ||
    event.metaKey ||
    event.ctrlKey ||
    event.altKey ||
    event.defaultPrevented ||
    dialogOpen
  ) {
    return false;
  }
  const target = event.target as {
    tagName?: string;
    isContentEditable?: boolean;
    getAttribute?: (name: string) => string | null;
  } | null;
  if (!target) return true;
  const tag = target.tagName?.toUpperCase();
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return false;
  if (target.isContentEditable) return false;
  const contentEditable = target.getAttribute?.("contenteditable");
  if (
    contentEditable !== null &&
    contentEditable !== undefined &&
    contentEditable !== "false"
  ) {
    return false;
  }
  return true;
}

function Toolbar({
  values,
  update,
  count,
  inputRef,
  searchRef,
}: {
  values: Filters;
  update: (f: Filters) => void;
  count: number;
  inputRef: RefObject<HTMLInputElement | null>;
  searchRef: RefObject<HTMLElement | null>;
}) {
  const query = (values.q || "").trim();
  const withoutTools = query.replace(/\b(claude|codex)\b/gi, "");
  const showHint =
    count <= 2 && query.split(/\s+/).length >= 2 && withoutTools !== query;
  useEffect(() => {
    function key(event: KeyboardEvent) {
      if (
        shouldHandleSearchShortcut(
          event,
          Boolean(document.querySelector("dialog[open]")),
        )
      ) {
        event.preventDefault();
        inputRef.current?.focus();
      }
    }
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [inputRef]);
  return (
    <search ref={searchRef} tabIndex={-1}>
      <div className="bar">
        <label className="search">
          <Search />
          <input
            type="search"
            aria-label="Search playbooks"
            placeholder="Search playbooks, prompts, @authors…"
            ref={inputRef}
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
            <button
              onClick={() => {
                update({});
                inputRef.current?.focus({ preventScroll: true });
              }}
            >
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
                update({
                  ...values,
                  q: withoutTools.trim().replace(/\s+/g, " "),
                });
                inputRef.current?.focus({ preventScroll: true });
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

export function restorePlan(saved: string | null): BrowserPlaybook[] {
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
  | { type: "add"; playbook: BrowserPlaybook }
  | { type: "remove"; playbook: BrowserPlaybook }
  | { type: "clear" };

export function applyPlanMutation(
  list: BrowserPlaybook[],
  mutation: PlanMutation,
): BrowserPlaybook[] {
  if (mutation.type === "clear") return [];
  if (mutation.type === "add") {
    return list.some((row) => row.id === mutation.playbook.id)
      ? list
      : [...list, mutation.playbook];
  }
  return list.filter((row) => row.id !== mutation.playbook.id);
}

export function planToggleMutation(
  renderedList: BrowserPlaybook[],
  playbook: BrowserPlaybook,
): PlanMutation {
  return {
    type: renderedList.some((row) => row.id === playbook.id) ? "remove" : "add",
    playbook,
  };
}

export function commitPlanStep(
  mutation: PlanMutation,
  currentList: BrowserPlaybook[],
  state: StorageSyncState,
  read: () => string | null,
  write: (value: string) => boolean,
): { list: BrowserPlaybook[]; state: StorageSyncState } {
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
  const planSyncRef = useRef<StorageSyncState>({
    lastStored: local("plan"),
    unsaved: false,
  });
  const closingDetailRef = useRef(false);
  const omittedQueryRef = useRef<{ key: string; q: string } | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const searchSectionRef = useRef<HTMLElement>(null);
  function focusSearchOrContent() {
    (
      searchInputRef.current ??
      document.getElementById("content")
    )?.focus({ preventScroll: true });
  }
  function focusAfterNoticeDismiss() {
    (
      searchSectionRef.current ??
      document.getElementById("content")
    )?.focus({ preventScroll: true });
  }
  function commitPlan(mutation: PlanMutation) {
    const outcome = commitPlanStep(
      mutation,
      listRef.current,
      planSyncRef.current,
      () => local("plan"),
      (value) => save("plan", value),
    );
    listRef.current = outcome.list;
    planSyncRef.current = outcome.state;
    setList(outcome.list);
  }
  const plan = {
    clear: () => commitPlan({ type: "clear" }),
    list,
    toggle(p: BrowserPlaybook) {
      commitPlan(planToggleMutation(list, p));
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
      listRef.current = restored;
      setList(restored);
    };
    syncFromStorage("plan");
    const syncStorage = (e: StorageEvent) => syncFromStorage(e.key);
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
  function open(p: BrowserPlaybook) {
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
      <Shell
        submit={submit}
        planCount={list.length}
        onOpenHandoff={() => setShow("handoff")}
        onPrefetchHandoff={() => handoffLoader.prefetch()}
        onOpenPlan={() => setShow("plan")}
        onPrefetchPlan={() => planLoader.prefetch()}
      >
        {submit ? null : (
          <>
            <Hero onDismissNotice={focusAfterNoticeDismiss} />
            <Toolbar
              values={filters}
              update={update}
              count={matches.length}
              inputRef={searchInputRef}
              searchRef={searchSectionRef}
            />
            {id && !current && id !== "content" && (
              <aside className="missing-slug" role="status">
                <p>
                  No playbook found for <code>#{id}</code>.
                </p>
                <button
                  onClick={() => {
                    update(filters);
                    focusSearchOrContent();
                  }}
                >
                  Dismiss
                </button>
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
      </Shell>
      {show === "handoff" ? (
        <Drawer key="handoff" title="Hand to an agent" close={close}>
          <AsyncPanel
            loader={handoffLoader}
            render={({ HandoffBody }) => <HandoffBody />}
          />
        </Drawer>
      ) : show === "plan" ? (
        <Drawer
          key="plan"
          title={"Burn Plan (" + list.length + ")"}
          close={close}
        >
          <AsyncPanel
            loader={planLoader}
            render={({ Plan }) => (
              <Plan plan={plan} close={close} submit={submit} />
            )}
          />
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
