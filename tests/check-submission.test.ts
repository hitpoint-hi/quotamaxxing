import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";

test("PR scope uses the merge's first parent when the base has advanced", (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "quotamaxxing-pr-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd, encoding: "utf8", stdio: "pipe" }).trim();
  git("init", "-b", "main");
  git("config", "user.name", "Test");
  git("config", "user.email", "test@example.org");
  git("config", "commit.gpgsign", "false");
  git("commit", "--allow-empty", "-m", "Initial");
  const base = git("rev-parse", "HEAD");
  const check = () =>
    execFileSync(process.execPath, [resolve("scripts/check-submission.ts")], {
      cwd,
      env: { ...process.env, BASE_SHA: base },
      stdio: "pipe",
    });
  git("checkout", "-b", "submission");
  mkdirSync(join(cwd, "playbooks"));
  writeFileSync(join(cwd, "playbooks/example.json"), '{"origin":"Community"}');
  git("add", "playbooks/example.json");
  git("commit", "-m", "Submit one file");
  check();
  git("checkout", "main");
  writeFileSync(join(cwd, "README.md"), "Unrelated base change");
  git("add", "README.md");
  git("commit", "-m", "Advance main");
  git("merge", "--no-ff", "submission", "-m", "Check submission");
  check();
  git("commit", "--allow-empty", "-m", "Non-merge checkout");
  assert.throws(check, /Submit one new/);
});
