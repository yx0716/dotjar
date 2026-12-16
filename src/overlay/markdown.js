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

  const TRIGGER_HEADS = new Set(["什么时候用", "适用场景", "when", "when to use", "when it applies"]);
  const EPISODE_HEADS = new Set([
    "今天这一幕",
    "今天是怎么走的",
    "发生了什么",
    "漏了什么",
    "what happened",
    "today's run",
    "what was missed",
  ]);
  const ACTION_HEADS = new Set([
    "下次这样说",
    "下次问这一句",
    "一劳永逸",
    "next time, say",
    "ask this next time",
    "make it stick",
  ]);
  const BOUNDARY_HEADS = new Set(["什么时候不灵", "边界", "同类还有", "when it fails", "limits", "also watch for"]);

  function stripHtml(html) {
    return String(html || "")
      .replace(/<[^>]+>/g, "")
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&amp;/g, "&");
  }

  function stripMarkdownPlain(mdText) {
    return String(mdText || "")
      .replace(/```[\s\S]*?```/g, " ")
      .replace(/^>\s?/gm, "")
      .replace(/\*\*([^*]+)\*\*/g, "$1")
      .replace(/`([^`]+)`/g, "$1")
      .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_m, t, a) => a || t)
      .replace(/\s+/g, " ")
      .trim();
  }

  function highlightStepLead(innerHtml) {
    const trimmed = String(innerHtml || "").trim();
    if (!trimmed || /^<(?:strong|b|code)\b/i.test(trimmed)) return trimmed;
    const brIdx = trimmed.indexOf("<br>");
    const headZone = brIdx === -1 ? trimmed : trimmed.slice(0, brIdx);
    const match = /^(.*?)([，：；]|:\s+|,\s+)([\s\S]+)$/.exec(headZone);
    if (!match) return trimmed;
    const [, prefixHtml, delim, afterInZone] = match;
    // Never split across an unclosed inline HTML element (e.g. <code>a, b</code>).
    const opens = (prefixHtml.match(/<[a-zA-Z][^/]*?>/g) || []).length;
    const closes = (prefixHtml.match(/<\/[a-zA-Z]+>/g) || []).length;
    if (opens !== closes) return trimmed;
    const plainLead = stripHtml(prefixHtml).trim();
    const tailHtml = afterInZone + (brIdx === -1 ? "" : trimmed.slice(brIdx));
    const plainTail = stripHtml(tailHtml).trim();
    if (plainLead.length < 3 || plainLead.length > 26 || plainTail.length < 3) return trimmed;
    return `<b class="step-lead">${prefixHtml}</b><span class="step-rest">${delim}${tailHtml}</span>`;
  }

  function enhanceCardHtml(html) {
    let out = String(html || "").replace(/<ol>([\s\S]*?)<\/ol>/g, (_m, listInner) => {
      let step = 0;
      const items = listInner.replace(/<li>([\s\S]*?)<\/li>/g, (_lm, liInner) => {
        step += 1;
        return `<li class="step-row"><span class="step-num">${step}</span><div class="step-text">${highlightStepLead(liInner)}</div></li>`;
      });
      return `<ol class="step-list">${items}</ol>`;
    });
    out = out.replace(/<p>([\s\S]*?)<\/p>/g, (full, pInner) => {
      const arrows = (pInner.match(/→/g) || []).length;
      if (arrows < 2) return full;
      return `<p class="chain-flow">${pInner.replace(/\s*→\s*/g, ' <span class="chain-arr" aria-hidden="true">→</span> ')}</p>`;
    });
    return out;
  }

  function extractActionSnippet(bodyMd) {
    const lines = String(bodyMd || "").replace(/\r\n/g, "\n").split("\n");
    const quotes = lines.filter((l) => l.trim().startsWith(">")).map((l) => l.trim().replace(/^>\s?/, ""));
    if (quotes.length) return quotes.join("\n").trim();
    const fenced = /```[^\n]*\n([\s\S]*?)```/.exec(bodyMd || "");
    if (fenced && fenced[1].trim()) return fenced[1].trim();
    const inlineCodes = [...String(bodyMd || "").matchAll(/`([^`]{10,})`/g)].map((m) => m[1].trim());
    if (inlineCodes.length) return inlineCodes.join("\n");
    return stripMarkdownPlain(bodyMd);
  }

  function parseCardSections(markdownText) {
    const lines = String(markdownText || "").replace(/\r\n/g, "\n").split("\n");
    const sections = [];
    const preamble = [];
    let current = null;
    let inFence = false;
    let fenceTicks = 0;

    for (const raw of lines) {
      const fenceMatch = /^\s*(`{3,})/.exec(raw);
      if (fenceMatch) {
        if (!inFence) {
          inFence = true;
          fenceTicks = fenceMatch[1].length;
        } else if (raw.trim() === fenceMatch[1] && fenceMatch[1].length >= fenceTicks) {
          inFence = false;
          fenceTicks = 0;
        }
      }
      if (!inFence) {
        const secMatch = /^\*\*([^*]{1,32}?)\*\*\s*[：:]\s*(.*)$/.exec(raw.trim());
        if (secMatch) {
          if (current) sections.push({ label: current.label, key: current.key, body: current.lines.join("\n").trim() });
          const label = secMatch[1].trim();
          current = { label, key: label.toLowerCase(), lines: secMatch[2].trim() ? [secMatch[2].trim()] : [] };
          continue;
        }
      }
      if (current) current.lines.push(raw);
      else if (raw.trim() || preamble.length) preamble.push(raw);
    }
    if (current) sections.push({ label: current.label, key: current.key, body: current.lines.join("\n").trim() });
    return { preamble: preamble.join("\n").trim(), sections };
  }

  function renderCard(markdownText, options = {}) {
    const lang = options.lang === "en" ? "en" : "zh";
    const hasPayoff = Boolean(String(options.payoff || "").trim());
    const copyLabel = options.copyLabel || (lang === "en" ? "Copy snippet" : "复制这句");
    const episodeLabel = options.episodeLabel || (lang === "en" ? "Today's context" : "当时原委");
    const unverifiedLabel = options.unverifiedLabel || (lang === "en" ? "Unverified" : "待核验");

    const { preamble, sections } = parseCardSections(markdownText);
    const knownCount = sections.filter(
      (s) => TRIGGER_HEADS.has(s.key) || EPISODE_HEADS.has(s.key) || ACTION_HEADS.has(s.key) || BOUNDARY_HEADS.has(s.key)
    ).length;
    if (sections.length < 2 || (!knownCount && preamble)) {
      return enhanceCardHtml(render(markdownText));
    }

    const mainBlocks = [];
    const boundaryBlocks = [];
    const episodeBlocks = [];
    const deferredTriggers = [];

    if (preamble) {
      mainBlocks.push(`<div class="card-sec is-core"><div class="sec-body">${enhanceCardHtml(render(preamble))}</div></div>`);
    }

    for (const sec of sections) {
      if (!sec.body) continue;
      if (TRIGGER_HEADS.has(sec.key)) {
        if (hasPayoff) {
          deferredTriggers.push(sec);
        } else {
          mainBlocks.push(
            `<section class="card-sec is-core"><div class="sec-head"><span class="sec-tag">${escapeHtml(sec.label)}</span></div><div class="sec-body">${enhanceCardHtml(render(sec.body))}</div></section>`
          );
        }
      } else if (EPISODE_HEADS.has(sec.key)) {
        episodeBlocks.push(sec);
      } else if (ACTION_HEADS.has(sec.key)) {
        const snippet = extractActionSnippet(sec.body);
        const copyBtn = snippet
          ? `<button class="sec-copy" type="button" data-copy-snippet="${escapeHtml(snippet)}">${escapeHtml(copyLabel)}</button>`
          : "";
        mainBlocks.push(
          `<section class="card-sec is-action"><div class="sec-head"><span class="sec-tag">${escapeHtml(sec.label)}</span>${copyBtn}</div><div class="sec-body">${enhanceCardHtml(render(sec.body))}</div></section>`
        );
      } else if (BOUNDARY_HEADS.has(sec.key)) {
        boundaryBlocks.push(
          `<section class="card-sec is-boundary"><span class="sec-tag">${escapeHtml(sec.label)}</span><div class="sec-body">${enhanceCardHtml(render(sec.body))}</div></section>`
        );
      } else {
        mainBlocks.push(
          `<section class="card-sec is-core"><div class="sec-head"><span class="sec-tag">${escapeHtml(sec.label)}</span></div><div class="sec-body">${enhanceCardHtml(render(sec.body))}</div></section>`
        );
      }
    }

    const allEpisodes = [...episodeBlocks, ...deferredTriggers];
    let episodeDrawer = "";
    if (allEpisodes.length) {
      if (!mainBlocks.length && !boundaryBlocks.length) {
        for (const ep of allEpisodes) {
          mainBlocks.push(
            `<section class="card-sec is-core"><div class="sec-head"><span class="sec-tag">${escapeHtml(ep.label)}</span></div><div class="sec-body">${enhanceCardHtml(render(ep.body))}</div></section>`
          );
        }
      } else {
        const primary = episodeBlocks[0] || allEpisodes[0];
        const plain = stripMarkdownPlain(primary.body);
        const limit = lang === "en" ? 76 : 46;
        const preview = plain.length > limit ? plain.slice(0, limit - 1).trimEnd() + "…" : plain;
        const unverified = allEpisodes.some((ep) => /还没验证|尚未验证|未验证|not verified|never checked/i.test(ep.body));
        episodeDrawer = `<details class="card-episode">
          <summary>
            <span class="ep-tag">${escapeHtml(episodeLabel)}</span>
            ${unverified ? `<span class="ep-warn">${escapeHtml(unverifiedLabel)}</span>` : ""}
            <span class="ep-preview">${escapeHtml(preview)}</span>
          </summary>
          <div class="ep-body">
            ${allEpisodes
              .map((ep) => `<div class="ep-item"><span class="ep-label">${escapeHtml(ep.label)}</span><div class="ep-content">${enhanceCardHtml(render(ep.body))}</div></div>`)
              .join("")}
          </div>
        </details>`;
      }
    }

    return `<div class="card-structured">${mainBlocks.join("")}${boundaryBlocks.join("")}${episodeDrawer}</div>`;
  }

  const api = { render, renderCard, escapeHtml, anchorFor };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.DotjarMarkdown = api;
})(typeof window !== "undefined" ? window : globalThis);
