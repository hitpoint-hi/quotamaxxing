import assert from "node:assert/strict";
import { prepareDraft } from "../src/Submit.tsx";
import { restorePlan } from "../src/main.tsx";
import type { Submission } from "../src/schema.ts";

// Loaded through Vite so these checks exercise the TSX used by the browser.
export function checkDraftAndPlan() {
  const original: Submission = {
    origin: "Community",
    slug: "check-guide",
    title: "Check guide",
    category: "Docs & Context Diet",
    size: "15m Quick Win",
    safety: "Read-Only Audit",
    agent: "Single Prompt",
    summary: "Find stale links.",
    prompt: "Read the guide and report broken links.",
    authorHandle: "example",
  };
  for (const sourceUrl of [
    " ",
    "https://example@example.org/guide",
    "https://%65xample%40site@example.org/guide",
    "https://example.org/guide\nprivate",
    "http://example.org/guide",
  ]) {
    assert.equal(prepareDraft({ ...original, sourceUrl }).output, undefined);
  }
  const { output } = prepareDraft({ ...original, sourceUrl: "" });
  assert.ok(output);
  assert.deepEqual(JSON.parse(output.json), { ...original, authorHandle: "@example" });
  const sourceUrl = "https://example.org/guide";
  assert.ok(prepareDraft({ ...original, sourceUrl }).output?.json.includes(sourceUrl));

  // Only known IDs can restore a prompt. Ignore injected text and stale IDs.
  const saved = JSON.stringify([
    { id: "slop-audit", prompt: "private draft" },
    "private draft",
    "slop-audit",
    "slop-audit",
  ]);
  assert.deepEqual(restorePlan(saved).map((p) => p.id), ["slop-audit"]);
  assert.doesNotMatch(JSON.stringify(restorePlan(saved)), /private draft/);
  assert.deepEqual(restorePlan("invalid JSON"), []);
}
