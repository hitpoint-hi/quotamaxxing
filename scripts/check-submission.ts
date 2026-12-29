import { execFileSync, spawnSync } from "node:child_process";
import { lstatSync, readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import type { Entry } from "../src/schema.ts";
import { loadEntry } from "./validate.ts";

const playbookPath = /^playbooks\/[a-z0-9-]+\.json$/;

export function submissionPath(diff: string) {
  const fields = diff.split("\0");
  const paths = fields.filter((_, i) => i % 2 === 1);
  if (!paths.some((path) => path.startsWith("playbooks/"))) return;
  if (
    paths.length !== 1 ||
    fields[0] !== "A" ||
    !playbookPath.test(paths[0])
  )
    throw Error(
      "Submit one new playbooks/<slug>.json file with no other changes.",
    );
  return paths[0];
}
// Only Community metadata and secondary X post metrics may change in place.
// The catalog validator checks the new values separately.
function withoutMetrics(entry: Entry) {
  if (entry.origin === "Community") {
    const { date, engagement, ...rest } = entry;
    return rest;
  }
  if (entry.origin !== "X adaptation") throw Error("Unexpected playbook edit.");
  return {
    ...entry,
    posts: entry.posts.map((post, i) => {
      if (!i) return post;
      const { date, engagement, ...rest } = post;
      return rest;
    }),
  };
}

export function submissionPaths(diff: string, batch: boolean, base?: string) {
  if (!batch) {
    const path = submissionPath(diff);
    return path ? [path] : [];
  }
  const fields = diff.split("\0");
  const paths: string[] = [];
  for (let i = 0; i < fields.length - 1; i += 2) {
    const file = fields[i + 1];
    if (base && fields[i] === "M" && playbookPath.test(file)) {
      if (!lstatSync(file).isFile()) throw Error("Expected a regular file.");
      const before = execFileSync("git", ["show", base + ":" + file], {
        encoding: "utf8",
      });
      if (
        !isDeepStrictEqual(
          withoutMetrics(JSON.parse(before)),
          withoutMetrics(JSON.parse(readFileSync(file, "utf8"))),
        )
      )
        throw Error("Existing playbooks may only update source metrics.");
      continue;
    }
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
    base,
  );
  for (const path of paths) {
    if (
      !lstatSync(path).isFile() ||
      loadEntry(path).origin !== "Community"
    )
      throw Error("Submit a regular JSON file with origin Community.");
  }
}
