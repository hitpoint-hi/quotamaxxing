import data from "./catalog.generated.json" with { type: "json" };
import { createFilter } from "./engine.ts";
import { countVerifiedSources, type Playbook } from "./schema.ts";
export { categories, sizes, modes, agents, type Playbook } from "./schema.ts";
export const catalog = data as Playbook[];
export const filter = createFilter(catalog);
export const verifiedSourceCount = countVerifiedSources(catalog);

export function isSharedThread(url: string) {
  return /^https:\/\/x\.com\/\w+\/status\/\d+/.test(url) &&
    catalog.filter((p) => p.posts.some((post) => post.url === url)).length > 1;
}
