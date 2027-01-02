export const categories = [
  "Code Cleanup & Slop",
  "Hardening & Security",
  "Tests & Regressions",
  "UI/UX & De-Slop",
  "Perf, CI & SEO",
  "Docs & Context Diet",
  "PoCs & Side Quests",
  "Overnight & Meta",
] as const;
export const sizes = [
  "15m Quick Win",
  "1h Deep Audit",
  "Overnight Swarm",
] as const;
export const modes = ["Read-Only Audit", "PR-Producing"] as const;
export const agents = ["Single Prompt", "Multi-Agent"] as const;

export const dimensions = {
  category: categories,
  size: sizes,
  safety: modes,
  agent: agents,
};

type Fields = {
  [K in keyof typeof dimensions]: (typeof dimensions)[K][number];
} & {
  slug: string;
  title: string;
  summary: string;
  prompt: string;
};
type Source = { authorHandle: string; sourceUrl: string };
export type Post = {
  author: string;
  url?: string;
  date: string | null;
  engagement: string | null;
};
type Snapshot = {
  why: string;
  refs: string[];
  posts: (Post & { url: string })[];
  excerpts: string[];
  order: number;
};
export type Submission = Fields & {
  authorHandle: string;
  sourceUrl?: string;
  origin: "Community";
  date?: string;
  engagement?: string;
};
export type Entry =
  | Submission
  | (Fields &
      Snapshot &
      (
        | ({ origin: "X adaptation" } & Source)
        | { origin: "Personal HQ Playbook" }
      ));
export type Playbook = Entry & {
  id: string;
  why?: string;
  refs: string[];
  posts: Post[];
  excerpts: string[];
};

export const origins = [
  "X adaptation",
  "Community",
  "Personal HQ Playbook",
] as const;

export type BrowserPlaybook = Fields & {
  id: string;
  origin: (typeof origins)[number];
  posts: Post[];
  why?: string;
  excerpts: string[];
  authorHandle?: string;
  sourceUrl?: string;
  date?: string;
  engagement?: string;
};

export type CompactPost = [
  author: string,
  url: string,
  date: string,
  engagement: string,
];
export type CompactPlaybook = [
  slug: string,
  title: string,
  summary: string,
  prompt: string,
  category: number,
  size: number,
  safety: number,
  agent: number,
  origin: number,
  posts: CompactPost[],
  why?: string,
  excerpts?: string[],
];

export type CompactCatalogData = {
  verifiedSourceCount: number;
  items: CompactPlaybook[];
};

export function fromCompactPlaybook(row: CompactPlaybook): BrowserPlaybook {
  const [
    slug,
    title,
    summary,
    prompt,
    categoryIdx,
    sizeIdx,
    safetyIdx,
    agentIdx,
    originIdx,
    rawPosts,
    why,
    excerpts,
  ] = row;
  const origin = origins[originIdx];
  const posts: Post[] = rawPosts.map(([author, url, date, engagement]) => ({
    author,
    ...(url ? { url } : {}),
    date: date || null,
    engagement: engagement || null,
  }));
  const base: BrowserPlaybook = {
    id: slug,
    slug,
    title,
    summary,
    prompt,
    category: categories[categoryIdx],
    size: sizes[sizeIdx],
    safety: modes[safetyIdx],
    agent: agents[agentIdx],
    origin,
    posts,
    excerpts: excerpts ?? [],
    ...(why ? { why } : {}),
  };
  if (origin === "Personal HQ Playbook") return base;
  const primary = posts[0];
  return {
    ...base,
    authorHandle: primary?.author ?? "",
    ...(primary?.url ? { sourceUrl: primary.url } : {}),
    ...(primary?.date ? { date: primary.date } : {}),
    ...(primary?.engagement ? { engagement: primary.engagement } : {}),
  };
}
