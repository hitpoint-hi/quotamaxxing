import { categories, modes, type BrowserPlaybook } from "./types.ts";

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
export function phase(p: BrowserPlaybook) {
  if (diet.has(p.id)) return 0;
  if (p.safety === modes[0]) return 1;
  if (p.category === categories[1] || p.category === categories[2]) return 2;
  return 3;
}
export function ordered<T extends BrowserPlaybook>(list: T[]): T[] {
  return [...new Set(list)].sort((a, b) => phase(a) - phase(b));
}
export function dispatch(list: BrowserPlaybook[]) {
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
