"use strict";

// A small Markdown renderer for drafts and retrospectives. Everything is
// escaped first, and inline code spans are tokenized before emphasis or link
// rules run, so text from a transcript or model can neither become markup nor
// have code syntax (`glob("**/*.js")`, `arr[0](x)`) corrupted.

(function (root) {
  function escapeHtml(text) {
    return String(text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  }

  function inline(text) {
    const codeSpans = [];
    const tokenized = String(text || "").replace(/`([^`]+)`/g, (_m, code) => {
      const idx = codeSpans.push(`<code>${escapeHtml(code)}</code>`) - 1;
      return `\u0000CODE${idx}\u0000`;
    });
    const formatted = escapeHtml(tokenized)
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_m, target, alias) => `<span class="wikilink">${alias || target}</span>`)
      .replace(/\[([^\]]+)\]\((?:[^()\s]+|\([^()\s]*\))*\)/g, "$1");
    return formatted.replace(/\u0000CODE(\d+)\u0000/g, (_m, idx) => codeSpans[Number(idx)] || "");
  }

  // Split a Markdown table row on unescaped pipes outside inline code spans.
  function splitTableCells(line) {
    const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
    const cells = [];
    let cur = "";
    let inCode = false;
    for (let i = 0; i < trimmed.length; i++) {
      const ch = trimmed[i];
      if (ch === "`") {
        inCode = !inCode;
        cur += ch;
      } else if (ch === "\\" && trimmed[i + 1] === "|" && !inCode) {
        cur += "|";
        i++;
      } else if (ch === "|" && !inCode) {
        cells.push(cur.trim());
        cur = "";
      } else {
        cur += ch;
      }
    }
    cells.push(cur.trim());
    return cells;
  }

  function render(markdown) {
    const lines = String(markdown || "").replace(/\r\n/g, "\n").split("\n");
    const out = [];
    let para = [];
    let list = null; // { tag, items }
    let quote = [];
    let fence = null;
    let fenceTickCount = 0;

    const flushPara = () => {
      if (para.length) out.push(`<p>${para.map(inline).join("<br>")}</p>`);
      para = [];
    };
    const flushList = () => {
      if (list) out.push(`<${list.tag}>${list.items.map((i) => `<li>${inline(i)}</li>`).join("")}</${list.tag}>`);
      list = null;
    };
    const flushQuote = () => {
      if (!quote.length) return;
      const paragraphs = [];
      let cur = [];
      for (const q of quote) {
        if (!q) {
          if (cur.length) {
            paragraphs.push(`<p>${cur.map(inline).join("<br>")}</p>`);
            cur = [];
          }
        } else {
          cur.push(q);
        }
      }
      if (cur.length) paragraphs.push(`<p>${cur.map(inline).join("<br>")}</p>`);
      out.push(`<blockquote>${paragraphs.join("")}</blockquote>`);
      quote = [];
    };

    const isRule = (line) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line || "");

    for (let n = 0; n < lines.length; n++) {
      const raw = lines[n];
      if (fence !== null) {
        const closeMatch = /^\s*(`{3,})\s*$/.exec(raw);
        if (closeMatch && closeMatch[1].length >= fenceTickCount) {
          out.push(`<pre><code>${escapeHtml(fence.join("\n"))}</code></pre>`);
          fence = null;
          fenceTickCount = 0;
        } else {
          fence.push(raw);
        }
        continue;
      }
      const openMatch = /^\s*(`{3,})/.exec(raw);
      if (openMatch) {
        flushPara();
        flushList();
        flushQuote();
        fence = [];
        fenceTickCount = openMatch[1].length;
        continue;
      }
      const line = raw.trim();
      if (line.startsWith(">")) {
        flushPara();
        flushList();
        quote.push(line.replace(/^>\s?/, "").trim());
        continue;
      }
      if (quote.length) flushQuote();

      if (!line) {
        flushPara();
        flushList();
        continue;
      }
      if (line.includes("|") && isRule(lines[n + 1])) {
        flushPara();
        flushList();
        const head = splitTableCells(line);
        const rows = [];
        n += 2;
        while (n < lines.length && lines[n].trim().includes("|")) rows.push(splitTableCells(lines[n++]));
        n--;
        const row = (r, tag) => `<tr>${head.map((_, i) => `<${tag}>${inline(r[i] || "")}</${tag}>`).join("")}</tr>`;
        out.push(`<div class="table"><table><thead>${row(head, "th")}</thead><tbody>${rows.map((r) => row(r, "td")).join("")}</tbody></table></div>`);
        continue;
      }
      const heading = /^(#{1,6})\s+(.*)$/.exec(line);
      if (heading) {
        flushPara();
        flushList();
        out.push(`<h4>${inline(heading[2])}</h4>`);
        continue;
      }
      const ordered = /^\d+[.)、]\s+(.*)$/.exec(line);
      const bullet = /^[-*•]\s+(.*)$/.exec(line);
      if (ordered || bullet) {
        flushPara();
        // An indented sub-item inside an active list stays appended cleanly instead of breaking numbering.
        if (list && /^\s{2,}/.test(raw)) {
          list.items[list.items.length - 1] += `<br>• ${escapeHtml((ordered || bullet)[1])}`;
          continue;
        }
        const tag = ordered ? "ol" : "ul";
        if (list && list.tag !== tag) flushList();
        if (!list) list = { tag, items: [] };
        list.items.push((ordered || bullet)[1]);
        continue;
      }
      if (list && /^\s{2,}\S/.test(raw)) {
        list.items[list.items.length - 1] += " " + line;
        continue;
      }
      flushList();
      para.push(line);
    }
    if (fence !== null) out.push(`<pre><code>${escapeHtml(fence.join("\n"))}</code></pre>`);
    flushQuote();
    flushPara();
    flushList();
    return out.join("\n");
  }

  // A short, stable id for a file, so the library page can be opened at the
  // entry for it. The same function runs in the page and in Node.
  function anchorFor(filePath) {
    let h = 0x811c9dc5;
    for (const ch of String(filePath)) {
      h ^= ch.codePointAt(0);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return `n${h.toString(36)}`;
  }

  const api = { render, escapeHtml, anchorFor };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.DotjarMarkdown = api;
})(typeof window !== "undefined" ? window : globalThis);
