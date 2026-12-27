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
if (import.meta.main) {
  // A rerun may check out a merge whose first parent is newer than the event base.
  const merge =
    spawnSync("git", ["rev-parse", "--verify", "HEAD^2"], {
      stdio: "ignore",
    }).status === 0;
  const base = merge ? "HEAD^1" : process.env.BASE_SHA;
  if (!base || (!merge && !/^[a-f0-9]{40}$/.test(base)))
    throw Error("Expected PR base SHA.");
  const path = submissionPath(
    execFileSync(
      "git",
      ["diff", "--no-renames", "--name-status", "-z", base, "HEAD"],
      { encoding: "utf8" },
    ),
  );
  if (
    path &&
    (!lstatSync(path).isFile() ||
      JSON.parse(readFileSync(path, "utf8")).origin !== "Community")
  )
    throw Error("Submit a regular JSON file with origin Community.");
}
