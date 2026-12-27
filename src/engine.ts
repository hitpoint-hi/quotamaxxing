import {
  dimensions,
  categories,
  modes,
  agents,
  type Playbook,
} from "./schema.ts";
export { dimensions };
export type Dimension = keyof typeof dimensions;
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

export function createFilter(catalog: Playbook[]) {
  const searchIndex = new Map(
    catalog.map((p) => [
      p.id,
      [
        p.title,
        p.summary,
        p.category,
        p.size,
        p.safety,
        p.agent,
        p.prompt,
        p.origin,
        p.why,
        ...p.posts.map((s) => s.author),
        ...p.excerpts,
      ]
        .join(" ")
        .toLowerCase(),
    ]),
  );
  return function filter(filters: Filters) {
    const words = (filters.q ?? "").trim().toLowerCase().split(/\s+/);
    return catalog.filter(
      (p) =>
        keys.every((k) => !filters[k] || p[k] === filters[k]) &&
        words.every((word) => searchIndex.get(p.id)!.includes(word)),
    );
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
