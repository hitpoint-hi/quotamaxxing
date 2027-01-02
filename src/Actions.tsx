import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Check,
  ChevronDown,
  Copy,
  Link,
  Plus,
  X,
  ArrowUpRight,
  Heart,
  Bookmark,
  Eye,
  BadgeCheck,
  MessageCircle,
  Layers,
} from "lucide-react";
import { HANDOFF, SITE_URL } from "./config.ts";
import { catalog, isSharedThread, type Playbook } from "./catalog.ts";
import {
  ordered,
  phase,
  phases,
  dispatch,
  wrappers,
  wrap,
  type Wrapper,
} from "./engine.ts";

export const COPY_TOKEN_KEY = "qm:copy-token";
export class StaleCopyError extends Error {}
let latestCopy = 0;

export function invalidateCopies() {
  latestCopy += 1;
}

function writeCopyToken(token: string) {
  try {
    localStorage.setItem(COPY_TOKEN_KEY, token);
    return true;
  } catch {
    return false;
  }
}

function readCopyToken() {
  try {
    return localStorage.getItem(COPY_TOKEN_KEY);
  } catch {
    return null;
  }
}

function clearCopyToken(token: string) {
  try {
    if (localStorage.getItem(COPY_TOKEN_KEY) === token) {
      localStorage.removeItem(COPY_TOKEN_KEY);
    }
  } catch {
    /* Storage may be unavailable. */
  }
}

export async function copyText(
  text: string,
  isCurrent: () => boolean = () => true,
) {
  const seq = ++latestCopy;
  const myToken = `${Date.now()}-${seq}-${Math.random().toString(36).slice(2)}`;
  const tokenStored = writeCopyToken(myToken);
  let lostOwnership = false;
  const onBlur = () => {
    lostOwnership = true;
  };
  const onVisibility = () => {
    if (typeof document !== "undefined" && document.hidden)
      lostOwnership = true;
  };
  if (
    typeof window !== "undefined" &&
    typeof window.addEventListener === "function"
  ) {
    window.addEventListener("blur", onBlur);
  }
  if (
    typeof document !== "undefined" &&
    typeof document.addEventListener === "function"
  ) {
    document.addEventListener("visibilitychange", onVisibility);
  }
  const fresh = () =>
    seq === latestCopy &&
    isCurrent() &&
    !lostOwnership &&
    (!tokenStored || readCopyToken() === myToken);
  try {
    if (navigator.clipboard) {
      try {
        await navigator.clipboard.writeText(text);
        if (!fresh()) throw new StaleCopyError("Copy superseded");
        return;
      } catch (error) {
        if (error instanceof StaleCopyError) throw error;
        /* Fall back on HTTP and restricted browsers only while still current. */
      }
    }
    if (!fresh()) throw new StaleCopyError("Copy superseded");
    const el = document.createElement("textarea");
    el.value = text;
    el.className = "clipboard";
    const focused = document.activeElement as HTMLElement | null;
    (document.querySelector("dialog[open]") ?? document.body).append(el);
    try {
      el.select();
      if (!document.execCommand("copy")) throw Error("Copy blocked");
    } finally {
      el.remove();
      focused?.focus({ preventScroll: true });
    }
  } finally {
    if (
      typeof window !== "undefined" &&
      typeof window.removeEventListener === "function"
    ) {
      window.removeEventListener("blur", onBlur);
    }
    if (
      typeof document !== "undefined" &&
      typeof document.removeEventListener === "function"
    ) {
      document.removeEventListener("visibilitychange", onVisibility);
    }
    if (tokenStored) clearCopyToken(myToken);
  }
}
export function CopyButton({
  value,
  label = "Copy Prompt",
  link = false,
}: {
  value: string;
  label?: string;
  link?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const timeout = useRef<number>(undefined);
  const mounted = useRef(true);
  const request = useRef(0);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      request.current += 1;
      clearTimeout(timeout.current);
    };
  }, []);
  useEffect(
    () => () => {
      request.current += 1;
      clearTimeout(timeout.current);
    },
    [value],
  );
  async function copy() {
    const id = ++request.current;
    const isCurrent = () => mounted.current && request.current === id;
    try {
      await copyText(value, isCurrent);
      if (!isCurrent()) return;
      setCopied(true);
      setBlocked(false);
      clearTimeout(timeout.current);
      timeout.current = window.setTimeout(() => setCopied(false), 1800);
    } catch (error) {
      if (!isCurrent() || error instanceof StaleCopyError) return;
      setCopied(false);
      setBlocked(true);
    }
  }
  return (
    <>
      <button
        className={link ? "secondary" : "primary"}
        onClick={copy}
        aria-live="polite"
      >
        {copied ? (
          <>
            <Check />
            Copied
          </>
        ) : (
          <>
            {link ? <Link /> : <Copy />}
            {label}
          </>
        )}
      </button>
      {blocked && (
        <label className="manual">
          Copy manually
          <textarea
            autoFocus
            readOnly
            value={value}
            onFocus={(e) => e.target.select()}
          />
        </label>
      )}
    </>
  );
}

export type Selection = {
  list: Playbook[];
  toggle: (p: Playbook) => void;
  clear: () => void;
};
export function Add({
  p,
  plan,
  compact = false,
}: {
  p: Playbook;
  plan: Selection;
  compact?: boolean;
}) {
  const added = plan.list.includes(p);
  const label = added ? "Remove from Burn Plan" : "Add to Burn Plan";
  return (
    <button
      onClick={() => plan.toggle(p)}
      title={label}
      aria-label={label + " • " + p.title}
      aria-pressed={added}
      className={compact ? "icon add" : "secondary"}
    >
      {added ? <Check /> : <Plus />}
      {!compact && label}
    </button>
  );
}

export function Credit({ p, full = false }: { p: Playbook; full?: boolean }) {
  if (!p.posts.length)
    return (
      <div className="credits">
        <BadgeCheck />
        Personal HQ Playbook <span>· Battle-Tested</span>
      </div>
    );
  const fallback = p.origin === "Community" ? "Community" : "Related post";
  const posts = full
    ? p.posts
    : p.posts
        .filter((s) => s.date || s.engagement || p.origin === "Community")
        .filter((s, i, all) => all.findIndex((t) => t.author === s.author) === i);
  return (
    <div className={full ? "sources" : "byline"}>
      {posts.map((s) => {
        const metric = s.engagement?.match(
          /([\d,.]+[KM]?) (likes?|views|replies)\b/,
        );
        const bookmarks = s.engagement?.match(/([\d,.]+[KM]?) bookmarks?\b/);
        return (
          <div key={s.url ?? s.author} className="credits">
            {s.url ? (
              <a target="_blank" rel="noreferrer" href={s.url}>
                {s.author}
                <ArrowUpRight />
              </a>
            ) : (
              <strong>{s.author}</strong>
            )}
            {full ? (
              <span>
                {" · "}
                {[s.date, s.engagement].filter(Boolean).join(" · ") || fallback}
                {s.url && isSharedThread(s.url) && " · from shared X thread"}
              </span>
            ) : (
              <>
                {metric ? (
                  <span title={metric[0]} aria-label={metric[0]}>
                    {metric[2].startsWith("like") ? (
                      <Heart />
                    ) : metric[2] === "views" ? (
                      <Eye />
                    ) : (
                      <MessageCircle />
                    )}
                    {metric[1]}
                  </span>
                ) : !bookmarks || posts.length > 1 ? (
                  <span>{s.engagement || fallback}</span>
                ) : null}
                {bookmarks && posts.length === 1 && (
                  <span title={bookmarks[0]} aria-label={bookmarks[0]}>
                    <Bookmark />
                    {bookmarks[1]}
                  </span>
                )}
                {s.engagement?.includes("across pair") && (
                  <span>across pair</span>
                )}
              </>
            )}
          </div>
        );
      })}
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
          <h2 id="dialog-title" tabIndex={-1} ref={headingRef}>{title}</h2>
          <button aria-label="Close" className="icon" onClick={close}>
            <X />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

export function Handoff({ close }: { close: () => void }) {
  return (
    <Drawer title="Hand to an agent" close={close}>
      <div className="drawer-body starter">
        <h3>Starter prompt</h3>
        <pre>{HANDOFF}</pre>
        <h3>Inspect the files</h3>
        <div className="agent-files">
          {[
            ["/llms.txt", "Routing guide & index"],
            ["/prompts.json", "Structured JSON catalog"],
            ["/agent.md", "Agent triage rules"],
            ["/llms-full.txt", "All prompts in Markdown"],
            ["/skills/quotamaxx/SKILL.md", "Official /quotamaxx agent skill"],
          ].map(([path, description]) => (
            <a key={path} href={path} target="_blank" rel="noreferrer">
              <span>{path} <ArrowUpRight /></span>
              <small>{description}</small>
            </a>
          ))}
        </div>
        <p>Get one prompt at <code>/playbooks/&lt;slug&gt;.md</code>.</p>
      </div>
      <div className="sticky">
        <CopyButton value={HANDOFF} label="Copy starter prompt" />
      </div>
    </Drawer>
  );
}

export function PlanBar({ count, open }: { count: number; open: () => void }) {
  return count ? (
    <button className="plan-bar primary" aria-haspopup="dialog" onClick={open}>
      <Layers />
      Burn Plan ({count}) · Review &amp; Copy
    </button>
  ) : null;
}

export function Detail({ p, plan }: { p: Playbook; plan: Selection }) {
  const [target, setTarget] = useState<Wrapper>(wrappers[0]);
  const value = wrap(p, target);
  const end = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    const marker = end.current!;
    const observer = new IntersectionObserver(
      ([entry]) => setMore(!entry.isIntersecting),
      { root: marker.parentElement },
    );
    observer.observe(marker);
    return () => observer.disconnect();
  }, []);
  return (
    <>
      <div className="drawer-body">
        <p className="detail-summary">{p.summary}</p>
        <p>
          {p.category} · {p.size} · {p.safety} · {p.agent}
        </p>
        <div className="actions">
          <Add p={p} plan={plan} />
          <CopyButton
            label="Copy permalink"
            link
            value={`${SITE_URL}/#${p.id}`}
          />
        </div>
        <h3>{p.origin === "X adaptation" ? "Source · Adapted from X" : "Source"}</h3>
        <Credit p={p} full />
        <label className="target">
          Format for
          <select
            value={target}
            onChange={(e) => setTarget(e.target.value as Wrapper)}
          >
            {wrappers.map((w) => (
              <option key={w}>{w}</option>
            ))}
          </select>
          <ChevronDown aria-hidden="true" />
        </label>
        {target === wrappers[1] && (
          <p>Set read-only permissions in Claude Code. The prompt can’t enforce them.</p>
        )}
        <pre tabIndex={0}>{value}</pre>
        {p.why && (
          <>
            <h3>Why it compounds at 1x</h3>
            <p>{p.why}</p>
          </>
        )}
        {p.excerpts.length > 0 && (
          <details>
            <summary>Verbatim source excerpts</summary>
            {p.excerpts.map((excerpt) => (
              <blockquote key={excerpt}>{excerpt}</blockquote>
            ))}
          </details>
        )}
        <div ref={end} aria-hidden="true" />
      </div>
      <div className={more ? "sticky fade" : "sticky"}>
        <CopyButton key={target} value={value} />
      </div>
    </>
  );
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
  if (!rows.length)
    return (
      <div className="drawer-body">
        <p>
          Use the + on any playbook to add it here. Your selections become one
          ordered prompt.
        </p>
        {submit ? (
          <a href="/" className="primary">Browse playbooks</a>
        ) : (
          <button className="primary" onClick={close}>
            Browse playbooks
          </button>
        )}
      </div>
    );
  const prompt = dispatch(rows);
  return (
    <>
      <div className="drawer-body">
        <button className="secondary clear-plan" onClick={plan.clear}>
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
                className="icon"
                aria-label={"Remove " + p.title}
                onClick={() => plan.toggle(p)}
              >
                <X />
              </button>
            </div>
          </div>
        ))}
        <h3>Combined Prompt Preview</h3>
        <p>Every selected prompt appears in full after the opening instructions.</p>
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
        <CopyButton key={prompt} value={prompt} label="Copy Burn Plan" />
      </div>
    </>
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
