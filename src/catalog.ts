import data from "./catalog.generated.json" with { type: "json" };
import { createFilter } from "./engine.ts";
import type { Playbook } from "./schema.ts";
export { categories, sizes, modes, agents, type Playbook } from "./schema.ts";
export const catalog = data as Playbook[];
export const filter = createFilter(catalog);

// Only include Community links reviewed for the catalog's source count.
const reviewedPosts = new Set([
  "https://x.com/markomarinovic/status/2136861596882231364",
  "https://x.com/makisuo/status/2137158693229900199",
  "https://x.com/nachoiacovino/status/2137254353404903558",
]);
export const verifiedSourceCount = new Set(
  catalog.flatMap((p) =>
    p.origin === "X adaptation" ||
    (p.origin === "Community" && reviewedPosts.has(p.sourceUrl))
      ? [p.sourceUrl]
      : [],
  ),
).size;
