import {
  Component,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Layers, X } from "lucide-react";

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
            onClick={() => this.setState({ failed: false })}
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

  useEffect(() => {
    const cached = loader.get();
    if (cached) {
      setMod(cached);
      setFailed(false);
      return;
    }
    let cancelled = false;
    setFailed(false);
    loader
      .load()
      .then((loaded) => {
        if (!cancelled) setMod(loaded);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [loader, attempt]);

  if (mod) return render(mod);
  if (failed) {
    return (
      <div className="drawer-body" role="alert">
        <p>
          Could not load this panel while offline. Reconnect and try again.
        </p>
        <button
          className="primary"
          onClick={() => setAttempt((n) => n + 1)}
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
      const restore = trigger?.isConnected
        ? trigger
        : document.querySelector<HTMLButtonElement>(".plan");
      restore?.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="dialog-title"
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
  return count ? (
    <button
      className="plan-bar primary"
      aria-haspopup="dialog"
      onClick={open}
      onMouseEnter={onPrefetch}
      onFocus={onPrefetch}
    >
      <Layers />
      Burn Plan ({count}) · Review &amp; Copy
    </button>
  ) : null;
}
