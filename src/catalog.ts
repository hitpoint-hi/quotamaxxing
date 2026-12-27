import data from "./catalog.generated.json" with { type: "json" };
import { createFilter } from "./engine.ts";
import type { Playbook } from "./schema.ts";
export { categories, sizes, modes, agents, type Playbook } from "./schema.ts";
export const catalog = data as Playbook[];
export const filter = createFilter(catalog);
