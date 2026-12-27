import { REPO_URL } from "./config.ts";
import { validateEntry, type Submission } from "./schema.ts";

export function normalizeHandle(value: string) {
  const handle = value.trim();
  return handle && !handle.startsWith("@") ? "@" + handle : handle;
}

export function slugify(title: string) {
  return title
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 80)
    .replace(/^-|-$/g, "");
}

export function prepareSubmission(
  entry: Submission,
  taken: ReadonlySet<string>,
) {
  const filename = entry.slug + ".json";
  const errors = validateEntry(entry, filename, taken);
  if (Object.keys(errors).length) return { errors };
  const path = "playbooks/" + filename;
  const json = JSON.stringify(entry, null, 2) + "\n";
  const editor = REPO_URL + "/new/main?filename=" + path;
  const issue =
    REPO_URL +
    "/issues/new?" +
    new URLSearchParams({
      title: "Playbook proposal · " + entry.title.slice(0, 100),
    });
  const prUrl = editor + "&" + new URLSearchParams({ value: json });
  const body =
    "Please review `" + path + "`.\n\n    " + json.split("\n").join("\n    ");
  const issueUrl = issue + "&" + new URLSearchParams({ body });
  const limit = 5500;
  return {
    errors,
    output: {
      json,
      path,
      pr: prUrl.length > limit ? editor : prUrl,
      issue: issueUrl.length > limit ? issue : issueUrl,
      pastePR: prUrl.length > limit,
      pasteIssue: issueUrl.length > limit,
    },
  };
}

export async function copyForPaste(
  href: string,
  json: string,
  copy: (text: string) => Promise<void>,
) {
  try {
    await copy(json);
    return { href, copied: true };
  } catch {
    return { href, copied: false };
  }
}
