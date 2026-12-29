# Share a playbook

Open the [submission form](https://quotamaxxing.dev/submit). Describe one task, estimate how long it takes and explain what the agent should return. Include the author's X or GitHub handle. For your own unpublished prompt, omit `sourceUrl`. Otherwise, provide a public HTTPS link. Keep secrets, private code and personal information out of the form.

Choose **Open PR on GitHub** to open the file editor in [hitpoint-hi/quotamaxxing](https://github.com/hitpoint-hi/quotamaxxing). Review the JSON, save it to a new branch and propose a pull request. GitHub may ask you to sign in or fork first. For long prompts, copy the JSON and paste it into the blank editor. You can also open an issue and paste the JSON there. The links prepare drafts. You decide when to submit.

## From a checkout

Use Node 22.18 or newer and run `npm ci`. Copy the JSON from the form or use this example. Add exactly one new file named `playbooks/<slug>.json`.

```json
{
  "slug": "check-doc-links",
  "origin": "Community",
  "title": "Check local documentation links",
  "category": "Docs & Context Diet",
  "size": "15m Quick Win",
  "safety": "Read-Only Audit",
  "agent": "Single Prompt",
  "summary": "Find relative links that no longer resolve.",
  "prompt": "Read the README and check relative links against tracked files. Report broken links with line numbers. Make no changes.",
  "authorHandle": "@example",
  "sourceUrl": "https://example.org/playbook"
}
```

Use the exact options from the form or [schema](src/schema.ts). Choose a unique lowercase slug with hyphens. Keep audits read-only. For changes, require approval, verification and an independent check before deleting code. Limit the title to 120 characters, the summary to 320 and the prompt to 20,000. Avoid remote installers and commands that find or install skills.

Run `npm run validate && npm run typecheck && npm test && npm run build`. Stage only the new JSON. The build regenerates the app data, HTML index and agent files. Keep generated files and unrelated edits out of the PR.

Agents should show the proposed file and check results to the owner. Wait for approval before publishing. Maintainers review source, credit and instructions before merging. CI never merges submissions.
