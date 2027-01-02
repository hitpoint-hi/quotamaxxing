import { catalog } from "./browser-catalog.ts";
import { PlanDrawer } from "./Plan.tsx";
import type { Playbook } from "./types.ts";

export function SubmitPlan({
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
    <PlanDrawer
      plan={{
        list,
        toggle(p: Playbook) {
          onToggleId(p.id);
        },
        clear: onClear,
      }}
      close={close}
      submit
    />
  );
}
