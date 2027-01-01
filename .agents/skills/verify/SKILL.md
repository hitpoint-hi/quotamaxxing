---
name: verify
description: Verify QuotaMaxxing in a browser against a local production build (dist/) using scripts/serve.mjs and Playwright or agent-browser. Use after UI, routing, deep-link, search, /submit, generator, CSS or feed changes, or to capture visual proof. Never deploys to production.
---

# Verify the production build locally

Run the blocks in order in one fresh Bash session at the repo root.
Confirm Node >= 22.18 with `node -v`. If Chromium is missing, run
`npx playwright-core install chromium` after installing dependencies.

```bash
set -euo pipefail
node -v
git rev-parse HEAD
before=$(git status --porcelain -uall)
test -d node_modules || npm ci
npm run validate
npm run typecheck
npm test
npm run build
git status --porcelain -uall
test "$(git status --porcelain -uall)" = "$before"
```

## Serve dist/ on port 5199 and run Playwright

```bash
VERIFY_DIR="$(mktemp -d /tmp/quotamaxxing-verify-XXXXXX)"
echo "$VERIFY_DIR"
ORIGIN="http://127.0.0.1:5199"
PORT=5199 HOST=127.0.0.1 node scripts/serve.mjs >"$VERIFY_DIR/server.log" 2>&1 & SERVER_PID=$!
trap 'kill "$SERVER_PID" 2>/dev/null || true' EXIT
for attempt in {1..50}; do
  sleep 0.2
  kill -0 "$SERVER_PID" || { cat "$VERIFY_DIR/server.log"; exit 1; }
  code=$(curl -s --max-time 2 -o /dev/null -w '%{http_code}' "$ORIGIN/" || true)
  [[ $code == 200 ]] && break
done
[[ $code == 200 ]] || { cat "$VERIFY_DIR/server.log"; exit 1; }
ORIGIN="http://127.0.0.1:5199" SCREENSHOTS="$VERIFY_DIR" npm run test:browser
```

Require exit 0 from `tests/browser.mjs`.

- Catalog in both themes at 1440×900, 1280×800, 390×844 and 320×640.
  Also check light at 900×560 and 375×812, and dark at 1024×768.
- Expect 0 console or page errors, 0px horizontal overflow and computed
  `font-variant-numeric: tabular-nums` on `body`. Checked mobile tap targets
  must be >= 44×44px. Require 0 WCAG 2.1 A/AA violations in the
  `@axe-core/playwright` scans.
- On `/`, check search, Run Mode and the tool hint for `claude ui audit`.
  Unit tests also cover `codex`. Open `/#<slug>` with `slop-audit`. Check the
  summary and quick actions above the prompt. Escape restores focus to
  View Full when opened from a card. Dismiss the `/#unknown-slug` notice.
- On `/submit`, the empty Burn Plan's "Browse playbooks" link returns to `/`.
  The error list stays hidden until the title loses focus. Check 1440×940 in
  both themes, 375×812 in light and 390×844 and 320×640 in dark.

## Check feed headers

Playwright checks the five text feeds with GET. Check HEAD too, including JSON.
Cloudflare Pages uses `public/_headers` for the same plain-text MIME contract.

```bash
for route in /llms.txt /llms-full.txt /agent.md /playbooks/slop-audit.md /skills/quotamaxx/SKILL.md /prompts.json; do
  mime=text/plain
  if [[ $route == /prompts.json ]]; then mime=application/json; fi
  echo "$route"
  headers=$(curl -sI "$ORIGIN$route" | tr -d '\r')
  grep -E '^HTTP/[^ ]+ 200 ' <<<"$headers"
  grep -Fx "Content-Type: $mime; charset=utf-8" <<<"$headers"
done
```

## Inspect proof and stop the server

For UI, layout or theme changes, use Playwright or `agent-browser` to save PNGs
in `$VERIFY_DIR` for each affected route (`/`, `/#<slug>`, `/#unknown-slug`, `/submit`).
Capture 1280×800 and 390×844 in both light and dark. Name files by route, size
and theme. Inspect every PNG for clipping, overlap and contrast before passing.

```bash
kill "$SERVER_PID"
wait "$SERVER_PID" || test "$?" = 143
trap - EXIT
! kill -0 "$SERVER_PID" 2>/dev/null
git status --porcelain
test "$(git status --porcelain -uall)" = "$before"
```

Confirm the PID is gone. A clean tree must stay clean, including `screenshots/`.
Record HEAD, Node version, exact commands, pass counts, viewport/theme matrix and PNG paths
in `$VERIFY_DIR/result.md` or the PR. List untested paths, including Cloudflare
Pages edge `_headers` and `_redirects` and physical devices.
