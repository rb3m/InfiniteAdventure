// Static consistency between the shell and the script.
//
// There is no build step and no framework, so nothing checks that `$("panel-hp")`
// refers to an element that exists — a typo is a silent `null` and then a
// `TypeError` on the one code path that happens to run it. That is the class of
// bug a bundler would catch for free and this file catches instead.
//
// It parses text rather than a DOM on purpose: no dependency, and the questions
// being asked are about what the source says.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import test from "node:test";
import assert from "node:assert/strict";

const web = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "Web");
const html = readFileSync(join(web, "index.html"), "utf8");
const script = readFileSync(join(web, "assets", "app.js"), "utf8");
const css = readFileSync(join(web, "assets", "app.css"), "utf8");

const htmlIDs = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));

test("every element the script looks up exists in the shell", () => {
  // Ids the script *creates* rather than finds, so they cannot be in the HTML.
  const created = new Set(["tone-", "stat-"]);

  const missing = [];
  for (const match of script.matchAll(/\$\("([^"]+)"\)/g)) {
    const id = match[1];
    if ([...created].some((prefix) => id.startsWith(prefix))) continue;
    if (!htmlIDs.has(id)) missing.push(id);
  }

  assert.deepEqual(missing, [], `script looks up ids the shell does not define: ${missing.join(", ")}`);
});

test("every view the script switches to exists", () => {
  const views = new Set(
    [...html.matchAll(/id="view-([^"]+)"/g)].map((m) => m[1])
  );

  const missing = [];
  for (const match of script.matchAll(/\bshow\("([^"]+)"\)/g)) {
    if (!views.has(match[1])) missing.push(match[1]);
  }
  for (const match of html.matchAll(/data-goto="([^"]+)"/g)) {
    if (!views.has(match[1])) missing.push(match[1]);
  }

  assert.deepEqual(missing, []);
});

test("every class the script applies is styled", () => {
  // Not exhaustive — it checks the classes that carry meaning rather than
  // layout, which are the ones whose absence is invisible until someone dies in
  // a scene and nothing turns red.
  for (const name of ["scene", "said", "roll", "warning", "suggestion", "chip",
                      "campaign", "stat", "quest-item", "pulse", "low", "ok",
                      "fail", "hurt", "gain", "slider-row", "digest"]) {
    assert.ok(css.includes(`.${name}`), `.${name} is applied by app.js but never styled`);
  }
});

test("the shell loads exactly the two scripts and one stylesheet it has", () => {
  assert.ok(html.includes('src="/assets/app.js"'));
  assert.ok(html.includes('href="/assets/app.css"'));
  // markdown.js is imported by app.js as a module, never linked from the shell.
  assert.ok(!html.includes("markdown.js"));
  assert.ok(script.includes('from "/assets/markdown.js"'));
});

test("nothing reaches the page as HTML except through the escaping renderer", () => {
  // The prose is invented seconds earlier by a model and can quote a sign, a
  // letter or a ledger. One innerHTML, and it takes renderMarkdown's output.
  const assignments = [...script.matchAll(/\.innerHTML\s*=\s*([^;]+);/g)].map((m) => m[1].trim());
  assert.equal(assignments.length, 1);
  assert.match(assignments[0], /^renderMarkdown\(/);

  // And no other route to unescaped markup.
  assert.ok(!script.includes("insertAdjacentHTML"));
  assert.ok(!script.includes("outerHTML"));
  assert.ok(!/document\.write/.test(script));
});

test("the panel is never hidden behind a toggle on narrow screens", () => {
  // "What am I carrying" must never cost a turn. A collapsed panel makes it cost
  // a tap and a decision, which is the same thing.
  const narrow = css.slice(css.indexOf("@media (max-width: 46rem)"));
  assert.ok(narrow.includes("order: -1"), "the panel should move above the prose, not away");
  assert.ok(!/\.panel\s*{[^}]*display:\s*none/.test(narrow));
});

test("reduced motion is honoured", () => {
  assert.ok(css.includes("prefers-reduced-motion"));
  const block = css.slice(css.indexOf("prefers-reduced-motion"));
  assert.ok(block.includes("animation: none"));
});
