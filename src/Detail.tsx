import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { SITE_URL } from "./config.ts";
import { isSharedThread } from "./browser-catalog.ts";
import { wrap, wrappers, type Wrapper } from "./engine.ts";
import type { BrowserPlaybook } from "./types.ts";
import { Add, Credit, type Selection } from "./CardParts.tsx";
import { CopyButton } from "./clipboard.tsx";

export function Detail({ p, plan }: { p: BrowserPlaybook; plan: Selection }) {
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
        <h3>
          {p.origin === "X adaptation" ? "Source · Adapted from X" : "Source"}
        </h3>
        <Credit p={p} full isSharedThread={isSharedThread} />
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
          <p>
            Set read-only permissions in Claude Code. The prompt can’t enforce
            them.
          </p>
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
