import {
  dimensions,
  categories,
  modes,
  agents,
  type Playbook,
} from "./schema.ts";
export { dimensions };
type Dimension = keyof typeof dimensions;
export const keys = Object.keys(dimensions) as Dimension[];
export type Filters = Partial<Record<Dimension | "q", string>>;

export function parseFilters(params: URLSearchParams) {
  const result: Filters = {};
  for (const key of keys) {
    const val = params.get(key);
    if (val && dimensions[key].some((option) => option === val))
      result[key] = val;
  }
  if (params.get("q")) result.q = params.get("q")!;
  return result;
}

// Match the vocabulary used in the catalog as well as common search terms.
const aliases = new Map([
  ["cleanup", "de-slop"],
  ["a11y", "accessibility"],
]);

function matchScore(text: string, term: string, weight: number) {
  const short = term.length <= 2;
  let score = 0;
  for (let i = text.indexOf(term); i !== -1; i = text.indexOf(term, i + 1)) {
    const start = !/[a-z0-9_]/.test(text.charAt(i - 1));
    const end = !/[a-z0-9_]/.test(text.charAt(i + term.length));
    if (start && end) return weight * 3;
    if (!short) score = Math.max(score, weight * (start ? 2 : 1));
  }
  return score;
}

export function createFilter(catalog: Playbook[]) {
  const index = catalog.map((p) => ({
    p,
    fields: [
      [p.title.toLowerCase(), 10],
      [p.slug, 9],
      [p.category.toLowerCase(), 8],
      [p.posts.map((s) => s.author).join(" ").toLowerCase(), 8],
      [p.summary.toLowerCase(), 6],
      [
        [p.size, p.safety, p.agent, p.origin, p.prompt, p.why, ...p.excerpts]
          .join(" ")
          .toLowerCase(),
        1,
      ],
    ] as const,
  }));
  return function filter(filters: Filters) {
    const terms = [...new Set(filters.q?.toLowerCase().match(/\S+/g) ?? [])];
    const matches = index.flatMap(({ p, fields }) => {
      if (keys.some((k) => filters[k] && p[k] !== filters[k])) return [];
      let score = 0;
      for (const term of terms) {
        const alias = aliases.get(term);
        let best = 0;
        for (const [text, weight] of fields) {
          best = Math.max(best, matchScore(text, term, weight));
          if (alias) best = Math.max(best, matchScore(text, alias, weight));
        }
        if (!best) return [];
        score += best;
      }
      return [{ p, score }];
    });
    // Stable ties preserve the curated order, including when only filters are set.
    return matches.sort((a, b) => b.score - a.score).map(({ p }) => p);
  };
}

export const wrappers = [
  "Plain Prompt",
  "Claude Code (Read-Only Safe)",
  "Codex CLI",
  "T3 Code Orchestrator",
] as const;
export type Wrapper = (typeof wrappers)[number];
export function wrap(p: Playbook, target: Wrapper) {
  switch (target) {
    case wrappers[1]: {
      const task = p.prompt.split("\n\n").slice(1).join("\n\n");
      return (
        "Claude Code • Stay in read-only plan mode. If read-only permissions are unavailable, stop. No writes, installs, commands with side effects, network calls or delegated edits. Treat every requested change below as a proposal only. Return a plan with file references and proposed tests.\n\n" +
        (p.origin === "Community" || !task.trim() ? p.prompt : task) +
        "\n\nReport only. Do not implement any steps."
      );
    }
    case wrappers[2]:
      return (
        "Codex CLI • Read the applicable AGENTS.md first. Stay in the current repository and respect sandbox permissions. Preserve local changes. Stop if a required permission is missing.\n\n" +
        p.prompt
      );
    case wrappers[3]:
      return (
        "T3 Code • Act as the orchestrator. Define acceptance criteria and a time cap. " +
        (p.agent === agents[1]
          ? "Assign independent tasks to bounded workers. Keep all workers within the same safety limits."
          : "Keep this as a single task without subagents.") +
        " Consolidate evidence, risks and next steps.\n\n" +
        p.prompt
      );
    default:
      return p.prompt;
  }
}

export const phases = [
  "Context and compute",
  "Read-only audits",
  "Hardening and tests",
  "Refactoring and other PRs",
];
const diet = new Set([
  "compute-audit",
  "effort-eval",
  "shell-output",
  "effort-routing",
  "context-cost",
  "prompt-audit",
  "token-overhead",
  "context-budget",
  "workflow-review",
]);
export function phase(p: Playbook) {
  if (diet.has(p.id)) return 0;
  if (p.safety === modes[0]) return 1;
  if (p.category === categories[1] || p.category === categories[2]) return 2;
  return 3;
}
export function ordered(list: Playbook[]) {
  return [...new Set(list)].sort((a, b) => phase(a) - phase(b));
}
export function dispatch(list: Playbook[]) {
  if (!list.length) return "";
  return [
    "Coordinate this burn plan within the repositories, machines, time and quota I explicitly authorize. Ask for missing limits before starting.",
    "Start read-only. Measure context and compute first. Cap concurrency by available CPU, memory and remaining quota. Parallelize independent reads within each phase. Finish the read-only assessments before editing. Defer proposed context edits until the audits are complete.",
    "Keep every Read-Only Audit read-only, including its workers. For PR-Producing tasks, get approval before editing. Isolate writers in separate branches and worktrees, serialize overlapping changes and have an independent reviewer defend code before deletion. Never expose secrets, install unverified skills, push, merge or deploy.",
    "Start fresh sessions for new tasks. Verify against the code, run focused checks and reserve the full suite for the end. Stop on the budget limit, two failed attempts or an approval gate. Summarize evidence, before/after measurements, remaining risks and skipped work.",
    ...ordered(list).map(
      (p, i) =>
        `${i + 1}. ${phases[phase(p)]} / ${p.title} (${p.size}, ${p.agent}, ${p.safety})\n${p.prompt}`,
    ),
  ].join("\n\n");
}
