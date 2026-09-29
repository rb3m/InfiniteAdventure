// Rendering the game master's prose.
//
// A compact renderer rather than a dependency: the alternative is a bundler or a
// CDN, and narration uses a predictable subset — paragraphs, emphasis, the
// occasional list or heading when a scene shows the player a document.
//
// **Everything is escaped before any markup is inserted**, and the only HTML that
// reaches the page is what this file writes. The prose comes from a model that
// invented it seconds ago, and a scene can quote a sign, a letter or a ledger —
// so treating it as untrusted is not paranoia, it is the ordinary case.
//
// Its own module so it can be exercised outside a browser: `node --test Tests/Web/`.

export function escapeHTML(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// The sentinels are Private Use Area code points: they stand in for extracted
// code while the rest is parsed, and nothing real will ever contain them.
const CODE_MARK = "\uE000";
const SPAN_MARK = "\uE001";

function safeHref(href) {
  return /^(https?:\/\/|mailto:|\/)/i.test(href) ? href : null;
}

function renderInline(raw) {
  let text = escapeHTML(raw);

  // Inline code is pulled out first so nothing inside it is treated as markup.
  // It is already escaped at this point and must not be escaped again.
  const spans = [];
  text = text.replace(/`([^`]+)`/g, (_, code) => {
    spans.push(code);
    return `${SPAN_MARK}${spans.length - 1}${SPAN_MARK}`;
  });

  text = text.replace(/!?\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;[^&]*&quot;)?\)/g, (match, label, href) => {
    const safe = safeHref(href);
    return safe ? `<a href="${safe}" target="_blank" rel="noopener noreferrer">${label}</a>` : match;
  });

  text = text.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g,
    (_, lead, url) => `${lead}<a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>`);

  // Furigana: [漢字|かんじ] becomes ruby.
  //
  // **After escaping, and the tags are written here rather than sent.** The model
  // never supplies HTML — it supplies a bracket notation, and this line builds the
  // markup out of text `escapeHTML` has already made safe. A model that writes a
  // literal <ruby> still has it escaped and displayed, which is the correct
  // behaviour and must stay the correct behaviour. See PRD-MugenMonogatari.md §5.1.
  //
  // After the links, so a genuine [label](url) is already an <a> and cannot be
  // mistaken for a reading; and neither half may contain a bracket or a pipe, so
  // there is nothing to nest and a malformed [漢字| simply stays as it was typed.
  text = text.replace(/\[([^\[\]|]+)\|([^\[\]|]+)\]/g, "<ruby>$1<rt>$2</rt></ruby>");

  text = text.replace(/\*\*\*([^*]+)\*\*\*/g, "<strong><em>$1</em></strong>");
  text = text.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  text = text.replace(/(^|[^\w*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
  // Requires a non-word character in front, so snake_case survives intact.
  text = text.replace(/(^|[^\w_])_([^_\n]+)_/g, "$1<em>$2</em>");
  text = text.replace(/~~([^~]+)~~/g, "<del>$1</del>");

  return text.replace(new RegExp(`${SPAN_MARK}(\\d+)${SPAN_MARK}`, "g"),
    (_, index) => `<code>${spans[Number(index)]}</code>`);
}

function renderCodeBlock(block) {
  const language = block.language ? ` data-language="${escapeHTML(block.language)}"` : "";
  return `<div class="code-block"${language}>`
    + `<button class="code-copy" type="button">Copy</button>`
    + `<pre><code>${escapeHTML(block.code)}</code></pre></div>`;
}

function extractFences(source) {
  const blocks = [];

  let text = source.replace(/```([^\n`]*)\n([\s\S]*?)```/g, (_, language, code) => {
    blocks.push({ language: language.trim(), code: code.replace(/\n$/, "") });
    return `\n${CODE_MARK}${blocks.length - 1}${CODE_MARK}\n`;
  });

  // An answer can arrive with a fence still open — a timeout, or a CLI cut off
  // mid-block. Close it rather than rendering the rest as prose.
  const dangling = text.indexOf("```");
  if (dangling !== -1) {
    const rest = text.slice(dangling + 3);
    const newline = rest.indexOf("\n");
    blocks.push({
      language: newline === -1 ? "" : rest.slice(0, newline).trim(),
      code: newline === -1 ? "" : rest.slice(newline + 1),
    });
    text = `${text.slice(0, dangling)}\n${CODE_MARK}${blocks.length - 1}${CODE_MARK}\n`;
  }

  return { text, blocks };
}

function renderTable(rows) {
  const cells = (row) => row.replace(/^\s*\|/, "").replace(/\|\s*$/, "").split("|").map((c) => c.trim());

  const head = cells(rows[0]).map((c) => `<th>${renderInline(c)}</th>`).join("");
  const body = rows.slice(2)
    .map((row) => `<tr>${cells(row).map((c) => `<td>${renderInline(c)}</td>`).join("")}</tr>`)
    .join("");

  return `<div class="table-wrap"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}

function renderList(items) {
  // `items` is a flat list of { indent, marker, text }; an indent stack turns it
  // back into nesting. A nested list belongs *inside* the `<li>` above it, not
  // beside it — browsers forgive the sibling form but it indents wrongly and
  // fails validation.
  let html = "";
  const stack = [];
  let itemOpen = false;

  const closeItem = () => {
    if (itemOpen) html += "</li>";
    itemOpen = false;
  };

  const closeList = () => {
    closeItem();
    html += `</${stack.pop().tag}>`;
  };

  for (const item of items) {
    const tag = item.marker === "ol" ? "ol" : "ul";
    const top = stack[stack.length - 1];

    if (!top) {
      stack.push({ indent: item.indent, tag });
      html += `<${tag}>`;
    } else if (item.indent > top.indent) {
      // The item above stays open; its child list goes inside it.
      itemOpen = false;
      stack.push({ indent: item.indent, tag });
      html += `<${tag}>`;
    } else {
      while (stack.length > 1 && item.indent < stack[stack.length - 1].indent) {
        closeList();
        html += "</li>";
        itemOpen = false;
      }

      // A list that changes kind at the same depth is a new list.
      if (stack[stack.length - 1].tag !== tag) {
        closeList();
        stack.push({ indent: item.indent, tag });
        html += `<${tag}>`;
      } else {
        closeItem();
      }
    }

    html += `<li>${renderInline(item.text)}`;
    itemOpen = true;
  }

  while (stack.length) {
    closeList();
    if (stack.length) html += "</li>";
  }

  return html;
}

export function renderMarkdown(source) {
  const { text, blocks } = extractFences(source || "");
  const lines = text.split("\n");
  const fencePattern = new RegExp(`^${CODE_MARK}(\\d+)${CODE_MARK}$`);
  const out = [];
  let index = 0;

  const isBlockStart = (line) =>
    line.trim() === ""
    || /^\s{0,3}#{1,6}\s/.test(line)
    || /^\s{0,3}(-{3,}|\*{3,}|_{3,})\s*$/.test(line)
    || /^\s{0,3}>/.test(line)
    || /^\s*([-*+]|\d+[.)])\s+/.test(line)
    || fencePattern.test(line);

  while (index < lines.length) {
    const line = lines[index];

    if (line.trim() === "") { index += 1; continue; }

    const fence = line.match(fencePattern);
    if (fence) {
      out.push(renderCodeBlock(blocks[Number(fence[1])]));
      index += 1;
      continue;
    }

    const heading = line.match(/^\s{0,3}(#{1,6})\s+(.*)$/);
    if (heading) {
      const level = Math.min(heading[1].length, 4);
      out.push(`<h${level}>${renderInline(heading[2])}</h${level}>`);
      index += 1;
      continue;
    }

    if (/^\s{0,3}(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
      out.push("<hr>");
      index += 1;
      continue;
    }

    if (/^\s{0,3}>/.test(line)) {
      const quoted = [];
      while (index < lines.length && /^\s{0,3}>/.test(lines[index])) {
        quoted.push(lines[index].replace(/^\s{0,3}>\s?/, ""));
        index += 1;
      }
      out.push(`<blockquote>${renderMarkdown(quoted.join("\n"))}</blockquote>`);
      continue;
    }

    if (line.includes("|") && /^\s*\|?[\s:|-]*-[\s:|-]*$/.test(lines[index + 1] || "")) {
      const rows = [];
      while (index < lines.length && lines[index].includes("|")) {
        rows.push(lines[index]);
        index += 1;
      }
      out.push(renderTable(rows));
      continue;
    }

    const bullet = line.match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
    if (bullet) {
      const items = [];
      while (index < lines.length) {
        const match = lines[index].match(/^(\s*)([-*+]|\d+[.)])\s+(.*)$/);
        if (!match) break;
        items.push({
          indent: match[1].length,
          marker: /\d/.test(match[2]) ? "ol" : "ul",
          text: match[3],
        });
        index += 1;
      }
      out.push(renderList(items));
      continue;
    }

    const paragraph = [];
    while (index < lines.length && !isBlockStart(lines[index])) {
      paragraph.push(lines[index]);
      index += 1;
    }
    out.push(`<p>${renderInline(paragraph.join("\n")).replace(/\n/g, "<br>")}</p>`);
  }

  return out.join("");
}
