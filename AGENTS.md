# QuotaMaxxing

QuotaMaxxing is a static catalog of coding playbooks built with React 19 and Vite.
Cloudflare Pages automatically deploys `main` to https://quotamaxxing.dev.

## Local checks

Use Node 22.18 or newer. Run `npm ci`, then run all four checks in order.

```sh
npm run validate
npm run typecheck
npm test
npm run build
```

The build regenerates `src/catalog.generated.json`, the tracked `index.html`,
`public/prompts.json` and `public/llms*.txt`. Edit the sources in `playbooks/`
or the generator in `scripts/generate.ts`. A clean checkout must still have
a clean `git status` after the build.

Vite copies `public/_headers` to `dist/_headers`. Preserve
`Content-Type: text/plain; charset=utf-8` for `/llms.txt`, `/llms-full.txt`,
`/agent.md` and `/playbooks/*`.
Use `.agents/skills/verify/SKILL.md` for browser, UI, routing, generator, `/submit` and feed checks against a local production build.

## Community submissions

- Add only one new `playbooks/<slug>.json`. Keep generated files out of the PR.
- Match `slug` to the filename stem. Use unique lowercase words or digits joined by hyphens.
- Set `origin: "Community"` and credit the author via `authorHandle` starting with `@`.
- Include `title`, `summary` and `prompt`. Use the exact `category`, `size`, `safety` and `agent` options in `src/schema.ts`.
- Use a public HTTPS `sourceUrl` or omit it for your own unpublished prompt.
- Optional `date` must be a valid `YYYY-MM-DD`. Report only observed counts in `engagement`. Omit unknown counts and never fabricate them.
- Exclude shell installers such as `curl | sh` and skill discovery or installation commands such as `npx skills find` and `npx skills add`.
- Show the owner the file and check results before publishing. Wait for approval.

## Pull requests

Use a GitHub noreply address for both author and committer. Keep secrets, private data and workplace references out of commits and PRs.
Never push directly to `main`. Require green `validate` and `Cloudflare Pages` checks and a blind cross-provider approval for the exact PR head SHA before merging.
Repeat the review whenever the head changes.
