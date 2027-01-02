import {
  ArrowUpRight,
  BadgeCheck,
  Bookmark,
  Check,
  Eye,
  Heart,
  MessageCircle,
  Plus,
} from "lucide-react";
import type { Playbook } from "./types.ts";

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

export function Credit({
  p,
  full = false,
  isSharedThread,
}: {
  p: Playbook;
  full?: boolean;
  isSharedThread?: (url: string) => boolean;
}) {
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
                {s.url && isSharedThread?.(s.url) && " · from shared X thread"}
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
