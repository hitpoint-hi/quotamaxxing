import { HANDOFF, SITE_URL } from "../src/config.ts";
import { catalog, filter } from "../src/catalog.ts";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { AxeBuilder } from "@axe-core/playwright";

const origin = process.env.ORIGIN || "http://127.0.0.1:5191";
const screenshots = process.env.SCREENSHOTS || "screenshots";
const skill = "/skills/quotamaxx/SKILL.md";
const paste = process.platform === "darwin" ? "Meta+v" : "Control+v";
const browser = await chromium.launch();
try {
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = [];
  async function checkFooter() {
    assert.deepEqual(
      await page.locator("footer a").evaluateAll((links) => links.map((a) => a.pathname)),
      ["/", "/submit", "/privacy", "/terms", "/prompts.json", "/llms.txt", "/llms-full.txt", "/agent.md", skill],
    );
  }
  async function checkTapTargets(...selectors) {
    for (const selector of selectors) {
      const targets = await page.locator(selector).all();
      assert.ok(targets.length, selector);
      for (const target of targets) {
        const box = await target.boundingBox();
        assert.ok(box && box.width >= 44 && box.height >= 44, selector + " " + JSON.stringify(box));
      }
    }
  }
  async function checkWidth() {
    const overflow = await page.locator("html, .catalog-page, .drawer-body").evaluateAll(
      (elements) => elements
        .filter((el) => el.scrollWidth > el.clientWidth)
        .map((el) => el.className || el.tagName),
    );
    assert.deepEqual(overflow, []);
  }
  async function checkA11y(label) {
    const { violations } = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    for (const v of violations)
      console.log(
        v.id,
        v.nodes.length,
        v.nodes
          .slice(0, 2)
          .map((n) => [n.html.slice(0, 100), n.failureSummary]),
      );
    if (violations.length) errors.push("axe " + label);
  }
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (e) => {
    if (e.type() === "error") errors.push(e.text());
  });
  page.on("request", (req) => {
    if (!req.url().startsWith(origin)) errors.push(req.url());
  });
  for (const path of ["/llms.txt", "/llms-full.txt", "/agent.md", "/playbooks/slop-audit.md", skill]) {
    const response = await context.request.get(origin + path);
    assert.equal(response.status(), 200, path);
    assert.equal(response.headers()["content-type"], "text/plain; charset=utf-8", path);
  }
  for (const [width, height, colorScheme, name] of [
    [1440, 900, "light", "light"],
    [1440, 900, "dark", "dark"],
    [375, 812, "light", "mobile"],
    [390, 844, "light"],
    [390, 844, "dark", "mobile-dark"],
    [1280, 800, "light"],
    [1280, 800, "dark"],
    [900, 560, "light"],
    [1024, 768, "dark"],
    [320, 640, "dark"],
    [320, 640, "light"],
  ]) {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme });
    await page.goto(origin);
    await page.waitForSelector("article");
    await page.waitForSelector('[data-theme="' + colorScheme + '"]');
    assert.equal(await page.locator("article").count(), catalog.length);
    await checkWidth();
    assert.equal(
      await page.evaluate(() => getComputedStyle(document.body).fontVariantNumeric),
      "tabular-nums",
    );
    if (name) await page.screenshot({ path: screenshots + "/" + name + ".png" });
    if ([1440, 375, 390, 320, 1280].includes(width))
      await checkA11y(`catalog ${width} ${colorScheme}`);
    if (width <= 390 || width === 1280) {
      await checkFooter();
      if (width <= 390)
        await checkTapTargets(".submit-link", "a.brand", "footer a", ".stats a");
      await page.locator(".handoff button").click();
      await page.locator("dialog[open]").waitFor();
      await page.locator("dialog[open] .sticky button").waitFor();
      await checkWidth();
      await checkTapTargets(".agent-files a", ".sticky button");
      const copy = await page.locator(".sticky button").boundingBox();
      assert.ok(copy && copy.y >= 0 && copy.y + copy.height <= height);
      await checkA11y(`handoff ${width} ${colorScheme}`);
      await page.keyboard.press("Escape");
      await page.locator("dialog").waitFor({ state: "hidden" });
    }
    console.log(width, colorScheme, "OK");
    if (width === 390) {
      assert.ok(await page.locator(".plan strong").isVisible());
      await page.locator(".notice summary").click();
      assert.ok(await page.locator(".notice a").evaluateAll((links) =>
        links.length === 2 && links.every((a) => getComputedStyle(a).display === "inline")));
    }
    if (width === 1280 && colorScheme === "light") {
      await page.getByLabel("Category", { exact: true }).selectOption("Hardening & Security");
      const firstCard = page.locator("article").first();
      await firstCard.locator(".add").click();
      const planBar = page.locator(".plan-bar");
      const bar = await planBar.boundingBox();
      assert.ok(bar && bar.y + bar.height <= height);
      for (const card of (await page.locator("article").all()).slice(0, 3)) {
        for (const action of ["Copy Prompt", "View Full"]) {
          const box = await card.getByText(action).boundingBox();
          assert.ok(box && box.y + box.height <= bar.y);
        }
      }
      const viewport = page.locator(".catalog-page");
      const position = () => viewport.evaluate((el) => [el.scrollTop, el.clientHeight]);
      await viewport.evaluate((el) => el.scrollTop = el.scrollHeight);
      const before = await position();
      await planBar.press("Enter");
      await page.locator("dialog[open]").waitFor();
      assert.ok(await planBar.isHidden());
      assert.equal((await position())[1], height);
      await page.keyboard.press("Escape");
      await page.locator(".plan-bar:focus").waitFor();
      assert.deepEqual(await position(), before);
      for (const trigger of [firstCard.getByText("View Full"), page.locator(".handoff button")]) {
        await trigger.click();
        await page.locator("dialog[open]").waitFor();
        assert.ok(await planBar.isHidden());
        await page.keyboard.press("Escape");
        await planBar.waitFor();
      }
      await firstCard.locator(".add").click();
    }
  }
  page.setDefaultTimeout(4500);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(origin);
  await page.waitForSelector("article");
  await page.keyboard.press("Tab");
  assert.equal(
    await page.evaluate(() => document.activeElement.className),
    "skip",
  );
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  assert.equal(await page.locator(".stats a:focus-visible").getAttribute("href"), "/llms.txt");
  await page.keyboard.press("Tab");
  assert.equal(await page.locator(".stats a:focus-visible").getAttribute("href"), skill);
  assert.equal(await page.locator(".missing-slug").count(), 0);
  await page.keyboard.press("Tab");
  assert.ok(
    await page.evaluate(
      () =>
        document.activeElement.matches("summary:focus-visible") &&
        getComputedStyle(document.activeElement).outlineStyle === "solid",
    ),
  );
  await page.keyboard.press("Enter");
  assert.equal(await page.locator(".notice details[open]").count(), 1);
  await page.getByRole("button", { name: "Dismiss safety notice" }).click();
  await page.keyboard.press("/");
  const input = page.getByRole("searchbox");
  assert.ok(await input.evaluate((el) => el === document.activeElement));
  await page.getByRole("button", { name: "Hand to an agent" }).click();
  const dialog = page.getByRole("dialog");
  assert.equal(await dialog.locator("pre").innerText(), HANDOFF);
  assert.deepEqual(await dialog.locator("a").evaluateAll((links) => links.map((a) => a.pathname)),
    ["/llms.txt", "/prompts.json", "/agent.md", "/llms-full.txt", skill]);
  await dialog.getByText("Copy starter prompt").click();
  await dialog.getByText("Copied").waitFor();
  await page.keyboard.press("Escape");
  await input.focus();
  await page.keyboard.press(paste);
  assert.equal(await input.inputValue(), HANDOFF);
  await input.fill("claude ui audit");
  const hint = page.locator(".search-hint");
  assert.match(await hint.innerText(), /Claude Code, Codex, or any other coding agent/);
  assert.equal(await page.locator("article").count(), filter({ q: "claude ui audit" }).length);
  await hint.getByRole("button", { name: "Remove tool names" }).click();
  assert.equal(await input.inputValue(), "ui audit");
  assert.equal(new URL(page.url()).searchParams.get("q"), "ui audit");
  assert.equal(await page.locator("article").count(), filter({ q: "ui audit" }).length);
  assert.equal(await hint.count(), 0);
  await input.fill("@theo");
  await page
    .getByLabel("Category", { exact: true })
    .selectOption({ label: "Code Cleanup & Slop" });
  await page
    .getByLabel("Run Mode", { exact: true })
    .selectOption({ label: "Multi-Agent" });
  await page
    .getByLabel("Time / Size", { exact: true })
    .selectOption({ label: "1h Deep Audit" });
  await page
    .getByLabel("Safety Mode", { exact: true })
    .selectOption({ label: "Read-Only Audit" });
  await page.reload();
  await page.waitForSelector("article");
  assert.equal(await page.locator("article").count(), 2);
  const first = page.locator("article").first();
  await first.getByText("Copy Prompt").click();
  await first.getByText("Copied").waitFor();
  await input.focus();
  await input.selectText();
  await page.keyboard.press(paste);
  assert.match(await input.inputValue(), /^Read only.*Read every source/);
  await input.fill("@theo");
  await first.getByText("View Full").click();
  await dialog.waitFor();
  assert.ok(page.url().endsWith("#slop-audit"));
  await dialog
    .getByRole("combobox")
    .selectOption({ label: "Claude Code (Read-Only Safe)" });
  assert.ok(
    (await dialog.locator("pre").innerText()).startsWith("Claude Code"),
  );
  await context.grantPermissions(["clipboard-read", "clipboard-write"], { origin });
  await dialog.getByText("Copy permalink").click();
  await dialog.getByText("Copied").waitFor();
  assert.equal(
    await page.evaluate(() => navigator.clipboard.readText()),
    SITE_URL + "/#slop-audit",
  );
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  assert.equal(
    await page.evaluate(() => document.activeElement.textContent),
    "View Full",
  );
  await page.goForward();
  await dialog.waitFor();
  await page.reload();
  await dialog.waitFor();
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  await page.getByText("Clear filters").click();
  for (const idx of [1, 0, 3])
    await page.locator("article .add").nth(idx).click();
  await page.locator(".theme").click();
  await page.reload();
  await page.waitForSelector('[data-theme="dark"]');
  await page.setViewportSize({ width: 375, height: 812 });
  const bar = page.locator(".plan-bar");
  assert.equal(await bar.innerText(), "Burn Plan (3) · Review & Copy");
  await bar.click();
  await dialog.waitFor();
  await dialog.locator(".row").first().waitFor();
  assert.deepEqual(await dialog.locator(".row span").allInnerTexts(), [
    "1. Find agent bottlenecks",
    "2. Two-agent slop audit",
    "3. Turn past bugs into CI checks",
  ]);
  assert.equal(await dialog.evaluate((el) => el.scrollWidth), 375);
  await checkA11y("burn plan");
  await dialog.getByText("Copy Burn Plan").click();
  await dialog.getByText("Copied").waitFor();
  await dialog
    .getByRole("button", { name: /Remove/ })
    .first()
    .click();
  assert.equal(await dialog.locator(".row").count(), 2);
  await dialog.getByText("Clear all").click();
  await dialog.getByText("Browse playbooks").waitFor();
  assert.equal(await bar.count(), 0);
  assert.equal(await page.evaluate(() => localStorage.getItem("plan")), "[]");
  await page.keyboard.press("Escape");
  assert.ok(await page.locator(".plan:focus").isVisible());
  await first.getByText("View Full").click();
  await dialog.waitFor();
  assert.equal(await dialog.evaluate((el) => el.scrollWidth), 375);
  await checkA11y("prompt sheet");
  await dialog.locator(".fade").waitFor();
  await dialog.locator(".drawer-body").evaluate((el) => el.scrollTop = el.scrollHeight);
  await dialog.locator(".fade").waitFor({ state: "detached" });
  await dialog.locator(".primary").click();
  await dialog.getByText("Copied").waitFor();
  // With the app bundle held back, the saved theme must already override the OS.
  await page.route("**/*.js", (route) =>
    route.fulfill({ body: "", contentType: "text/javascript" }),
  );
  for (const path of ["/", "/submit"]) {
    await page.goto(origin + path);
    assert.equal(await page.locator("html").getAttribute("data-theme"), "dark");
    assert.equal(
      await page.evaluate(
        () => getComputedStyle(document.documentElement).colorScheme,
      ),
      "dark",
    );
  }
  await page.unroute("**/*.js");
  for (const path of ["/privacy", "/terms"]) {
    await page.goto(origin + path);
    await page.waitForSelector("h1");
    await checkFooter();
    assert.equal(
      await page.locator("script, link[rel=modulepreload]").count(),
      0,
    );
    const scheme = () =>
      page.evaluate(
        () => getComputedStyle(document.documentElement).colorScheme,
      );
    assert.equal(await scheme(), "light");
    await page.emulateMedia({ colorScheme: "dark" });
    assert.equal(await scheme(), "dark");
    await checkA11y(path);
    await page.getByRole("checkbox", { name: "Invert system theme" }).click();
    assert.equal(await scheme(), "light");
    assert.equal(
      await page.evaluate(() => localStorage.getItem("theme")),
      "dark",
    );
    await page.emulateMedia({ colorScheme: "light" });
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      375,
    );
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(origin + "/#slop-audit");
  const heading = dialog.locator("#dialog-title:focus");
  assert.equal(await heading.evaluate((el) => getComputedStyle(el).outlineStyle), "none");
  assert.equal(
    await dialog.locator(".detail-summary").innerText(),
    catalog.find((p) => p.slug === "slop-audit").summary,
  );
  await checkWidth();
  const sticky = await dialog.locator(".sticky").boundingBox();
  for (const label of ["Add to Burn Plan", "Copy permalink"]) {
    const box = await dialog.getByText(label).boundingBox();
    assert.ok(box && box.y > 0 && box.y + box.height <= sticky.y, label);
  }
  await page.keyboard.press("Tab");
  const close = dialog.getByRole("button", { name: "Close" });
  assert.ok(await close.evaluate((el) =>
    el.matches(":focus-visible") && getComputedStyle(el).outlineStyle === "solid"));
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  await page.goto(origin + "/#unknown-slug");
  const missing = page.locator(".missing-slug");
  assert.equal(await missing.locator("code").innerText(), "#unknown-slug");
  assert.equal(await page.locator("dialog").count(), 0);
  await checkWidth();
  await checkA11y("unknown slug");
  await missing.getByRole("button", { name: "Dismiss" }).click();
  assert.equal(page.url(), origin + "/");
  assert.equal(await missing.count(), 0);
  await page.locator(".plan").click();
  await dialog.getByRole("button", { name: "Browse playbooks" }).click();
  await page.locator(".plan:focus").waitFor();
  await page.locator("header").getByText("Submit").click();
  assert.equal(page.url(), origin + "/submit");
  await page.locator(".plan").click();
  await dialog.getByRole("link", { name: "Browse playbooks" }).click();
  await page.waitForURL(origin + "/");
  await page.locator(".grid").waitFor();
  await page.evaluate(() => localStorage.clear());
  for (const [width, height, colorScheme, name] of [
    [1440, 940, "light", "submit-light"],
    [1440, 940, "dark", "submit-dark"],
    [375, 812, "light", "submit-mobile"],
    [390, 844, "dark"],
    [320, 640, "dark", undefined],
  ]) {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme });
    await page.goto(origin + "/submit");
    await page.waitForSelector('[data-theme="' + colorScheme + '"]');
    const issues = page.locator(".issues a");
    await page.getByText("Fill in the required fields to create a GitHub draft.").waitFor();
    assert.equal(await issues.count(), 0);
    await checkWidth();
    assert.equal(await page.locator(".exports a[href]").count(), 0);
    const repo = "https://github.com/hitpoint-hi/quotamaxxing";
    for (const [name, path] of [
      ["blank file", "/new/main?filename=playbooks/your-slug.json"],
      ["GitHub issue", "/issues/new"],
    ]) {
      const link = page.getByRole("link", { name, exact: true });
      assert.equal(await link.getAttribute("href"), repo + path);
      assert.equal(await link.getAttribute("target"), "_blank");
      assert.equal(await link.getAttribute("rel"), "noopener noreferrer");
      assert.equal(await link.evaluate((a) => getComputedStyle(a).display), "inline");
    }
    const inactive = page.locator(".exports button:disabled");
    assert.equal(await inactive.count(), 3);
    for (const button of await inactive.all()) {
      await button.hover();
      assert.equal(
        await button.evaluate((el) => getComputedStyle(el).backgroundColor),
        "rgba(0, 0, 0, 0)",
      );
    }
    if (width === 1440) await checkA11y("empty form " + name);
    await page.locator("#title").focus();
    await page.locator("#title").blur();
    assert.equal(await issues.first().getAttribute("href"), "#title");
    assert.equal(await issues.nth(1).getAttribute("href"), "#slug");
    if (width === 390) {
      await checkFooter();
      await checkTapTargets(".submit-link", ".issues a", "a.brand", "footer a");
      await checkA11y("submission issues");
    }
    for (const key of ["slug", "title"]) {
      await page.locator(`.issues a[href="#${key}"]`).click();
      await page.locator(`#${key}:focus`).waitFor();
      assert.ok(await page.locator("#" + key).evaluate((field) => {
        const label = field.closest("label").getBoundingClientRect();
        const mast = document.querySelector(".mast").getBoundingClientRect();
        return label.top >= mast.bottom && label.bottom <= window.innerHeight;
      }));
    }
    const alert = page.getByRole("alert");
    await page.locator("#title").fill("Check local documentation links");
    assert.equal(await alert.count(), 0);
    assert.equal(
      await page.locator("#slug").inputValue(),
      "check-local-documentation-links",
    );
    await page.locator("#slug").fill("slop-audit");
    await page.locator("#slug-error").waitFor();
    await page.locator("#slug").fill("check-doc-links");
    await page.locator("#category").selectOption("Docs & Context Diet");
    await page
      .locator("#summary")
      .fill(
        "Catch broken links in the README before they trip up a new contributor.",
      );
    await page
      .locator("#prompt")
      .fill(
        "Read the README and follow each relative link to a tracked file. List missing targets with line numbers. Suggest a replacement only if you can verify the new path. Leave all files unchanged.",
      );
    const handle = page.locator("#authorHandle");
    await handle.fill("hitpoint_hi");
    await handle.blur();
    assert.equal(await handle.inputValue(), "@hitpoint_hi");
    await page.getByText("Ready to submit").waitFor();
    const original = new URL(await page.locator(".exports a").first().getAttribute("href"));
    assert.ok(!("sourceUrl" in JSON.parse(original.searchParams.get("value"))));
    await page.locator("#sourceUrl").fill("http://example.org/docs");
    assert.equal(await page.locator(".exports a[href]").count(), 0);
    assert.equal(await inactive.count(), 3);
    await page.locator('.issues a[href="#sourceUrl"]').click();
    await page.locator("#sourceUrl:focus").waitFor();
    assert.match(await page.locator("#sourceUrl-error").innerText(), /public HTTPS/);
    await page.locator("#sourceUrl").fill("https://example.org/docs");
    await page.getByText("Ready to submit").waitFor();
    assert.equal(
      await page.locator(".preview article h2").innerText(),
      "Check local documentation links",
    );
    for (const [name, path, param] of [
      ["Open PR on GitHub", "/new/main", "value"],
      ["Submit via GitHub Issue", "/issues/new", "body"],
    ]) {
      const link = page.getByRole("link", { name, exact: true });
      assert.equal(await link.getAttribute("target"), "_blank");
      assert.equal(await link.getAttribute("rel"), "noreferrer");
      const href = new URL(await link.getAttribute("href"));
      assert.equal(href.origin + href.pathname, repo + path);
      assert.ok(href.searchParams.get(param).includes("@hitpoint_hi"));
    }
    const url = new URL(
      await page.locator(".exports a").first().getAttribute("href"),
    );
    assert.equal(
      url.searchParams.get("filename"),
      "playbooks/check-doc-links.json",
    );
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      width,
    );
    await page.evaluate(() => {
      document.activeElement.blur();
      window.scrollTo(0, 0);
    });
    if (name)
      await page.screenshot({
        path: screenshots + "/" + name + ".png",
        fullPage: true,
      });
    await checkA11y(name);
    // Keep the input focused through the click, as Safari can do.
    await handle.fill("hitpoint_hi");
    const copy = page.getByRole("button", { name: "Copy playbooks/check-doc-links.json" });
    assert.equal(await copy.evaluate((button) => getComputedStyle(button).borderStyle), "solid");
    await copy.hover({ timeout: 3000 });
    const [foreground, background] = await copy.evaluate((button) => {
      const style = getComputedStyle(button);
      button.addEventListener("mousedown", (event) => event.preventDefault(), { once: true });
      return [style.color, style.backgroundColor];
    });
    assert.notEqual(foreground, background);
    await copy.click();
    // Wait for the asynchronous clipboard write before sending the paste shortcut.
    await page.getByRole("button", { name: "Copied", exact: true }).waitFor();
    assert.equal(await handle.inputValue(), "hitpoint_hi");
    assert.equal(await alert.count(), 0);
    await page.locator("#prompt").focus();
    await page.locator("#prompt").selectText();
    await page.keyboard.press(paste);
    assert.equal(
      await page.locator("#prompt").inputValue(),
      url.searchParams.get("value"),
    );
    await page.locator("#prompt").fill("Long draft ".repeat(500));
    await page.getByText("Copy JSON & open blank file").waitFor();
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      width,
    );
    if (width === 375) {
      await page.evaluate(() => {
        window.open = (...args) => {
          window.openArgs = args;
          return null;
        };
        navigator.clipboard.writeText = (text) =>
          new Promise((resolve) => {
            window.finishCopy = () => {
              window.copied = text;
              resolve();
            };
          });
      });
      const link = page.getByText("Copy JSON & open blank file");
      await link.click();
      assert.equal(await page.evaluate(() => window.openArgs), undefined);
      await page.evaluate(() => window.finishCopy());
      assert.deepEqual(await page.evaluate(() => window.openArgs), [
        await link.getAttribute("href"),
        "_blank",
        "noopener,noreferrer",
      ]);
      const fallback = page.getByRole("status").filter({ hasText: "JSON copied" })
        .getByRole("link");
      assert.equal(await fallback.getAttribute("href"), await link.getAttribute("href"));
      assert.equal(await fallback.getAttribute("rel"), "noopener noreferrer");
      assert.equal(
        JSON.parse(await page.evaluate(() => window.copied)).prompt,
        "Long draft ".repeat(500),
      );
      await page.evaluate(() => {
        delete window.openArgs;
        navigator.clipboard.writeText = () => Promise.reject();
        document.execCommand = () => false;
      });
      await page.getByText("Copy JSON & open issue").click();
      assert.equal(
        await page.getByRole("alert").getByRole("link").getAttribute("href"),
        await page.getByText("Copy JSON & open issue").getAttribute("href"),
      );
      assert.equal(await page.evaluate(() => window.openArgs), undefined);
    }
    console.log("Submission", width, colorScheme, "OK");
  }
  assert.deepEqual(await context.cookies(), []);
  console.log(
    "Keyboard, clipboard, filters, history, drawers, plan, theme, footers, feeds and mobile targets OK",
  );
  assert.deepEqual(errors, []);

  // Chaos-monkey regression suite (deterministic, isolated disposable contexts).
  async function withContext(options, run) {
    const ctx = await browser.newContext(options);
    const ctxErrors = [];
    ctx.on("page", (p) => {
      p.on("pageerror", (e) => ctxErrors.push(e.message));
      p.on("console", (m) => {
        if (m.type() === "error") ctxErrors.push(m.text());
      });
    });
    try {
      await run(ctx, ctxErrors);
      assert.deepEqual(ctxErrors, []);
    } finally {
      await ctx.close();
    }
  }

  // 1. Two-tab Burn Plan sync, no silent overwrite, and clear sync.
  await withContext({ viewport: { width: 1280, height: 800 } }, async (ctx) => {
    const tab1 = await ctx.newPage();
    const tab2 = await ctx.newPage();
    await tab1.goto(origin);
    await tab2.goto(origin);
    await tab1.waitForSelector("article");
    await tab2.waitForSelector("article");

    await tab2.locator("article .add").nth(1).click();
    await tab1.locator(".plan > span").filter({ hasText: /^1$/ }).waitFor();
    await tab1.locator("article .add").nth(0).click();
    await tab2.locator(".plan > span").filter({ hasText: /^2$/ }).waitFor();
    const saved = JSON.parse(await tab1.evaluate(() => localStorage.getItem("plan")));
    assert.equal(saved.length, 2);

    await tab2.locator(".plan").click();
    await tab2.getByRole("button", { name: "Clear all" }).click();
    await tab1.locator(".plan > span").filter({ hasText: /^0$/ }).waitFor();
    await tab1.locator("article .add").nth(2).click();
    await tab1.waitForFunction(
      () => JSON.parse(localStorage.getItem("plan") || "[]").length === 1,
    );
  });

  // 2. Two-tab Theme sync (including localStorage.clear across / and /submit) and rapid double-click.
  await withContext({ viewport: { width: 1280, height: 800 }, colorScheme: "light" }, async (ctx) => {
    const tab1 = await ctx.newPage();
    const tab2 = await ctx.newPage();
    await tab1.goto(origin + "/submit");
    await tab2.goto(origin);
    await tab1.waitForSelector(".theme");
    await tab2.waitForSelector("article");

    await tab2.locator(".theme").click();
    await tab1.waitForSelector('html[data-theme="dark"]');
    await tab2.evaluate(() => localStorage.clear());
    await tab1.waitForSelector('html[data-theme="light"]');

    // tab1 is currently light ("Switch to dark mode"); synchronous double-click before commit
    // idempotently switches to dark rather than reversing, and a subsequent click switches back to light.
    await tab1.evaluate(() => {
      const btn = document.querySelector(".theme");
      btn.click();
      btn.click();
    });
    await tab1.waitForFunction(
      () =>
        document.documentElement.dataset.theme === "dark" &&
        localStorage.getItem("theme") === "dark",
    );
    await tab1.locator(".theme").click();
    await tab1.waitForFunction(
      () =>
        document.documentElement.dataset.theme === "light" &&
        localStorage.getItem("theme") === "light",
    );

    // Pre-commit storage event switching to dark before clicking visible "Switch to dark mode" stays dark.
    await tab1.evaluate(() => {
      localStorage.setItem("theme", "dark");
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: "theme",
          newValue: "dark",
          storageArea: localStorage,
        }),
      );
      document.querySelector(".theme").click();
    });
    await tab1.waitForFunction(
      () =>
        document.documentElement.dataset.theme === "dark" &&
        localStorage.getItem("theme") === "dark",
    );
  });

  // 3. Rapid synchronous clicks on two different Burn Plan toggles preserve both.
  await withContext({ viewport: { width: 1280, height: 800 } }, async (ctx) => {
    const p = await ctx.newPage();
    await p.goto(origin);
    await p.waitForSelector("article");
    await p.evaluate(() => {
      const adds = document.querySelectorAll("article .add");
      adds[0].click();
      adds[1].click();
    });
    await p.locator(".plan > span").filter({ hasText: /^2$/ }).waitFor();
    await p.waitForFunction(
      () => JSON.parse(localStorage.getItem("plan") || "[]").length === 2,
    );
  });

  // 4. Rapid double-click on View Full (single history entry) and Close (single history.back).
  await withContext({ viewport: { width: 1280, height: 800 } }, async (ctx) => {
    const p = await ctx.newPage();
    await p.goto(origin + "/submit");
    await p.locator("header .submit-link").click();
    await p.waitForURL(origin + "/");
    await p.waitForSelector("article");

    const histBefore = await p.evaluate(() => history.length);
    await p.evaluate(() => {
      const btn = document.querySelector("article .card-actions button:last-child");
      btn.click();
      btn.click();
    });
    await p.locator("dialog[open]").waitFor();
    assert.equal((await p.evaluate(() => history.length)) - histBefore, 1);

    await p.evaluate(() => {
      const closeBtn = document.querySelector('dialog[open] button[aria-label="Close"]');
      closeBtn.click();
      closeBtn.click();
    });
    await p.locator("dialog").waitFor({ state: "hidden" });
    await p.waitForFunction(() => location.pathname === "/" && location.hash === "");
    assert.equal(p.url(), origin + "/");
  });

  // 5. /submit rapid double-click (pending + fast 45ms) and stale async race on Copy JSON & open blank file.
  await withContext({ viewport: { width: 1280, height: 800 } }, async (ctx) => {
    const p = await ctx.newPage();
    await p.goto(origin + "/submit");
    await p.locator("#title").fill("Long chaos test draft");
    await p.locator("#summary").fill("Summary for chaos regression test.");
    await p.locator("#prompt").fill("Long draft ".repeat(500));
    await p.locator("#authorHandle").fill("@tester");
    await p.getByText("Copy JSON & open blank file").waitFor();

    await p.evaluate(() => {
      window.__opens = [];
      window.__resolves = [];
      window.__execCalls = 0;
      window.open = (...args) => {
        window.__opens.push(args);
        return null;
      };
      document.execCommand = () => {
        window.__execCalls += 1;
        return true;
      };
      navigator.clipboard.writeText = () =>
        new Promise((resolve) => window.__resolves.push(resolve));
    });

    const link = p.getByText("Copy JSON & open blank file");
    await link.click();
    await link.click();
    assert.equal(await p.evaluate(() => window.__resolves.length), 1);
    await p.evaluate(() => window.__resolves.shift()());
    await p.getByRole("status").filter({ hasText: "JSON copied" }).waitFor();
    assert.equal(await p.evaluate(() => window.__opens.length), 1);

    // Edit form to invalid before async copy rejects; stale fallback must NOT run.
    await p.evaluate(() => {
      window.__opens = [];
      window.__rejects = [];
      window.__execCalls = 0;
      navigator.clipboard.writeText = () =>
        new Promise((_, reject) => window.__rejects.push(reject));
    });
    await p.locator("#title").fill("Long chaos test draft v2");
    await link.click();
    await p.locator("#title").fill("");
    await p.evaluate(async () => {
      window.__rejects.shift()(new Error("stale reject"));
      await Promise.resolve();
      await Promise.resolve();
    });
    assert.equal(await p.evaluate(() => window.__opens.length), 0);
    assert.equal(await p.evaluate(() => window.__execCalls), 0);
    assert.equal(await p.getByRole("status").filter({ hasText: "JSON copied" }).count(), 0);

    // Fast real-style clipboard completion + 45ms double-click must open only 1 tab.
    await p.locator("#title").fill("Long chaos test draft v3");
    await p.getByText("Copy JSON & open blank file").waitFor();
    await p.evaluate(() => {
      window.__opens = [];
      navigator.clipboard.writeText = () => Promise.resolve();
    });
    await link.dblclick({ delay: 45 });
    await p.getByRole("status").filter({ hasText: "JSON copied" }).waitFor();
    assert.equal(await p.evaluate(() => window.__opens.length), 1);

    // PR -> Issue -> PR within the 800ms cooldown allows Issue while suppressing the duplicate PR tab,
    // and editing the draft clears the cooldown so PR works immediately again.
    await p.locator("#title").fill("Long chaos test draft v4");
    await p.getByText("Copy JSON & open blank file").waitFor();
    await p.evaluate(() => {
      window.__opens = [];
      navigator.clipboard.writeText = () => Promise.resolve();
    });
    const issueLink = p.getByText("Copy JSON & open issue");
    await link.click();
    await p.waitForFunction(() => window.__opens.length === 1);
    await issueLink.click();
    await p.waitForFunction(() => window.__opens.length === 2);
    await link.click();
    await p.waitForTimeout(50);
    assert.equal(await p.evaluate(() => window.__opens.length), 2);
    await p.locator("#title").fill("Long chaos test draft v5");
    await p.getByText("Copy JSON & open blank file").waitFor();
    await link.click();
    await p.waitForFunction(() => window.__opens.length === 3);

    // Starting a new accepted export clears previous "JSON copied" feedback if superseded.
    await p.evaluate(() => {
      window.__opens = [];
      window.__rejectIssue = null;
      navigator.clipboard.writeText = () =>
        new Promise((_, reject) => {
          window.__rejectIssue = reject;
        });
    });
    await p.getByText("Copy JSON & open issue").click();
    await p.waitForFunction(() => typeof window.__rejectIssue === "function");
    await p.evaluate(async () => {
      localStorage.setItem("qm:copy-token", "other-tab-token");
      window.__rejectIssue(new Error("superseded"));
      await Promise.resolve();
      await Promise.resolve();
    });
    assert.equal(await p.getByRole("status").filter({ hasText: "JSON copied" }).count(), 0);
    assert.equal(await p.getByRole("alert").count(), 0);
    assert.equal(await p.evaluate(() => window.__opens.length), 0);
  });

  // 6. CopyButton ignores stale out-of-order rejection and never runs stale execCommand fallback.
  await withContext({ viewport: { width: 1280, height: 800 } }, async (ctx) => {
    const p = await ctx.newPage();
    await p.goto(origin);
    await p.waitForSelector("article");
    await p.evaluate(() => {
      window.__calls = [];
      window.__execCalls = 0;
      navigator.clipboard.writeText = () =>
        new Promise((resolve, reject) => window.__calls.push({ resolve, reject }));
      document.execCommand = () => {
        window.__execCalls += 1;
        return true;
      };
    });
    const firstCard = p.locator("article").first();
    const copyBtn = firstCard.getByText("Copy Prompt");
    await copyBtn.click();
    await copyBtn.click();
    await p.evaluate(() => window.__calls[1].resolve());
    await firstCard.getByText("Copied").waitFor();
    await p.evaluate(async () => {
      window.__calls[0].reject(new Error("stale"));
      await Promise.resolve();
      await Promise.resolve();
    });
    assert.equal(await p.evaluate(() => window.__execCalls), 0);
    assert.equal(await firstCard.locator(".manual").count(), 0);
    assert.equal(await firstCard.getByText("Copied").count(), 1);
  });

  // 7. Oversized paste into search keeps URL reloadable (HTTP 200) and survives drawer open/close.
  await withContext({ viewport: { width: 1280, height: 800 } }, async (ctx) => {
    const p = await ctx.newPage();
    await p.goto(origin);
    await p.waitForSelector("article");
    const matchingHuge = "slop " + "audit ".repeat(500);
    await p.getByRole("searchbox").fill(matchingHuge);
    const filteredCount = await p.locator("article").count();
    assert.ok(filteredCount > 0 && filteredCount < catalog.length);
    await p.locator("article").first().getByText("View Full").click();
    await p.locator("dialog[open]").waitFor();
    await p.getByRole("button", { name: "Close" }).click();
    await p.locator("dialog").waitFor({ state: "hidden" });
    assert.equal(await p.getByRole("searchbox").inputValue(), matchingHuge);
    assert.equal(await p.locator("article").count(), filteredCount);
    await p.getByText("Clear filters").click();
    assert.equal(await p.locator("article").count(), catalog.length);

    await p.getByLabel("Category", { exact: true }).selectOption("Hardening & Security");
    const huge = "word ".repeat(6000);
    await p.getByRole("searchbox").fill(huge);
    const currentUrl = new URL(p.url());
    assert.ok(currentUrl.href.length < 2200, `URL bloated to ${currentUrl.href.length}`);
    assert.equal(currentUrl.searchParams.get("category"), "Hardening & Security");
    assert.equal(currentUrl.searchParams.get("q"), null);
    assert.equal(await p.getByRole("searchbox").inputValue(), huge);
    const resp = await p.reload();
    assert.equal(resp.status(), 200);
    await p.waitForSelector("article");
    await p.getByRole("searchbox").fill("a ".repeat(15000));
    await p.getByText("Clear filters").click();
    assert.equal(await p.locator("article").count(), catalog.length);
  });

  // 9. Stale storage events do not revert newer plan/theme state or clobber unsaved quota-failed state.
  await withContext({ viewport: { width: 1280, height: 800 }, colorScheme: "light" }, async (ctx) => {
    const p = await ctx.newPage();
    await p.goto(origin);
    await p.waitForSelector("article");
    await p.locator("article .add").nth(0).click();
    await p.locator("article .add").nth(1).click();
    await p.locator(".theme").click();
    await p.locator(".plan > span").filter({ hasText: /^2$/ }).waitFor();
    await p.waitForSelector('html[data-theme="dark"]');

    // Dispatch stale storage events carrying outdated newValue while localStorage holds newer values.
    await p.evaluate(() => {
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: "plan",
          newValue: JSON.stringify(["slop-audit"]),
          storageArea: localStorage,
        }),
      );
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: "theme",
          newValue: "light",
          storageArea: localStorage,
        }),
      );
    });
    assert.equal(await p.locator(".plan > span").innerText(), "2");
    assert.equal(await p.locator("html").getAttribute("data-theme"), "dark");

    // Pre-commit storage event + click on visible Remove keeps cleared plan empty (no reversed Add).
    await p.evaluate(() => {
      localStorage.setItem("plan", "[]");
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: "plan",
          newValue: "[]",
          storageArea: localStorage,
        }),
      );
      document.querySelector("article .add").click();
    });
    await p.locator(".plan > span").filter({ hasText: /^0$/ }).waitFor();
    assert.equal(await p.evaluate(() => localStorage.getItem("plan")), "[]");

    // Pre-commit storage event + click on visible Add keeps added item present (no reversed Remove).
    const firstId = catalog[0].id;
    await p.evaluate((id) => {
      const raw = JSON.stringify([id]);
      localStorage.setItem("plan", raw);
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: "plan",
          newValue: raw,
          storageArea: localStorage,
        }),
      );
      document.querySelector("article .add").click();
    }, firstId);
    await p.locator(".plan > span").filter({ hasText: /^1$/ }).waitFor();
    assert.deepEqual(JSON.parse(await p.evaluate(() => localStorage.getItem("plan"))), [firstId]);
  });

  // 8. Corrupted theme/plan recovery, QuotaExceededError resilience, and offline -> reconnect.
  await withContext({ viewport: { width: 1280, height: 800 }, colorScheme: "dark" }, async (ctx) => {
    const p = await ctx.newPage();
    await p.addInitScript(() => {
      localStorage.setItem("theme", "corrupted");
      localStorage.setItem("plan", "{broken");
    });
    await p.goto(origin);
    await p.waitForSelector("article");
    assert.equal(await p.locator("html").getAttribute("data-theme"), "dark");
    assert.equal(await p.locator(".plan > span").innerText(), "0");
  });

  await withContext({ viewport: { width: 1280, height: 800 }, colorScheme: "light" }, async (ctx) => {
    const p = await ctx.newPage();
    await p.addInitScript(() => {
      Storage.prototype.setItem = () => {
        throw new DOMException("QuotaExceededError", "QuotaExceededError");
      };
    });
    await p.goto(origin);
    await p.waitForSelector("article");
    await p.locator("article .add").nth(0).click();
    await p.locator("article .add").nth(1).click();
    await p.locator(".theme").click();
    await p.locator(".plan > span").filter({ hasText: /^2$/ }).waitFor();
    await p.waitForSelector('html[data-theme="dark"]');

    // Incoming storage events must not wipe unsaved in-memory state when storage has not changed.
    await p.evaluate(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: "plan", newValue: null }));
      window.dispatchEvent(new StorageEvent("storage", { key: "theme", newValue: null }));
    });
    await p.locator(".plan > span").filter({ hasText: /^2$/ }).waitFor();
    assert.equal(await p.locator("html").getAttribute("data-theme"), "dark");
  });

  // 10. Cross-tab clipboard freshness: Tab A's delayed rejection must not overwrite Tab B's copy.
  await withContext({ viewport: { width: 1280, height: 800 } }, async (ctx) => {
    await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin });
    const tabA = await ctx.newPage();
    const tabB = await ctx.newPage();
    await tabA.goto(origin);
    await tabB.goto(origin);
    await tabA.waitForSelector("article");
    await tabB.waitForSelector("article");

    await tabA.evaluate(() => {
      window.__execA = 0;
      window.__rejectA = null;
      navigator.clipboard.writeText = () =>
        new Promise((_, reject) => {
          window.__rejectA = reject;
        });
      document.execCommand = () => {
        window.__execA += 1;
        return true;
      };
    });

    await tabA.bringToFront();
    await tabA.locator("article").nth(0).getByText("Copy Prompt").click();
    await tabA.waitForFunction(() => typeof window.__rejectA === "function");

    await tabB.bringToFront();
    await tabB.locator("article").nth(1).getByText("Copy Prompt").click();
    await tabB.locator("article").nth(1).getByText("Copied").waitFor();
    assert.equal(
      await tabB.evaluate(() => navigator.clipboard.readText()),
      catalog[1].prompt,
    );

    await tabA.bringToFront();
    await tabA.evaluate(async () => {
      window.__rejectA(new Error("late tabA failure"));
      await Promise.resolve();
      await Promise.resolve();
    });
    assert.equal(await tabA.evaluate(() => window.__execA), 0);
    assert.equal(await tabA.locator("article").nth(0).locator(".manual").count(), 0);
    assert.equal(
      await tabA.evaluate(() => navigator.clipboard.readText()),
      catalog[1].prompt,
    );
    assert.equal(await tabA.evaluate(() => localStorage.getItem("qm:copy-token")), null);
  });

  await withContext({ viewport: { width: 1280, height: 800 }, colorScheme: "light" }, async (ctx) => {
    const p = await ctx.newPage();
    await p.goto(origin);
    await p.waitForSelector("article");
    await ctx.setOffline(true);
    await p.locator("article .add").nth(0).click();
    await p.locator(".theme").click();
    await p.locator("article").first().getByText("View Full").click();
    await p.locator("dialog[open]").waitFor();
    await p.getByRole("button", { name: "Close" }).click();
    await p.locator("dialog").waitFor({ state: "hidden" });
    await ctx.setOffline(false);
    await p.reload();
    await p.waitForSelector("article");
    assert.equal(await p.locator(".plan > span").innerText(), "1");
    assert.equal(await p.locator("html").getAttribute("data-theme"), "dark");
  });

  // 11. Route splitting, intent prefetch deduplication, deep links, query entry, and back/forward nav.
  await withContext({ viewport: { width: 1280, height: 800 } }, async (ctx) => {
    const p = await ctx.newPage();
    const jsRequests = [];
    p.on("request", (req) => {
      if (req.url().startsWith(origin) && req.url().includes("/assets/") && req.url().endsWith(".js")) {
        jsRequests.push(new URL(req.url()).pathname);
      }
    });

    // Direct entry on /submit loads lightweight bundle without catalog, then hover/focus prefetches / once.
    await p.goto(origin + "/submit");
    await p.waitForSelector("section.builder form");
    const submitInitialJs = [...jsRequests];
    assert.ok(submitInitialJs.length > 0);
    assert.ok(!submitInitialJs.some((path) => path.includes("browser-catalog")));

    const backLink = p.locator("header .submit-link");
    await backLink.hover();
    await backLink.focus();
    await p.locator("header .brand").hover();
    assert.equal(
      await p.locator('head link[rel="prefetch"][href="/"]').count(),
      1,
    );

    // Direct entry on /?q=... searches prompt body text deterministically.
    await p.goto(origin + "/?q=defend");
    await p.waitForSelector("article");
    assert.equal(await p.locator("article").count(), filter({ q: "defend" }).length);

    // Hover/focus on Submit, Hand to an agent, and Burn Plan deduplicates prefetch links and chunks.
    const submitLink = p.locator("header .submit-link");
    await submitLink.hover();
    await submitLink.focus();
    await p.locator('footer a[href="/submit"]').hover();
    assert.equal(
      await p.locator('head link[rel="prefetch"][href="/submit"]').count(),
      1,
    );

    const beforeHandoff = jsRequests.length;
    const handoffBtn = p.locator(".handoff button");
    await handoffBtn.hover();
    await handoffBtn.focus();
    await handoffBtn.hover();
    await handoffBtn.click();
    await p.locator("dialog[open]").waitFor();
    await p.keyboard.press("Escape");
    await p.locator("dialog").waitFor({ state: "hidden" });
    const handoffChunks = jsRequests.slice(beforeHandoff).filter((path) => path.includes("Handoff"));
    assert.equal(handoffChunks.length, 1);

    // Direct entry on /#slop-audit and /#unknown-slug + back/forward navigation.
    await p.goto(origin + "/#slop-audit");
    await p.locator("dialog[open]").waitFor();
    assert.equal(await p.locator(".missing-slug").count(), 0);
    await p.goto(origin + "/#unknown-slug");
    await p.locator(".missing-slug").waitFor();
    await p.goBack();
    await p.locator("dialog[open]").waitFor();
    await p.goForward();
    await p.locator(".missing-slug").waitFor();

    // Non-empty Burn Plan on /submit shows accurate count without catalog on initial paint,
    // then lazy-loads Burn Plan drawer on open and supports remove + clear all cleanly.
    await p.goto(origin);
    await p.waitForSelector("article");
    await p.locator("article .add").nth(0).click();
    await p.locator("article .add").nth(1).click();
    jsRequests.length = 0;
    await p.goto(origin + "/submit");
    await p.waitForSelector("section.builder form");
    assert.equal(await p.locator(".plan > span").innerText(), "2");
    assert.equal(await p.locator(".plan-bar").innerText(), "Burn Plan (2) · Review & Copy");
    assert.ok(!jsRequests.some((path) => path.includes("browser-catalog")));

    const planBtn = p.locator(".plan");
    await planBtn.hover();
    await planBtn.focus();
    await planBtn.click();
    await p.locator("dialog[open]").waitFor();
    await p.locator("dialog[open] .row").first().waitFor();
    assert.equal(await p.locator("dialog[open] .row").count(), 2);
    await p.locator("dialog[open]").getByRole("button", { name: /Remove/ }).first().click();
    assert.equal(await p.locator("dialog[open] .row").count(), 1);
    assert.equal(await p.locator(".plan > span").innerText(), "1");
    await p.locator("dialog[open]").getByText("Clear all").click();
    await p.locator("dialog[open]").getByRole("link", { name: "Browse playbooks" }).waitFor();
    assert.equal(await p.locator(".plan > span").innerText(), "0");
    await p.keyboard.press("Escape");
    await p.locator("dialog").waitFor({ state: "hidden" });
  });

  // 12. Cold / offline before hovering: Handoff & Burn Plan show dismissible error + retry without crashing #root.
  await withContext({ viewport: { width: 1280, height: 800 } }, async (ctx) => {
    const p = await ctx.newPage();
    await p.goto(origin);
    await p.waitForSelector("article");
    await ctx.setOffline(true);

    await p.evaluate(() => document.querySelector(".handoff button").click());
    await p.locator("dialog[open]").waitFor();
    await p.locator('dialog[open] [role="alert"]').waitFor();
    assert.ok((await p.locator("article").count()) === catalog.length);
    await p.locator("dialog[open]").getByRole("button", { name: "Try again" }).waitFor();
    await p.keyboard.press("Escape");
    await p.locator("dialog").waitFor({ state: "hidden" });

    await p.evaluate(() => document.querySelector(".plan").click());
    await p.locator("dialog[open]").waitFor();
    await p.locator('dialog[open] [role="alert"]').waitFor();
    await ctx.setOffline(false);
    await p.locator("dialog[open]").getByRole("button", { name: "Try again" }).click();
    await p.locator("dialog[open]").getByRole("button", { name: "Browse playbooks" }).waitFor();
    await p.keyboard.press("Escape");
    await p.locator("dialog").waitFor({ state: "hidden" });

    await p.locator(".handoff button").click();
    await p.locator("dialog[open] pre").waitFor();
    await p.keyboard.press("Escape");
    await p.locator("dialog").waitFor({ state: "hidden" });
  });

  // 13. Cold /submit with saved plan + unsaved form draft: offline Burn Plan preserves draft and recovers on reconnect.
  await withContext({ viewport: { width: 1280, height: 800 } }, async (ctx) => {
    const p = await ctx.newPage();
    await p.addInitScript(() => {
      localStorage.setItem("plan", JSON.stringify(["slop-audit"]));
    });
    await p.goto(origin + "/submit");
    await p.waitForSelector("section.builder form");
    await p.locator("#title").fill("Unsaved offline title");
    await p.locator("#summary").fill("Unsaved offline summary text.");
    await ctx.setOffline(true);

    await p.evaluate(() => document.querySelector(".plan").click());
    await p.locator("dialog[open]").waitFor();
    await p.locator('dialog[open] [role="alert"]').waitFor();
    assert.equal(await p.locator("#title").inputValue(), "Unsaved offline title");
    assert.equal(await p.locator("#summary").inputValue(), "Unsaved offline summary text.");

    await p.keyboard.press("Escape");
    await p.locator("dialog").waitFor({ state: "hidden" });
    assert.equal(await p.locator("#title").inputValue(), "Unsaved offline title");

    await ctx.setOffline(false);
    await p.locator(".plan").click();
    await p.locator("dialog[open] .row").first().waitFor();
    assert.equal(await p.locator("dialog[open] .row").count(), 1);
    await p.keyboard.press("Escape");
    await p.locator("dialog").waitFor({ state: "hidden" });
    assert.equal(await p.locator("#title").inputValue(), "Unsaved offline title");
    assert.equal(await p.locator("#summary").inputValue(), "Unsaved offline summary text.");
  });

  // 14. Cold /submit with empty Burn Plan open: offline storage update from another tab stays mounted with retry.
  await withContext({ viewport: { width: 1280, height: 800 } }, async (ctx) => {
    const p = await ctx.newPage();
    await p.goto(origin + "/submit");
    await p.waitForSelector("section.builder form");
    await p.locator("#title").fill("Draft survives storage offline");
    await p.locator(".plan").click();
    await p.locator("dialog[open]").getByRole("link", { name: "Browse playbooks" }).waitFor();

    await ctx.setOffline(true);
    await p.evaluate(() => {
      const raw = JSON.stringify(["slop-audit"]);
      localStorage.setItem("plan", raw);
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: "plan",
          newValue: raw,
          storageArea: localStorage,
        }),
      );
    });
    await p.locator('dialog[open] [role="alert"]').waitFor();
    assert.equal(await p.locator("#title").inputValue(), "Draft survives storage offline");

    await ctx.setOffline(false);
    await p.locator("dialog[open]").getByRole("button", { name: "Try again" }).click();
    await p.locator("dialog[open] .row").first().waitFor();
    assert.equal(await p.locator("dialog[open] .row").count(), 1);
    await p.keyboard.press("Escape");
    await p.locator("dialog").waitFor({ state: "hidden" });
    assert.equal(await p.locator("#title").inputValue(), "Draft survives storage offline");
  });

  // 15. Delayed lazy chunk: pressing Escape and opening View Full cancels stale Handoff open.
  await withContext({ viewport: { width: 1280, height: 800 } }, async (ctx) => {
    const p = await ctx.newPage();
    let releaseHandoff;
    const handoffGate = new Promise((resolve) => {
      releaseHandoff = resolve;
    });
    await p.route("**/assets/Handoff-*.js", async (route) => {
      await handoffGate;
      await route.continue();
    });
    await p.goto(origin);
    await p.waitForSelector("article");

    await p.evaluate(() => document.querySelector(".handoff button").click());
    await p.locator("dialog[open]").waitFor();
    assert.equal(await p.locator("#dialog-title").innerText(), "Hand to an agent");
    await p.keyboard.press("Escape");
    await p.locator("dialog").waitFor({ state: "hidden" });

    await p.locator("article").first().getByText("View Full").click();
    await p.locator("dialog[open]").waitFor();
    const expectedTitle = catalog[0].title;
    assert.equal(await p.locator("#dialog-title").innerText(), expectedTitle);

    releaseHandoff();
    await p.waitForTimeout(100);
    assert.equal(await p.locator("#dialog-title").innerText(), expectedTitle);
    assert.equal(await p.locator("dialog[open]").count(), 1);
    await p.keyboard.press("Escape");
    await p.locator("dialog").waitFor({ state: "hidden" });
  });

  // Keyboard navigation and focus-management regression suite (keyboard-driven flows,
  // with mouse clicks only where needed to trigger external cross-tab or setup actions).
  async function getActiveState(p) {
    return p.evaluate(() => {
      const el = document.activeElement;
      if (!el) return { tag: "NONE", isBody: true, inDialog: false, hasOutline: false };
      const parent = el.parentElement;
      const style = getComputedStyle(el);
      const parentStyle = parent ? getComputedStyle(parent) : null;
      const hasOwnOutline =
        style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0;
      const hasParentOutline =
        !!parent &&
        (parent.classList.contains("search") || parent.classList.contains("facet")) &&
        parentStyle.outlineStyle !== "none" &&
        parseFloat(parentStyle.outlineWidth) > 0;
      const rect = el.getBoundingClientRect();
      const mast = document.querySelector(".mast");
      const mastRect = mast ? mast.getBoundingClientRect() : null;
      const mastStyle = mast ? getComputedStyle(mast) : null;
      const mastSticky =
        !!mastStyle &&
        (mastStyle.position === "sticky" || mastStyle.position === "fixed");
      const obscuredByMast =
        !el.closest("dialog[open]") &&
        !el.closest(".mast") &&
        !el.classList.contains("skip") &&
        mastSticky &&
        !!mastRect &&
        rect.height > 0 &&
        rect.top < mastRect.bottom - 1 &&
        rect.bottom > mastRect.top;
      return {
        tag: el.tagName,
        id: el.id || "",
        cls: typeof el.className === "string" ? el.className : "",
        ariaLabel: el.getAttribute("aria-label") || "",
        text: (el.textContent || "").trim(),
        href: el.getAttribute("href") || "",
        isBody: el === document.body || el === document.documentElement,
        inDialog: !!el.closest("dialog[open]"),
        focusVisible: el.matches(":focus-visible"),
        hasOutline: hasOwnOutline || hasParentOutline,
        obscuredByMast,
      };
    });
  }

  async function tabTo(p, predicate, maxTabs = 80, shift = false) {
    for (let i = 0; i < maxTabs; i++) {
      await p.keyboard.press(shift ? "Shift+Tab" : "Tab");
      const state = await getActiveState(p);
      if (predicate(state)) return state;
    }
    return null;
  }

  // 16. Catalog "/" keyboard-only flow: Dismiss safety notice, "/" shortcut guards,
  //     Clear filters focus return, and modal Detail Drawer focus trap + Escape/Close return.
  await withContext({ viewport: { width: 1280, height: 800 }, colorScheme: "light" }, async (ctx) => {
    const p = await ctx.newPage();
    await p.goto(origin);
    await p.waitForSelector("article");

    // Expand safety notice via Space, dismiss via Enter -> focus moves to <search> landmark without scroll jump,
    // and next Tab lands directly on the search input.
    const summary = await tabTo(p, (s) => s.tag === "SUMMARY");
    assert.ok(summary && summary.hasOutline);
    await p.keyboard.press("Space");
    assert.equal(await p.locator(".notice details[open]").count(), 1);
    const dismissNotice = await tabTo(p, (s) => s.ariaLabel === "Dismiss safety notice");
    assert.ok(dismissNotice && dismissNotice.hasOutline);
    await p.keyboard.press("Enter");
    assert.equal(await p.locator(".notice").count(), 0);
    let active = await getActiveState(p);
    assert.equal(active.isBody, false);
    assert.equal(active.tag, "SEARCH");
    assert.equal(await p.locator(".catalog-page").evaluate((el) => el.scrollTop), 0);
    await p.keyboard.press("Tab");
    active = await getActiveState(p);
    assert.equal(active.ariaLabel, "Search playbooks");
    assert.equal(active.hasOutline, true);

    // "/" must NOT steal focus from <select> or contenteditable, but MUST work elsewhere.
    const catSelect = await tabTo(p, (s) => s.tag === "SELECT" && s.ariaLabel === "Category");
    assert.ok(catSelect && catSelect.hasOutline);
    await p.keyboard.press("/");
    active = await getActiveState(p);
    assert.equal(active.tag, "SELECT");
    assert.equal(active.ariaLabel, "Category");

    await p.evaluate(() => {
      const div = document.createElement("div");
      div.id = "kb-ce-probe";
      div.contentEditable = "true";
      div.tabIndex = 0;
      document.body.appendChild(div);
      div.focus();
    });
    await p.keyboard.press("/");
    assert.equal((await getActiveState(p)).id, "kb-ce-probe");
    await p.evaluate(() => document.getElementById("kb-ce-probe")?.remove());

    await p.locator("header .brand").focus();
    await p.keyboard.press("/");
    assert.equal((await getActiveState(p)).ariaLabel, "Search playbooks");

    // Clear filters via Enter and Space restores focus cleanly to search input.
    await p.keyboard.type("claude ui audit");
    const clearBtn = await tabTo(p, (s) => s.text.includes("Clear filters"));
    assert.ok(clearBtn && clearBtn.hasOutline);
    await p.keyboard.press("Enter");
    active = await getActiveState(p);
    assert.equal(active.isBody, false);
    assert.equal(active.ariaLabel, "Search playbooks");
    assert.equal(await p.getByRole("searchbox").inputValue(), "");

    await p.keyboard.type("slop");
    const clearBtnSpace = await tabTo(p, (s) => s.text.includes("Clear filters"));
    assert.ok(clearBtnSpace);
    await p.keyboard.press("Space");
    active = await getActiveState(p);
    assert.equal(active.ariaLabel, "Search playbooks");
    assert.equal(await p.getByRole("searchbox").inputValue(), "");

    // Open Detail drawer via Enter on View Full, verify Shift+Tab / Tab containment + focus-visible,
    // and Escape + Close button return focus to View Full.
    const viewFull = await tabTo(p, (s) => s.text === "View Full");
    assert.ok(viewFull && viewFull.hasOutline);
    await p.keyboard.press("Enter");
    await p.locator("dialog[open]").waitFor();
    assert.equal((await getActiveState(p)).id, "dialog-title");

    // Shift+Tab from #dialog-title wraps to last focusable control inside dialog.
    await p.keyboard.press("Shift+Tab");
    active = await getActiveState(p);
    assert.equal(active.inDialog, true);
    assert.equal(active.isBody, false);
    assert.equal(active.hasOutline, true);
    assert.equal(active.text, "Copy Prompt");

    // Tab from last focusable control wraps back to Close button inside dialog.
    await p.keyboard.press("Tab");
    active = await getActiveState(p);
    assert.equal(active.inDialog, true);
    assert.equal(active.ariaLabel, "Close");
    assert.equal(active.hasOutline, true);

    await p.keyboard.press("Escape");
    await p.locator("dialog").waitFor({ state: "hidden" });
    active = await getActiveState(p);
    assert.equal(active.isBody, false);
    assert.equal(active.text, "View Full");

    // Reopen via Space on View Full, Tab to Close, activate via Enter -> returns to View Full.
    await p.keyboard.press("Space");
    await p.locator("dialog[open]").waitFor();
    await p.keyboard.press("Tab");
    assert.equal((await getActiveState(p)).ariaLabel, "Close");
    await p.keyboard.press("Enter");
    await p.locator("dialog").waitFor({ state: "hidden" });
    assert.equal((await getActiveState(p)).text, "View Full");
  });

  // 17. /#unknown-slug keyboard Dismiss and /#slop-audit direct deep-link Escape focus.
  await withContext({ viewport: { width: 1280, height: 800 } }, async (ctx) => {
    const p = await ctx.newPage();
    await p.goto(origin + "/#unknown-slug");
    await p.locator(".missing-slug").waitFor();
    const dismiss = await tabTo(p, (s) => s.text === "Dismiss");
    assert.ok(dismiss && dismiss.hasOutline);
    await p.keyboard.press("Enter");
    assert.equal(await p.locator(".missing-slug").count(), 0);
    assert.equal(p.url(), origin + "/");
    let active = await getActiveState(p);
    assert.equal(active.isBody, false);
    assert.equal(active.ariaLabel, "Search playbooks");

    const deepLinkPage = await ctx.newPage();
    await deepLinkPage.goto(origin + "/#slop-audit");
    await deepLinkPage.locator("dialog[open]").waitFor();
    assert.equal((await getActiveState(deepLinkPage)).id, "dialog-title");
    await deepLinkPage.keyboard.press("Escape");
    await deepLinkPage.locator("dialog").waitFor({ state: "hidden" });
    active = await getActiveState(deepLinkPage);
    assert.equal(active.isBody, false);
    assert.equal(active.id, "content");
  });

  // 18. Burn Plan (/ and /submit) keyboard Remove & Clear all focus + offline AsyncPanel retry focus.
  await withContext({ viewport: { width: 1280, height: 800 } }, async (ctx) => {
    const p = await ctx.newPage();
    await p.goto(origin);
    await p.waitForSelector("article");

    // Add 3 playbooks via keyboard.
    for (let idx = 0; idx < 3; idx++) {
      await p.locator("article .add").nth(idx).focus();
      await p.keyboard.press("Space");
    }
    await p.locator(".plan-bar").focus();
    await p.keyboard.press("Enter");
    await p.locator("dialog[open] .row").first().waitFor();

    // Remove first item via Enter -> focus moves to next remaining Remove button.
    const rem1 = await tabTo(p, (s) => s.ariaLabel.startsWith("Remove "));
    assert.ok(rem1 && rem1.hasOutline);
    await p.keyboard.press("Enter");
    await p.waitForFunction(() => document.querySelectorAll("dialog[open] .row").length === 2);
    let active = await getActiveState(p);
    assert.equal(active.isBody, false);
    assert.equal(active.inDialog, true);
    assert.ok(active.ariaLabel.startsWith("Remove "));

    // Move to the second (last) Remove button and press Space -> focus moves to remaining Remove button.
    const remLast = await tabTo(p, (s) => s.ariaLabel.startsWith("Remove "));
    assert.ok(remLast);
    await p.keyboard.press("Space");
    await p.waitForFunction(() => document.querySelectorAll("dialog[open] .row").length === 1);
    active = await getActiveState(p);
    assert.equal(active.isBody, false);
    assert.equal(active.inDialog, true);
    assert.ok(active.ariaLabel.startsWith("Remove "));

    // Remove final item via Enter -> focus moves to Browse playbooks inside dialog.
    await p.keyboard.press("Enter");
    await p.locator("dialog[open]").getByRole("button", { name: "Browse playbooks" }).waitFor();
    active = await getActiveState(p);
    assert.equal(active.isBody, false);
    assert.equal(active.inDialog, true);
    assert.equal(active.text, "Browse playbooks");

    // Escape after clearing from PlanBar falls back to header .plan button.
    await p.keyboard.press("Escape");
    await p.locator("dialog").waitFor({ state: "hidden" });
    active = await getActiveState(p);
    assert.equal(active.isBody, false);
    assert.ok(active.cls.includes("plan"));

    // Clear all via keyboard moves focus to Browse playbooks inside dialog.
    for (let idx = 0; idx < 2; idx++) {
      await p.locator("article .add").nth(idx).focus();
      await p.keyboard.press("Enter");
    }
    await p.locator("header .plan").focus();
    await p.keyboard.press("Enter");
    await p.locator("dialog[open] .clear-plan").waitFor();
    const clearAll = await tabTo(p, (s) => s.text === "Clear all");
    assert.ok(clearAll && clearAll.hasOutline);
    await p.keyboard.press("Enter");
    await p.locator("dialog[open]").getByRole("button", { name: "Browse playbooks" }).waitFor();
    active = await getActiveState(p);
    assert.equal(active.isBody, false);
    assert.equal(active.inDialog, true);
    assert.equal(active.text, "Browse playbooks");
    await p.keyboard.press("Escape");
    await p.locator("dialog").waitFor({ state: "hidden" });

    // /submit Burn Plan Remove last item and Clear all via keyboard focus Browse playbooks link.
    await p.evaluate(() => {
      localStorage.setItem("plan", JSON.stringify(["slop-audit", "ci-signal-audit"]));
    });
    await p.goto(origin + "/submit");
    await p.waitForSelector("section.builder form");
    await p.locator("header .plan").focus();
    await p.keyboard.press("Enter");
    await p.locator("dialog[open] .row").first().waitFor();
    const subRem1 = await tabTo(p, (s) => s.ariaLabel.startsWith("Remove "));
    assert.ok(subRem1);
    await p.keyboard.press("Enter");
    await p.waitForFunction(() => document.querySelectorAll("dialog[open] .row").length === 1);
    active = await getActiveState(p);
    assert.equal(active.inDialog, true);
    assert.ok(active.ariaLabel.startsWith("Remove "));
    await p.keyboard.press("Enter");
    await p.locator("dialog[open]").getByRole("link", { name: "Browse playbooks" }).waitFor();
    active = await getActiveState(p);
    assert.equal(active.isBody, false);
    assert.equal(active.inDialog, true);
    assert.equal(active.tag, "A");
    assert.equal(active.text, "Browse playbooks");
    await p.keyboard.press("Escape");
    await p.locator("dialog").waitFor({ state: "hidden" });

    // /submit Clear all via keyboard.
    await p.evaluate(() => {
      localStorage.setItem("plan", JSON.stringify(["slop-audit"]));
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: "plan",
          newValue: JSON.stringify(["slop-audit"]),
          storageArea: localStorage,
        }),
      );
    });
    await p.locator("header .plan").focus();
    await p.keyboard.press("Enter");
    await p.locator("dialog[open] .clear-plan").waitFor();
    const subClear = await tabTo(p, (s) => s.text === "Clear all");
    assert.ok(subClear);
    await p.keyboard.press("Enter");
    await p.locator("dialog[open]").getByRole("link", { name: "Browse playbooks" }).waitFor();
    active = await getActiveState(p);
    assert.equal(active.isBody, false);
    assert.equal(active.inDialog, true);
    assert.equal(active.text, "Browse playbooks");
    await p.keyboard.press("Escape");
    await p.locator("dialog").waitFor({ state: "hidden" });
  });

  // 19. Offline AsyncPanel retry via keyboard (still-offline + reconnected) + Handoff focus trap.
  await withContext({ viewport: { width: 1280, height: 800 } }, async (ctx) => {
    const p = await ctx.newPage();
    await p.goto(origin);
    await p.waitForSelector("article");
    await ctx.setOffline(true);

    const handoffBtn = await tabTo(p, (s) => s.text.includes("Hand to an agent"));
    assert.ok(handoffBtn);
    await p.keyboard.press("Enter");
    await p.locator('dialog[open] [role="alert"]').waitFor();
    const retryBtn = await tabTo(p, (s) => s.text === "Try again");
    assert.ok(retryBtn && retryBtn.hasOutline);

    // Retry while still offline keeps focus on Try again inside dialog.
    await p.keyboard.press("Enter");
    await p.locator('dialog[open] [role="alert"] button').waitFor();
    let active = await getActiveState(p);
    assert.equal(active.isBody, false);
    assert.equal(active.inDialog, true);
    assert.equal(active.text, "Try again");

    // Reconnect and retry via keyboard -> focus stays on #dialog-title inside dialog, Tab wraps cleanly.
    await ctx.setOffline(false);
    await p.keyboard.press("Enter");
    await p.locator("dialog[open] .agent-files").waitFor();
    active = await getActiveState(p);
    assert.equal(active.isBody, false);
    assert.equal(active.inDialog, true);
    assert.equal(active.id, "dialog-title");

    await p.keyboard.press("Shift+Tab");
    active = await getActiveState(p);
    assert.equal(active.inDialog, true);
    assert.equal(active.text, "Copy starter prompt");
    await p.keyboard.press("Tab");
    active = await getActiveState(p);
    assert.equal(active.inDialog, true);
    assert.equal(active.ariaLabel, "Close");

    await p.keyboard.press("Escape");
    await p.locator("dialog").waitFor({ state: "hidden" });
    active = await getActiveState(p);
    assert.equal(active.isBody, false);
    assert.ok(active.text.includes("Hand to an agent"));
  });

  // 20. /submit desktop & mobile keyboard walkthrough (issue jump, no sticky-header occlusion,
  //     stubbed keyboard export) + /privacy & /terms light/dark focus-visible & Space theme toggle.
  for (const [viewport, colorScheme] of [
    [{ width: 1280, height: 800 }, "dark"],
    [{ width: 390, height: 844 }, "light"],
  ]) {
    await withContext({ viewport, colorScheme }, async (ctx) => {
      const p = await ctx.newPage();
      await p.addInitScript(() => {
        localStorage.setItem("plan", JSON.stringify(["slop-audit"]));
      });
      await p.goto(origin + "/submit");
      await p.waitForSelector("section.builder form");

      const title = await tabTo(p, (s) => s.id === "title");
      assert.ok(title && title.hasOutline && !title.obscuredByMast);
      // Blur #title by tabbing forward to trigger validation issues.
      const issueTitle = await tabTo(p, (s) => s.href === "#title");
      assert.ok(issueTitle && issueTitle.hasOutline);

      // Scroll down and activate #title issue link twice via keyboard Enter.
      for (let attempt = 0; attempt < 2; attempt++) {
        await p.evaluate(() => {
          const scroller = document.querySelector(".catalog-page");
          if (scroller) scroller.scrollTop = scroller.scrollHeight;
          else window.scrollTo(0, document.body.scrollHeight);
        });
        await p.locator('.issues a[href="#title"]').focus();
        await p.keyboard.press("Enter");
        const active = await getActiveState(p);
        assert.equal(active.id, "title");
        assert.equal(active.obscuredByMast, false);
        const labelClear = await p.locator("#title").evaluate((field) => {
          const label = field.closest("label").getBoundingClientRect();
          const mast = document.querySelector(".mast").getBoundingClientRect();
          return label.top >= mast.bottom - 1;
        });
        assert.equal(labelClear, true);
      }

      // Complete valid oversized draft via keyboard and trigger Copy JSON & open blank file with stubbed window.open.
      await p.locator("#title").fill("Keyboard audit check");
      await p.locator("#summary").fill("Verify keyboard export without mouse clicks.");
      await p.locator("#prompt").fill("Long draft ".repeat(500));
      await p.locator("#authorHandle").fill("@tester");
      await p.getByText("Copy JSON & open blank file").waitFor();
      await p.evaluate(() => {
        window.__kbOpens = [];
        window.open = (...args) => {
          window.__kbOpens.push(args);
          return null;
        };
        navigator.clipboard.writeText = () => Promise.resolve();
      });
      await p.getByText("Copy JSON & open blank file").focus();
      await p.keyboard.press("Enter");
      await p.getByRole("status").filter({ hasText: "JSON copied" }).waitFor();
      assert.equal(await p.evaluate(() => window.__kbOpens.length), 1);
    });
  }

  for (const route of ["/privacy", "/terms"]) {
    for (const colorScheme of ["light", "dark"]) {
      await withContext({ viewport: { width: 1280, height: 800 }, colorScheme }, async (ctx) => {
        const p = await ctx.newPage();
        await p.goto(origin + route);
        await p.waitForSelector("h1");
        let sawTheme = false;
        for (let i = 0; i < 20; i++) {
          await p.keyboard.press("Tab");
          const s = await getActiveState(p);
          if (s.isBody) break;
          assert.equal(s.hasOutline, true, `${route} ${colorScheme} missing focus ring at ${s.tag}`);
          assert.equal(s.obscuredByMast, false, `${route} ${colorScheme} obscured by .mast at ${s.tag}`);
          if (s.cls.includes("theme")) {
            sawTheme = true;
            const before = await p.evaluate(() => getComputedStyle(document.documentElement).colorScheme);
            await p.keyboard.press("Space");
            const after = await p.evaluate(() => getComputedStyle(document.documentElement).colorScheme);
            assert.notEqual(before, after, `${route} ${colorScheme} Space did not toggle theme`);
          }
        }
        assert.equal(sawTheme, true, `${route} ${colorScheme} did not reach theme checkbox`);
      });
    }
  }

  // 21. Cross-tab Burn Plan focus safety on "/" and "/submit":
  //     (a) External removal keeps focus on Copy Burn Plan (does not remount or jump to Remove).
  //     (b) External removal of a focused Remove row falls back to non-destructive #dialog-title.
  for (const route of ["/", "/submit"]) {
    await withContext({ viewport: { width: 1280, height: 800 } }, async (ctx) => {
      await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin });
      const seed = ["slop-audit", "ci-signal-audit"];
      const tabA = await ctx.newPage();
      const tabB = await ctx.newPage();
      await tabA.goto(origin + route);
      await tabA.evaluate((ids) => localStorage.setItem("plan", JSON.stringify(ids)), seed);
      await tabA.reload();
      await tabB.goto(origin + route);

      await tabA.locator("header .plan").click();
      await tabA.locator("dialog[open] .row").first().waitFor();
      await tabB.locator("header .plan").click();
      await tabB.locator("dialog[open] .row").first().waitFor();

      // (a) Focus Copy Burn Plan in Tab A, remove 1 item in Tab B -> Tab A keeps focus on Copy Burn Plan.
      const copyBtn = tabA.locator("dialog[open] .sticky button");
      await copyBtn.focus();
      assert.equal((await getActiveState(tabA)).text, "Copy Burn Plan");

      await tabB.locator("dialog[open] .row button").first().click();
      await tabA.waitForFunction(() => document.querySelectorAll("dialog[open] .row").length === 1);
      const afterExternal = await getActiveState(tabA);
      assert.equal(afterExternal.inDialog, true);
      assert.equal(afterExternal.text, "Copy Burn Plan");

      // Pressing Enter in Tab A copies the updated Burn Plan and does NOT remove the remaining item.
      await tabA.keyboard.press("Enter");
      await tabA.locator("dialog[open] .sticky button").filter({ hasText: "Copied" }).waitFor();
      assert.equal(
        JSON.parse(await tabA.evaluate(() => localStorage.getItem("plan"))).length,
        1,
      );

      // (b) Re-seed 2 items, focus first Remove in Tab A, remove that same item in Tab B ->
      //     Tab A falls back to non-destructive #dialog-title (never the next Remove button).
      await tabB.evaluate((ids) => {
        localStorage.setItem("plan", JSON.stringify(ids));
      }, seed);
      await tabA.reload();
      await tabB.reload();
      await tabA.locator("header .plan").click();
      await tabA.locator("dialog[open] .row").first().waitFor();
      await tabB.locator("header .plan").click();
      await tabB.locator("dialog[open] .row").first().waitFor();

      await tabA.locator("dialog[open] .row button").first().focus();
      await tabB.locator("dialog[open] .row button").first().click();
      await tabA.waitForFunction(() => document.querySelectorAll("dialog[open] .row").length === 1);
      const fallback = await getActiveState(tabA);
      assert.equal(fallback.isBody, false);
      assert.equal(fallback.inDialog, true);
      assert.equal(fallback.id, "dialog-title");
      assert.ok(!fallback.ariaLabel.startsWith("Remove "));

      // Pressing Enter on #dialog-title does NOT delete the remaining item.
      await tabA.keyboard.press("Enter");
      await tabA.waitForTimeout(50);
      assert.equal(await tabA.locator("dialog[open] .row").count(), 1);
      assert.equal(
        JSON.parse(await tabA.evaluate(() => localStorage.getItem("plan"))).length,
        1,
      );
    });
  }

  // 22. Repeated removals of the last Burn Plan item keep replacement Remove button + row title
  //     strictly clear of the sticky drawer header and footer at 1280x800 on "/" and "/submit".
  for (const route of ["/", "/submit"]) {
    await withContext({ viewport: { width: 1280, height: 800 } }, async (ctx) => {
      const ids = catalog.slice(0, 16).map((item) => item.id);
      const p = await ctx.newPage();
      await p.addInitScript((saved) => {
        localStorage.setItem("plan", JSON.stringify(saved));
      }, ids);
      await p.goto(origin + route);
      await p.locator("header .plan").focus();
      await p.keyboard.press("Enter");
      await p.locator("dialog[open] .row").nth(15).waitFor();

      const lastRemove = p.locator("dialog[open] .row button").last();
      await lastRemove.scrollIntoViewIfNeeded();
      await lastRemove.focus();
      for (let step = 0; step < 10; step++) {
        const expectedRemaining = 15 - step;
        await p.keyboard.press("Enter");
        await p.waitForFunction(
          (count) => document.querySelectorAll("dialog[open] .row").length === count,
          expectedRemaining,
        );
        const geom = await p.evaluate(() => {
          const el = document.activeElement;
          const row = el?.closest(".row");
          const title = row?.querySelector("span");
          const header = document.querySelector("dialog[open] .sheet > header");
          const sticky = document.querySelector("dialog[open] .sticky");
          const btnRect = el?.getBoundingClientRect();
          const rowRect = row?.getBoundingClientRect();
          const titleRect = title?.getBoundingClientRect();
          const headerRect = header?.getBoundingClientRect();
          const stickyRect = sticky?.getBoundingClientRect();
          return {
            isRemove: Boolean(el?.getAttribute("aria-label")?.startsWith("Remove ")),
            inDialog: Boolean(el?.closest("dialog[open]")),
            btnTop: btnRect?.top ?? -1,
            btnBottom: btnRect?.bottom ?? -1,
            rowTop: rowRect?.top ?? -1,
            rowBottom: rowRect?.bottom ?? -1,
            titleTop: titleRect?.top ?? -1,
            titleBottom: titleRect?.bottom ?? -1,
            headerBottom: headerRect?.bottom ?? -1,
            stickyTop: stickyRect?.top ?? -1,
            vh: window.innerHeight,
          };
        });
        assert.equal(geom.isRemove, true, `${route} step ${step}: expected Remove focus`);
        assert.equal(geom.inDialog, true, `${route} step ${step}: focus left dialog`);
        assert.ok(
          geom.btnTop >= geom.headerBottom && geom.rowTop >= geom.headerBottom && geom.titleTop >= geom.headerBottom,
          `${route} step ${step}: obscured by header ${JSON.stringify(geom)}`,
        );
        assert.ok(
          geom.btnBottom <= geom.stickyTop && geom.rowBottom <= geom.stickyTop && geom.titleBottom <= geom.stickyTop,
          `${route} step ${step}: obscured by sticky footer ${JSON.stringify(geom)}`,
        );
        assert.ok(
          geom.btnTop >= 0 && geom.btnBottom <= geom.vh,
          `${route} step ${step}: outside viewport ${JSON.stringify(geom)}`,
        );
      }
    });
  }

  // 23. P2 regressions:
  //     (a) /submit empty -> non-empty offline storage update keeps focus inside open drawer.
  //     (b) Mobile 390x844 PlanBar -> Clear all -> Escape scrolls fallback .plan into view.
  //     (c) Drawer Tab trap skips :disabled, visibility:hidden, and closed <details> body links.
  await withContext({ viewport: { width: 1280, height: 800 } }, async (ctx) => {
    const p = await ctx.newPage();
    await p.goto(origin + "/submit");
    await p.waitForSelector("section.builder form");
    await p.locator("header .plan").click();
    const browse = p.locator("dialog[open]").getByRole("link", { name: "Browse playbooks" });
    await browse.waitFor();
    await browse.focus();

    await ctx.setOffline(true);
    await p.evaluate(() => {
      const raw = JSON.stringify(["slop-audit"]);
      localStorage.setItem("plan", raw);
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: "plan",
          newValue: raw,
          storageArea: localStorage,
        }),
      );
    });
    await p.locator('dialog[open] [role="alert"]').waitFor();
    const afterOfflineAdd = await getActiveState(p);
    assert.equal(afterOfflineAdd.isBody, false);
    assert.equal(afterOfflineAdd.inDialog, true);
    assert.equal(afterOfflineAdd.id, "dialog-title");
    await p.keyboard.press("Tab");
    assert.equal((await getActiveState(p)).ariaLabel, "Close");
    await p.keyboard.press("Tab");
    assert.equal((await getActiveState(p)).text, "Try again");
  });

  await withContext({ viewport: { width: 390, height: 844 } }, async (ctx) => {
    const p = await ctx.newPage();
    await p.addInitScript(() => {
      localStorage.setItem("plan", JSON.stringify(["slop-audit"]));
    });
    await p.goto(origin);
    await p.waitForSelector(".plan-bar");
    await p.locator(".catalog-page").evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await p.locator(".plan-bar").focus();
    await p.keyboard.press("Enter");
    await p.locator("dialog[open] .clear-plan").waitFor();
    await p.locator("dialog[open] .clear-plan").focus();
    await p.keyboard.press("Enter");
    await p.locator("dialog[open]").getByRole("button", { name: "Browse playbooks" }).waitFor();
    await p.keyboard.press("Escape");
    await p.locator("dialog").waitFor({ state: "hidden" });

    const planCheck = await p.evaluate(() => {
      const el = document.activeElement;
      const rect = el?.getBoundingClientRect();
      return {
        isPlan: Boolean(el?.classList.contains("plan")),
        top: rect?.top ?? -1,
        bottom: rect?.bottom ?? -1,
        vh: window.innerHeight,
      };
    });
    assert.equal(planCheck.isPlan, true);
    assert.ok(
      planCheck.top >= 0 && planCheck.bottom <= planCheck.vh,
      `Fallback .plan off-screen on mobile: ${JSON.stringify(planCheck)}`,
    );
  });

  await withContext({ viewport: { width: 1280, height: 800 } }, async (ctx) => {
    const p = await ctx.newPage();
    await p.goto(origin + "/#slop-audit");
    await p.locator("dialog[open]").waitFor();
    const hiddenComputed = await p.evaluate(() => {
      const sheet = document.querySelector("dialog[open] .sheet");
      const wrap = document.createElement("div");
      const disabledBtn = document.createElement("button");
      disabledBtn.id = "probe-disabled";
      disabledBtn.disabled = true;
      disabledBtn.tabIndex = 0;
      disabledBtn.textContent = "Disabled with tabindex";

      const fieldset = document.createElement("fieldset");
      fieldset.disabled = true;
      const fieldsetBtn = document.createElement("button");
      fieldsetBtn.id = "probe-fieldset";
      fieldsetBtn.textContent = "Inside disabled fieldset";
      fieldset.appendChild(fieldsetBtn);

      const hiddenBtn = document.createElement("button");
      hiddenBtn.id = "probe-hidden";
      hiddenBtn.style.visibility = "hidden";
      hiddenBtn.textContent = "Visibility hidden";

      const details = document.createElement("details");
      details.id = "probe-details";
      const summary = document.createElement("summary");
      summary.id = "probe-summary";
      summary.textContent = "Closed summary";
      const closedLink = document.createElement("a");
      closedLink.id = "probe-closed-link";
      closedLink.href = "#closed";
      closedLink.textContent = "Closed link";
      details.append(summary, closedLink);

      // Append trailing probes AFTER the closed <details> summary so they sit at the very end
      // of the dialog, directly exercising Drawer's getTabbableElements() boundary wrap.
      wrap.append(details, disabledBtn, fieldset, hiddenBtn);
      sheet.appendChild(wrap);
      return getComputedStyle(hiddenBtn).visibility;
    });
    assert.equal(hiddenComputed, "hidden");

    // Shift+Tab from Close must wrap directly to #probe-summary (skipping trailing disabled/hidden/closed-body probes).
    await p.locator('dialog[open] button[aria-label="Close"]').focus();
    await p.keyboard.press("Shift+Tab");
    assert.equal((await getActiveState(p)).id, "probe-summary");

    // Tab from #probe-summary must wrap directly back to Close (never escaping dialog or landing on probes).
    await p.keyboard.press("Tab");
    assert.equal((await getActiveState(p)).ariaLabel, "Close");

    // Full forward Tab cycle visits #probe-summary and skips all non-tabbable probes.
    const visited = [];
    for (let i = 0; i < 20; i++) {
      await p.keyboard.press("Tab");
      const st = await getActiveState(p);
      assert.equal(st.inDialog, true, `Tab #${i} escaped dialog`);
      visited.push(st.id || st.ariaLabel || st.text);
      if (st.ariaLabel === "Close") break;
    }
    assert.ok(visited.includes("probe-summary"), "Should visit visible <summary>");
    assert.ok(!visited.includes("probe-disabled"), "Must skip disabled button with tabindex=0");
    assert.ok(!visited.includes("probe-fieldset"), "Must skip button inside disabled fieldset");
    assert.ok(!visited.includes("probe-hidden"), "Must skip visibility:hidden button");
    assert.ok(!visited.includes("probe-closed-link"), "Must skip link inside closed <details>");
  });

  // 24. Blocked-clipboard manual-copy textarea unmount on cross-tab Burn Plan edit ("/" and "/submit")
  //     returns focus synchronously to the surviving Copy Burn Plan button (never BODY).
  for (const route of ["/", "/submit"]) {
    await withContext({ viewport: { width: 1280, height: 800 } }, async (ctx) => {
      const seed = ["slop-audit", "ci-signal-audit"];
      const tabA = await ctx.newPage();
      const tabB = await ctx.newPage();
      await tabA.goto(origin + route);
      await tabA.evaluate((ids) => localStorage.setItem("plan", JSON.stringify(ids)), seed);
      await tabA.reload();
      await tabB.goto(origin + route);

      await tabA.locator("header .plan").click();
      await tabA.locator("dialog[open] .row").first().waitFor();
      await tabB.locator("header .plan").click();
      await tabB.locator("dialog[open] .row").first().waitFor();

      await tabA.evaluate(() => {
        navigator.clipboard.writeText = () => Promise.reject(new Error("blocked"));
        document.execCommand = () => false;
      });
      const copyBtn = tabA.locator("dialog[open] .sticky button");
      await copyBtn.focus();
      await tabA.keyboard.press("Enter");
      await tabA.locator("dialog[open] .manual textarea").waitFor();
      assert.equal((await getActiveState(tabA)).tag, "TEXTAREA");

      await tabB.locator("dialog[open] .row button").first().click();
      await tabA.waitForFunction(() => document.querySelectorAll("dialog[open] .row").length === 1);
      await tabA.locator("dialog[open] .manual").waitFor({ state: "detached" });
      const afterManualUnmount = await getActiveState(tabA);
      assert.equal(afterManualUnmount.isBody, false, `${route}: focus dropped to BODY`);
      assert.equal(afterManualUnmount.inDialog, true, `${route}: focus left dialog`);
      assert.equal(afterManualUnmount.tag, "BUTTON", `${route}: expected Copy Burn Plan button`);
      assert.equal(afterManualUnmount.text, "Copy Burn Plan", `${route}: expected Copy Burn Plan focus`);
    });
  }

  // 25. Pre-commit storage injection before single-item Remove ("/" and "/submit")
  //     preserves the injected item and falls back to non-destructive #dialog-title (never BODY).
  for (const route of ["/", "/submit"]) {
    await withContext({ viewport: { width: 1280, height: 800 } }, async (ctx) => {
      const p = await ctx.newPage();
      await p.addInitScript(() => {
        localStorage.setItem("plan", JSON.stringify(["slop-audit"]));
      });
      await p.goto(origin + route);
      await p.locator("header .plan").focus();
      await p.keyboard.press("Enter");
      await p.locator("dialog[open] .row").first().waitFor();
      const removeBtn = p.locator("dialog[open] .row button").first();
      await removeBtn.focus();

      // Inject a 2nd item into localStorage right before Enter commits the single-item removal.
      await p.evaluate(() => {
        localStorage.setItem("plan", JSON.stringify(["slop-audit", "ci-signal-audit"]));
      });
      await p.keyboard.press("Enter");
      await p.waitForFunction(
        () =>
          document.querySelectorAll("dialog[open] .row").length === 1 &&
          document.querySelector("dialog[open] .row span")?.textContent?.includes("CI checks"),
      );
      const st = await getActiveState(p);
      assert.equal(st.isBody, false, `${route}: focus dropped to BODY after pre-commit injection`);
      assert.equal(st.inDialog, true, `${route}: focus left dialog`);
      assert.equal(st.id, "dialog-title", `${route}: expected non-destructive #dialog-title fallback`);
      assert.equal(
        JSON.parse(await p.evaluate(() => localStorage.getItem("plan"))).length,
        1,
      );
    });
  }

  // 26. Delayed AsyncPanel retry failure respects deliberate focus on Close,
  //     and external Burn Plan clear while .plan-bar is focused restores focus to header .plan.
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const pageErrors = [];
    const unexpectedConsole = [];
    try {
      const p = await ctx.newPage();
      p.on("pageerror", (e) => pageErrors.push(e.message));
      p.on("console", (m) => {
        if (m.type() === "error" && !m.text().includes("ERR_FAILED")) {
          unexpectedConsole.push(m.text());
        }
      });
      let failRetry;
      const retryGate = new Promise((resolve) => {
        failRetry = resolve;
      });
      await p.route("**/assets/Handoff-*.js", async (route) => {
        await retryGate;
        await route.abort();
      });
      await p.goto(origin);
      await p.waitForSelector("article");
      await ctx.setOffline(true);

      await p.locator(".handoff button").focus();
      await p.keyboard.press("Enter");
      await p.locator('dialog[open] [role="alert"]').waitFor();
      await ctx.setOffline(false);
      await p.locator("dialog[open]").getByRole("button", { name: "Try again" }).focus();
      await p.keyboard.press("Enter");
      await p.locator('dialog[open] [role="status"]').waitFor();

      // User deliberately tabs to Close while retry is still loading.
      await p.keyboard.press("Tab");
      assert.equal((await getActiveState(p)).ariaLabel, "Close");
      failRetry();
      await p.locator('dialog[open] [role="alert"]').waitFor();
      assert.equal((await getActiveState(p)).ariaLabel, "Close");
      assert.deepEqual(pageErrors, []);
      assert.deepEqual(unexpectedConsole, []);
    } finally {
      await ctx.close();
    }
  }

  await withContext({ viewport: { width: 1280, height: 800 } }, async (ctx) => {
    const tabA = await ctx.newPage();
    const tabB = await ctx.newPage();
    await tabA.goto(origin);
    await tabA.evaluate(() => localStorage.setItem("plan", JSON.stringify(["slop-audit"])));
    await tabA.reload();
    await tabB.goto(origin);
    await tabA.locator(".plan-bar").waitFor();
    await tabA.locator(".plan-bar").focus();
    assert.ok((await getActiveState(tabA)).cls.includes("plan-bar"));

    await tabB.locator("header .plan").click();
    await tabB.locator("dialog[open] .clear-plan").click();
    await tabA.locator(".plan-bar").waitFor({ state: "detached" });
    const afterBarClear = await getActiveState(tabA);
    assert.equal(afterBarClear.isBody, false);
    assert.ok(afterBarClear.cls.includes("plan"));
  });

  // 27. Backward keyboard navigation (Shift+Tab from View Full) to Remove tool names,
  //     Clear filters, and .missing-slug Dismiss scrolls the focused search input strictly onscreen
  //     and clear of sticky .mast across mobile and desktop viewports.
  for (const [label, route, viewport, controlText] of [
    ["remove-tool-names-390", "/?q=claude+ui+audit", { width: 390, height: 844 }, "Remove tool names"],
    ["clear-filters-320", "/?q=slop", { width: 320, height: 640 }, "Clear filters"],
    ["missing-slug-390", "/#unknown-slug", { width: 390, height: 844 }, "Dismiss"],
    ["clear-filters-1280", "/?q=slop", { width: 1280, height: 800 }, "Clear filters"],
  ]) {
    await withContext({ viewport }, async (ctx) => {
      const p = await ctx.newPage();
      await p.goto(origin + route);
      await p.waitForSelector("article");
      const viewFull = await tabTo(p, (s) => s.text === "View Full");
      assert.ok(viewFull, `${label}: did not reach View Full`);
      if (viewport.width >= 1280) {
        // Scroll further down on desktop so the search pill starts above sticky .mast before Shift+Tab.
        await p.locator(".catalog-page").evaluate((el) => {
          el.scrollTop = 260;
        });
      }
      const control = await tabTo(p, (s) => s.text.includes(controlText), 40, true);
      assert.ok(control, `${label}: Shift+Tab did not reach ${controlText}`);
      await p.keyboard.press("Enter");

      const check = await p.evaluate(() => {
        const el = document.activeElement;
        const wrap = el?.closest(".search");
        const rect = el?.getBoundingClientRect();
        const wrapRect = wrap?.getBoundingClientRect();
        const mast = document.querySelector(".mast");
        const mastStyle = mast ? getComputedStyle(mast) : null;
        const mastRect = mast ? mast.getBoundingClientRect() : null;
        const sticky =
          !!mastStyle &&
          (mastStyle.position === "sticky" || mastStyle.position === "fixed");
        const headerBottom = sticky && mastRect ? mastRect.bottom : 0;
        return {
          ariaLabel: el?.getAttribute("aria-label") || "",
          rectTop: rect?.top ?? -1,
          rectBottom: rect?.bottom ?? -1,
          wrapTop: wrapRect?.top ?? -1,
          wrapBottom: wrapRect?.bottom ?? -1,
          headerBottom,
          vh: window.innerHeight,
        };
      });
      assert.equal(check.ariaLabel, "Search playbooks", `${label}: focus did not land on search input`);
      assert.ok(
        check.rectTop >= check.headerBottom &&
          check.rectBottom <= check.vh &&
          check.wrapTop >= check.headerBottom &&
          check.wrapBottom <= check.vh,
        `${label}: focused search input offscreen or obscured ${JSON.stringify(check)}`,
      );
    });
  }

  // 28. Mobile .plan-bar focus clip regression on Drawer close (390x844 and 375x812):
  //     (a) Closing View Full without adding preserves exact .catalog-page scrollTop.
  //     (b) Adding first Burn Plan item inside View Full (mounting .plan-bar) then pressing Escape
  //         keeps focused View Full strictly below .mast and strictly above .plan-bar + scrollport bottom
  //         with >= 12px focus-ring clearance.
  //     (c) Cross-tab first-item add while View Full is open then pressing Escape also avoids clipping.
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 375, height: 812 },
  ]) {
    await withContext({ viewport }, async (ctx) => {
      const p = await ctx.newPage();
      await p.goto(origin);
      await p.waitForSelector("article");

      // Reach first View Full strictly via keyboard Tab.
      const viewFull = await tabTo(p, (s) => s.text === "View Full");
      assert.ok(viewFull && viewFull.hasOutline, `${viewport.width}x${viewport.height}: did not reach View Full`);
      const scrollBefore = await p.locator(".catalog-page").evaluate((el) => el.scrollTop);

      // (a) Open View Full and press Escape without adding -> exact scroll position preserved.
      await p.keyboard.press("Enter");
      await p.locator("dialog[open]").waitFor();
      await p.keyboard.press("Escape");
      await p.locator("dialog").waitFor({ state: "hidden" });
      assert.equal((await getActiveState(p)).text, "View Full");
      assert.equal(
        await p.locator(".catalog-page").evaluate((el) => el.scrollTop),
        scrollBefore,
        `${viewport.width}x${viewport.height}: closing without adding changed scrollTop`,
      );

      // (b) Reopen View Full, Tab twice to Add to Burn Plan, press Enter, then Escape.
      await p.keyboard.press("Enter");
      await p.locator("dialog[open]").waitFor();
      await p.keyboard.press("Tab");
      await p.keyboard.press("Tab");
      assert.equal((await getActiveState(p)).text, "Add to Burn Plan");
      await p.keyboard.press("Enter");
      await p.locator("dialog[open]").getByText("Remove from Burn Plan").waitFor();
      await p.keyboard.press("Escape");
      await p.locator("dialog").waitFor({ state: "hidden" });
      await p.locator(".plan-bar").waitFor();

      const assertOpenerClear = async (label) => {
        const geom = await p.evaluate(() => {
          const el = document.activeElement;
          const rect = el?.getBoundingClientRect();
          const scroller = document.querySelector(".catalog-page");
          const scrollerRect = scroller?.getBoundingClientRect();
          const mast = document.querySelector(".mast");
          const mastRect = mast?.getBoundingClientRect();
          const mastStyle = mast ? getComputedStyle(mast) : null;
          const mastSticky =
            !!mastStyle &&
            (mastStyle.position === "sticky" || mastStyle.position === "fixed");
          const bar = document.querySelector(".plan-bar");
          const barRect = bar?.getBoundingClientRect();
          return {
            text: (el?.textContent || "").trim(),
            top: rect?.top ?? -1,
            bottom: rect?.bottom ?? -1,
            mastBottom: mastRect ? mastRect.bottom : 0,
            mastSticky,
            scrollerTop: scrollerRect?.top ?? 0,
            scrollerBottom: scrollerRect?.bottom ?? window.innerHeight,
            barTop: barRect?.top ?? window.innerHeight,
            vh: window.innerHeight,
          };
        });
        assert.equal(geom.text, "View Full", `${label}: focus did not return to View Full`);
        const minTop = Math.max(geom.scrollerTop, geom.mastSticky ? geom.mastBottom : 0);
        const visibleBottom = Math.min(geom.vh, geom.scrollerBottom, geom.barTop);
        assert.ok(
          geom.top >= minTop && geom.top >= Math.max(0, geom.mastBottom),
          `${label}: opener clipped by .mast or top edge ${JSON.stringify(geom)}`,
        );
        assert.ok(
          geom.bottom <= visibleBottom - 12 && geom.bottom <= geom.barTop - 12,
          `${label}: opener clipped by .plan-bar or missing focus-ring clearance ${JSON.stringify(geom)}`,
        );
      };

      await assertOpenerClear(`${viewport.width}x${viewport.height} in-drawer add`);

      // (c) Reset to empty Burn Plan, open View Full again, add first item from a second tab, then Escape.
      const tab2 = await ctx.newPage();
      await tab2.goto(origin);
      await tab2.waitForSelector("article");
      await tab2.locator("header .plan").click();
      await tab2.locator("dialog[open] .clear-plan").click();
      await p.locator(".plan-bar").waitFor({ state: "detached" });
      await p.locator(".catalog-page").evaluate((el) => {
        el.scrollTop = 0;
      });
      await p.locator("header .brand").focus();
      const viewFull2 = await tabTo(p, (s) => s.text === "View Full");
      assert.ok(viewFull2, `${viewport.width}x${viewport.height} cross-tab: did not reach View Full`);
      await p.keyboard.press("Enter");
      await p.locator("dialog[open]").waitFor();
      await tab2.locator('dialog[open] button[aria-label="Close"]').click();
      await tab2.locator("article .add").first().click();
      await p.locator(".plan > span").filter({ hasText: /^1$/ }).waitFor();
      await p.keyboard.press("Escape");
      await p.locator("dialog").waitFor({ state: "hidden" });
      await p.locator(".plan-bar").waitFor();
      await assertOpenerClear(`${viewport.width}x${viewport.height} cross-tab add`);
      await tab2.close();
    });
  }

  console.log("Chaos and keyboard regression suites OK");
} finally {
  await browser.close();
}
