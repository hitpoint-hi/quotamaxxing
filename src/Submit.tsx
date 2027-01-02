import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  CheckCircle2,
  CircleDot,
  GitPullRequest,
  ExternalLink,
  Copy,
} from "lucide-react";
import slugs from "./slugs.generated.json" with { type: "json" };
import { dimensions, toPlaybook, type Submission } from "./schema.ts";
import { REPO_URL } from "./config.ts";
import {
  copyForPaste,
  normalizeHandle,
  prepareSubmission,
  slugify,
} from "./submission.ts";
import { CardView } from "./CardView.tsx";
import { CopyButton, StaleCopyError, copyText } from "./clipboard.tsx";

const taken = new Set(slugs);
const options = {
  category: "Category",
  size: "Time / Size",
  safety: "Safety mode",
  agent: "Run mode",
};
const fields = [
  "title", "slug", ...Object.keys(options), "summary", "prompt",
  "authorHandle", "sourceUrl",
];
const initial: Submission = {
  origin: "Community",
  title: "",
  slug: "",
  category: dimensions.category[0],
  size: dimensions.size[0],
  safety: dimensions.safety[0],
  agent: dimensions.agent[0],
  summary: "",
  prompt: "",
  authorHandle: "",
  sourceUrl: "",
};

function ExportLink({
  href,
  className,
  onClick,
  children,
}: {
  href?: string;
  className: string;
  onClick?: React.MouseEventHandler<HTMLAnchorElement>;
  children: ReactNode;
}) {
  return href ? (
    <a
      href={href}
      className={className}
      target="_blank"
      rel="noreferrer"
      onClick={onClick}
    >
      {children}
    </a>
  ) : (
    <button type="button" className={className} disabled>
      {children}
    </button>
  );
}

export function prepareDraft(draft: Submission) {
  // Export clicks can leave the handle focused, so normalize without relying on blur.
  const { sourceUrl = "", ...rest } = draft;
  const effectiveDraft = {
    ...rest,
    authorHandle: normalizeHandle(draft.authorHandle),
    ...(sourceUrl === "" ? {} : { sourceUrl }),
  };
  return { effectiveDraft, ...prepareSubmission(effectiveDraft, taken) };
}

export const PASTE_COOLDOWN_MS = 800;

export function pasteLaunchKey(href: string, json: string) {
  return `${href}\0${json}`;
}

export function pruneExpiredLaunches(
  recent: Map<string, number>,
  now: number,
) {
  for (const [key, at] of recent) {
    if (now < at || now - at >= PASTE_COOLDOWN_MS) recent.delete(key);
  }
}

export function isDuplicatePasteLaunch(
  recent: Map<string, number>,
  href: string,
  json: string,
  now: number,
) {
  pruneExpiredLaunches(recent, now);
  const at = recent.get(pasteLaunchKey(href, json));
  return at !== undefined && now >= at && now - at < PASTE_COOLDOWN_MS;
}

export function recordPasteLaunch(
  recent: Map<string, number>,
  href: string,
  json: string,
  now: number,
) {
  pruneExpiredLaunches(recent, now);
  recent.set(pasteLaunchKey(href, json), now);
}

export async function runPasteCopy(
  href: string,
  json: string,
  copy: (text: string) => Promise<void>,
  isCurrent: () => boolean,
  onStart?: () => void,
): Promise<
  { status: "stale" } | { status: "done"; result: { href: string; copied: boolean } }
> {
  onStart?.();
  let stale = false;
  const result = await copyForPaste(href, json, async (text) => {
    try {
      await copy(text);
    } catch (error) {
      if (error instanceof StaleCopyError) {
        stale = true;
        return;
      }
      throw error;
    }
  });
  if (stale || !isCurrent()) return { status: "stale" };
  return { status: "done", result };
}

export function Submit() {
  const [draft, setDraft] = useState(initial);
  const [manualSlug, setManualSlug] = useState(false);
  const [touched, setTouched] = useState(new Set<string>());
  const [pasteResult, setPasteResult] = useState<{
    href: string;
    copied: boolean;
  }>();
  const mounted = useRef(true);
  const pasteToken = useRef(0);
  const pasting = useRef(false);
  const recentLaunches = useRef(new Map<string, number>());
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      pasteToken.current += 1;
    };
  }, []);
  const { effectiveDraft, errors, output } = prepareDraft(draft);
  const invalidFields = fields.filter((key) => errors[key]);
  const count = invalidFields.length;
  const started = touched.size > 0 || draft !== initial;
  function showError(key: keyof Submission) {
    return !!errors[key] && (touched.has(key) || !!draft[key]);
  }
  function input(key: keyof Submission) {
    const invalid = showError(key);
    return {
      id: key,
      value: draft[key] ?? "",
      required: key !== "sourceUrl",
      "aria-invalid": invalid,
      "aria-describedby": invalid ? key + "-error" : undefined,
      onBlur: () => {
        setTouched((prev) => new Set(prev).add(key));
        if (key === "authorHandle") {
          setDraft((prev) => {
            const normalized = normalizeHandle(prev.authorHandle);
            return normalized === prev.authorHandle
              ? prev
              : { ...prev, authorHandle: normalized };
          });
        }
      },
      onChange: (
        e: React.ChangeEvent<
          HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
        >,
      ) => {
        const value = e.target.value;
        pasteToken.current += 1;
        pasting.current = false;
        recentLaunches.current.clear();
        setPasteResult(undefined);
        if (key === "slug") setManualSlug(!!value);
        setDraft((prev) => ({
          ...prev,
          [key]: value,
          ...(key === "title" && !manualSlug && { slug: slugify(value) }),
        }));
      },
    };
  }
  function issue(key: keyof Submission) {
    return showError(key) && <small id={key + "-error"}>{errors[key]}</small>;
  }
  async function paste(e: React.MouseEvent<HTMLAnchorElement>) {
    e.preventDefault();
    if (!output || pasting.current) return;
    const href = e.currentTarget.href;
    const json = output.json;
    if (isDuplicatePasteLaunch(recentLaunches.current, href, json, Date.now()))
      return;
    const token = ++pasteToken.current;
    pasting.current = true;
    const isCurrent = () => mounted.current && pasteToken.current === token;
    try {
      const outcome = await runPasteCopy(
        href,
        json,
        (text) => copyText(text, isCurrent),
        isCurrent,
        () => setPasteResult(undefined),
      );
      if (outcome.status !== "done") return;
      setPasteResult(outcome.result);
      if (outcome.result.copied) {
        recordPasteLaunch(recentLaunches.current, href, json, Date.now());
        window.open(href, "_blank", "noopener,noreferrer");
      }
    } finally {
      if (pasteToken.current === token) pasting.current = false;
    }
  }
  return (
    <section className="builder">
      <h1>Submit a playbook</h1>
      <p>
        Prepare a GitHub pull request or issue draft. Nothing is published here.
        Leave out private details. Fields marked * are required. We generate
        the slug from your title. You can edit it.
      </p>
      <div className="workspace">
        <form onSubmit={(e) => e.preventDefault()}>
          <label>
            Title *
            <input
              {...input("title")}
              placeholder="Check local documentation links"
            />
            {issue("title")}
          </label>
          <label>
            Slug *
            <input
              {...input("slug")}
              placeholder="check-local-documentation-links"
              spellCheck={false}
            />
            {issue("slug")}
          </label>
          {(Object.keys(options) as (keyof typeof options)[]).map((key) => (
            <label key={key}>
              {options[key]} *
              <select {...input(key)}>
                {dimensions[key].map((text) => (
                  <option key={text}>{text}</option>
                ))}
              </select>
              {issue(key)}
            </label>
          ))}
          <label className="wide">
            Summary *
            <textarea
              {...input("summary")}
              rows={2}
              placeholder="What will the agent find or improve?"
            />
            {issue("summary")}
          </label>
          <label className="wide">
            Full prompt *
            <textarea
              {...input("prompt")}
              rows={6}
              placeholder="Give the agent a scope, steps, safety limits and a clear stopping point."
            />
            {issue("prompt")}
          </label>
          <label>
            Author handle (@X or @GitHub) *
            <input
              {...input("authorHandle")}
              placeholder="@author"
              spellCheck={false}
            />
            {issue("authorHandle")}
          </label>
          <label>
            Source URL (optional for original prompts)
            <input
              {...input("sourceUrl")}
              type="url"
              placeholder="https://…"
              spellCheck={false}
            />
            {issue("sourceUrl")}
          </label>
        </form>
        <aside className="preview">
          <h2>Live card preview</h2>
          <CardView p={toPlaybook(effectiveDraft)} />
          <div className={output ? "feedback ready" : "feedback"} role="status">
            {output ? (
              <>
                <CheckCircle2 />
                Ready to submit
              </>
            ) : !started ? (
              "Fill in the required fields to create a GitHub draft."
            ) : (
              <>
                <CircleDot />
                {count} {count === 1 ? "field needs" : "fields need"} attention
              </>
            )}
          </div>
          {started && count > 0 && (
            <ul className="issues">
              {invalidFields.map((key) => (
                <li key={key}>
                  <a href={"#" + key}>{errors[key]}</a>
                </li>
              ))}
            </ul>
          )}
          {output && (output.pastePR || output.pasteIssue) && (
            <p>
              This draft is too long for a prefilled link. The copy option opens
              GitHub so you can paste the JSON there.
            </p>
          )}
          {started && !output && (
            <p>Fix the fields above to open a GitHub draft or copy the JSON.</p>
          )}
          <div className="exports">
            <ExportLink
              href={output?.pr}
              className="primary"
              onClick={output?.pastePR ? paste : undefined}
            >
              <GitPullRequest />
              {output?.pastePR
                ? "Copy JSON & open blank file"
                : "Open PR on GitHub"}
              <ExternalLink />
            </ExportLink>
            <ExportLink
              href={output?.issue}
              className="secondary"
              onClick={output?.pasteIssue ? paste : undefined}
            >
              <CircleDot />
              {output?.pasteIssue
                ? "Copy JSON & open issue"
                : "Submit via GitHub Issue"}
              <ExternalLink />
            </ExportLink>
            {output ? (
              <CopyButton
                key={output.json}
                value={output.json}
                label={"Copy " + output.path}
              />
            ) : (
              <button type="button" disabled>
                <Copy />
                Copy JSON
              </button>
            )}
          </div>
          {pasteResult && (
            <p role={pasteResult.copied ? "status" : "alert"}>
              {pasteResult.copied
                ? "JSON copied. If GitHub didn’t open, "
                : "Clipboard access was blocked. Use the copy button to select the JSON manually, then "}
              <a href={pasteResult.href} target="_blank" rel="noopener noreferrer">
                open GitHub to paste it
              </a>
              .
            </p>
          )}
          <p>
            Prefer to draft directly on GitHub? Open a{" "}
            <a
              href={REPO_URL + "/new/main?filename=playbooks/your-slug.json"}
              target="_blank"
              rel="noopener noreferrer"
            >
              blank file
            </a>{" "}
            or a{" "}
            <a href={REPO_URL + "/issues/new"} target="_blank" rel="noopener noreferrer">
              GitHub issue
            </a>
            .
          </p>
        </aside>
      </div>
    </section>
  );
}
