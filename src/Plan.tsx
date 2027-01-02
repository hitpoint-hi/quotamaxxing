import { X } from "lucide-react";
import { catalog } from "./browser-catalog.ts";
import { dispatch, ordered, phase, phases } from "./plan-engine.ts";
import type { Selection } from "./CardParts.tsx";
import { CopyButton } from "./clipboard.tsx";
import { Drawer } from "./Drawer.tsx";
import { prefetchRoute } from "./shell.tsx";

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
          <a
            href="/"
            className="primary"
            onMouseEnter={() => prefetchRoute("/")}
            onFocus={() => prefetchRoute("/")}
          >
            Browse playbooks
          </a>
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
        <CopyButton key={prompt} value={prompt} label="Copy Burn Plan" />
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
