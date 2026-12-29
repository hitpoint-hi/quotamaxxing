import { readFileSync, readdirSync } from "node:fs";
import { basename, join } from "node:path";
import { validateEntry, type Entry } from "../src/schema.ts";

export function loadEntry(path: string, taken: ReadonlySet<string> = new Set()): Entry {
  const entry = JSON.parse(readFileSync(path, "utf8"));
  const issues = validateEntry(entry, basename(path), taken);
  const messages = Object.entries(issues).map(([key, message]) => key + ": " + message);
  if (messages.length) throw Error(messages.join("\n"));
  return entry;
}

export function loadEntries() {
  const dir = join(import.meta.dirname, "../playbooks");
  const slugs = new Set<string>();
  const entries: Entry[] = [];
  const errors: string[] = [];
  for (const file of readdirSync(dir, { withFileTypes: true })) {
    const name = file.name;
    if (!file.isFile() || !name.endsWith(".json")) {
      errors.push(name + " is not a regular playbook JSON file.");
      continue;
    }
    try {
      const entry = loadEntry(join(dir, name), slugs);
      entries.push(entry);
      slugs.add(entry.slug);
    } catch (e) {
      errors.push(name + ": " + String(e));
    }
  }
  if (errors.length) throw Error(errors.join("\n"));
  if (!entries.length) throw Error("Empty playbook catalog.");
  const rank = (p: Entry) => (p.origin === "Community" ? Infinity : p.order);
  return entries.sort(
    (a, b) => rank(a) - rank(b) || a.slug.localeCompare(b.slug, "en"),
  );
}
if (import.meta.main)
  console.log("Validated", loadEntries().length, "playbooks.");
