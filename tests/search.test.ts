import assert from "node:assert/strict";
import test from "node:test";
import { catalog, filter } from "../src/catalog.ts";
import { createFilter } from "../src/engine.ts";

const ui = catalog.filter((p) => p.category === "UI/UX & De-Slop");

test("UI ranks dedicated playbooks before incidental mentions and skips build and suite", () => {
  const results = filter({ q: "UI" });
  assert.equal(results[0].slug, "ui-slop");
  assert.deepEqual(new Set(results.slice(0, ui.length)), new Set(ui));
  assert.ok(!results.some((p) => p.slug === "slop-audit"));
  const example = { ...catalog[0], title: "Build a suite", prompt: "Run quickly." };
  const mention = { ...example, prompt: "Build the UI." };
  assert.deepEqual(createFilter([example, mention])({ q: "ui" }), [mention]);
});

test("UI cleanup matches de-slop across fields and requires every term", () => {
  const results = filter({ q: "  UI   cleanup " });
  assert.equal(results[0].title, "UI de-slop audit");
  assert.deepEqual(new Set(results), new Set(ui));
  assert.deepEqual(filter({ q: "UI cleanup nonexistentterm" }), []);
  assert.deepEqual(filter({ q: "UI cleanup filler" }).map((p) => p.slug), ["ui-slop"]);
});

test("handle searches keep underscores and ignore case", () => {
  for (const handle of ["@Voxyz_ai", "@kostyniuk00"]) {
    const expected = catalog.filter((p) => p.posts.some((s) => s.author === handle));
    assert.ok(expected.length);
    assert.deepEqual(filter({ q: handle.toUpperCase() }), expected);
  }
});

test("slugs, partial words, and common abbreviations remain searchable", () => {
  assert.equal(filter({ q: "ui-slop" })[0].slug, "ui-slop");
  assert.equal(filter({ q: "rollback" })[0].slug, "deploy-rollback-safety");
  assert.equal(filter({ q: "typescript" })[0].slug, "small-cleanup");
  assert.deepEqual(filter({ q: "ypescr" }), filter({ q: "typescript" }));
  assert.ok(filter({ q: "a11y" }).some((p) => p.slug === "specialists"));
  assert.deepEqual(filter({ q: " " }), catalog);
});
