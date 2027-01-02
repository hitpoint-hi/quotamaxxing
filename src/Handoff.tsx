import { ArrowUpRight } from "lucide-react";
import { HANDOFF } from "./config.ts";
import { CopyButton } from "./clipboard.tsx";
import { Drawer } from "./Drawer.tsx";

export function HandoffBody() {
  return (
    <>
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
              <span>
                {path} <ArrowUpRight />
              </span>
              <small>{description}</small>
            </a>
          ))}
        </div>
        <p>
          Get one prompt at <code>/playbooks/&lt;slug&gt;.md</code>.
        </p>
      </div>
      <div className="sticky">
        <CopyButton value={HANDOFF} label="Copy starter prompt" />
      </div>
    </>
  );
}

export function Handoff({ close }: { close: () => void }) {
  return (
    <Drawer title="Hand to an agent" close={close}>
      <HandoffBody />
    </Drawer>
  );
}
