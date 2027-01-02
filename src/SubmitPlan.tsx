import { catalog } from "./browser-catalog.ts";
import { Plan } from "./Plan.tsx";
import type { BrowserPlaybook } from "./types.ts";

export function SubmitPlanBody({
  ids,
  onToggleId,
  onClear,
  close,
}: {
  ids: string[];
  onToggleId: (id: string) => void;
  onClear: () => void;
  close: () => void;
}) {
  const byId = new Map(catalog.map((p) => [p.id, p]));
  const list = ids.flatMap((id) => {
    const item = byId.get(id);
    return item ? [item] : [];
  });
  return (
    <Plan
      plan={{
        list,
        toggle(p: BrowserPlaybook) {
          onToggleId(p.id);
        },
        clear: onClear,
      }}
      close={close}
      submit
    />
  );
}
