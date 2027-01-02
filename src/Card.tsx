import { ArrowRight } from "lucide-react";
import { Add, Credit, type Selection } from "./CardParts.tsx";
import { CardView } from "./CardView.tsx";
import { CopyButton } from "./clipboard.tsx";
import type { BrowserPlaybook } from "./types.ts";

export function Card({
  p,
  plan,
  open,
}: { p: BrowserPlaybook } & (
  { plan: Selection; open: () => void } | { plan?: never; open?: never }
)) {
  return (
    <CardView
      p={p}
      topAction={plan && <Add plan={plan} p={p} compact />}
      titleLink={open}
      credit={plan ? <Credit p={p} /> : undefined}
      actions={
        open && (
          <div className="card-actions">
            <CopyButton value={p.prompt} />
            <button onClick={open}>
              View Full
              <ArrowRight />
            </button>
          </div>
        )
      }
    />
  );
}
