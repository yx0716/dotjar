"use strict";

// The library: everything that has settled, gathered into one self-contained
// HTML page that opens in any browser. It is rebuilt from the Markdown notes
// in the deposit folder (the notes stay the source of truth) plus the ledger's
// record of what agents wrote on their own.

const fs = require("fs");
const path = require("path");
const { pathToFileURL } = require("url");

const config = require("./config");
const ledger = require("./ledger");
const taste = require("./taste");
const markdown = require("../overlay/markdown");
const words = require("../overlay/words");

// The four kinds a pass over a day turns up, then the four places an agent
// writes to by itself.
const KINDS = ["craft", "strategy", "lesson", "trap", "note", "rule", "skill", "memory"];
const CHART_DAYS = 60;
const PART_LIMIT = 9000; // characters of a file shown on its card

const { isLinkLine, cleanGist, inferSettledMeta } = require("./durable");
const { AGENT_NAME } = require("./agents");

function libraryPath() {
  return path.join(config.dataDir(), "library.html");
}

function pad(n) {
  return String(n).padStart(2, "0");
}

function dayKeyOf(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// The small subset of YAML the deposits use: `key: value` and `key: [a, b]`.
function parseFrontmatter(text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  if (!match) return { meta: {}, body: text };
  const meta = {};
  for (const line of match[1].split(/\r?\n/)) {
    const kv = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(line);
    if (!kv) continue;
    const raw = kv[2].trim();
    if (raw.startsWith("[") && raw.endsWith("]")) {
      meta[kv[1]] = raw
        .slice(1, -1)
        .split(",")
        .map((s) => s.trim().replace(/^["']|["']$/g, ""))
        .filter(Boolean);
    } else {
      meta[kv[1]] = raw.replace(/^["']|["']$/g, "");
    }
  }
  return { meta, body: text.slice(match[0].length) };
}

function parseNote(file, text, stat) {
  const { meta, body } = parseFrontmatter(text);
  let rest = body;
  let title = path.basename(file).replace(/\.(md|markdown)$/i, "");
  const heading = /^\s*#\s+(.+?)\s*$/m.exec(rest);
  if (heading && rest.slice(0, heading.index).trim() === "") {
    title = heading[1];
    rest = rest.slice(heading.index + heading[0].length);
  }
  let payoff = "";
  rest = rest.replace(/^\*\*(?:什么时候用上|Useful when)\*\*[:：]\s*(.+)$/m, (_m, p) => {
    payoff = p.trim();
    return "";
  });
  const created = /^\d{4}-\d{2}-\d{2}$/.test(meta.created || "") ? meta.created : dayKeyOf(new Date(stat.mtimeMs));
  return {
    file,
    title,
    payoff,
    kind: KINDS.includes(meta.kind) ? meta.kind : "note",
    day: created,
    projects: Array.isArray(meta.projects) ? meta.projects : [],
    html: markdown.renderCard(rest.trim(), { payoff, lang: /[\u4e00-\u9fff]/.test(rest) ? "zh" : "en" }),
    mtime: stat.mtimeMs,
  };
}

function readNotes(dir) {
  let names;
  try {
    names = fs.readdirSync(dir);
  } catch {
    return [];
  }
  const notes = [];
  for (const name of names) {
    if (!/\.(md|markdown)$/i.test(name)) continue;
    const file = path.join(dir, name);
    try {
      const stat = fs.statSync(file);
      if (stat.isFile()) notes.push(parseNote(file, fs.readFileSync(file, "utf8"), stat));
    } catch {
      // A note that cannot be read is left out rather than failing the page.
    }
  }
  return notes;
}

function vaultOf(file) {
  for (let dir = path.dirname(file); ; dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, ".obsidian"))) return dir;
    if (path.dirname(dir) === dir) return null;
  }
}

function links(file) {
  const out = { file: pathToFileURL(file).href, obsidian: null };
  if (vaultOf(file)) out.obsidian = `obsidian://open?path=${encodeURIComponent(file)}`;
  return out;
}

// --------------------------------------------- what an agent wrote, in full

// Loose text for finding a stored heading in its file again: no spacing,
// quotes, markup or punctuation, and no "…" where it was shortened.
function squash(text) {
  return String(text)
    .toLowerCase()
    .replace(/…$/, "")
    .replace(/[\s"'“”‘’「」『』《》【】*`_#>|…—\-，。：；、,.:;!?！？()（）[\]]+/g, "");
}

function headingOf(line) {
  const m = /^(#{1,6})\s+(.+?)\s*#*$/.exec(line.trim());
  return m ? { level: m[1].length, text: m[2] } : null;
}

// The lines a match belongs to: its section if it sits under a heading,
// otherwise its paragraph.
function spanAround(lines, i) {
  let h = -1;
  for (let k = i; k >= 0; k--) {
    if (headingOf(lines[k])) {
      h = k;
      break;
    }
  }
  if (h >= 0) {
    const level = headingOf(lines[h]).level;
    let end = h + 1;
    while (end < lines.length && !(headingOf(lines[end]) && headingOf(lines[end]).level <= level)) end++;
    return [h, end];
  }
  let start = i;
  while (start > 0 && lines[start - 1].trim()) start--;
  let end = i + 1;
  while (end < lines.length && lines[end].trim()) end++;
  return [start, end];
}

function cut(text, limit) {
  if (text.length <= limit) return { text, cut: false };
  const at = text.lastIndexOf("\n\n", limit);
  return { text: text.slice(0, at > limit / 2 ? at : limit), cut: true };
}

// What a card shows for something an agent wrote: the sections it added
// that day when they can be found again (for a new file that is the whole
// of it), otherwise the whole file. Null when all it added was links.
function partOf(pointer) {
  let text;
  try {
    text = fs.readFileSync(pointer.file, "utf8");
  } catch {
    return { title: pointer.title, html: "", gone: true, fmSource: "" };
  }
  const parsed = parseFrontmatter(text);
  const fmSource = String((parsed.meta && parsed.meta.source) || "");
  const lines = parsed.body.replace(/\r\n/g, "\n").split("\n");
  const spans = [];
  let heading = "";
  let linksOnly = true;
  for (const gist of pointer.gists) {
    const want = squash(gist);
    if (want.length < 4) continue;
    const i = lines.findIndex((line) => line.trim() && squash(line).includes(want));
    if (i === -1) continue;
    if (!isLinkLine(lines[i].trim())) linksOnly = false;
    // The card is titled by the section the match sits in, if it has one.
    const span = spanAround(lines, i);
    const h = headingOf(lines[span[0]]);
    if (!heading && h) heading = h.text;
    spans.push(span);
  }
  if (spans.length && linksOnly) return null;

  let body;
  if (spans.length) {
    spans.sort((a, b) => a[0] - b[0]);
    const merged = [];
    for (const [a, b] of spans) {
      const last = merged[merged.length - 1];
      if (last && a <= last[1]) last[1] = Math.max(last[1], b);
      else merged.push([a, b]);
    }
    body = merged.map(([a, b]) => lines.slice(a, b).join("\n").trim()).join("\n\n");
  } else {
    body = lines.join("\n").trim();
  }
  // The card's title already says it; the first heading need not repeat.
  const first = /^#{1,6}\s+(.+?)\s*#*\n/.exec(body + "\n");
  if (first && (squash(first[1]) === squash(heading) || squash(first[1]).includes(squash(pointer.title)))) {
    heading = heading || first[1];
    body = body.slice(first[0].length).trim();
  }
  const shown = cut(body, PART_LIMIT);
  // The file's own heading, so a quote or a word the stored title lost is back;
  // without its numbering and date stamp.
  return { title: heading ? cleanGist(heading, 200) : pointer.title, html: markdown.render(shown.text), cut: shown.cut, gone: false, fmSource };
}

// Everything the page shows, grouped by day, newest first.
function collect(cfg, language) {
  const resolvedLang = language || config.resolveLanguage(cfg);
  const notes = readNotes(config.depositDir(cfg));
  const byDay = new Map();
  const dayOf = (key) => {
    if (!byDay.has(key)) byDay.set(key, { day: key, notes: [], pointers: [] });
    return byDay.get(key);
  };
  for (const note of notes) dayOf(note.day).notes.push(note);

  const noteFiles = new Set(notes.map((n) => n.file));
  const keptMeta = new Map();
  const hidden = ledger.hiddenPaths();
  const agentTallies = new Map();
  for (const bed of ledger.listDays()) {
    for (const item of bed.items || []) {
      if (item.status === "kept" && item.file) {
        keptMeta.set(item.file, {
          id: item.id,
          rating: item.rating || null,
          reviewedAt: item.reviewedAt || 0,
        });
      }
    }
    for (const s of bed.settled) {
      if (!s.path || noteFiles.has(s.path) || hidden.has(s.path)) continue;
      const pointer = {
        kind: KINDS.includes(s.kind) ? s.kind : "note",
        title: s.title || s.name,
        name: s.name,
        file: s.path,
        more: s.more || 0,
        gists: Array.isArray(s.gists) && s.gists.length ? s.gists : [s.title].filter(Boolean),
        isNew: Boolean(s.isNew),
      };
      pointer.part = partOf(pointer);
      if (pointer.part) {
        const meta = inferSettledMeta(s, pointer.part.fmSource);
        pointer.agents = meta.agents;
        pointer.agentNames = meta.agents.map((a) => AGENT_NAME[a] || a);
        pointer.trigger = meta.trigger;
        const keys = meta.agents.length ? meta.agents : ["unknown"];
        for (const k of keys) agentTallies.set(k, (agentTallies.get(k) || 0) + 1);
        dayOf(bed.day).pointers.push(pointer);
      }
    }
  }
  const days = [...byDay.values()].sort((a, b) => (a.day < b.day ? 1 : -1));
  for (const note of notes) {
    const km = keptMeta.get(note.file);
    if (km) {
      note.itemId = km.id;
      note.rating = km.rating;
      note.reviewedAt = km.reviewedAt;
    }
  }
  for (const d of days) d.notes.sort((a, b) => b.mtime - a.mtime);
  const agentGroups = [...agentTallies.entries()]
    .map(([id, count]) => ({ id, count, name: id === "unknown" ? "" : AGENT_NAME[id] || id }))
    .sort((a, b) => (a.id === "unknown") - (b.id === "unknown") || b.count - a.count || a.id.localeCompare(b.id));
  const lexicon = taste.keptLexicon();
  const byDomain = new Map();
  for (const entry of lexicon) {
    const dom = entry.domain || "General";
    if (!byDomain.has(dom)) byDomain.set(dom, []);
    byDomain.get(dom).push(entry);
  }
  const lexiconDomains = [...byDomain.entries()]
    .map(([domain, terms]) => ({ domain, terms }))
    .sort((a, b) => b.terms.length - a.terms.length || a.domain.localeCompare(b.domain, "zh-Hans-CN"));
  return {
    days,
    notes: notes.length,
    pointers: days.reduce((n, d) => n + d.pointers.length, 0),
    agentGroups,
    lexicon,
    lexiconDomains,
    depositDir: config.tildify(config.depositDir(cfg)),
    wording: cfg.wording,
    theme: cfg.theme || "dark",
    fontFamily: cfg.fontFamily || "sans",
    fontScale: cfg.fontScale || 100,
    language: resolvedLang,
  };
}

// ----------------------------------------------------------------- render

const esc = markdown.escapeHtml;

function renderChart(model, today, T) {
  const counts = new Map(model.days.map((d) => [d.day, [
    ...d.pointers.map((x) => ({ kind: x.kind, kept: false })),
    ...d.notes.map((x) => ({ kind: x.kind, kept: true })),
  ]]));
  const [y, m, d] = today.split("-").map(Number);
  const cols = [];
  for (let i = CHART_DAYS - 1; i >= 0; i--) {
    const key = dayKeyOf(new Date(y, m - 1, d - i));
    const kinds = counts.get(key) || [];
    const shown = kinds.slice(0, 12);
    cols.push(
      `<div class="col${kinds.length ? "" : " is-empty"}" title="${esc(T.libCount(T.libDay(key)[0], kinds.length))}">` +
        (kinds.length > shown.length ? `<b>+${kinds.length - shown.length}</b>` : "") +
        shown.map((x) => `<i data-kind="${x.kind}"${x.kept ? ' style="clip-path:var(--star);border-radius:0"' : ""}></i>`).join("") +
        `</div>`
    );
  }
  return `<div class="chart" aria-hidden="true">${cols.join("")}</div>`;
}

function renderNote(note, T, dayLabel = "") {
  const l = links(note.file);
  const fromText = note.projects.length ? T.from(note.projects) : "";
  const from = fromText ? `<span>${esc(fromText)}</span>` : "";
  const score = (note.rating && note.rating.score) || 0;
  const tags = (note.rating && Array.isArray(note.rating.tags) ? note.rating.tags : []).join(",");
  const reviewedAt = note.reviewedAt || (note.rating && note.rating.at) || 0;
  const badgeText = score ? `★${score}` : reviewedAt ? T.libRoamReviewedTag || "" : "";
  return `
      <article class="item note" id="${markdown.anchorFor(note.file)}" data-kind="${note.kind}" data-by="you" data-file="${esc(note.file)}" data-day="${esc(note.day)}" data-day-label="${esc(dayLabel)}" data-from="${esc(fromText)}" data-kind-label="${esc(T.kinds[note.kind] || note.kind)}" data-score="${score}" data-tags="${esc(tags)}" data-reviewed-at="${reviewedAt}">
        <details>
          <summary>
            <i class="dot"></i>
            <span class="t">${esc(note.title)}${badgeText ? `<b class="roam-mark">${esc(badgeText)}</b>` : ""}</span>
            ${note.payoff ? `<span class="p">${esc(note.payoff)}</span>` : ""}
          </summary>
          <div class="md">${note.html}</div>
          <p class="src">
            ${l.obsidian ? `<a href="${esc(l.obsidian)}">${esc(T.libObsidian)}</a>` : ""}
            <a href="${esc(l.file)}" data-reveal="${esc(note.file)}">${esc(T.libMarkdown)}</a>
            ${from}
            <button class="rm" type="button" data-file="${esc(note.file)}" hidden>${esc(T.libRemove)}</button>
          </p>
        </details>
      </article>`;
}

// Something an agent wrote on its own, unfolded the same way as a kept note.
function renderPointer(p, T, anchorId) {
  const part = p.part;
  const where = p.name && part.title !== p.name ? T.libPointer(p.name) : T.libPointerPlain;
  const l = part.gone ? null : links(p.file);
  const agentKeys = Array.isArray(p.agents) && p.agents.length ? p.agents : ["unknown"];
  const agentPills = agentKeys
    .map((id) => {
      const label = id === "unknown" ? T.agentUnknown : AGENT_NAME[id] || id;
      return `<span class="ag-pill" data-ag="${esc(id)}">${esc(label)}</span>`;
    })
    .join("");
  const kindLabel = (T.kinds && T.kinds[p.kind]) || p.kind;
  const trigLabel = p.trigger && T.writeTriggers && T.writeTriggers[p.trigger] ? T.writeTriggers[p.trigger] : "";
  const metaRow = `<span class="ptr-meta">${agentPills}<span class="kind-pill">${esc(kindLabel)}</span>${
    trigLabel ? `<span class="trig-pill" data-trig="${esc(p.trigger)}">${esc(trigLabel)}</span>` : ""
  }</span>`;
  return `
      <article class="item note by-agent" id="${anchorId}" data-kind="${p.kind}" data-by="agent" data-agents="${esc(agentKeys.join(","))}">
        <details>
          <summary>
            <i class="dot"></i>
            <span class="t">${esc(part.title)}</span>
            <span class="p">${metaRow}<span class="p-where">${esc(where + (p.more ? T.rowMore(p.more) : ""))}</span></span>
          </summary>
          <div class="md">${part.gone ? `<p>${esc(T.libGone)}</p>` : part.html}${part.cut ? `<p class="more">${esc(T.libCut)}</p>` : ""}</div>
          <p class="src">
            ${l && l.obsidian ? `<a href="${esc(l.obsidian)}">${esc(T.libObsidian)}</a>` : ""}
            ${l ? `<a href="${esc(l.file)}" data-reveal="${esc(p.file)}">${esc(T.libMarkdown)}</a>` : ""}
            <span>${esc(config.tildify(p.file))}</span>
            <button class="rm" type="button" data-file="${esc(p.file)}" hidden>${esc(T.libHide)}</button>
          </p>
        </details>
      </article>`;
}

function renderLexiconTerm(entry, T) {
  const colon = T.lang === "zh" ? "：" : ": ";
  const from = entry.projects && entry.projects.length ? `<span>${esc(T.from(entry.projects))}</span>` : "";
  const bodyParts = [];
  if (entry.bridge) bodyParts.push(`<p><strong>${esc(T.lexiconBridge)}</strong>${colon}${esc(entry.bridge)}</p>`);
  if (entry.promptHandle) bodyParts.push(`<p><strong>${esc(T.lexiconHandle)}</strong>${colon}</p><blockquote><p>${esc(entry.promptHandle)}</p></blockquote>`);
  return `
      <article class="item note lex-item" id="lex-${esc(entry.id)}" data-item-type="lexicon" data-domain="${esc(entry.domain)}" data-by="you">
        <details>
          <summary>
            <i class="dot is-lex"></i>
            <span class="t">${esc(entry.term)}${entry.en && entry.en !== entry.term ? ` <em class="lex-en">${esc(entry.en)}</em>` : ""}</span>
            ${entry.contrast ? `<span class="p">${esc(T.lexiconContrast)}${colon}${esc(entry.contrast)}</span>` : ""}
          </summary>
          <div class="md">${bodyParts.join("")}</div>
          <p class="src">
            <span>${esc(entry.domain)}</span>
            ${entry.day ? `<span>${esc(entry.day)}</span>` : ""}
            ${from}
            <button class="rm-lex" type="button" data-term-id="${esc(entry.id)}" hidden>${esc(T.libTermRemove)}</button>
          </p>
        </details>
      </article>`;
}

function renderLexiconSection(model, T) {
  const domains = model.lexiconDomains || [];
  if (!domains.length) return "";
  return `
    <section class="lex-section">
      <h2 class="lex-heading">${esc(T.libLexiconTitle)}</h2>
      ${domains
        .map(
          (g) => `
      <div class="lex-domain">
        <h3 class="lex-domain-title">${esc(g.domain)}<span>${esc(T.libLexiconDomainCount(g.terms.length))}</span></h3>
        ${g.terms.map((t) => renderLexiconTerm(t, T)).join("")}
      </div>`
        )
        .join("")}
    </section>`;
}

function renderPage(model, now = new Date()) {
  // Every word on the page, in the language and wording in use.
  const T = words.copy(model.language, model.wording);
  const gap = T.lang === "zh" ? "" : " "; // Chinese sentences sit flush, English ones need a space
  const today = dayKeyOf(now);
  const stamp = T.libUpdated(today, `${pad(now.getHours())}:${pad(now.getMinutes())}`);
  const totals = Object.fromEntries(KINDS.map((k) => [k, 0]));
  for (const d of model.days) for (const x of [...d.notes, ...d.pointers]) totals[x.kind]++;
  const lexList = model.lexicon || [];
  const lexDomains = model.lexiconDomains || [];

  const usedIds = new Set();
  for (const d of model.days) for (const n of d.notes) usedIds.add(markdown.anchorFor(n.file));
  const mineDays = model.days
    .filter((d) => d.notes.length > 0)
    .map((d) => {
      const [date, weekday] = T.libDay(d.day);
      const dayLabel = `${date} ${weekday}`;
      return `
        <section class="day">
          <h2>${esc(date)}<span>${esc(weekday)}</span></h2>
          ${d.notes.map((n) => renderNote(n, T, dayLabel)).join("")}
        </section>`;
    })
    .join("");
  const agentDays = model.days
    .filter((d) => d.pointers.length > 0)
    .map((d) => {
      const [date, weekday] = T.libDay(d.day);
      const ptrHtml = d.pointers
        .map((p) => {
          const baseId = markdown.anchorFor(p.file);
          const anchorId = usedIds.has(baseId) ? `${baseId}-${d.day}` : baseId;
          usedIds.add(anchorId);
          return renderPointer(p, T, anchorId);
        })
        .join("");
      return `
        <section class="day">
          <h2>${esc(date)}<span>${esc(weekday)}</span></h2>
          ${ptrHtml}
        </section>`;
    })
    .join("");

  const agentGroups = Array.isArray(model.agentGroups) ? model.agentGroups : [];
  const agentChipsHtml =
    model.pointers > 0
      ? `<div class="agent-bar">
          <button class="ag-chip" type="button" data-agent-filter="all" aria-pressed="true">${esc(T.agentAll)}<b>${model.pointers}</b></button>
          ${agentGroups
            .map((g) => {
              const label = g.id === "unknown" ? T.agentUnknown : g.name || AGENT_NAME[g.id] || g.id;
              return `<button class="ag-chip" type="button" data-agent-filter="${esc(g.id)}" data-ag="${esc(g.id)}" aria-pressed="false"><i class="ag-dot"></i>${esc(
                label
              )}<b>${g.count}</b></button>`;
            })
            .join("")}
        </div>`
      : "";

  const splitCols = `
    <div class="lib-split">
      <section class="lib-col is-mine">
        <header class="col-head">
          <h2 class="col-title"><i class="col-mark is-mine"></i>${esc(T.colMineTitle)}<b>${model.notes}</b></h2>
          <p class="col-sub">${esc(T.colMineSub)}</p>
        </header>
        ${mineDays || `<p class="col-empty">${esc(T.colMineEmpty)}</p>`}
        <p class="col-empty col-filter-empty" hidden>${esc(T.libNone)}</p>
      </section>
      <section class="lib-col is-agents">
        <header class="col-head">
          <h2 class="col-title"><i class="col-mark is-agent"></i>${esc(T.colAgentTitle)}<b>${model.pointers}</b></h2>
          <p class="col-sub">${esc(T.colAgentSub)}</p>
          ${agentChipsHtml}
        </header>
        ${agentDays || `<p class="col-empty">${esc(T.colAgentEmpty)}</p>`}
        <p class="col-empty col-filter-empty" hidden>${esc(T.libNone)}</p>
      </section>
    </div>`;

  const empty = `
    <section class="blank">
      <p>${esc(T.libEmpty)}${gap}${esc(T.libHowTo(model.depositDir))}</p>
    </section>`;

  // A filter for each kind there is something of.
  const chips = KINDS.filter((k) => totals[k])
    .map((k) => `<button class="chip" type="button" data-kind="${k}" aria-pressed="false"><i class="dot"></i>${esc(T.kinds[k])}<b>${totals[k]}</b></button>`)
    .join("");
  const lexChip = lexList.length
    ? `<button class="chip" type="button" data-lexicon="1" aria-pressed="false"><i class="dot is-lex"></i>${esc(T.libLexiconChip)}<b>${lexList.length}</b></button>`
    : "";
  const lexHtml = renderLexiconSection({ ...model, lexiconDomains: lexDomains }, T);
  const lexSum = lexList.length ? `${gap}${esc(T.libLexiconSum(lexList.length, lexDomains.length))}` : "";

  const themePref = ["auto", "dark", "light"].includes(model.theme) ? model.theme : "dark";
  const themeInit = themePref === "light" ? "light" : "dark";
  const fontAttr = ["sans", "kai", "serif", "mono"].includes(model.fontFamily) ? model.fontFamily : "sans";
  const scaleNum = Math.max(85, Math.min(135, Math.round(Number(model.fontScale) || 100)));
  const scaleCss = (scaleNum / 100).toFixed(3);
  const fontOpts = [
    ["sans", T.fontFamilyOptions?.sans || (T.lang === "zh" ? "清晰黑体" : "System Sans")],
    ["kai", T.fontFamilyOptions?.kai || (T.lang === "zh" ? "霞鹜文楷" : "Editorial Kai")],
    ["serif", T.fontFamilyOptions?.serif || (T.lang === "zh" ? "书卷宋体" : "Book Serif")],
    ["mono", T.fontFamilyOptions?.mono || (T.lang === "zh" ? "极客等宽" : "Monospace")],
  ]
    .map(([id, lbl]) => `<option value="${id}"${id === fontAttr ? " selected" : ""}>${esc(lbl)}</option>`)
    .join("");

  const roamBtnHtml =
    model.notes > 0
      ? `<button class="roam-btn" id="start-roam" type="button">✦ ${esc(T.libRoamBtn)} <b>${model.notes}</b></button>`
      : "";
  const roamI18n = JSON.stringify({
    title: T.libRoamTitle,
    sub: T.libRoamSub,
    orderPending: T.libRoamOrderPending,
    orderRandom: T.libRoamOrderRandom,
    orderRecent: T.libRoamOrderRecent,
    scopeFiltered: T.libRoamScopeFiltered,
    scopeAll: T.libRoamScopeAll,
    approveNext: T.libRoamApproveNext,
    skipNext: T.libRoamSkipNext,
    prev: T.libRoamPrev,
    prune: T.libRoamPrune,
    reviewedTag: T.libRoamReviewedTag,
    approvedToast: T.libRoamApprovedToast,
    doneTitle: T.libRoamDoneTitle,
    again: T.libRoamAgain,
    exit: T.libRoamExit,
    close: T.overviewClose || (T.lang === "zh" ? "关闭" : "Close"),
    usefulWhen: T.usefulWhen,
    rateLabel: T.rateLabel,
    posTags: T.posTags,
    progTpl: T.libRoamProgress("{c}", "{t}", "{r}", "__PRUNE__"),
    progBaseTpl: T.libRoamProgress("{c}", "{t}", "{r}", 0),
    doneTpl: T.libRoamDoneBody("{r}", "__PRUNE__"),
    doneBaseTpl: T.libRoamDoneBody("{r}", 0),
    themeLight: T.themeBtnLight,
    themeDark: T.themeBtnDark,
  }).replace(/</g, "\\u003c");

  return `<!doctype html>
<html lang="${T.lang === "zh" ? "zh-CN" : "en"}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(T.library)}</title>
<style>${LIBRARY_CSS}</style>
</head>
<body data-theme="${themeInit}" data-theme-pref="${themePref}" data-font="${fontAttr}" data-scale="${scaleNum}" style="--font-scale:${scaleCss}" data-removed="${esc(T.libRemoved)}" data-term-removed="${esc(T.libTermRemoved)}" data-hidden="${esc(T.libHidden)}" data-undo="${esc(T.undo)}" data-reveal-label="${esc(T.reveal)}">
<header class="top">
  <div class="top-head">
    <h1>${esc(T.library)}</h1>
    ${roamBtnHtml}
  </div>
  <p class="sum">${esc(T.libSummary(model.notes, model.pointers))}${lexSum}${gap}${esc(stamp)}</p>
  ${renderChart(model, today, T)}
</header>
<nav class="bar">
  <input id="q" type="search" aria-label="${esc(T.libSearch)}" placeholder="${esc(T.libSearch)}" autocomplete="off" spellcheck="false">
  <div class="chips">${lexChip}${chips}<button class="chip" type="button" data-by="you" aria-pressed="false">${esc(T.onlyMine)}</button></div>
  <div class="type-ctrl" aria-label="${esc(T.fontBtn || "Aa")}">
    <button type="button" id="lib-theme" title="${esc(T.themeHint || "Theme")}">${esc(themeInit === "light" ? T.themeBtnDark : T.themeBtnLight)}</button>
    <select id="lib-font" aria-label="${esc(T.fontFamilyLabel || "Font")}">${fontOpts}</select>
    <button type="button" data-scale-step="-5" aria-label="A-">A-</button>
    <button type="button" id="lib-scale" data-scale-reset="100">${scaleNum}%</button>
    <button type="button" data-scale-step="5" aria-label="A+">A+</button>
  </div>
</nav>
<main>
  ${lexHtml}
  ${model.days.length ? splitCols : lexList.length ? "" : empty}
  <p class="none" hidden>${esc(T.libNone)}</p>
</main>
<footer>${esc(T.libFooter(model.depositDir, T.library))}</footer>
<dialog class="roam-dialog" id="roam-dialog" aria-label="${esc(T.libRoamTitle)}"></dialog>
<div class="snack" role="status" hidden><span></span><button type="button">${esc(T.undo)}</button></div>
<script id="roam-i18n" type="application/json">${roamI18n}</script>
<script>${LIBRARY_JS}</script>
</body>
</html>
`;
}

// Same palette and type as the veil (src/overlay/overlay.css); repeated here
// because this page has to stand alone as a single file.
const LIBRARY_CSS = `
@font-face {
  font-family: "dotjar Ming";
  src: url("fonts/huiwen-mincho-titles.woff") format("woff");
  font-weight: 400;
  font-display: swap;
}
@font-face {
  font-family: "dotjar Kai";
  src: local("LXGW WenKai"), local("LXGWWenKai-Regular"), url("fonts/lxgw-wenkai-regular.woff") format("woff");
  font-weight: 400;
  font-display: swap;
}
@font-face {
  font-family: "dotjar Kai";
  src: local("LXGW WenKai Medium"), local("LXGWWenKai-Medium"), url("fonts/lxgw-wenkai-medium.woff") format("woff");
  font-weight: 500 700;
  font-display: swap;
}
:root {
  color-scheme: dark;
  --sky-top: #030612;
  --sky-mid: #070e23;
  --sky-low: #0b1634;
  --veil: 4 7 18;
  --washes:
    radial-gradient(64% 48% at 50% -4%, rgb(68 112 255 / 0.18), transparent 72%),
    radial-gradient(46% 42% at 14% 18%, rgb(48 156 248 / 0.1), transparent 70%),
    radial-gradient(50% 44% at 86% 86%, rgb(88 106 245 / 0.11), transparent 72%);
  --glass: rgb(10 16 36 / 0.78);
  --ink: #f6f8ff;
  --soft: rgb(212 225 252 / 0.8);
  --faint: rgb(180 198 240 / 0.52);
  --line: rgb(176 204 255 / 0.12);
  --fill: rgb(164 196 255 / 0.075);
  --fill-strong: rgb(176 206 255 / 0.15);
  --glass-edge: rgb(196 220 255 / 0.16);
  --glass-shadow: 0 36px 90px -22px rgb(0 2 10 / 0.84), 0 4px 16px rgb(0 2 10 / 0.45);
  --solid: #f8faff;
  --on-solid: #080d20;
  --craft: #ffd86b;
  --strategy: #5eead4;
  --lesson: #8ab4ff;
  --trap: #fda4af;
  --memory: #c4b5fd;
  --accent: var(--lesson);
  --sans: "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif;
  --round: ui-rounded, "SF Pro Rounded", var(--sans);
  --hand: "dotjar Kai", "Kaiti SC", "STKaiti", var(--sans);
  --serif: "Songti SC", "STSong", "Noto Serif CJK SC", "Iowan Old Style", "Palatino Linotype", Georgia, serif;
  --mono: ui-monospace, "SF Mono", "JetBrains Mono", Menlo, Monaco, Consolas, var(--sans);
  --reading-font: var(--sans);
  --font-scale: 1;
  --display: "dotjar Ming", var(--hand);
  --star: polygon(50% 4%, 88% 50%, 50% 96%, 12% 50%);
}
[data-font="kai"]{--reading-font:var(--hand)}
[data-font="serif"]{--reading-font:var(--serif)}
[data-font="mono"]{--reading-font:var(--mono)}
html[data-theme="light"], body[data-theme="light"] {
  color-scheme: light;
  --sky-top: #f7f9fc;
  --sky-mid: #f1f5f9;
  --sky-low: #e9eff6;
  --veil: 244 247 251;
  --washes:
    radial-gradient(62% 46% at 50% -6%, rgb(59 130 246 / 0.08), transparent 72%),
    radial-gradient(44% 40% at 14% 20%, rgb(13 148 136 / 0.06), transparent 70%),
    radial-gradient(48% 44% at 86% 84%, rgb(99 102 241 / 0.06), transparent 72%);
  --glass: rgb(255 255 255 / 0.94);
  --ink: #0f172a;
  --soft: #334155;
  --faint: #64748b;
  --line: rgb(15 23 42 / 0.1);
  --fill: rgb(15 23 42 / 0.055);
  --fill-strong: rgb(15 23 42 / 0.1);
  --glass-edge: rgb(15 23 42 / 0.12);
  --glass-shadow: 0 22px 54px -18px rgb(15 23 42 / 0.14), 0 2px 8px rgb(15 23 42 / 0.06);
  --solid: #0f172a;
  --on-solid: #ffffff;
  --craft: #b45309;
  --strategy: #0f766e;
  --lesson: #1d4ed8;
  --trap: #be123c;
  --memory: #6d28d9;
}
html[data-theme="light"] body::before, body[data-theme="light"]::before {
  background: var(--washes), linear-gradient(to bottom, var(--sky-top), var(--sky-mid) 56%, var(--sky-low));
}
html[data-theme="light"] .lib-col, body[data-theme="light"] .lib-col {
  background: rgb(248 250 252 / 0.88);
}
html[data-theme="light"] .card-sec.is-action, body[data-theme="light"] .card-sec.is-action {
  background: color-mix(in srgb, var(--k, var(--accent)) 7%, #ffffff);
}
html[data-theme="light"] .chain-flow, body[data-theme="light"] .chain-flow,
html[data-theme="light"] .card-episode, body[data-theme="light"] .card-episode {
  background: rgb(241 245 249 / 0.88);
}
html[data-theme="light"] .type-ctrl select option, body[data-theme="light"] .type-ctrl select option {
  background: #ffffff;
  color: #0f172a;
}
html[data-theme="light"] .ag-pill, body[data-theme="light"] .ag-pill {
  color: color-mix(in srgb, var(--ag-c, var(--lesson)) 82%, #0f172a);
}
html[data-theme="light"] .trig-pill[data-trig="global-rule"], body[data-theme="light"] .trig-pill[data-trig="global-rule"] {
  color: #1d4ed8;
  background: rgb(37 99 235 / 0.1);
}
html[data-theme="light"] .trig-pill[data-trig="auto-memory"], body[data-theme="light"] .trig-pill[data-trig="auto-memory"] {
  color: #b45309;
  background: rgb(217 119 6 / 0.11);
}
:lang(en){--hand:var(--sans);--display:"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
*{box-sizing:border-box}
html{background:var(--sky-top)}
body::before{content:"";position:fixed;inset:0;z-index:-1;pointer-events:none;background:
  radial-gradient(1.6px 1.6px at 9% 16%, rgb(255 255 255 / 0.8), transparent 100%),
  radial-gradient(1.2px 1.2px at 22% 71%, rgb(255 255 255 / 0.55), transparent 100%),
  radial-gradient(1.4px 1.4px at 31% 9%, rgb(190 210 255 / 0.7), transparent 100%),
  radial-gradient(1.1px 1.1px at 43% 88%, rgb(255 255 255 / 0.5), transparent 100%),
  radial-gradient(1.5px 1.5px at 58% 6%, rgb(255 255 255 / 0.6), transparent 100%),
  radial-gradient(1.2px 1.2px at 69% 79%, rgb(255 226 190 / 0.7), transparent 100%),
  radial-gradient(1.7px 1.7px at 81% 22%, rgb(255 255 255 / 0.85), transparent 100%),
  radial-gradient(1.1px 1.1px at 93% 58%, rgb(190 210 255 / 0.6), transparent 100%),
  radial-gradient(1.3px 1.3px at 5% 49%, rgb(255 255 255 / 0.5), transparent 100%),
  radial-gradient(1.2px 1.2px at 88% 91%, rgb(255 255 255 / 0.55), transparent 100%),
  radial-gradient(1.4px 1.4px at 15% 93%, rgb(190 210 255 / 0.6), transparent 100%),
  radial-gradient(1.1px 1.1px at 74% 44%, rgb(255 255 255 / 0.4), transparent 100%),
  radial-gradient(1.6px 1.6px at 17% 36%, rgb(255 255 255 / 0.8), transparent 100%),
  radial-gradient(1.2px 1.2px at 26% 54%, rgb(255 255 255 / 0.55), transparent 100%),
  radial-gradient(1.4px 1.4px at 37% 29%, rgb(190 210 255 / 0.7), transparent 100%),
  radial-gradient(1.1px 1.1px at 48% 12%, rgb(255 255 255 / 0.5), transparent 100%),
  radial-gradient(1.5px 1.5px at 54% 67%, rgb(255 255 255 / 0.6), transparent 100%),
  radial-gradient(1.2px 1.2px at 63% 33%, rgb(255 226 190 / 0.7), transparent 100%),
  radial-gradient(1.7px 1.7px at 72% 95%, rgb(255 255 255 / 0.85), transparent 100%),
  radial-gradient(1.1px 1.1px at 96% 8%, rgb(190 210 255 / 0.6), transparent 100%),
  radial-gradient(1.3px 1.3px at 3% 81%, rgb(255 255 255 / 0.5), transparent 100%),
  radial-gradient(1.2px 1.2px at 85% 67%, rgb(255 255 255 / 0.55), transparent 100%),
  radial-gradient(1.4px 1.4px at 39% 96%, rgb(190 210 255 / 0.6), transparent 100%),
  radial-gradient(1.1px 1.1px at 98% 38%, rgb(255 255 255 / 0.4), transparent 100%),
  var(--washes),
  linear-gradient(to bottom,var(--sky-top),var(--sky-mid) 56%,var(--sky-low))}
body{isolation:isolate;margin:0 auto;max-width:1320px;padding:64px 28px 96px;color:var(--ink);font:16px/1.7 var(--sans);-webkit-font-smoothing:antialiased}
.lib-split{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:26px;align-items:start;margin-top:34px}
.lib-col{min-width:0;padding:22px 22px 26px;border-radius:24px;background:rgb(8 14 32 / 0.48);border:1px solid var(--line)}
.col-head{padding-bottom:14px;border-bottom:1px solid var(--line)}
.col-title{display:flex;align-items:center;gap:10px;margin:0;font-size:calc(19px * var(--font-scale,1));font-weight:600;letter-spacing:-.01em;color:var(--ink)}
.col-title b{padding:2px 9px;border-radius:999px;background:var(--fill-strong);font:600 13px/1.4 var(--round);color:var(--soft)}
.col-mark{flex:none;width:13px;height:13px}
.col-mark.is-mine{background:var(--craft);clip-path:var(--star)}
.col-mark.is-agent{width:11px;height:11px;border-radius:50%;box-shadow:inset 0 0 0 2.2px var(--strategy)}
.col-sub{margin:6px 0 0;font-size:calc(13.5px * var(--font-scale,1));color:var(--faint)}
.col-empty{margin:28px 0 10px;font-size:calc(15px * var(--font-scale,1));color:var(--faint)}
.lib-col .day{margin-top:24px}
.agent-bar{display:flex;flex-wrap:wrap;gap:6px;margin-top:12px}
.ag-chip{display:inline-flex;align-items:center;gap:6px;padding:4px 11px;border:1px solid var(--line);border-radius:999px;background:rgb(255 255 255 / 0.03);color:var(--soft);font:500 12.5px/1.4 var(--sans);cursor:pointer}
.ag-chip b{font:600 11.5px/1 var(--round);color:var(--faint)}
.ag-chip:hover{background:var(--fill-strong);color:var(--ink)}
.ag-chip[aria-pressed=true]{background:var(--solid);border-color:transparent;color:var(--on-solid)}
.ag-chip[aria-pressed=true] b{color:inherit;opacity:.68}
.ag-dot{width:7px;height:7px;border-radius:50%;background:var(--ag-c,var(--lesson))}
[data-ag="claude-code"]{--ag-c:#f59e0b}
[data-ag="codex"]{--ag-c:#34d399}
[data-ag="antigravity"]{--ag-c:#a78bfa}
[data-ag="omp"]{--ag-c:#38bdf8}
[data-ag="cursor"]{--ag-c:#60a5fa}
[data-ag="gemini-cli"]{--ag-c:#818cf8}
[data-ag="qwen-code"]{--ag-c:#f472b6}
[data-ag="opencode"],[data-ag="openclaw"],[data-ag="codebuddy"]{--ag-c:#2dd4bf}
[data-ag="unknown"]{--ag-c:#94a3b8}
.ptr-meta{display:inline-flex;flex-wrap:wrap;align-items:center;gap:6px;margin-right:8px;vertical-align:middle}
.ag-pill{display:inline-flex;align-items:center;gap:5px;padding:1px 8px;border-radius:999px;background:color-mix(in srgb,var(--ag-c,var(--lesson)) 18%,transparent);border:1px solid color-mix(in srgb,var(--ag-c,var(--lesson)) 38%,transparent);font:600 calc(12px * var(--font-scale,1))/1.45 var(--sans);color:color-mix(in srgb,var(--ag-c,var(--lesson)) 76%,#fff)}
.ag-pill::before{content:"";width:6px;height:6px;border-radius:50%;background:var(--ag-c,var(--lesson))}
.kind-pill{padding:1px 7px;border-radius:6px;background:color-mix(in srgb,var(--k,var(--lesson)) 15%,transparent);font:600 calc(11.5px * var(--font-scale,1))/1.45 var(--sans);color:var(--k,var(--soft))}
.trig-pill{padding:1px 7px;border-radius:6px;background:rgb(255 255 255 / 0.055);font:500 calc(11.5px * var(--font-scale,1))/1.45 var(--sans);color:var(--faint)}
.trig-pill[data-trig="global-rule"]{color:#93c5fd;background:rgb(59 130 246 / 0.13)}
.trig-pill[data-trig="auto-memory"]{color:#fcd34d;background:rgb(245 158 11 / 0.13)}
.p-where{vertical-align:middle}
@media (max-width:980px){.lib-split{grid-template-columns:minmax(0,1fr)}}
.type-ctrl{display:inline-flex;align-items:center;gap:4px;margin-left:auto;padding:4px 7px;border:1px solid var(--line);border-radius:999px;background:var(--glass);font-size:12.5px;color:var(--soft)}
.type-ctrl select{padding:2px 6px;border:0;border-radius:999px;background:transparent;color:var(--ink);font:500 12.5px/1.4 var(--sans);cursor:pointer}
.type-ctrl select option{background:#0b1430;color:var(--ink)}
.type-ctrl button{padding:2px 7px;border:0;border-radius:999px;background:transparent;color:var(--soft);font:600 12px/1.4 var(--round);cursor:pointer}
.type-ctrl button:hover{background:var(--fill-strong);color:var(--ink)}
[data-kind=craft],[data-kind=rule]{--k:var(--craft)}[data-kind=strategy],[data-kind=skill]{--k:var(--strategy)}[data-kind=lesson],[data-kind=note]{--k:var(--lesson)}[data-kind=trap]{--k:var(--trap)}[data-kind=memory]{--k:var(--memory)}
.top-head{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:16px}
h1{margin:0;font-family:var(--display);font-size:52px;font-weight:400;letter-spacing:.02em;line-height:1.1}
.sum{margin:14px 0 0;color:var(--soft)}
.roam-btn{display:inline-flex;align-items:center;gap:8px;padding:10px 18px;border:1px solid color-mix(in srgb,var(--craft) 40%,var(--line));border-radius:999px;background:color-mix(in srgb,var(--craft) 13%,var(--glass));color:var(--ink);font:600 14.5px/1.3 var(--sans);cursor:pointer;box-shadow:0 6px 20px -8px rgb(0 0 0 / 0.25);transition:transform .12s,background .14s}
.roam-btn b{padding:2px 8px;border-radius:999px;background:var(--fill-strong);font:600 12.5px/1.2 var(--round);color:var(--soft)}
.roam-btn:hover{background:color-mix(in srgb,var(--craft) 22%,var(--glass));transform:translateY(-1px)}
.roam-mark{display:inline-block;margin-left:8px;padding:1px 7px;border-radius:999px;background:color-mix(in srgb,var(--craft) 16%,transparent);border:1px solid color-mix(in srgb,var(--craft) 35%,transparent);font:600 11.5px/1.4 var(--round);color:var(--craft);vertical-align:middle}
.roam-dialog{width:min(820px,calc(100vw - 32px));max-height:calc(100vh - 40px);margin:auto;padding:24px 28px 22px;border:1px solid var(--glass-edge);border-radius:26px;background:var(--glass);color:var(--ink);box-shadow:var(--glass-shadow);backdrop-filter:blur(32px) saturate(1.5);-webkit-backdrop-filter:blur(32px) saturate(1.5);overflow-y:auto}
.roam-dialog::backdrop{background:rgb(8 13 28 / 0.62);backdrop-filter:blur(6px)}
html[data-theme="light"] .roam-dialog::backdrop,body[data-theme="light"] .roam-dialog::backdrop{background:rgb(15 23 42 / 0.3)}
.roam-top{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding-bottom:14px;border-bottom:1px solid var(--line)}
.roam-top h2{margin:0;font-size:20px;font-weight:600}
.roam-top p{margin:4px 0 0;font-size:13.5px;color:var(--faint)}
.roam-close{padding:6px 13px;border:1px solid var(--line);border-radius:999px;background:var(--fill);color:var(--soft);font:500 13px/1.3 var(--sans);cursor:pointer}
.roam-close:hover{background:var(--fill-strong);color:var(--ink)}
.roam-controls{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;margin:14px 0 12px}
.roam-pills{display:flex;flex-wrap:wrap;gap:6px}
.roam-pill{padding:5px 12px;border:1px solid var(--line);border-radius:999px;background:transparent;color:var(--soft);font:500 12.5px/1.3 var(--sans);cursor:pointer}
.roam-pill.is-on{background:var(--solid);border-color:transparent;color:var(--on-solid)}
.roam-prog{font:600 13px/1.4 var(--round);color:var(--faint)}
.roam-bar{height:4px;border-radius:999px;background:var(--fill-strong);overflow:hidden;margin-bottom:18px}
.roam-bar i{display:block;height:100%;background:var(--accent);transition:width .2s ease}
.roam-card{padding:20px 22px;border-radius:20px;background:var(--fill);border:1px solid var(--line)}
.roam-meta{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-bottom:12px;font-size:13px;color:var(--faint)}
.roam-kind{display:inline-flex;align-items:center;gap:6px;padding:2px 10px;border-radius:999px;background:color-mix(in srgb,var(--k,var(--accent)) 16%,transparent);font-weight:600;color:var(--k,var(--accent))}
.roam-title{margin:0 0 8px;font-family:var(--reading-font,var(--sans));font-size:calc(23px * var(--font-scale,1));font-weight:650;line-height:1.4;color:var(--ink)}
.roam-payoff{margin:0 0 14px;padding:7px 12px;border-radius:10px;background:var(--fill);font-size:calc(15px * var(--font-scale,1));color:var(--soft)}
.roam-payoff b{margin-right:8px;font-size:12.5px;color:var(--k,var(--accent))}
.roam-card .md{padding:0;max-width:none}
.roam-rate{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:16px;padding-top:14px;border-top:1px solid var(--line);font-size:13px;color:var(--faint)}
.roam-gem{padding:2px 5px;border:0;background:none;font-size:16px;color:var(--faint);opacity:.45;cursor:pointer}
.roam-gem.is-lit{color:var(--craft);opacity:1}
.roam-tag{padding:3px 10px;border:1px solid var(--line);border-radius:999px;background:transparent;color:var(--soft);font:500 12.5px/1.3 var(--sans);cursor:pointer}
.roam-tag.is-on{border-color:color-mix(in srgb,var(--craft) 48%,transparent);background:color-mix(in srgb,var(--craft) 16%,transparent);color:var(--ink)}
.roam-foot{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin-top:18px}
.roam-act{display:inline-flex;align-items:center;gap:7px;padding:9px 16px;border:1px solid var(--line);border-radius:999px;background:var(--fill);color:var(--ink);font:600 14px/1.3 var(--sans);cursor:pointer}
.roam-act:hover{background:var(--fill-strong)}
.roam-act.is-primary{background:var(--solid);border-color:transparent;color:var(--on-solid)}
.roam-act.is-danger{margin-left:auto;color:var(--trap);border-color:color-mix(in srgb,var(--trap) 30%,var(--line))}
.roam-act.is-danger:hover{background:color-mix(in srgb,var(--trap) 12%,transparent)}
.roam-done{padding:28px 16px;text-align:center}
.roam-done h3{margin:0 0 10px;font-size:22px}
.roam-done p{margin:0 0 22px;color:var(--soft)}
.chart{display:flex;align-items:flex-end;gap:3px;min-height:44px;margin:34px 0 0;padding-bottom:1px}
.col{flex:1;display:flex;flex-direction:column-reverse;align-items:center;gap:3px;min-width:0}
.col i{width:7px;height:7px;border-radius:50%;background:var(--k);flex:none}
.col.is-empty::after{content:"";width:3px;height:3px;border-radius:50%;background:var(--faint);opacity:.6}
.col b{font:500 10px/1 var(--round);color:var(--faint)}
.bar{position:sticky;top:0;z-index:2;display:flex;flex-wrap:wrap;align-items:center;gap:12px;margin:40px -28px 0;padding:14px 28px;background:rgb(var(--veil)/.86);backdrop-filter:blur(18px) saturate(1.4);-webkit-backdrop-filter:blur(18px) saturate(1.4)}
#q{flex:1 1 220px;min-width:0;padding:10px 16px;border:1px solid var(--line);border-radius:999px;background:var(--glass);color:inherit;font:inherit;font-size:15px}
#q:focus-visible,button:focus-visible,summary:focus-visible,a:focus-visible{outline:2px solid var(--ink);outline-offset:2px}
#q::placeholder{color:var(--faint)}
.chips{display:flex;flex-wrap:wrap;gap:8px}
.chip{display:inline-flex;align-items:center;gap:7px;padding:7px 13px;border:1px solid var(--line);border-radius:999px;background:transparent;color:var(--soft);font:inherit;font-size:14px;cursor:pointer}
.chip b{font:500 12.5px/1 var(--round);color:var(--faint)}
.chip:hover{background:var(--fill)}
.chip[aria-pressed=true]{background:var(--solid);border-color:transparent;color:var(--on-solid)}
.chip[aria-pressed=true] b{color:inherit;opacity:.6}
.dot{flex:none;width:12px;height:12px;background:var(--k);clip-path:var(--star)}
.dot.is-lex,.lex-item{--k:#38bdf8}
.lex-en{font-style:normal;font-size:calc(15.5px * var(--font-scale,1));font-weight:400;color:var(--faint);margin-left:6px}
.lex-section{margin-top:44px;padding-bottom:8px;border-bottom:1px solid var(--line)}
.lex-heading{margin:0 0 18px;font-size:calc(20px * var(--font-scale,1));font-weight:600;color:var(--ink);letter-spacing:.02em}
.lex-domain{margin:18px 0 24px}
.lex-domain-title{display:flex;align-items:baseline;gap:10px;margin:0 0 8px;font-size:calc(15.5px * var(--font-scale,1));font-weight:600;color:var(--strategy)}
.lex-domain-title span{font-weight:400;font-size:calc(13.5px * var(--font-scale,1));color:var(--faint)}
.rm-lex{margin-left:auto;padding:0;border:0;background:none;color:var(--faint);font:inherit;font-size:14px;cursor:pointer;text-decoration:underline;text-underline-offset:3px}
.rm-lex:hover{color:var(--trap)}
.day{margin-top:44px}
.day h2{display:flex;align-items:baseline;gap:10px;margin:0 0 10px;font-family:var(--display);font-size:15px;font-weight:400;color:var(--soft)}
.day h2 span{color:var(--faint)}
.item{position:relative;display:block;border-radius:20px;color:inherit;text-decoration:none}
.note{margin:8px 0;background:var(--glass);box-shadow:inset 0 0 0 1px var(--glass-edge);backdrop-filter:blur(30px) saturate(1.5);-webkit-backdrop-filter:blur(30px) saturate(1.5)}
.note:has(details[open])::before {
  content: "";
  position: absolute;
  inset: 0;
  padding: 1px;
  border-radius: inherit;
  background: linear-gradient(168deg, rgb(255 255 255 / 0.24), rgb(174 206 255 / 0.1) 42%, color-mix(in srgb, var(--k, var(--accent)) 28%, transparent));
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0);
  -webkit-mask-composite: xor;
  mask-composite: exclude;
  pointer-events: none;
}
summary{display:grid;grid-template-columns:12px minmax(0,1fr);column-gap:12px;align-items:baseline;padding:16px 20px;cursor:pointer;list-style:none}
summary::-webkit-details-marker{display:none}
summary .dot{align-self:start;margin-top:.5em}
.t,.p,.md{font-family:var(--reading-font,var(--sans));overflow-wrap:anywhere}
.t{font-size:calc(20px * var(--font-scale,1));font-weight:600;line-height:1.45;letter-spacing:-.01em}
.p{grid-column:2;margin-top:5px;font-size:calc(15.5px * var(--font-scale,1));line-height:1.55;color:var(--soft)}
.card-structured{display:flex;flex-direction:column;gap:12px}
.card-sec{padding:14px 18px;border-radius:14px;background:rgb(164 196 255 / 0.045);border:1px solid var(--line)}
.card-sec.is-action{background:color-mix(in srgb,var(--k,var(--accent)) 6%,rgb(8 14 32 / 0.55));border-color:color-mix(in srgb,var(--k,var(--accent)) 26%,var(--line))}
.card-sec .sec-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:8px}
.sec-tag{font-size:calc(14px * var(--font-scale,1));font-weight:600;letter-spacing:.02em;color:var(--k,var(--accent))}
.sec-copy{padding:3px 10px;border:1px solid var(--line);border-radius:999px;background:rgb(255 255 255 / 0.05);font:500 12.5px/1.4 var(--sans);color:var(--soft);cursor:pointer}
.sec-copy:hover{background:var(--fill-strong);color:var(--ink)}
.card-sec .sec-body>:first-child{margin-top:0}.card-sec .sec-body>:last-child{margin-bottom:0}
.card-sec.is-boundary{display:flex;align-items:baseline;gap:12px;padding:11px 16px;font-size:calc(15.5px * var(--font-scale,1));color:var(--soft)}
.card-sec.is-boundary .sec-tag{flex:none;padding:2px 8px;border-radius:6px;background:rgb(255 255 255 / 0.06);font-size:calc(13px * var(--font-scale,1));color:var(--faint)}
.card-sec.is-boundary .sec-body p{margin:0}
.md ol.step-list{list-style:none;margin:4px 0 0;padding:0;display:flex;flex-direction:column;gap:9px}
.step-row{display:flex;align-items:flex-start;gap:11px;margin:0;line-height:1.65}
.step-num{flex:none;display:inline-flex;align-items:center;justify-content:center;width:23px;height:23px;margin-top:2px;border-radius:7px;background:color-mix(in srgb,var(--k,var(--accent)) 18%,transparent);font:700 calc(12.5px * var(--font-scale,1))/1 var(--round);color:var(--k,var(--ink))}
.step-lead,.step-text>strong:first-child{font-weight:600;color:var(--ink)}.step-rest{color:var(--soft)}
.chain-flow{padding:10px 14px;border-radius:11px;background:rgb(4 7 18 / 0.48);border:1px solid var(--line);font-size:calc(16px * var(--font-scale,1))}
.chain-arr{margin:0 4px;font-weight:600;color:var(--k,var(--accent))}
.card-episode{border-radius:12px;border:1px solid var(--line);background:rgb(4 8 20 / 0.36);font-size:calc(15px * var(--font-scale,1));color:var(--soft)}
.card-episode summary{display:grid;grid-template-columns:auto auto minmax(0,1fr);align-items:center;gap:10px;padding:10px 14px;cursor:pointer;list-style:none}
.card-episode .ep-tag{font-weight:600;color:var(--soft)}
.card-episode .ep-warn{padding:1px 8px;border-radius:999px;background:color-mix(in srgb,var(--trap) 20%,transparent);font-size:calc(12.5px * var(--font-scale,1));font-weight:600;color:var(--trap)}
.card-episode .ep-preview{overflow:hidden;white-space:nowrap;text-overflow:ellipsis;color:var(--faint)}
.card-episode[open] .ep-preview{display:none}
.card-episode .ep-body{padding:8px 16px 14px;border-top:1px solid var(--line);line-height:1.72}
.card-episode .ep-label{display:inline-block;margin-bottom:3px;font-size:calc(13px * var(--font-scale,1));font-weight:600;color:var(--faint)}
.by-agent .dot{clip-path:none;width:9px;height:9px;margin:.62em 1.5px 0;border-radius:50%;background:transparent;box-shadow:inset 0 0 0 2px var(--k)}
.note summary:hover{background:var(--fill);border-radius:20px}
.note details[open] summary:hover{border-radius:20px 20px 0 0}
.md .more{color:var(--faint)}
.rm{margin-left:auto;padding:0;border:0;background:none;color:var(--faint);font:inherit;font-size:14px;cursor:pointer;text-decoration:underline;text-underline-offset:3px}
.rm:hover{color:var(--trap)}
.item.is-leaving{animation:leave .32s ease-in forwards}
@keyframes leave{to{opacity:0;transform:translateX(-24px)}}
.snack{position:fixed;left:50%;bottom:28px;z-index:4;display:flex;align-items:center;gap:16px;padding:12px 18px;border-radius:999px;max-width:calc(100% - 36px);width:max-content;background:var(--glass);color:var(--ink);backdrop-filter:blur(30px) saturate(1.5);-webkit-backdrop-filter:blur(30px) saturate(1.5);font-size:14.5px;transform:translateX(-50%);box-shadow:var(--glass-shadow),inset 0 0 0 1px var(--glass-edge)}
.snack button{flex:none;padding:0;border:0;background:none;color:inherit;font:inherit;font-weight:600;text-decoration:underline;text-underline-offset:3px;cursor:pointer}
.md{padding:6px 24px 4px 44px;max-width:52em;font-size:calc(17px * var(--font-scale,1));line-height:1.78}
.md p,.md ul,.md ol,.md pre,.md blockquote{margin:0 0 .9em}
.md h4{margin:1.2em 0 .4em;font-size:calc(18px * var(--font-scale,1))}
.md ul,.md ol{padding-left:1.4em}
.md code{padding:1px 6px;border-radius:6px;background:var(--fill);font:.88em ui-monospace,"SF Mono",Menlo,monospace}
.md pre{padding:12px 14px;border-radius:12px;background:var(--fill);overflow-x:auto}
.md pre code{padding:0;background:none}
.md strong{font-weight:600;color:var(--ink)}
[data-font="kai"] .md strong{color:color-mix(in srgb,var(--k,var(--ink)) 40%,var(--ink))}
.md .wikilink{padding:0 5px;border-radius:5px;background:var(--fill);color:var(--k,var(--lesson))}
.md blockquote{padding:12px 18px;border-left:3px solid var(--k,var(--line));border-radius:0 12px 12px 0;background:color-mix(in srgb,var(--k,transparent) 9%,transparent);color:var(--ink)}
.md blockquote>:last-child{margin-bottom:0}
.md .table{margin:0 0 .9em;overflow-x:auto}
.md table{border-collapse:collapse;font-size:calc(15.5px * var(--font-scale,1));line-height:1.6}
.md th,.md td{padding:7px 14px 7px 0;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}
.md th{font-weight:600;color:var(--soft)}
.src{display:flex;flex-wrap:wrap;gap:6px 18px;margin:10px 0 0;padding:0 24px 20px 44px;font-size:calc(14.5px * var(--font-scale,1));color:var(--faint)}
.md a,.src a{color:var(--k,var(--lesson));text-underline-offset:3px}
.md a:hover,.src a:hover{color:var(--ink)}
.src span{overflow-wrap:anywhere;min-width:0}
.blank,.none{margin-top:56px;color:var(--soft)}
kbd{padding:1px 7px;border-radius:6px;background:var(--fill);font:500 13px var(--sans)}
footer{margin-top:72px;font-size:14px;color:var(--faint)}
[hidden]{display:none!important}
.item.is-target{animation:target 2.4s ease-out}
@keyframes target{0%,30%{box-shadow:inset 0 0 0 1px var(--glass-edge),0 0 0 3px color-mix(in srgb,var(--k,var(--lesson)) 55%,transparent)}100%{box-shadow:inset 0 0 0 1px var(--glass-edge),0 0 0 3px transparent}}
@media (prefers-reduced-motion:reduce){.item.is-target{animation:none;box-shadow:inset 0 0 0 1px var(--glass-edge),0 0 0 3px color-mix(in srgb,var(--k,var(--lesson)) 55%,transparent)}}
::selection{background:color-mix(in srgb,var(--accent) 36%,transparent)}
:lang(zh) .md{font-size:calc(17.5px * var(--font-scale,1));line-height:1.8}
@media (max-width:560px){body{padding:44px 18px 72px}h1{font-size:38px}.bar{margin:28px -18px 0;padding:12px 18px}.chart{min-height:96px;gap:2px}.col i{width:5px;height:5px}summary{padding:14px 16px}.md{padding-left:40px;padding-right:16px}.src{padding-left:40px;padding-right:16px}}
`;

const LIBRARY_JS = `
(function () {
  var q = document.getElementById("q");
  var chips = [].slice.call(document.querySelectorAll(".chip"));
  var agChips = [].slice.call(document.querySelectorAll("[data-agent-filter]"));
  var selectedAgent = "all";
  var items = [].slice.call(document.querySelectorAll(".item"));
  var days = [].slice.call(document.querySelectorAll(".day"));
  var cols = [].slice.call(document.querySelectorAll(".lib-col"));
  var lexSection = document.querySelector(".lex-section");
  var lexDomains = [].slice.call(document.querySelectorAll(".lex-domain"));
  var none = document.querySelector(".none");
  var texts = items.map(function (el) {
    var parts = [el.querySelector(".t"), el.querySelector(".p"), el.querySelector(".md")];
    var base = parts.map(function (n) { return n ? n.textContent : ""; }).join(" ");
    return (base + " " + (el.dataset.domain || "") + " " + (el.dataset.agents || "")).toLowerCase();
  });
  function settleGroups() {
    days.forEach(function (d) { d.hidden = !d.querySelector(".item:not([hidden])"); });
    cols.forEach(function (col) {
      var hasTotal = Boolean(col.querySelector(".item"));
      var hasShown = Boolean(col.querySelector(".item:not([hidden])"));
      var emptyMsg = col.querySelector(".col-filter-empty");
      if (emptyMsg) emptyMsg.hidden = !hasTotal || hasShown;
    });
    lexDomains.forEach(function (g) { g.hidden = !g.querySelector(".item:not([hidden])"); });
    if (lexSection) lexSection.hidden = !lexSection.querySelector(".item:not([hidden])");
  }
  function apply() {
    var words = q.value.toLowerCase().split(/\\s+/).filter(Boolean);
    var kinds = chips.filter(function (c) { return c.dataset.kind && c.getAttribute("aria-pressed") === "true"; }).map(function (c) { return c.dataset.kind; });
    var lexWanted = chips.some(function (c) { return c.dataset.lexicon && c.getAttribute("aria-pressed") === "true"; });
    var mine = chips.some(function (c) { return c.dataset.by && c.getAttribute("aria-pressed") === "true"; });
    var anyTypeFilter = kinds.length > 0 || lexWanted;
    var shown = 0;
    items.forEach(function (el, i) {
      var isLex = el.dataset.itemType === "lexicon";
      var typeOk = !anyTypeFilter || (isLex ? lexWanted : kinds.indexOf(el.dataset.kind) !== -1);
      var agentOk = el.dataset.by !== "agent" || selectedAgent === "all" || (el.dataset.agents || "").split(",").indexOf(selectedAgent) !== -1;
      var ok = words.every(function (w) { return texts[i].indexOf(w) !== -1; }) &&
        typeOk && agentOk && (!mine || el.dataset.by === "you");
      el.hidden = !ok;
      if (ok) shown++;
    });
    var agCol = document.querySelector(".lib-col.is-agents");
    if (agCol) agCol.hidden = mine;
    var splitEl = document.querySelector(".lib-split");
    if (splitEl) splitEl.style.gridTemplateColumns = mine ? "minmax(0, 860px)" : "";
    settleGroups();
    if (none) none.hidden = shown > 0 || !items.length;
  }
  q.addEventListener("input", apply);
  chips.forEach(function (c) {
    c.addEventListener("click", function () {
      c.setAttribute("aria-pressed", c.getAttribute("aria-pressed") === "true" ? "false" : "true");
      apply();
    });
  });
  agChips.forEach(function (b) {
    b.addEventListener("click", function () {
      var target = b.dataset.agentFilter || "all";
      selectedAgent = target === selectedAgent && target !== "all" ? "all" : target;
      agChips.forEach(function (x) {
        x.setAttribute("aria-pressed", x.dataset.agentFilter === selectedAgent ? "true" : "false");
      });
      apply();
    });
  });

  var roamDialog = document.getElementById("roam-dialog");
  var roamBtn = document.getElementById("start-roam");
  var themeBtn = document.getElementById("lib-theme");
  var I18N = {};
  try {
    var i18nNode = document.getElementById("roam-i18n");
    if (i18nNode) I18N = JSON.parse(i18nNode.textContent || "{}");
  } catch (_) {}

  function resolveTheme(pref) {
    if (pref === "light" || pref === "dark") return pref;
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  }
  var curTheme = document.body.dataset.themePref || document.body.dataset.theme || "dark";
  try {
    var savedTheme = localStorage.getItem("dotjar.theme");
    if (savedTheme === "light" || savedTheme === "dark" || savedTheme === "auto") curTheme = savedTheme;
  } catch (_) {}
  function applyLibTheme(persist) {
    var eff = resolveTheme(curTheme);
    document.documentElement.dataset.theme = eff;
    document.body.dataset.theme = eff;
    if (themeBtn) themeBtn.textContent = eff === "light" ? (I18N.themeDark || "Dark") : (I18N.themeLight || "Light");
    if (!persist) return;
    try { localStorage.setItem("dotjar.theme", eff); } catch (_) {}
    if (location.protocol === "http:" || location.protocol === "https:") {
      fetch("/api/saveSettings", {
        method: "POST",
        headers: { "content-type": "application/json", "x-dotjar": "1" },
        body: JSON.stringify({ args: [{ theme: eff }] })
      }).catch(function () {});
    }
  }
  applyLibTheme(false);
  if (themeBtn) {
    themeBtn.addEventListener("click", function () {
      curTheme = resolveTheme(curTheme) === "light" ? "dark" : "light";
      applyLibTheme(true);
    });
  }

  document.addEventListener("keydown", function (e) {
    if (roamDialog && roamDialog.open) return;
    if (e.key === "/" && document.activeElement !== q) { e.preventDefault(); q.focus(); }
  });
  var fontSel = document.getElementById("lib-font");
  var scaleBtn = document.getElementById("lib-scale");
  var curScale = Number(document.body.dataset.scale) || 100;
  var curFont = document.body.dataset.font || "sans";
  try {
    if (location.protocol === "file:") {
      var savedF = localStorage.getItem("dotjar.fontFamily") || localStorage.getItem("dotjar.font");
      var savedS = Number(localStorage.getItem("dotjar.fontScale"));
      if (savedF) curFont = savedF;
      if (savedS >= 85 && savedS <= 135) curScale = savedS;
    }
  } catch (_) {}
  function applyType(persist) {
    curScale = Math.max(85, Math.min(135, Math.round(curScale / 5) * 5));
    document.body.dataset.font = curFont;
    document.body.dataset.scale = String(curScale);
    document.body.style.setProperty("--font-scale", (curScale / 100).toFixed(3));
    if (fontSel && fontSel.value !== curFont) fontSel.value = curFont;
    if (scaleBtn) scaleBtn.textContent = curScale + "%";
    if (!persist) return;
    try {
      localStorage.setItem("dotjar.fontFamily", curFont);
      localStorage.setItem("dotjar.fontScale", String(curScale));
    } catch (_) {}
    if (location.protocol === "http:" || location.protocol === "https:") {
      fetch("/api/saveSettings", {
        method: "POST",
        headers: { "content-type": "application/json", "x-dotjar": "1" },
        body: JSON.stringify({ args: [{ fontFamily: curFont, fontScale: curScale }] })
      }).catch(function () {});
    }
  }
  applyType(false);
  if (fontSel) {
    fontSel.addEventListener("change", function () {
      curFont = fontSel.value;
      applyType(true);
    });
  }
  [].slice.call(document.querySelectorAll("[data-scale-step]")).forEach(function (b) {
    b.addEventListener("click", function () {
      curScale += Number(b.dataset.scaleStep) || 0;
      applyType(true);
    });
  });
  if (scaleBtn) {
    scaleBtn.addEventListener("click", function () {
      curScale = 100;
      applyType(true);
    });
  }

  // Opened at an entry (library.html#n...): unfold it, bring it into view, mark it.
  function reveal() {
    var target = location.hash && document.getElementById(location.hash.slice(1));
    if (!target) return;
    var details = target.querySelector("details");
    if (details) details.open = true;
    target.classList.remove("is-target");
    void target.offsetWidth;
    target.classList.add("is-target");
    target.scrollIntoView({ block: "center" });
  }
  window.addEventListener("hashchange", reveal);
  reveal();

  var isHttp = location.protocol === "http:" || location.protocol === "https:";
  document.addEventListener("click", function (e) {
    var cp = e.target.closest && e.target.closest("[data-copy-snippet]");
    if (cp && navigator.clipboard) {
      e.preventDefault();
      navigator.clipboard.writeText(cp.dataset.copySnippet).then(function () {
        var old = cp.textContent;
        cp.textContent = "✓";
        setTimeout(function () { cp.textContent = old; }, 1200);
      });
    }
  });
  var snack = document.querySelector(".snack");
  var last = null;
  var timer = null;
  function call(name, arg, arg2) {
    var payload = arguments.length > 2 ? [arg, arg2] : [arg];
    return fetch("/api/" + name, { method: "POST", headers: { "content-type": "application/json", "x-dotjar": "1" }, body: JSON.stringify({ args: payload }) })
      .then(function (r) { return r.json(); })
      .then(function (d) { if (!d.ok) throw new Error(d.error || "failed"); return d.value; });
  }
  function say(text, undo) {
    if (!snack) return;
    snack.querySelector("span").textContent = text;
    snack.querySelector("button").hidden = !undo;
    snack.hidden = false;
    clearTimeout(timer);
    timer = setTimeout(function () { snack.hidden = true; last = null; }, 8000);
  }
  function escHtml(s) {
    return String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  // Roam & Audit mode: revisit and audit kept cards across days.
  var roamState = { order: "pending", scope: "all", queue: [], idx: 0, reviewed: 0, pruned: 0 };
  function localRoamMap() {
    try { return JSON.parse(localStorage.getItem("dotjar.roam.v1") || "{}") || {}; } catch (_) { return {}; }
  }
  function saveLocalRoam(file, patch) {
    try {
      var m = localRoamMap();
      m[file] = Object.assign(m[file] || {}, patch);
      localStorage.setItem("dotjar.roam.v1", JSON.stringify(m));
    } catch (_) {}
  }
  function syncBadgeOnNode(node) {
    var tNode = node.querySelector(".t");
    if (!tNode) return;
    var old = tNode.querySelector(".roam-mark");
    var sc = Number(node.dataset.score) || 0;
    var rev = Number(node.dataset.reviewedAt) || 0;
    var txt = sc ? "★" + sc : rev ? (I18N.reviewedTag || "✓") : "";
    if (!txt) { if (old) old.remove(); return; }
    if (!old) {
      old = document.createElement("b");
      old.className = "roam-mark";
      tNode.appendChild(old);
    }
    old.textContent = txt;
  }
  // Hydrate offline review marks if any
  (function () {
    var m = localRoamMap();
    items.forEach(function (node) {
      if (node.dataset.by !== "you" || node.dataset.itemType === "lexicon") return;
      var saved = m[node.dataset.file];
      if (!saved) return;
      if (saved.score && !Number(node.dataset.score)) node.dataset.score = String(saved.score);
      if (saved.tags && !node.dataset.tags) node.dataset.tags = saved.tags.join(",");
      if (saved.reviewedAt && !Number(node.dataset.reviewedAt)) node.dataset.reviewedAt = String(saved.reviewedAt);
      syncBadgeOnNode(node);
    });
  })();

  function eligibleNotes(scope) {
    return items.filter(function (node) {
      if (node.dataset.by !== "you" || node.dataset.itemType === "lexicon") return false;
      if (node.classList.contains("is-removed-perm")) return false;
      if (scope === "filtered" && node.hidden) return false;
      return true;
    });
  }
  function buildRoamQueue() {
    var pool = eligibleNotes(roamState.scope).slice();
    if (roamState.order === "random") {
      for (var i = pool.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp;
      }
    } else if (roamState.order === "pending") {
      pool.sort(function (a, b) {
        var ar = (Number(a.dataset.reviewedAt) || 0) || ((Number(a.dataset.score) || 0) ? 1 : 0);
        var br = (Number(b.dataset.reviewedAt) || 0) || ((Number(b.dataset.score) || 0) ? 1 : 0);
        if ((ar === 0) !== (br === 0)) return ar === 0 ? -1 : 1;
        return ar - br;
      });
    }
    roamState.queue = pool;
    roamState.idx = 0;
  }
  function persistReview(node, patch) {
    var sc = patch.score != null ? patch.score : (Number(node.dataset.score) || 0);
    var tags = patch.tags != null ? patch.tags : (node.dataset.tags ? node.dataset.tags.split(",").filter(Boolean) : []);
    var now = Date.now();
    node.dataset.score = String(sc);
    node.dataset.tags = tags.join(",");
    if (patch.reviewed !== false) node.dataset.reviewedAt = String(now);
    syncBadgeOnNode(node);
    saveLocalRoam(node.dataset.file, { score: sc, tags: tags, reviewedAt: Number(node.dataset.reviewedAt) || now });
    if (isHttp && node.dataset.file) {
      var ratingPayload = sc > 0 || tags.length ? { score: sc, tags: tags } : null;
      call("reviewNote", node.dataset.file, { reviewed: patch.reviewed !== false, rating: ratingPayload }).catch(function () {});
    }
  }
  function renderRoam() {
    if (!roamDialog) return;
    var total = roamState.queue.length;
    var hasFilter = q.value.trim() !== "" || chips.some(function (c) { return c.getAttribute("aria-pressed") === "true"; });
    var orderBar =
      '<div class="roam-controls"><div class="roam-pills">' +
      [["pending", I18N.orderPending], ["random", I18N.orderRandom], ["recent", I18N.orderRecent]].map(function (pair) {
        return '<button class="roam-pill' + (roamState.order === pair[0] ? " is-on" : "") + '" type="button" data-roam-order="' + pair[0] + '">' + escHtml(pair[1]) + '</button>';
      }).join("") +
      (hasFilter
        ? '<button class="roam-pill' + (roamState.scope === "filtered" ? " is-on" : "") + '" type="button" data-roam-scope="' + (roamState.scope === "filtered" ? "all" : "filtered") + '">' +
          escHtml(roamState.scope === "filtered" ? I18N.scopeFiltered : I18N.scopeAll) + '</button>'
        : "") +
      '</div><span class="roam-prog">' +
      (total
        ? String(roamState.pruned ? (I18N.progTpl || "") : (I18N.progBaseTpl || ""))
            .replace("{c}", String(Math.min(roamState.idx + 1, total)))
            .replace("{t}", String(total))
            .replace("{r}", String(roamState.reviewed))
            .replace("__PRUNE__", String(roamState.pruned))
        : "0 / 0") +
      '</span></div>';

    var headHtml =
      '<header class="roam-top"><div><h2>✦ ' + escHtml(I18N.title) + '</h2><p>' + escHtml(I18N.sub) + '</p></div>' +
      '<button class="roam-close" type="button" data-roam-act="close">' + escHtml(I18N.close) + ' <kbd>Esc</kbd></button></header>' +
      orderBar;

    if (!total || roamState.idx >= total) {
      var doneBody = String(roamState.pruned ? (I18N.doneTpl || "") : (I18N.doneBaseTpl || ""))
        .replace("{r}", String(roamState.reviewed))
        .replace("__PRUNE__", String(roamState.pruned));
      roamDialog.innerHTML =
        headHtml +
        '<div class="roam-done"><h3>' + escHtml(I18N.doneTitle) + '</h3><p>' + escHtml(doneBody) + '</p>' +
        '<button class="roam-act is-primary" type="button" data-roam-act="again">' + escHtml(I18N.again) + '</button> ' +
        '<button class="roam-act" type="button" data-roam-act="close">' + escHtml(I18N.exit) + '</button></div>';
      return;
    }

    var cur = roamState.queue[roamState.idx];
    var pct = Math.round(((roamState.idx + 1) / total) * 100);
    var titleEl = cur.querySelector(".t");
    var rawTitle = titleEl ? titleEl.childNodes[0].textContent : "";
    var payoffEl = cur.querySelector(".p");
    var payoff = payoffEl ? payoffEl.textContent : "";
    var mdEl = cur.querySelector(".md");
    var mdHtml = mdEl ? mdEl.innerHTML : "";
    var sc = Number(cur.dataset.score) || 0;
    var tags = cur.dataset.tags ? cur.dataset.tags.split(",").filter(Boolean) : [];
    var revAt = Number(cur.dataset.reviewedAt) || 0;
    var posTags = I18N.posTags || {};

    var gemsHtml = [1, 2, 3, 4, 5].map(function (n) {
      return '<button class="roam-gem' + (sc >= n ? " is-lit" : "") + '" type="button" data-roam-score="' + n + '">◆</button>';
    }).join("");
    var tagBtns = ["spot_on", "novel", "actionable"].map(function (k) {
      if (!posTags[k]) return "";
      return '<button class="roam-tag' + (tags.indexOf(k) !== -1 ? " is-on" : "") + '" type="button" data-roam-tag="' + k + '">' + escHtml(posTags[k]) + '</button>';
    }).join("");

    roamDialog.innerHTML =
      headHtml +
      '<div class="roam-bar"><i style="width:' + pct + '%"></i></div>' +
      '<article class="roam-card" data-kind="' + escHtml(cur.dataset.kind) + '">' +
        '<div class="roam-meta">' +
          '<span class="roam-kind"><i class="dot"></i>' + escHtml(cur.dataset.kindLabel || cur.dataset.kind) + '</span>' +
          (cur.dataset.dayLabel ? '<span>' + escHtml(cur.dataset.dayLabel) + '</span>' : '') +
          (cur.dataset.from ? '<span>' + escHtml(cur.dataset.from) + '</span>' : '') +
          (revAt || sc ? '<span class="roam-mark">' + escHtml(sc ? ("★" + sc) : I18N.reviewedTag) + '</span>' : '') +
        '</div>' +
        '<h3 class="roam-title">' + escHtml(rawTitle) + '</h3>' +
        (payoff ? '<p class="roam-payoff"><b>' + escHtml(I18N.usefulWhen || "") + '</b>' + escHtml(payoff) + '</p>' : '') +
        '<div class="md">' + mdHtml + '</div>' +
        '<div class="roam-rate"><span>' + escHtml(I18N.rateLabel || "") + '</span><span>' + gemsHtml + '</span>' + tagBtns + '</div>' +
      '</article>' +
      '<footer class="roam-foot">' +
        '<button class="roam-act is-primary" type="button" data-roam-act="approve">✓ ' + escHtml(I18N.approveNext) + ' <kbd>↵</kbd></button>' +
        '<button class="roam-act" type="button" data-roam-act="prev"' + (roamState.idx === 0 ? " disabled" : "") + '>← ' + escHtml(I18N.prev) + '</button>' +
        '<button class="roam-act" type="button" data-roam-act="next">' + escHtml(I18N.skipNext) + ' →</button>' +
        (isHttp ? '<button class="roam-act is-danger" type="button" data-roam-act="prune">' + escHtml(I18N.prune) + ' <kbd>⌫</kbd></button>' : '') +
      '</footer>';
  }
  function openRoam() {
    if (!roamDialog) return;
    var hasFilter = q.value.trim() !== "" || chips.some(function (c) { return c.getAttribute("aria-pressed") === "true"; });
    roamState.scope = hasFilter && eligibleNotes("filtered").length ? "filtered" : "all";
    roamState.reviewed = 0;
    roamState.pruned = 0;
    buildRoamQueue();
    renderRoam();
    roamDialog.showModal();
  }
  if (roamBtn) roamBtn.addEventListener("click", openRoam);
  if (roamDialog) {
    roamDialog.addEventListener("click", function (e) {
      if (e.target === roamDialog) {
        var r = roamDialog.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) roamDialog.close();
        return;
      }
      var ord = e.target.closest("[data-roam-order]");
      if (ord) { roamState.order = ord.dataset.roamOrder; buildRoamQueue(); renderRoam(); return; }
      var scp = e.target.closest("[data-roam-scope]");
      if (scp) { roamState.scope = scp.dataset.roamScope; buildRoamQueue(); renderRoam(); return; }
      var cur = roamState.queue[roamState.idx];
      var scBtn = e.target.closest("[data-roam-score]");
      if (scBtn && cur) {
        var nextSc = Number(scBtn.dataset.roamScore);
        if (Number(cur.dataset.score) === nextSc) nextSc = 0;
        persistReview(cur, { score: nextSc, reviewed: true });
        renderRoam();
        return;
      }
      var tagBtn = e.target.closest("[data-roam-tag]");
      if (tagBtn && cur) {
        var tKey = tagBtn.dataset.roamTag;
        var curTags = cur.dataset.tags ? cur.dataset.tags.split(",").filter(Boolean) : [];
        var idx = curTags.indexOf(tKey);
        if (idx >= 0) curTags.splice(idx, 1); else curTags.push(tKey);
        var autoSc = Number(cur.dataset.score) || (curTags.length ? 5 : 0);
        persistReview(cur, { score: autoSc, tags: curTags, reviewed: true });
        renderRoam();
        return;
      }
      var act = e.target.closest("[data-roam-act]");
      if (!act) return;
      var verb = act.dataset.roamAct;
      if (verb === "close") { roamDialog.close(); return; }
      if (verb === "again") { roamState.order = "random"; roamState.reviewed = 0; roamState.pruned = 0; buildRoamQueue(); renderRoam(); return; }
      if (verb === "prev" && roamState.idx > 0) { roamState.idx--; renderRoam(); return; }
      if (verb === "next") { roamState.idx++; renderRoam(); return; }
      if (verb === "approve" && cur) {
        persistReview(cur, { reviewed: true });
        roamState.reviewed++;
        roamState.idx++;
        renderRoam();
        return;
      }
      if (verb === "prune" && cur && isHttp) {
        act.disabled = true;
        call("removeFromLibrary", cur.dataset.file).then(function (undo) {
          cur.classList.add("is-removed-perm");
          cur.hidden = true;
          settleGroups();
          roamState.pruned++;
          roamState.queue.splice(roamState.idx, 1);
          if (roamBtn) {
            var b = roamBtn.querySelector("b");
            if (b) b.textContent = String(Math.max(0, (Number(b.textContent) || 1) - 1));
          }
          last = { undo: undo, item: cur, button: cur.querySelector(".rm") || act };
          say(document.body.dataset.removed, true);
          renderRoam();
        }).catch(function (err) { act.disabled = false; say(err.message, false); });
      }
    });
    roamDialog.addEventListener("keydown", function (e) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      var cur = roamState.queue[roamState.idx];
      if (e.key === "ArrowRight") { e.preventDefault(); if (roamState.idx < roamState.queue.length) { roamState.idx++; renderRoam(); } }
      else if (e.key === "ArrowLeft") { e.preventDefault(); if (roamState.idx > 0) { roamState.idx--; renderRoam(); } }
      else if ((e.key === "Enter" || e.key === " ") && cur && (!document.activeElement || document.activeElement === roamDialog)) {
        e.preventDefault();
        persistReview(cur, { reviewed: true });
        roamState.reviewed++;
        roamState.idx++;
        renderRoam();
      } else if (e.key >= "1" && e.key <= "5" && cur) {
        e.preventDefault();
        persistReview(cur, { score: Number(e.key), reviewed: true });
        renderRoam();
      } else if ((e.key === "Backspace" || e.key === "Delete") && cur && isHttp) {
        e.preventDefault();
        var pb = roamDialog.querySelector('[data-roam-act="prune"]');
        if (pb && !pb.disabled) pb.click();
      }
    });
  }

  // Served by dotjar (not opened as a file): things can be revealed in Finder or taken out again.
  if (!isHttp) return;
  var revealLabel = document.body.dataset.revealLabel;
  [].slice.call(document.querySelectorAll("a[data-reveal]")).forEach(function (a) {
    if (revealLabel) a.textContent = revealLabel;
    a.addEventListener("click", function (e) {
      e.preventDefault();
      call("reveal", a.dataset.reveal).catch(function (err) { say(err.message, false); });
    });
  });
  function settle() {
    settleGroups();
  }
  [].slice.call(document.querySelectorAll(".rm")).forEach(function (b) {
    b.hidden = false;
    b.addEventListener("click", function () {
      var item = b.closest(".item");
      b.disabled = true;
      call("removeFromLibrary", b.dataset.file).then(function (undo) {
        item.classList.add("is-leaving");
        setTimeout(function () { item.hidden = true; item.classList.remove("is-leaving"); settle(); }, 320);
        last = { undo: undo, item: item, button: b };
        say(undo.hidden ? document.body.dataset.hidden : document.body.dataset.removed, true);
      }).catch(function (err) { b.disabled = false; say(err.message, false); });
    });
  });
  [].slice.call(document.querySelectorAll(".rm-lex")).forEach(function (b) {
    b.hidden = false;
    b.addEventListener("click", function () {
      var item = b.closest(".item");
      b.disabled = true;
      call("removeLexiconTerm", b.dataset.termId).then(function (snapshot) {
        item.classList.add("is-leaving");
        setTimeout(function () { item.hidden = true; item.classList.remove("is-leaving"); settle(); }, 320);
        last = { undo: snapshot, isTerm: true, item: item, button: b };
        say(document.body.dataset.termRemoved || document.body.dataset.removed, true);
      }).catch(function (err) { b.disabled = false; say(err.message, false); });
    });
  });
  snack.querySelector("button").addEventListener("click", function () {
    if (!last) return;
    var back = last;
    last = null;
    call(back.isTerm ? "restoreLexiconTerm" : "restoreToLibrary", back.undo).then(function () {
      back.item.classList.remove("is-removed-perm");
      back.item.hidden = false;
      if (back.button) back.button.disabled = false;
      settle();
      snack.hidden = true;
    }).catch(function (err) { say(err.message, false); });
  });
})();
`;

const sourceFontCache = new Map();
const verifiedFontStamps = new Map();

function sourceFontBytes(source) {
  if (!sourceFontCache.has(source)) sourceFontCache.set(source, fs.readFileSync(source));
  return sourceFontCache.get(source);
}

function fontStamp(st) {
  return `${st.mtimeMs}:${st.size}:${st.ino}`;
}

function syncFonts(fontDir) {
  for (const name of ["huiwen-mincho-titles.woff", "lxgw-wenkai-regular.woff", "lxgw-wenkai-medium.woff"]) {
    try {
      const source = path.join(__dirname, "../overlay/fonts", name);
      const target = path.join(fontDir, name);
      fs.mkdirSync(fontDir, { recursive: true });
      const srcBytes = sourceFontBytes(source);
      if (fs.existsSync(target)) {
        const st = fs.statSync(target);
        const stamp = fontStamp(st);
        if (verifiedFontStamps.get(target) === stamp) continue;
        if (st.size === srcBytes.length && fs.readFileSync(target).equals(srcBytes)) {
          verifiedFontStamps.set(target, stamp);
          continue;
        }
      }
      fs.copyFileSync(source, target);
      verifiedFontStamps.set(target, fontStamp(fs.statSync(target)));
    } catch {
      // Fonts are optional: a missing asset or unwritable folder uses fallbacks.
    }
  }
}

function build(cfg = config.load(), now = new Date(), language) {
  const file = libraryPath();
  const html = renderPage(collect(cfg, language), now);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${require("crypto").randomUUID()}.tmp`;
  try {
    fs.writeFileSync(tmp, html);
    fs.renameSync(tmp, file);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
  // Keep the same relative font URLs working when the page is opened as a file.
  syncFonts(path.join(path.dirname(file), "fonts"));
  return file;
}

module.exports = { libraryPath, parseFrontmatter, parseNote, collect, renderPage, build };

require("./operations").wrap(module.exports, ["build"]);
