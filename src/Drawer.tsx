import {
  Component,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Layers, X } from "lucide-react";

const useClientLayoutEffect =
  typeof document !== "undefined" ? useLayoutEffect : useEffect;

const TABBABLE_SELECTOR =
  'a[href], button, input:not([type="hidden"]), select, textarea, summary, [tabindex]';

export function isInsideClosedDetails(el: HTMLElement): boolean {
  let details = el.closest("details");
  while (details) {
    if (!details.open) {
      const summary = details.querySelector(":scope > summary");
      if (!summary || !summary.contains(el)) return true;
    }
    details = details.parentElement?.closest("details") ?? null;
  }
  return false;
}

export function getTabbableElements(container: HTMLElement): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>(TABBABLE_SELECTOR)].filter(
    (el) => {
      if (el.tabIndex < 0) return false;
      if (el.matches(":disabled") || el.closest("[hidden], [inert]")) {
        return false;
      }
      if (isInsideClosedDetails(el)) return false;
      if (el.getClientRects().length === 0) return false;
      const { visibility } = getComputedStyle(el);
      return visibility !== "hidden" && visibility !== "collapse";
    },
  );
}

function focusDialogHeading(from: HTMLElement | null) {
  from
    ?.closest("dialog")
    ?.querySelector<HTMLElement>("#dialog-title")
    ?.focus({ preventScroll: true });
}

export type AsyncLoader<T> = {
  get: () => T | null;
  load: () => Promise<T>;
  prefetch: () => void;
};

export function createLoader<T>(importer: () => Promise<T>): AsyncLoader<T> {
  let cached: T | null = null;
  let pending: Promise<T> | null = null;
  function load() {
    if (cached) return Promise.resolve(cached);
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      return Promise.reject(new Error("Offline"));
    }
    return (pending ??= importer()
      .then((mod) => {
        cached = mod;
        pending = null;
        return mod;
      })
      .catch((err) => {
        pending = null;
        throw err;
      }));
  }
  return {
    get: () => cached,
    load,
    prefetch() {
      if (
        cached ||
        (typeof navigator !== "undefined" && navigator.onLine === false)
      ) {
        return;
      }
      void load().catch(() => {});
    },
  };
}

export class DrawerErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (this.state.failed) {
      return (
        <div className="drawer-body" role="alert">
          <p>
            Could not load this panel while offline. Reconnect and try again.
          </p>
          <button
            className="primary"
            onClick={(e) => {
              focusDialogHeading(e.currentTarget);
              this.setState({ failed: false });
            }}
          >
            Try again
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export function AsyncPanel<T>({
  loader,
  render,
}: {
  loader: AsyncLoader<T>;
  render: (mod: T) => ReactNode;
}) {
  const [mod, setMod] = useState<T | null>(() => loader.get());
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const retryButtonRef = useRef<HTMLButtonElement>(null);
  const retriedRef = useRef(false);

  useEffect(() => {
    const cached = loader.get();
    if (cached) {
      retriedRef.current = false;
      setMod(cached);
      setFailed(false);
      return;
    }
    let cancelled = false;
    setFailed(false);
    loader
      .load()
      .then((loaded) => {
        if (!cancelled) {
          retriedRef.current = false;
          setMod(loaded);
        }
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [loader, attempt]);

  useClientLayoutEffect(() => {
    if (failed && retriedRef.current) {
      retriedRef.current = false;
      const btn = retryButtonRef.current;
      const dialog = btn?.closest("dialog");
      const active = document.activeElement;
      const shouldFocusRetry =
        !dialog ||
        !dialog.contains(active) ||
        active === dialog ||
        active?.id === "dialog-title";
      if (shouldFocusRetry) {
        btn?.focus({ preventScroll: true });
      }
    }
  }, [failed]);

  if (mod) return render(mod);
  if (failed) {
    return (
      <div className="drawer-body" role="alert">
        <p>
          Could not load this panel while offline. Reconnect and try again.
        </p>
        <button
          ref={retryButtonRef}
          className="primary"
          onClick={(e) => {
            focusDialogHeading(e.currentTarget);
            retriedRef.current = true;
            setFailed(false);
            setAttempt((n) => n + 1);
          }}
        >
          Try again
        </button>
      </div>
    );
  }
  return (
    <div className="drawer-body" role="status">
      <p>Loading…</p>
    </div>
  );
}

const FOCUS_RING_CLEARANCE = 12;

export function computeOpenerScrollDelta({
  openerTop,
  openerBottom,
  topBound,
  bottomBound,
  clearance = FOCUS_RING_CLEARANCE,
  requireBottomClearance = false,
}: {
  openerTop: number;
  openerBottom: number;
  topBound: number;
  bottomBound: number;
  clearance?: number;
  requireBottomClearance?: boolean;
}): number {
  if (bottomBound <= topBound) return 0;
  const openerHeight = Math.max(0, openerBottom - openerTop);
  const effectiveClearance = Math.min(
    clearance,
    Math.max(0, (bottomBound - topBound - openerHeight) / 2),
  );
  const checkBottom = requireBottomClearance
    ? bottomBound - effectiveClearance
    : bottomBound + 0.5;
  if (openerTop >= topBound - 0.5 && openerBottom <= checkBottom) return 0;
  const targetTop = topBound + effectiveClearance;
  const targetBottom = bottomBound - effectiveClearance;
  if (openerTop < topBound - 0.5) {
    return Math.floor(openerTop - targetTop);
  }
  const desired = Math.ceil(openerBottom - targetBottom);
  const maxDown = Math.max(0, Math.floor(openerTop - targetTop));
  return Math.min(desired, maxDown);
}

function getVisibleCatalogBounds(
  container: HTMLElement | null,
  opener?: HTMLElement | null,
) {
  const containerRect = container?.getBoundingClientRect();
  let topBound = containerRect ? Math.max(0, containerRect.top) : 0;
  let bottomBound = containerRect
    ? Math.min(window.innerHeight, containerRect.bottom)
    : window.innerHeight;
  const mast = document.querySelector<HTMLElement>(".mast");
  if (mast && !opener?.closest(".mast")) {
    const pos = getComputedStyle(mast).position;
    if (pos === "sticky" || pos === "fixed") {
      topBound = Math.max(topBound, mast.getBoundingClientRect().bottom);
    }
  }
  const planBar = document.querySelector<HTMLElement>(".plan-bar");
  if (planBar && !opener?.closest(".plan-bar")) {
    const barRect = planBar.getBoundingClientRect();
    if (barRect.height > 0) {
      bottomBound = Math.min(bottomBound, barRect.top);
    }
  }
  return { topBound, bottomBound };
}

export function Drawer({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const trigger = document.activeElement as HTMLElement | null;
    // Hiding the bar expands the scrollport and can clamp its bottom offset.
    const page = document.querySelector<HTMLElement>(".catalog-page");
    const scrollTop = page ? page.scrollTop : window.scrollY;
    const openBottomBound = getVisibleCatalogBounds(page, trigger).bottomBound;
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    headingRef.current?.focus({ preventScroll: true });
    return () => {
      dialog.close();
      const closePage = document.querySelector<HTMLElement>(".catalog-page");
      if (page && page.isConnected) page.scrollTop = scrollTop;
      else if (!closePage) window.scrollTo(window.scrollX, scrollTop);
      // Clearing the plan can remove the button that opened this drawer.
      const hasTrigger =
        trigger &&
        trigger !== document.body &&
        trigger !== document.documentElement;
      const fellBackToPlan = Boolean(hasTrigger && !trigger.isConnected);
      const restore = hasTrigger
        ? trigger.isConnected
          ? trigger
          : document.querySelector<HTMLButtonElement>(".plan")
        : document.getElementById("content");
      if (fellBackToPlan) {
        restore?.focus();
        restore?.scrollIntoView({ block: "nearest" });
      } else {
        restore?.focus({ preventScroll: true });
        if (
          hasTrigger &&
          restore &&
          restore === trigger &&
          !restore.closest(".mast, .plan-bar")
        ) {
          const scroller = closePage?.contains(restore) ? closePage : null;
          const { topBound, bottomBound } = getVisibleCatalogBounds(
            scroller,
            restore,
          );
          const rect = restore.getBoundingClientRect();
          if (rect.height > 0) {
            const delta = computeOpenerScrollDelta({
              openerTop: rect.top,
              openerBottom: rect.bottom,
              topBound,
              bottomBound,
              requireBottomClearance: bottomBound < openBottomBound - 0.5,
            });
            if (delta !== 0) {
              if (scroller) scroller.scrollTop += delta;
              else window.scrollBy(0, delta);
            }
          }
        }
      }
    };
  }, []);
  function onKeyDown(e: React.KeyboardEvent<HTMLDialogElement>) {
    if (e.key !== "Tab") return;
    const dialog = ref.current;
    if (!dialog) return;
    const tabbable = getTabbableElements(dialog);
    if (!tabbable.length) {
      e.preventDefault();
      headingRef.current?.focus({ preventScroll: true });
      return;
    }
    const first = tabbable[0];
    const last = tabbable[tabbable.length - 1];
    const active = document.activeElement as HTMLElement | null;
    if (e.shiftKey) {
      if (
        !active ||
        active === first ||
        active === headingRef.current ||
        active === dialog ||
        !dialog.contains(active)
      ) {
        e.preventDefault();
        last.focus();
      }
    } else if (!active || active === last || !dialog.contains(active)) {
      e.preventDefault();
      first.focus();
    }
  }
  return (
    <dialog
      ref={ref}
      aria-labelledby="dialog-title"
      onKeyDown={onKeyDown}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="sheet">
        <header>
          <h2 id="dialog-title" tabIndex={-1} ref={headingRef}>
            {title}
          </h2>
          <button aria-label="Close" className="icon" onClick={close}>
            <X />
          </button>
        </header>
        <DrawerErrorBoundary>{children}</DrawerErrorBoundary>
      </div>
    </dialog>
  );
}

export function PlanBar({
  count,
  open,
  onPrefetch,
}: {
  count: number;
  open: () => void;
  onPrefetch?: () => void;
}) {
  const barRef = useRef<HTMLButtonElement>(null);
  const prevCountRef = useRef(count);
  const focusedRef = useRef(false);

  useClientLayoutEffect(() => {
    const prevCount = prevCountRef.current;
    prevCountRef.current = count;
    if (prevCount > 0 && count === 0 && focusedRef.current) {
      focusedRef.current = false;
      const active = document.activeElement;
      if (
        !document.querySelector("dialog[open]") &&
        (!active ||
          active === document.body ||
          active === document.documentElement)
      ) {
        const fallback =
          document.querySelector<HTMLButtonElement>(".plan") ??
          document.getElementById("content");
        fallback?.focus();
        fallback?.scrollIntoView({ block: "nearest" });
      }
    }
  }, [count]);

  return count ? (
    <button
      ref={barRef}
      className="plan-bar primary"
      aria-haspopup="dialog"
      onClick={open}
      onMouseEnter={onPrefetch}
      onFocus={() => {
        focusedRef.current = true;
        onPrefetch?.();
      }}
      onBlur={() => {
        if (barRef.current?.isConnected) focusedRef.current = false;
      }}
    >
      <Layers />
      Burn Plan ({count}) · Review &amp; Copy
    </button>
  ) : null;
}
