import { useEffect, useRef, type ReactNode } from "react";
import { Layers, X } from "lucide-react";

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
        {children}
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
