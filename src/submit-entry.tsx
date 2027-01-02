import { useEffect, useLayoutEffect, useRef, useState } from "react";

const useClientLayoutEffect =
  typeof document !== "undefined" ? useLayoutEffect : useEffect;
import { createRoot } from "react-dom/client";
import slugs from "./slugs.generated.json" with { type: "json" };
import { invalidateCopies } from "./clipboard.tsx";
import { AsyncPanel, Drawer, createLoader } from "./Drawer.tsx";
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
const submitPlanLoader = createLoader(() => import("./SubmitPlan.tsx"));

type PlanIdMutation = { type: "remove"; id: string } | { type: "clear" };

function applyIdMutation(ids: string[], mutation: PlanIdMutation) {
  if (mutation.type === "clear") return [];
  return ids.filter((id) => id !== mutation.id);
}

export function SubmitApp() {
  const [showPlan, setShowPlan] = useState(false);
  const [planIds, setPlanIds] = useState(() =>
    restorePlanIds(local("plan"), validIds),
  );
  const idsRef = useRef(planIds);
  const emptyActionRef = useRef<HTMLAnchorElement>(null);
  const prevPlanCountRef = useRef(planIds.length);
  const localPlanClearRef = useRef(false);
  const planSyncRef = useRef<StorageSyncState>({
    lastStored: local("plan"),
    unsaved: false,
  });

  useClientLayoutEffect(() => {
    const prev = prevPlanCountRef.current;
    prevPlanCountRef.current = planIds.length;
    const wasLocalClear = localPlanClearRef.current;
    localPlanClearRef.current = false;
    if (!showPlan) return;
    const dialog =
      emptyActionRef.current?.closest("dialog") ??
      document.querySelector<HTMLDialogElement>("dialog[open]");
    if (prev > 0 && planIds.length === 0) {
      if (wasLocalClear) {
        emptyActionRef.current?.focus({ preventScroll: true });
      } else if (dialog && !dialog.contains(document.activeElement)) {
        dialog
          .querySelector<HTMLElement>("#dialog-title")
          ?.focus({ preventScroll: true });
      }
    } else if (prev === 0 && planIds.length > 0) {
      if (dialog && !dialog.contains(document.activeElement)) {
        dialog
          .querySelector<HTMLElement>("#dialog-title")
          ?.focus({ preventScroll: true });
      }
    }
  }, [showPlan, planIds.length]);

  function commitPlanIds(mutation: PlanIdMutation) {
    const stored = local("plan");
    const base =
      planSyncRef.current.unsaved && stored === planSyncRef.current.lastStored
        ? idsRef.current
        : restorePlanIds(stored, validIds);
    const next = applyIdMutation(base, mutation);
    localPlanClearRef.current = next.length === 0;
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
  }

  return (
    <>
      <Shell
        submit
        planCount={planIds.length}
        onOpenPlan={() => setShowPlan(true)}
        onPrefetchPlan={
          planIds.length ? () => submitPlanLoader.prefetch() : undefined
        }
      >
        <Submit />
      </Shell>
      {showPlan && (
        <Drawer close={close} title={"Burn Plan (" + planIds.length + ")"}>
          {planIds.length > 0 ? (
            <AsyncPanel
              loader={submitPlanLoader}
              render={({ SubmitPlanBody }) => (
                <SubmitPlanBody
                  ids={planIds}
                  onToggleId={(id) => commitPlanIds({ type: "remove", id })}
                  onClear={() => commitPlanIds({ type: "clear" })}
                  close={close}
                />
              )}
            />
          ) : (
            <div className="drawer-body">
              <p>
                Use the + on any playbook to add it here. Your selections become
                one ordered prompt.
              </p>
              <a
                ref={emptyActionRef}
                href="/"
                className="primary"
                onMouseEnter={() => prefetchRoute("/")}
                onFocus={() => prefetchRoute("/")}
              >
                Browse playbooks
              </a>
            </div>
          )}
        </Drawer>
      )}
    </>
  );
}

const root =
  typeof document !== "undefined" ? document.getElementById("root") : null;
if (root) createRoot(root).render(<SubmitApp />);
