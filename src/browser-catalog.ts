import data from "./catalog-browser.generated.json" with { type: "json" };
import { createFilter } from "./engine.ts";
import {
  fromCompactPlaybook,
  type BrowserPlaybook,
  type CompactCatalogData,
} from "./types.ts";

const parsed = data as CompactCatalogData;
export const catalog: BrowserPlaybook[] = parsed.items.map(fromCompactPlaybook);
export const filter = createFilter(catalog);
export const verifiedSourceCount = parsed.verifiedSourceCount;

let threadCounts: Map<string, number> | undefined;
export function isSharedThread(url: string) {
  if (!/^https:\/\/x\.com\/\w+\/status\/\d+/.test(url)) return false;
  if (!threadCounts) {
    threadCounts = new Map();
    for (const p of catalog) {
      const seen = new Set<string>();
      for (const post of p.posts) {
        if (post.url && !seen.has(post.url)) {
          seen.add(post.url);
          threadCounts.set(post.url, (threadCounts.get(post.url) ?? 0) + 1);
        }
      }
    }
  }
  return (threadCounts.get(url) ?? 0) > 1;
}
