import {
  agents,
  categories,
  dimensions,
  modes,
  origins,
  sizes,
  type CompactPlaybook,
  type Entry,
  type Playbook,
} from "./types.ts";

export {
  agents,
  categories,
  dimensions,
  fromCompactPlaybook,
  modes,
  origins,
  sizes,
  type BrowserPlaybook,
  type CompactCatalogData,
  type CompactPlaybook,
  type CompactPost,
  type Entry,
  type Playbook,
  type Post,
  type Submission,
} from "./types.ts";

// Only include Community links reviewed for the catalog's source count.
const reviewedPosts = /*#__PURE__*/ new Set([
  "https://x.com/markomarinovic/status/2136861596882231364",
  "https://x.com/makisuo/status/2137158693229900199",
  "https://x.com/nachoiacovino/status/2137254353404903558",
]);

export function countVerifiedSources(items: readonly Playbook[]) {
  return new Set(
    items.flatMap((p) =>
      p.origin === "X adaptation" ||
      (p.origin === "Community" && p.sourceUrl && reviewedPosts.has(p.sourceUrl))
        ? [p.sourceUrl]
        : [],
    ),
  ).size;
}

export function toCompactPlaybook(p: Playbook): CompactPlaybook {
  const row: CompactPlaybook = [
    p.slug,
    p.title,
    p.summary,
    p.prompt,
    categories.indexOf(p.category),
    sizes.indexOf(p.size),
    modes.indexOf(p.safety),
    agents.indexOf(p.agent),
    origins.indexOf(p.origin),
    p.posts.map((s) => [s.author, s.url ?? "", s.date ?? "", s.engagement ?? ""]),
  ];
  if (p.why || p.excerpts.length) {
    row.push(p.why ?? "");
    if (p.excerpts.length) row.push(p.excerpts);
  }
  return row;
}

export function toPlaybook(entry: Entry): Playbook {
  if (entry.origin !== "Community") return { ...entry, id: entry.slug };
  return {
    ...entry,
    id: entry.slug,
    refs: [],
    excerpts: [],
    posts: [
      {
        author: entry.authorHandle,
        ...(entry.sourceUrl && { url: entry.sourceUrl }),
        date: entry.date ?? null,
        engagement: entry.engagement ?? null,
      },
    ],
  };
}

const nonempty = (s: unknown): s is string =>
  typeof s === "string" && s.trim().length > 0;
const object = (x: unknown): x is Record<string, unknown> =>
  !!x && typeof x === "object" && !Array.isArray(x);
// URL normalizes alternate IPv4 spellings and compresses IPv6 before this check.
function publicHost(hostname: string) {
  const host = hostname.replace(/\.$/, "");
  if (!host || host.startsWith(".") || host.endsWith(".") || host.includes(".."))
    return false;
  if (host.startsWith("[")) {
    // Only accept global unicast literals. This also excludes IPv4-mapped addresses.
    return /^\[[23][\da-f]{3}:/.test(host) && !host.startsWith("[2001:db8:");
  }
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    const [a, b] = host.split(".").map(Number);
    return !(
      a === 0 ||
      a === 10 ||
      a === 127 ||
      a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19))
    );
  }
  return host.includes(".") && !/\.(localhost|local|internal)$/.test(host);
}

function sourceUrl(s: unknown) {
  if (
    !nonempty(s) ||
    !/^https:\/\/[^/]/.test(s) ||
    /[\s\\<>"\x00-\x1f]/.test(s) ||
    !URL.canParse(s)
  )
    return false;
  const url = new URL(s);
  return publicHost(url.hostname) && !url.username && !url.password;
}
function validPost(p: unknown) {
  return (
    object(p) &&
    Object.keys(p).length === 4 &&
    nonempty(p.author) &&
    /^@\w+$/.test(p.author) &&
    nonempty(p.url) &&
    /^https:\/\/x\.com\/\w+\/status\/\d+$/.test(p.url) &&
    p.author === "@" + p.url.split("/")[3] &&
    ((p.date === null && p.engagement === null) ||
      (nonempty(p.date) &&
        /^\d{4}-\d\d-\d\d$/.test(p.date) &&
        nonempty(p.engagement)))
  );
}
const risky =
  /\b(?:curl|wget)\b[^|]*\|\s*(?:sudo\s+)?(?:\/(?:usr\/)?bin\/)?(?:ba|da|z|k)?sh\b|\b(?:npx|pnpx|bunx)\s+(?:-\S+\s+)*skills(?:@\S+)?\s+(?:find|add)\b/i;
export function validateEntry(
  value: unknown,
  filename: string,
  taken: ReadonlySet<string>,
): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!object(value)) return { entry: "Expected a JSON object." };
  const p = value;
  const snapshot =
    p.origin === "X adaptation" || p.origin === "Personal HQ Playbook";
  const allowed = [
    "slug",
    "origin",
    "title",
    "summary",
    "prompt",
    ...Object.keys(dimensions),
  ];
  if (!snapshot && p.origin !== "Community")
    errors.origin = "Choose a valid origin.";
  if (
    !nonempty(p.slug) ||
    !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(p.slug) ||
    p.slug.length > 80 ||
    p.slug === "content"
  )
    errors.slug =
      "Use a short lowercase slug with letters, digits and hyphens.";
  else if (taken.has(p.slug))
    errors.slug = "That slug is already in the catalog.";
  else if (filename !== p.slug + ".json")
    errors.slug = "The slug must match the filename.";
  for (const [key, name] of Object.entries({
    title: "a title",
    summary: "a summary",
    prompt: "the full prompt",
  }))
    if (!nonempty(p[key])) errors[key] = "Add " + name + ".";
  for (const [key, max] of Object.entries({
    title: 120,
    summary: 320,
    prompt: 20_000,
  })) {
    const text = p[key];
    if (typeof text === "string" && text.length > max)
      errors[key] = "Keep the " + key + " to " + max + " characters or fewer.";
  }
  for (const [key, values] of Object.entries(dimensions))
    if (!values.some((v) => v === p[key]))
      errors[key] = "Choose a valid " + key + ".";
  if (p.origin !== "Personal HQ Playbook") {
    allowed.push("sourceUrl", "authorHandle");
    if ((p.origin !== "Community" || "sourceUrl" in p) && !sourceUrl(p.sourceUrl))
      errors.sourceUrl = "Use a public HTTPS source URL.";
    if (!nonempty(p.authorHandle) || !/^@[\w.-]{1,64}$/.test(p.authorHandle))
      errors.authorHandle = "Add an author handle starting with @.";
  }
  if (p.origin === "Community") {
    allowed.push("date", "engagement");
    if (
      "date" in p &&
      (!nonempty(p.date) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(p.date) ||
        !Number.isFinite(Date.parse(p.date)) ||
        new Date(p.date).toISOString().slice(0, 10) !== p.date)
    )
      errors.date = "Use a valid date in YYYY-MM-DD format.";
    if (
      "engagement" in p &&
      (!nonempty(p.engagement) ||
        p.engagement.length > 160 ||
        /[\x00-\x1f]/.test(p.engagement))
    )
      errors.engagement = "Use one line of engagement text up to 160 characters.";
  }
  if (snapshot) {
    allowed.push("order", "why", "posts", "refs", "excerpts");
    if (!Number.isSafeInteger(p.order) || Number(p.order) < 1)
      errors.order = "Invalid catalog order.";
    if (!nonempty(p.why)) errors.why = "Explain the lasting benefit.";
    if (
      !Array.isArray(p.refs) ||
      !p.refs.length ||
      !p.refs.every((r) => nonempty(r) && /^\d+\.\d+$/.test(r))
    )
      errors.refs = "Missing research references.";
    if (!Array.isArray(p.excerpts) || !p.excerpts.every(nonempty))
      errors.excerpts = "Invalid source excerpts.";
    if (
      !Array.isArray(p.posts) ||
      !p.posts.every(validPost) ||
      (p.origin === "X adaptation"
        ? !p.posts[0]?.date ||
          p.posts[0].url !== p.sourceUrl ||
          p.posts[0].author !== p.authorHandle
        : p.posts.length > 0)
    )
      errors.posts = "Check the original post credits and primary source.";
  }
  const extra = Object.keys(p).filter((k) => !allowed.includes(k));
  if (extra.length) errors.fields = "Unknown fields: " + extra.join(", ");
  for (const [key, v] of Object.entries(p)) {
    if (
      allowed.includes(key) &&
      risky.test(typeof v === "string" ? v : JSON.stringify(v))
    )
      errors[key] =
        "Remove shell installers and commands that find or install skills.";
  }
  return errors;
}
