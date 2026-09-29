// Tests for the chat markdown renderer.
//
// Run through `scripts/test.sh` with the rest of the suite. Node's built-in test
// runner keeps this dependency-free, in the same spirit as the renderer itself.

import { test } from "node:test";
import assert from "node:assert/strict";
import { renderMarkdown } from "../../Web/assets/markdown.js";

// The answer comes from an agent that has just been reading arbitrary files.
// Everything below this line is about not trusting it.
test("HTML in a message is shown, never executed", () => {
  const html = renderMarkdown('<img src=x onerror="alert(1)"> and <script>alert(2)</script>');

  assert.ok(!html.includes("<img"));
  assert.ok(!html.includes("<script"));
  assert.ok(html.includes("&lt;script&gt;"));
});

test("A javascript: link is left as plain text", () => {
  const html = renderMarkdown("[click me](javascript:alert(1))");

  assert.ok(!html.includes("<a"));
  assert.ok(html.includes("click me"));
});

test("An http link becomes an anchor that cannot reach back", () => {
  const html = renderMarkdown("[docs](https://example.com/a?b=1)");

  assert.ok(html.includes('href="https://example.com/a?b=1"'));
  assert.ok(html.includes('rel="noopener noreferrer"'));
});

test("A quote in a link label cannot break out of the attribute", () => {
  const html = renderMarkdown('[a" onmouseover="x](https://example.com)');
  assert.ok(!html.includes('onmouseover="x"'));
});

test("A bare URL is linked", () => {
  assert.ok(renderMarkdown("see https://example.com now").includes('<a href="https://example.com"'));
});

test("Markup inside inline code is not interpreted", () => {
  const html = renderMarkdown("use `**not bold**` here");

  assert.ok(html.includes("<code>**not bold**</code>"));
  assert.ok(!html.includes("<strong>"));
});

test("A fenced block keeps its language and escapes its contents", () => {
  const html = renderMarkdown("```swift\nif a < b { }\n```");

  assert.ok(html.includes('data-language="swift"'));
  assert.ok(html.includes("if a &lt; b { }"));
  assert.ok(html.includes("code-copy"));
});

// A CLI cut off mid-answer — a timeout, or an agent that stopped — leaves the
// fence open. Rendering the remainder as prose would show raw code as paragraphs.
test("An unterminated fence is closed rather than leaking into prose", () => {
  const html = renderMarkdown("Here you go:\n\n```python\nprint(1)\nprint(2)");

  assert.ok(html.includes("<pre><code>"));
  assert.ok(html.includes("print(1)"));
  assert.ok(!html.includes("```"));
});

test("Headings, rules and blockquotes render", () => {
  assert.ok(renderMarkdown("## Title").includes("<h2>Title</h2>"));
  assert.ok(renderMarkdown("---").includes("<hr>"));
  assert.ok(renderMarkdown("> quoted").includes("<blockquote><p>quoted</p></blockquote>"));
});

test("A heading deeper than four levels stops at h4", () => {
  assert.ok(renderMarkdown("###### deep").includes("<h4>deep</h4>"));
});

test("A nested list goes inside the item above it, not beside it", () => {
  assert.equal(renderMarkdown("- a\n  - b\n- c"), "<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul>");
});

test("An ordered list is an ol", () => {
  assert.equal(renderMarkdown("1. first\n2. second"), "<ol><li>first</li><li>second</li></ol>");
});

test("Changing list kind at the same depth starts a new list", () => {
  const html = renderMarkdown("- bullet\n1. number");
  assert.equal(html, "<ul><li>bullet</li></ul><ol><li>number</li></ol>");
});

test("A pipe table becomes a table that can scroll", () => {
  const html = renderMarkdown("| a | b |\n| --- | --- |\n| 1 | 2 |");

  assert.ok(html.includes("table-wrap"));
  assert.ok(html.includes("<th>a</th>"));
  assert.ok(html.includes("<td>2</td>"));
});

test("Emphasis renders, and snake_case survives it", () => {
  assert.ok(renderMarkdown("**bold**").includes("<strong>bold</strong>"));
  assert.ok(renderMarkdown("*italic*").includes("<em>italic</em>"));
  assert.ok(renderMarkdown("~~gone~~").includes("<del>gone</del>"));

  const snake = renderMarkdown("call some_long_name(x)");
  assert.ok(!snake.includes("<em>"));
});

test("A single newline inside a paragraph becomes a break", () => {
  assert.equal(renderMarkdown("one\ntwo"), "<p>one<br>two</p>");
});

test("Empty input renders nothing", () => {
  assert.equal(renderMarkdown(""), "");
  assert.equal(renderMarkdown(undefined), "");
});

// ── Furigana ─────────────────────────────────────────────────────────
//
// The notation exists so MugenMonogatari can put readings over kanji without the
// game master ever sending HTML. See PRD-MugenMonogatari.md §5.

test("Furigana notation becomes ruby", () => {
  assert.equal(
    renderMarkdown("[門|とう]を開ける。"),
    "<p><ruby>門<rt>とう</rt></ruby>を開ける。</p>"
  );
});

test("Several readings in one sentence each get their own ruby", () => {
  const html = renderMarkdown("[石|いし]の[階段|かいだん]は[水|みず]で濡れている。");
  assert.equal(html.match(/<ruby>/g).length, 3);
  assert.ok(html.includes("<ruby>階段<rt>かいだん</rt></ruby>"));
});

test("A malformed reading is left exactly as it was written", () => {
  // Failing visibly beats failing silently: the player sees the notation and can
  // say so, where a swallowed one looks like the game master forgot the furigana.
  assert.ok(renderMarkdown("[門|を開ける").includes("[門|を開ける"));
  assert.ok(renderMarkdown("[門]を開ける").includes("[門]を開ける"));
  assert.ok(!renderMarkdown("[門|とう|よ]を開ける").includes("<ruby>"));
});

test("A model that sends real HTML still has it escaped, ruby included", () => {
  // The attack this whole file exists to make impossible. The notation is text and
  // the tags are built here; nothing that arrives as markup is ever trusted.
  const html = renderMarkdown('<ruby>門<rt onmouseover="steal()">とう</rt></ruby>');
  assert.ok(!html.includes("<ruby>"));
  assert.ok(html.includes("&lt;ruby&gt;"));
  // The word "onmouseover" is still in the output and should be: it is what the
  // model wrote, shown to the player as text. What must never appear is a live
  // attribute, which means the `<` in front of it must have been escaped.
  assert.ok(!html.includes('<rt onmouseover'));
  assert.ok(html.includes('&lt;rt onmouseover=&quot;steal()&quot;&gt;'));

  // And the notation cannot be used to smuggle markup through either half.
  const smuggled = renderMarkdown('[<img src=x onerror=alert(1)>|かんじ]');
  assert.ok(!smuggled.includes("<img"));
  assert.ok(smuggled.includes("&lt;img"));
});

test("A link is still a link, and is not read as furigana", () => {
  const html = renderMarkdown("[the ledger|the book](https://example.com)");
  assert.ok(html.includes('href="https://example.com"'));
  assert.ok(!html.includes("<ruby>"));
});

test("Furigana inside inline code stays literal", () => {
  // Code spans are lifted out before any markup is inserted, which is what lets a
  // scene quote the notation itself — in an aside about how the game works, say.
  const html = renderMarkdown("Write `[門|とう]` for a reading.");
  assert.ok(html.includes("<code>[門|とう]</code>"));
  assert.ok(!html.includes("<ruby>"));
});

test("Emphasis still works around ruby", () => {
  const html = renderMarkdown("**[門|とう]**が開く");
  assert.ok(html.includes("<strong><ruby>門<rt>とう</rt></ruby></strong>"));
});
