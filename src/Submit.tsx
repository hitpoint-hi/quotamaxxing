import { useState, type ReactNode } from "react";
import {
  CheckCircle2,
  CircleDot,
  GitPullRequest,
  ExternalLink,
  Copy,
} from "lucide-react";
import { catalog } from "./catalog.ts";
import { dimensions, toPlaybook, type Submission } from "./schema.ts";
import { copyForPaste, prepareSubmission, slugify } from "./submission.ts";
import { Card } from "./Card.tsx";
import { CopyButton, copyText } from "./Actions.tsx";

const taken = new Set(catalog.map((p) => p.slug));
const options = {
  category: "Category",
  size: "Burn size",
  safety: "Safety mode",
  agent: "Agent mode",
};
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

export function Submit() {
  const [draft, setDraft] = useState(initial);
  const [manualSlug, setManualSlug] = useState(false);
  const [touched, setTouched] = useState(new Set<string>());
  const [pasteResult, setPasteResult] = useState<{
    href: string;
    copied: boolean;
  }>();
  const { errors, output } = prepareSubmission(draft, taken);
  const count = Object.keys(errors).length;
  function showError(key: keyof Submission) {
    return !!errors[key] && (touched.has(key) || !!draft[key]);
  }
  function input(key: keyof Submission) {
    const invalid = showError(key);
    return {
      id: key,
      value: draft[key],
      required: true,
      "aria-invalid": invalid,
      "aria-describedby": invalid ? key + "-error" : undefined,
      onBlur: () => setTouched((prev) => new Set(prev).add(key)),
      onChange: (
        e: React.ChangeEvent<
          HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
        >,
      ) => {
        const value = e.target.value;
        setPasteResult(undefined);
        if (key === "slug") setManualSlug(!!value);
        setDraft({
          ...draft,
          [key]: value,
          ...(key === "title" && !manualSlug && { slug: slugify(value) }),
        });
      },
    };
  }
  function issue(key: keyof Submission) {
    return showError(key) && <small id={key + "-error"}>{errors[key]}</small>;
  }
  async function paste(e: React.MouseEvent<HTMLAnchorElement>) {
    e.preventDefault();
    if (!output) return;
    const href = e.currentTarget.href;
    const result = await copyForPaste(href, output.json, copyText);
    setPasteResult(result);
    if (result.copied) window.open(href, "_blank", "noopener,noreferrer");
  }
  return (
    <section className="builder">
      <h1>Submit a playbook</h1>
      <p>
        Share a prompt that worked in your repo. Keep private details out of the
        draft.
      </p>
      <div className="workspace">
        <form onSubmit={(e) => e.preventDefault()}>
          <label>
            Title
            <input
              {...input("title")}
              placeholder="Check local documentation links"
            />
            {issue("title")}
          </label>
          <label>
            Slug
            <input
              {...input("slug")}
              placeholder="check-local-documentation-links"
              spellCheck={false}
            />
            {issue("slug")}
          </label>
          {(Object.keys(options) as (keyof typeof options)[]).map((key) => (
            <label key={key}>
              {options[key]}
              <select {...input(key)}>
                {dimensions[key].map((text) => (
                  <option key={text}>{text}</option>
                ))}
              </select>
              {issue(key)}
            </label>
          ))}
          <label className="wide">
            Summary
            <textarea
              {...input("summary")}
              rows={2}
              placeholder="What will the agent find or improve?"
            />
            {issue("summary")}
          </label>
          <label className="wide">
            Full prompt
            <textarea
              {...input("prompt")}
              rows={6}
              placeholder="Give the agent a scope, steps, safety limits and a clear stopping point."
            />
            {issue("prompt")}
          </label>
          <label>
            Author handle
            <input
              {...input("authorHandle")}
              placeholder="@author"
              spellCheck={false}
            />
            {issue("authorHandle")}
          </label>
          <label>
            Source URL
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
          <Card p={toPlaybook(draft)} />
          <div className="feedback" role="status">
            {output ? (
              <>
                <CheckCircle2 />
                Ready to submit
              </>
            ) : (
              <>
                <CircleDot />
                {count} {count === 1 ? "field needs" : "fields need"} attention
              </>
            )}
          </div>
          {count > 0 && (
            <ul className="issues">
              {Object.entries(errors).map(([key, message]) => (
                <li key={key}>
                  <a href={"#" + key}>{message}</a>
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
            GitHub opens a draft for you to review. Nothing is published here.
          </p>
        </aside>
      </div>
    </section>
  );
}
