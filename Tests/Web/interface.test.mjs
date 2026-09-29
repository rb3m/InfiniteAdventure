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
                      "fail", "hurt", "gain", "slider-row", "digest",
                      "field", "fields", "passage-turns", "dialog-actions",
                      "rewind-list", "rewind-point", "export-row", "export-links",
                      "export-link", "aside", "aside-question", "aside-answer",
                      "aside-note", "vocab", "coined", "reading", "seen", "glossary-total",
                      "fix", "fix-head", "fix-note", "fix-mark", "fix-wrote",
                      "fix-arrow", "fix-fixed", "fix-fine", "fix-nuance",
                      "fix-grammar", "fix-wrong", "fix-spelling", "fix-queried", "refused", "level-row"]) {
    assert.ok(css.includes(`.${name}`), `.${name} is applied by app.js but never styled`);
  }
});

test("furigana is styled, since the renderer can now emit it", () => {
  // `rt` is written by markdown.js and never appears in the shell, so the class
  // check above cannot see it. Unstyled, a reading renders at the browser's own
  // default — same weight as the prose, and Japanese at that size is a smudge.
  assert.ok(css.includes("rt {"), "markdown.js emits <rt> but the stylesheet never mentions it");
  assert.ok(css.includes("user-select: none"),
    "readings must not come along when the prose is copied");
  assert.ok(css.includes(":has(ruby)"),
    "a paragraph carrying furigana needs the line-height for it");
});

test("the Japanese chrome cannot reach a standard campaign", () => {
  // PRD-MugenMonogatari.md §9 is a list of what this mode leaves alone, and a list
  // like that is a claim. `applyChrome` rewrites the panel's own headings in place
  // and is irreversible within a page load, so the guard in front of it is the only
  // thing standing between an English campaign and a panel reading ここ.
  const fn = script.slice(script.indexOf("function renderVocabulary"));
  const body = fn.slice(0, fn.indexOf("\n}"));
  const guard = body.indexOf('sheet.mode !== "japanese"');
  assert.ok(guard > -1, "renderVocabulary no longer checks the mode");
  assert.ok(body.indexOf("applyChrome()") > guard,
    "applyChrome must sit behind the mode guard, not in front of it");
  assert.ok(body.indexOf("return;") > guard && body.indexOf("return;") < body.indexOf("applyChrome()"),
    "the guard must return before any chrome is applied");
});

test("the way out stays in English, deliberately", () => {
  // Leave and Settings are the controls somebody reaches for when they are lost,
  // and this interface has already paid once for making one of those hard to find.
  // Everything *about* the game is translated; the two exits are not.
  const chrome = script.slice(script.indexOf("const CHROME = ["), script.indexOf("const TONE = ["));
  assert.ok(!chrome.includes("panel-settings"));
  assert.ok(!chrome.includes('data-goto="campaigns"'));
  assert.ok(chrome.includes("show-character") && chrome.includes("show-rewind"));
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

  // And neither is the way out of the campaign. The foot holds the only route
  // to who you are, what happened, the world, a rewind, the campaign list and
  // the settings; hiding it on a phone costs 30px of prose and every one of
  // those six. The bare selector, not `.panel-foot::-webkit-scrollbar`, which is
  // allowed to hide a scrollbar and nearly failed this test on its own.
  assert.ok(!/\.panel-foot\s*{[^}]*display:\s*none/.test(narrow),
    "the panel foot is the only way to reach six things — it cannot be hidden");

  // Off the right edge is hidden too, and worse, because it looks like a
  // complete row. The foot was `flex-wrap: nowrap; overflow-x: auto` with the
  // scrollbar suppressed, which put the last button — the only way out of the
  // campaign — past the edge with nothing on screen to suggest it was there.
  const foot = narrow.slice(narrow.indexOf(".panel-foot {"));
  const rule = foot.slice(0, foot.indexOf("}"));
  assert.ok(!/flex-wrap:\s*nowrap/.test(rule),
    "a foot that does not wrap pushes its last button off the edge");
  assert.ok(!/overflow-x:\s*auto/.test(rule),
    "a hidden scrollbar makes an off-screen control undiscoverable");
});

test("reduced motion is honoured", () => {
  assert.ok(css.includes("prefers-reduced-motion"));
  const block = css.slice(css.indexOf("prefers-reduced-motion"));
  assert.ok(block.includes("animation: none"));
});

test("an element the script hides with `hidden` is not given a display it cannot beat", () => {
  // `hidden` is a UA style with the specificity of a type selector, so
  // `#boot { display: grid }` outranks it and the boot screen sits on top of the
  // game forever. Found by playing, not by reading.
  const displayed = new Set(
    [...css.matchAll(/#([\w-]+)\s*{[^}]*\bdisplay:/g)].map((m) => m[1])
  );

  const unbeatable = [];
  for (const match of script.matchAll(/\$\("([^"]+)"\)\.hidden\s*=/g)) {
    const id = match[1];
    if (!displayed.has(id)) continue;
    if (!new RegExp(`#${id}\\[hidden\\]`).test(css)) unbeatable.push(id);
  }

  assert.deepEqual(unbeatable, [],
    `these are hidden from the script but keep a display: ${unbeatable.join(", ")}`);
});

test("only the scene column scrolls while playing", () => {
  // The composer and the panel are furniture. If the play grid's row is auto, a
  // long inventory grows it past the viewport and the page scrolls the input
  // away — "what do I do now" then costs a scroll, which is the same complaint
  // as the panel behind a toggle.
  const block = (selector) => {
    const start = css.indexOf(selector + " {");
    assert.notEqual(start, -1, `${selector} is not styled`);
    return css.slice(start, css.indexOf("}", start));
  };

  const play = block("#view-play");
  assert.match(play, /grid-template-rows:\s*minmax\(0,\s*1fr\)/,
    "an auto row grows past the viewport");
  assert.match(play, /overflow:\s*hidden/);

  // A grid item's automatic minimum size is its content, so both children need
  // the floor removed or they push the grid open from the inside.
  for (const selector of [".prose", ".panel"]) {
    assert.match(block(selector), /min-height:\s*0/,
      `${selector} would grow to its content and scroll the page`);
  }

  assert.match(block(".scenes"), /overflow-y:\s*auto/);
});

test("the panel's controls stay reachable under a long inventory", () => {
  // The way out of a campaign, and the world bible, are in the panel foot. Two
  // dozen items in the bag scroll them past the bottom of a panel that is itself
  // the scrolling element, which is the same complaint as a collapsed panel: a
  // control you have to go looking for.
  const start = css.indexOf(".panel-foot {");
  assert.notEqual(start, -1);
  const foot = css.slice(start, css.indexOf("}", start));
  assert.match(foot, /position:\s*sticky/);
  assert.match(foot, /bottom:\s*0/);
  // Sticky over scrolling text needs something behind it or the list shows through.
  assert.match(foot, /background:/);
});

test("every panel control has a handler, and the dialog is shared", () => {
  // Six controls in the panel foot: four open the one dialog, and two leave the
  // game. A button in the shell with no listener is a control that silently does
  // nothing — which looks exactly like a control that is slow.
  const foot = html.slice(html.indexOf('class="panel-foot"'), html.indexOf("</footer>"));
  const buttons = [...foot.matchAll(/id="([^"]+)"/g)].map((m) => m[1]);

  assert.deepEqual(buttons,
    ["show-character", "show-story", "show-bible", "show-rewind", "panel-settings"]);

  for (const id of buttons) {
    assert.ok(
      new RegExp(`\\$\\("${id}"\\)\\.addEventListener`).test(script),
      `${id} is in the panel foot but nothing listens to it`
    );
  }

  // The sixth is `data-goto`, wired by the loop rather than by id. Both ways out
  // must be in the foot: this is the screen a player is stuck on.
  assert.ok(foot.includes('data-goto="campaigns"'),
    "there is no way back to the campaign list from inside a game");
});

test("settings returns to wherever it was opened from", () => {
  // It is reachable from the picker and from the middle of a game. A fixed Back
  // that always went to the campaign list would throw a player out of their
  // scene for having checked a number.
  assert.ok(!/id="settings-back"[^>]*data-goto/.test(html),
    "Back cannot be a fixed destination when there are two callers");
  assert.ok(script.includes('$("settings-back").addEventListener'));
  assert.ok(script.includes("state.settingsFrom"));
});

test("an aside is rendered as itself, never as a scene", () => {
  // The one thing an aside promises is that the story did not move. A browser
  // that painted it through renderScene would give it the player's line, a roll
  // rule and a fresh set of suggestions — three separate ways of saying that
  // something happened.
  assert.ok(script.includes("function renderAside("));

  const render = script.slice(script.indexOf("function renderAside("));
  const body = render.slice(0, render.indexOf("\n}"));
  assert.ok(!body.includes("renderMarkdown"), "an aside is the GM talking, not prose about the world");
  assert.ok(!body.includes("renderSuggestions"));
  assert.ok(!body.includes("renderRoll"));

  // Whether the story advanced is the server's answer, read from `kind` rather
  // than guessed at from which field came back null.
  assert.ok(script.includes('result.kind === "turn"'));
  assert.ok(script.includes('events.addEventListener("aside"'));

  // And no sheet is expected after one, because nothing on it changed.
  const stream = script.slice(script.indexOf('events.addEventListener("aside"'));
  assert.ok(!stream.slice(0, stream.indexOf("});")).includes("renderSheet"));

  // One dialog element, not four. Four would be four places to keep the same
  // close button working.
  assert.equal([...html.matchAll(/<dialog\b/g)].length, 1);
});

test("a rewind rebuilds the column from the server rather than trimming it", () => {
  // After a rewind the discarded turns are gone from the database. A browser
  // that removed them from the column itself would be holding its own opinion
  // about what happened, which is the one thing this design keeps out of it.
  assert.ok(script.includes("async function reloadScenes()"));

  const rewind = script.slice(script.indexOf("function confirmRewind"));
  assert.ok(rewind.includes("await reloadScenes()"), "the rewind must re-read the history");
  assert.ok(!/scenes[^\n]*removeChild|lastElementChild\.remove/.test(rewind));
});

test("the settings form is built from one list, not fourteen hand-written rows", () => {
  // Fourteen bounded numbers written out by hand is fourteen places for a name
  // to be typed wrong, and a mistyped one is a control that silently does
  // nothing — which looks exactly like a control the server ignored.
  assert.ok(script.includes("const SETTINGS = ["));

  const keys = [...script.matchAll(/\["(\w+)", "[^"]+", -?\d+, \d+\]/g)].map((m) => m[1]);
  assert.ok(keys.length >= 13, `expected the settings list, found ${keys.length} rows`);

  // Every key the form reads must be one the form also writes, or saving sends
  // a field the page never showed.
  assert.ok(script.includes("$(`set-${key}`)"));
});

test("the settings form redisplays what the server stored, not what was typed", () => {
  // The service clamps. A form that went on showing the number it submitted
  // would be telling the player the game is running on a value it is not.
  const submit = script.slice(script.indexOf('$("settings-form").addEventListener'));
  assert.match(submit.slice(0, 400), /fillSettings\(await api\("\/api\/settings", \{ method: "PUT"/);
});

test("an export is a link the browser saves, not a blob the script builds", () => {
  // The response carries Content-Disposition, so there is nothing for a script
  // to get wrong about a filename the server has already decided.
  assert.ok(script.includes('link.setAttribute("download", "")'));
  assert.ok(!script.includes("createObjectURL"));
});

test("an imported character can only ever pick a chip this world offers", () => {
  // character_options is the whole mechanism keeping a magic-wielding gnome out
  // of 1920s Chicago. The prefill may name an origin this world has never heard
  // of, and the wizard must not offer it just because a file said so.
  const handler = script.slice(script.indexOf('$("character-file").addEventListener'));
  assert.ok(handler.includes("if (value) pickChip("), "an empty suggestion must leave the chips alone");
  assert.ok(!/buildChips\([^)]*prefill/.test(handler), "the prefill must not add options");
});
