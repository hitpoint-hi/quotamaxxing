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
    const scrollTop = page?.scrollTop ?? 0;
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    headingRef.current?.focus({ preventScroll: true });
    return () => {
      dialog.close();
      if (page) page.scrollTop = scrollTop;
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
