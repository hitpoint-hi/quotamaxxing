import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test, { type TestContext } from "node:test";

function repository(t: TestContext) {
  const cwd = mkdtempSync(join(tmpdir(), "quotamaxxing-pr-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd, encoding: "utf8", stdio: "pipe" }).trim();
  git("init", "-b", "main");
  git("config", "user.name", "Test");
  git("config", "user.email", "test@example.org");
  git("config", "commit.gpgsign", "false");
  mkdirSync(join(cwd, "playbooks"));
  const check = (base: string, batch = false) =>
    execFileSync(process.execPath, [resolve("scripts/check-submission.ts")], {
      cwd,
      env: { ...process.env, BASE_SHA: base, ALLOW_BATCH: String(batch) },
      stdio: "pipe",
    });
  return { cwd, git, check };
}

test("PR scope uses the merge's first parent when the base has advanced", (t) => {
  const { cwd, git, check } = repository(t);
  git("commit", "--allow-empty", "-m", "Initial");
  const base = git("rev-parse", "HEAD");
  git("checkout", "-b", "submission");
  const original = {
    origin: "Community", slug: "example", title: "Example", authorHandle: "@example",
    category: "Docs & Context Diet", size: "15m Quick Win", safety: "Read-Only Audit",
    agent: "Single Prompt", summary: "Check docs.", prompt: "Read the README.",
  };
  const file = join(cwd, "playbooks/example.json");
  writeFileSync(file, JSON.stringify(original));
  git("add", "playbooks/example.json");
  git("commit", "-m", "Submit one file");
  check(base);
  writeFileSync(file, JSON.stringify({ ...original, sourceUrl: "http://example.org" }));
  assert.throws(() => check(base), /public HTTPS/);
  writeFileSync(file, JSON.stringify(original));
  git("checkout", "main");
  writeFileSync(join(cwd, "README.md"), "Unrelated base change");
  git("add", "README.md");
  git("commit", "-m", "Advance main");
  git("merge", "--no-ff", "submission", "-m", "Check submission");
  check(base);
  git("commit", "--allow-empty", "-m", "Non-merge checkout");
  assert.throws(() => check(base), /Submit one new/);
});

test("only maintainer batches can update Community and secondary post metrics", (t) => {
  const { cwd, git, check } = repository(t);
  const write = (name: string, entry: object) =>
    writeFileSync(join(cwd, "playbooks", name + ".json"), JSON.stringify(entry));
  const community = { origin: "Community", prompt: "Read only." };
  const primary = { date: "2026-12-26", engagement: "47 likes" };
  const secondary = { date: null, engagement: null };
  const snapshot = { origin: "X adaptation", posts: [primary, secondary] };
  write("example", community);
  write("snapshot", snapshot);
  git("add", "playbooks");
  git("commit", "-m", "Initial");
  const base = git("rev-parse", "HEAD");
  write("example", { ...community, ...primary });
  write("snapshot", { ...snapshot, posts: [primary, primary] });
  git("commit", "-am", "Backfill");
  check(base, true);
  assert.throws(() => check(base), /Submit one new/);
  write("snapshot", { ...snapshot, posts: [secondary, primary] });
  git("commit", "-am", "Change primary");
  assert.throws(() => check(base, true), /only update source metrics/);
  write("snapshot", snapshot);
  write("example", { ...community, prompt: "Changed." });
  git("commit", "-am", "Change prompt");
  assert.throws(() => check(base, true), /only update source metrics/);
});
