import { useEffect, useLayoutEffect, useRef } from "react";
import { X } from "lucide-react";

const useClientLayoutEffect =
  typeof document !== "undefined" ? useLayoutEffect : useEffect;
import { catalog } from "./browser-catalog.ts";
import { dispatch, ordered, phase, phases } from "./plan-engine.ts";
import type { Selection } from "./CardParts.tsx";
import { CopyButton } from "./clipboard.tsx";
import { Drawer } from "./Drawer.tsx";
import { prefetchRoute } from "./shell.tsx";

function revealRowInBody(el: HTMLElement, container: HTMLElement | null) {
  if (!container) return;
  const row = el.closest<HTMLElement>(".row") ?? el;
  const rowRect = row.getBoundingClientRect();
  const btnRect = el.getBoundingClientRect();
  const bodyRect = container.getBoundingClientRect();
  const pad = 12;
  const top = Math.min(rowRect.top, btnRect.top);
  const bottom = Math.max(rowRect.bottom, btnRect.bottom);
  if (top < bodyRect.top + pad) {
    container.scrollTop -= bodyRect.top + pad - top;
  } else if (bottom > bodyRect.bottom - pad) {
    container.scrollTop += bottom - (bodyRect.bottom - pad);
  }
}

export function Plan({
  plan,
  close,
  submit,
}: {
  plan: Selection;
  close: () => void;
  submit: boolean;
}) {
  const rows = ordered(plan.list);
  const bodyRef = useRef<HTMLDivElement>(null);
  const removeRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const emptyActionRef = useRef<HTMLAnchorElement | HTMLButtonElement | null>(
    null,
  );
  const pendingFocusRef = useRef<number | "empty" | null>(null);
  const rowKey = rows.map((p) => p.id).join("\n");
  removeRefs.current.length = rows.length;

  useClientLayoutEffect(() => {
    const pending = pendingFocusRef.current;
    pendingFocusRef.current = null;
    const dialog = bodyRef.current?.closest("dialog");
    const focusHeading = () =>
      dialog
        ?.querySelector<HTMLElement>("#dialog-title")
        ?.focus({ preventScroll: true });
    if (pending !== null) {
      if (pending === "empty") {
        if (!rows.length && emptyActionRef.current) {
          emptyActionRef.current.focus({ preventScroll: true });
        } else {
          focusHeading();
        }
        return;
      }
      if (!rows.length && emptyActionRef.current) {
        emptyActionRef.current.focus({ preventScroll: true });
        return;
      }
      const target = removeRefs.current[Math.min(pending, rows.length - 1)];
      if (target) {
        target.focus({ preventScroll: true });
        revealRowInBody(target, bodyRef.current);
      } else {
        focusHeading();
      }
      return;
    }
    if (dialog && !dialog.contains(document.activeElement)) {
      focusHeading();
    }
  }, [rowKey, rows.length]);

  if (!rows.length)
    return (
      <div className="drawer-body" ref={bodyRef}>
        <p>
          Use the + on any playbook to add it here. Your selections become one
          ordered prompt.
        </p>
        {submit ? (
          <a
            ref={(el) => {
              emptyActionRef.current = el;
            }}
            href="/"
            className="primary"
            onMouseEnter={() => prefetchRoute("/")}
            onFocus={() => prefetchRoute("/")}
          >
            Browse playbooks
          </a>
        ) : (
          <button
            ref={(el) => {
              emptyActionRef.current = el;
            }}
            className="primary"
            onClick={close}
          >
            Browse playbooks
          </button>
        )}
      </div>
    );
  const prompt = dispatch(rows);
  return (
    <>
      <div className="drawer-body" ref={bodyRef}>
        <button
          className="secondary clear-plan"
          onClick={() => {
            pendingFocusRef.current = "empty";
            plan.clear();
          }}
        >
          Clear all
        </button>
        {rows.map((p, i) => (
          <div key={p.id}>
            {(i === 0 || phase(rows[i - 1]) !== phase(p)) && (
              <h3>{phases[phase(p)]}</h3>
            )}
            <div className="row">
              <span>
                {i + 1}. {p.title}
              </span>
              <button
                ref={(el) => {
                  removeRefs.current[i] = el;
                }}
                className="icon"
                aria-label={"Remove " + p.title}
                onClick={() => {
                  pendingFocusRef.current =
                    rows.length > 1 ? Math.min(i, rows.length - 2) : "empty";
                  plan.toggle(p);
                }}
              >
                <X />
              </button>
            </div>
          </div>
        ))}
        <h3>Combined Prompt Preview</h3>
        <p>
          Every selected prompt appears in full after the opening instructions.
        </p>
        <pre tabIndex={0}>{prompt}</pre>
        <p>
          Inspired by{" "}
          {["reset-dispatch", "repo-sweep"].map((id, i) => (
            <SourceLink key={id} id={id} prefix={i ? " and " : ""} />
          ))}
          .
        </p>
      </div>
      <div className="sticky">
        <CopyButton value={prompt} label="Copy Burn Plan" />
      </div>
    </>
  );
}

export function PlanDrawer({
  plan,
  close,
  submit,
}: {
  plan: Selection;
  close: () => void;
  submit: boolean;
}) {
  return (
    <Drawer close={close} title={"Burn Plan (" + plan.list.length + ")"}>
      <Plan plan={plan} close={close} submit={submit} />
    </Drawer>
  );
}

function SourceLink({ id, prefix }: { id: string; prefix: string }) {
  const post = catalog.find((p) => p.id === id)!.posts[0];
  return (
    <>
      {prefix}
      <a href={post.url} target="_blank" rel="noreferrer">
        {post.author}
      </a>
    </>
  );
}
