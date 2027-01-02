import { Suspense, lazy, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import slugs from "./slugs.generated.json" with { type: "json" };
import { invalidateCopies } from "./clipboard.tsx";
import { Drawer } from "./Drawer.tsx";
import { pages } from "./pages.ts";
import {
  Shell,
  local,
  prefetchRoute,
  resolveStorageSync,
  restorePlanIds,
  save,
  type StorageSyncState,
} from "./shell.tsx";
import { Submit } from "./Submit.tsx";

const validIds = new Set(slugs);

let submitPlanPromise: Promise<typeof import("./SubmitPlan.tsx")> | null = null;
function loadSubmitPlan() {
  return (submitPlanPromise ??= import("./SubmitPlan.tsx").catch((err) => {
    submitPlanPromise = null;
    throw err;
  }));
}
function prefetchSubmitPlan() {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return;
  void loadSubmitPlan().catch(() => {});
}
const LazySubmitPlan = lazy(() =>
  loadSubmitPlan().then((m) => ({ default: m.SubmitPlan })),
);

type PlanIdMutation = { type: "remove"; id: string } | { type: "clear" };

function applyIdMutation(ids: string[], mutation: PlanIdMutation) {
  if (mutation.type === "clear") return [];
  return ids.filter((id) => id !== mutation.id);
}

export function SubmitApp() {
  const [showPlan, setShowPlan] = useState(false);
  const [useFullPlan, setUseFullPlan] = useState(false);
  const [planIds, setPlanIds] = useState(() =>
    restorePlanIds(local("plan"), validIds),
  );
  const idsRef = useRef(planIds);
  const planSyncRef = useRef<StorageSyncState>({
    lastStored: local("plan"),
    unsaved: false,
  });

  function openPlan() {
    setUseFullPlan(planIds.length > 0);
    setShowPlan(true);
  }

  function commitPlanIds(mutation: PlanIdMutation) {
    const stored = local("plan");
    const base =
      planSyncRef.current.unsaved && stored === planSyncRef.current.lastStored
        ? idsRef.current
        : restorePlanIds(stored, validIds);
    const next = applyIdMutation(base, mutation);
    const serialized = JSON.stringify(next);
    if (save("plan", serialized)) {
      planSyncRef.current = { lastStored: serialized, unsaved: false };
    } else {
      planSyncRef.current = { lastStored: stored, unsaved: true };
    }
    idsRef.current = next;
    setPlanIds(next);
  }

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
      const restored = restorePlanIds(sync.raw, validIds);
      idsRef.current = restored;
      setPlanIds(restored);
    };
    syncFromStorage("plan");
    const syncStorage = (e: StorageEvent) => syncFromStorage(e.key);
    window.addEventListener("storage", syncStorage);
    return () => window.removeEventListener("storage", syncStorage);
  }, []);

  useEffect(() => {
    const sync = () => setShowPlan(false);
    window.addEventListener("popstate", sync);
    window.addEventListener("hashchange", sync);
    return () => {
      window.removeEventListener("popstate", sync);
      window.removeEventListener("hashchange", sync);
    };
  }, []);

  useEffect(() => {
    document.title = pages["/submit"].title + " · QuotaMaxxing";
    const canonical = document.querySelector<HTMLLinkElement>(
      'link[rel="canonical"]',
    )!;
    canonical.href = new URL("/submit", canonical.href).href;
    document.querySelector<HTMLMetaElement>(
      'meta[property="og:url"]',
    )!.content = canonical.href;
    document.querySelector<HTMLMetaElement>(
      'meta[property="og:title"]',
    )!.content = document.title;
  }, []);

  function close() {
    invalidateCopies();
    setShowPlan(false);
    setUseFullPlan(false);
  }

  return (
    <>
      <Shell
        submit
        planCount={planIds.length}
        onOpenPlan={openPlan}
        onPrefetchPlan={planIds.length ? prefetchSubmitPlan : undefined}
      >
        <Submit />
      </Shell>
      {showPlan &&
        (useFullPlan || planIds.length > 0 ? (
          <Suspense fallback={null}>
            <LazySubmitPlan
              ids={planIds}
              onToggleId={(id) => commitPlanIds({ type: "remove", id })}
              onClear={() => commitPlanIds({ type: "clear" })}
              close={close}
            />
          </Suspense>
        ) : (
          <Drawer close={close} title="Burn Plan (0)">
            <div className="drawer-body">
              <p>
                Use the + on any playbook to add it here. Your selections become
                one ordered prompt.
              </p>
              <a
                href="/"
                className="primary"
                onMouseEnter={() => prefetchRoute("/")}
                onFocus={() => prefetchRoute("/")}
              >
                Browse playbooks
              </a>
            </div>
          </Drawer>
        ))}
    </>
  );
}

const root =
  typeof document !== "undefined" ? document.getElementById("root") : null;
if (root) createRoot(root).render(<SubmitApp />);
