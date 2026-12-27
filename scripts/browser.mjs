import { HANDOFF, SITE_URL } from "../src/config.ts";
import { catalog } from "../src/catalog.ts";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { AxeBuilder } from "@axe-core/playwright";

const origin = process.env.ORIGIN || "http://127.0.0.1:5191";
const browser = await chromium.launch();
try {
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = [];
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
  for (const [width, height, colorScheme, name] of [
    [1440, 900, "light", "light"],
    [1440, 900, "dark", "dark"],
    [375, 812, "light", "mobile"],
    [390, 844, "dark", "mobile-dark"],
    [900, 560, "light"],
    [1024, 768, "dark"],
    [320, 640, "light"],
  ]) {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme });
    await page.goto(origin);
    await page.waitForSelector("article");
    await page.waitForSelector('[data-theme="' + colorScheme + '"]');
    assert.equal(await page.locator("article").count(), catalog.length);
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      width,
    );
    if (name) await page.screenshot({ path: "screenshots/" + name + ".png" });
    console.log(width, colorScheme, "OK");
    if (width === 1440 || width === 375) {
      await checkA11y(name);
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
  await input.focus();
  await page.keyboard.press("Control+v");
  assert.equal(await input.inputValue(), HANDOFF);
  await input.fill("@theo");
  await page
    .getByLabel("Category", { exact: true })
    .selectOption({ label: "Code Cleanup & Slop" });
  await page
    .getByLabel("Agent Mode", { exact: true })
    .selectOption({ label: "Multi-Agent" });
  await page
    .getByLabel("Burn Size", { exact: true })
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
  await page.keyboard.press("Control+v");
  assert.match(await input.inputValue(), /^Read only.*Read every source/);
  await input.fill("@theo");
  await first.getByText("View Full").click();
  const dialog = page.getByRole("dialog");
  await dialog.waitFor();
  assert.ok(page.url().endsWith("#slop-audit"));
  await dialog
    .getByRole("combobox")
    .selectOption({ label: "Claude Code (Read-Only Safe)" });
  assert.ok(
    (await dialog.locator("pre").innerText()).startsWith("Claude Code"),
  );
  await context.grantPermissions(["clipboard-read"], { origin });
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
  await page.locator(".plan").click();
  await dialog.waitFor();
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
  await page.keyboard.press("Escape");
  await first.getByText("View Full").click();
  await dialog.waitFor();
  assert.equal(await dialog.evaluate((el) => el.scrollWidth), 375);
  await checkA11y("prompt sheet");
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
  await page.goto(origin);
  await page.locator("header").getByText("Submit").click();
  assert.equal(page.url(), origin + "/submit");
  await page.evaluate(() => localStorage.clear());
  for (const [width, height, colorScheme, name, actionName] of [
    [1440, 940, "light", "submit-light", "Open PR on GitHub"],
    [1440, 940, "dark", "submit-dark", "Submit via GitHub Issue"],
    [375, 812, "light", "submit-mobile", "Copy JSON"],
    [320, 640, "dark", undefined, "Open PR on GitHub"],
  ]) {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme });
    await page.goto(origin + "/submit");
    await page.waitForSelector('[data-theme="' + colorScheme + '"]');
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
    const inactive = page.locator('.exports button[aria-disabled="true"]:enabled');
    assert.equal(await inactive.count(), 3);
    for (const button of await inactive.all()) {
      await button.hover();
      assert.equal(
        await button.evaluate((el) => getComputedStyle(el).backgroundColor),
        "rgba(0, 0, 0, 0)",
      );
    }
    if (width === 1440) await checkA11y("empty form " + name);
    // Playwright treats aria-disabled as disabled, so use real keyboard/pointer input.
    const action = page.getByRole("button", { name: actionName, exact: true });
    if (width === 1440) await action.click({ force: true });
    else await action.press("Enter");
    await page.locator("#title:focus").waitFor({ timeout: 3000 });
    for (const key of ["title", "slug", "summary", "prompt", "authorHandle", "sourceUrl"]) {
      assert.ok(await page.locator(`#${key}[aria-invalid="true"]`).isVisible());
      assert.ok(await page.locator(`small#${key}-error`).isVisible());
    }
    const alert = page.getByRole("alert");
    assert.match(await alert.innerText(), /Complete the 6 highlighted fields/);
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
    await page.locator("#sourceUrl").fill("http://example.org/docs");
    assert.equal(await page.locator(".exports a[href]").count(), 0);
    await action.press("Enter");
    await page.locator("#sourceUrl:focus").waitFor({ timeout: 3000 });
    assert.match(await alert.innerText(), /Complete the highlighted field above/);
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
        path: "screenshots/" + name + ".png",
        fullPage: true,
      });
    await checkA11y(name);
    // Keep the input focused through the click, as Safari can do.
    await handle.fill("hitpoint_hi");
    const copy = page.getByRole("button", { name: "Copy playbooks/check-doc-links.json" });
    await copy.hover({ timeout: 3000 });
    const [foreground, background] = await copy.evaluate((button) => {
      const style = getComputedStyle(button);
      button.addEventListener("mousedown", (event) => event.preventDefault(), { once: true });
      return [style.color, style.backgroundColor];
    });
    assert.notEqual(foreground, background);
    await copy.click();
    assert.equal(await handle.inputValue(), "hitpoint_hi");
    assert.equal(await alert.count(), 0);
    await page.locator("#prompt").focus();
    await page.locator("#prompt").selectText();
    await page.keyboard.press("Control+v");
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
    "Keyboard, clipboard, filters, history, mobile drawers, plan, theme, privacy and terms OK",
  );
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
