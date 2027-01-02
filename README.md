# QuotaMaxxing

[QuotaMaxxing](https://quotamaxxing.dev) is a catalog of coding playbooks. Search, filter, inspect the original source, or copy several tasks as one ordered plan. Nothing runs automatically.

## Development

Clone [the repository](https://github.com/hitpoint-hi/quotamaxxing) and use Node 22.18 or newer. Run `npm ci` to install dependencies and `npm run dev` to start Vite.

Run `npm run build` to generate the static pages and agent feeds in `dist/`. Serve the build with `npm run preview` and open [http://127.0.0.1:5191](http://127.0.0.1:5191). To change the address, set `HOST` and `PORT` for the server and the matching `ORIGIN` for the browser tests.

Use `npm run validate`, `npm run typecheck` and `npm test` to check the catalog and logic. With the server running and Playwright Chromium installed, `npm run test:browser` checks eight homepage and four submission viewport/theme combinations, exercises keyboard and clipboard behavior, runs accessibility checks and captures screenshots. The tests use an isolated browser context. Set `SCREENSHOTS` to save images outside the tracked screenshots directory.

## Sources

The December 21–27, 2026 research snapshot contains 48 numbered community sections. Sections 2.3 and 2.4 share a single evidence review playbook, preserving both credits. This yields 47 community entries plus eight Personal HQ templates. The community count is a count of source groups. Some include multiple posts. Dates and engagement are snapshot values. The original research supplied the verification. The app never fetches X. Burn sizes are estimates.

Sixty-four additional Community playbooks draw on 55 more X posts. Six share one post by @markomarinovic and a seventh credits a separate post by the same author. Nine draw on posts by @Voxyz_ai, five from one thread and four from separate posts. Seven credit @poteto, two through direct posts, four through @0xGently's roundup and one through @himanshutwtxs's roundup. Three draw on two posts by @nachoiacovino. @kostyniuk00, @yeemio, @thenowhereway and @steveruizok each account for two playbooks from two separate posts. The other 30 credit one post apiece from @makisuo, @ryanthawks, @AlexanderTw33ts, @Nazik2053, @Layton_Gott, @jankrom123, @0xRajat, @Gabe_Kauffman, @hannes_2p, @hackSultan, @itsmeekaran, @marekknc, @suraj_sharma14, @gabriel1, @altryne, @Steve8708, @stephendayai, @Tamehkd1, @undefinedKi, @inferonai, @emilkowalski, @MohakBajaj5, @pontusab, @shuding, @aidenybai, @trq212, @Sujay__Raj, @E_B_U_K_A_H_, @_thinking_reed and @vishwanath_tns. The catalog now has 119 playbooks. Of the 102 distinct primary X posts, 50 count toward the verified source total.

The [quota announcement](https://x.com/bcherny/status/2135104183485501802) and [plan analysis](https://x.com/SemiAnalysis_/status/2135903620822401129) provide historical context. The banner links to [JFrog’s advisory](https://research.jfrog.com/post/leaderboardcoup-skills-sh-campaign-windows-infostealer/) and the related community post.

The local research notes stay outside Git and the build. To refresh public credits and verbatim excerpts from that snapshot, run `python3 scripts/import.py`. The committed JSON files support standalone builds. Edit the templates and metadata in `playbooks/<slug>.json`, then run `npm run build:catalog`. The generator refreshes the static index, app data and public agent files. Community templates are editorial adaptations. Security templates focus on existing reports, policy and remediation. Wrapper instructions cannot enforce tool permissions.

## Agent access

The homepage lists every playbook even without JavaScript. Start with `/llms.txt`, then fetch individual `/playbooks/<slug>.md` files. Use `/agent.md` for triage instructions or `/llms-full.txt` for the complete Markdown catalog. The JSON feed at `/prompts.json` now wraps the former array in a versioned object. Read its `playbooks` property.

For local stdio MCP use `node scripts/mcp.ts` from this directory or `npm run --silent mcp`. Both read the playbooks directly without generating files. The silent flag keeps npm banners out of the protocol stream. The tools are `search` (query key `q` and optional filters), `playbook` (ID and optional wrapper) and `burn_plan` (list of IDs). They share the browser's catalog and prompt logic. Pass your selection explicitly. Browser local storage stays private to the browser.

## Submissions

[Submit a playbook](https://quotamaxxing.dev/submit) or follow [CONTRIBUTING.md](CONTRIBUTING.md). The form checks your draft in the browser. Review the proposed file or issue on GitHub before submitting it.
