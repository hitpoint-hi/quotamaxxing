import { execFileSync, spawnSync } from "node:child_process";
import { lstatSync, readFileSync } from "node:fs";

export function submissionPath(diff: string) {
  const fields = diff.split("\0");
  const paths = fields.filter((_, i) => i % 2 === 1);
  if (!paths.some((path) => path.startsWith("playbooks/"))) return;
  if (
    paths.length !== 1 ||
    fields[0] !== "A" ||
    !/^playbooks\/[a-z0-9-]+\.json$/.test(paths[0])
  )
    throw Error(
      "Submit one new playbooks/<slug>.json file with no other changes.",
    );
  return paths[0];
}
// Maintainer batches may include supporting edits. Check every playbook
// with the same addition-only rule used for individual submissions.
export function submissionPaths(diff: string, batch: boolean) {
  if (!batch) {
    const path = submissionPath(diff);
    return path ? [path] : [];
  }
  const fields = diff.split("\0");
  const paths: string[] = [];
  for (let i = 0; i < fields.length - 1; i += 2) {
    const path = submissionPath(`${fields[i]}\0${fields[i + 1]}\0`);
    if (path) paths.push(path);
  }
  return paths;
}
if (import.meta.main) {
  // A rerun may check out a merge whose first parent is newer than the event base.
  const merge =
    spawnSync("git", ["rev-parse", "--verify", "HEAD^2"], {
      stdio: "ignore",
    }).status === 0;
  const base = merge ? "HEAD^1" : process.env.BASE_SHA;
  if (!base || (!merge && !/^[a-f0-9]{40}$/.test(base)))
    throw Error("Expected PR base SHA.");
  const paths = submissionPaths(
    execFileSync(
      "git",
      ["diff", "--no-renames", "--name-status", "-z", base, "HEAD"],
      { encoding: "utf8" },
    ),
    process.env.ALLOW_BATCH === "true",
  );
  for (const path of paths) {
    if (
      !lstatSync(path).isFile() ||
      JSON.parse(readFileSync(path, "utf8")).origin !== "Community"
    )
      throw Error("Submit a regular JSON file with origin Community.");
  }
}
