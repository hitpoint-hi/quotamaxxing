import { useEffect, useRef, useState, type ReactNode } from "react";
import { FileText, Layers, Moon, Sun } from "lucide-react";
import { PlanBar } from "./Drawer.tsx";

export function local(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function save(key: string, value: string) {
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

export function restorePlanIds(
  saved: string | null,
  validIds: ReadonlySet<string>,
): string[] {
  try {
    const ids: unknown = JSON.parse(saved || "[]");
    if (!Array.isArray(ids)) return [];
    const seen = new Set<string>();
    const result: string[] = [];
    for (const id of ids) {
      if (typeof id === "string" && validIds.has(id) && !seen.has(id)) {
        seen.add(id);
        result.push(id);
      }
    }
    return result;
  } catch {
    return [];
  }
}

const prefetchedRoutes = new Set<string>();
export function prefetchRoute(path: "/" | "/submit") {
  if (
    typeof document === "undefined" ||
    (typeof navigator !== "undefined" && navigator.onLine === false) ||
    prefetchedRoutes.has(path)
  ) {
    return;
  }
  prefetchedRoutes.add(path);
  const link = document.createElement("link");
  link.rel = "prefetch";
  link.href = path;
  document.head.append(link);
}

export function Theme() {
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
        const nextDark = !dark;
        const outcome = commitThemeStep(
          nextDark,
          () => local("theme"),
          (value) => save("theme", value),
        );
        themeSyncRef.current = outcome.state;
        set(outcome.dark);
      }}
    >
      {dark ? <Sun /> : <Moon />}
    </button>
  );
}

export function Shell({
  submit,
  planCount,
  onOpenHandoff,
  onPrefetchHandoff,
  onOpenPlan,
  onPrefetchPlan,
  children,
}: {
  submit: boolean;
  planCount: number;
  onOpenHandoff?: () => void;
  onPrefetchHandoff?: () => void;
  onOpenPlan: () => void;
  onPrefetchPlan?: () => void;
  children: ReactNode;
}) {
  const navTarget: "/" | "/submit" = submit ? "/" : "/submit";
  const warmNav = () => prefetchRoute(navTarget);
  const warmHome = submit ? () => prefetchRoute("/") : undefined;
  const warmSubmit = !submit ? () => prefetchRoute("/submit") : undefined;
  return (
    <>
      <div className={!submit || planCount ? "catalog-page" : undefined}>
        <a className="skip" href="#content">
          Skip to content
        </a>
        <header className="mast">
          <div className="container">
            <a
              href="/"
              className="brand"
              onMouseEnter={warmHome}
              onFocus={warmHome}
            >
              <img src="/flame.svg" width="24" height="32" alt="" />
              QuotaMaxxing
            </a>
            <a
              className="submit-link"
              href={navTarget}
              onMouseEnter={warmNav}
              onFocus={warmNav}
            >
              {submit ? "Back" : "Submit"}
            </a>
            {!submit && onOpenHandoff && (
              <div className="handoff">
                <button
                  className="primary"
                  aria-haspopup="dialog"
                  onClick={onOpenHandoff}
                  onMouseEnter={onPrefetchHandoff}
                  onFocus={onPrefetchHandoff}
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
              onClick={onOpenPlan}
              onMouseEnter={onPrefetchPlan}
              onFocus={onPrefetchPlan}
            >
              <Layers />
              <strong>
                <span>Burn </span>Plan
              </strong>{" "}
              <span>{planCount}</span>
            </button>
          </div>
        </header>
        <main className="container" id="content" tabIndex={-1}>
          {children}
        </main>
        <footer className="container">
          <a href="/" onMouseEnter={warmHome} onFocus={warmHome}>
            QuotaMaxxing · quotamaxxing.dev
          </a>
          <a href="/submit" onMouseEnter={warmSubmit} onFocus={warmSubmit}>
            Submit
          </a>
          <a href="/privacy">Privacy</a>
          <a href="/terms">Terms</a>
          <a href="/prompts.json">prompts.json</a>
          <a href="/llms.txt">llms.txt</a>
          <a href="/llms-full.txt">llms-full.txt</a>
          <a href="/agent.md">agent.md</a>
          <a href="/skills/quotamaxx/SKILL.md">/quotamaxx skill</a>
        </footer>
      </div>
      <PlanBar
        count={planCount}
        open={onOpenPlan}
        onPrefetch={onPrefetchPlan}
      />
    </>
  );
}
