"use strict";

// White-box Recursive Self-Improvement (RSI) taste ledger and Domain Lexicon
// frontier, stored locally at <dataDir>/taste.json (0600 atomic write).
//
// Closes the extraction feedback loop without extra model calls:
//   1. Captures fine-grained signals: skip reasons (known / narrow / vague / off),
//      inline draft edit diffs before keeping, library removals (false positives),
//      growth `applied` hits, and Domain Lexicon decisions (kept vs known).
//   2. Injects an explicit, inspectable calibration profile + vocabulary frontier
//      into both Daily Distill and Project Retro prompts (with an anti-echo-chamber
//      exemption for `trap` blind spots and `delegationAudit` checks).
//   3. Piggybacks recursive rule compaction (`tasteRules`) onto the next normal
//      distillation response once uncompacted signals cross COMPACT_THRESHOLD.

const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const { dataDir, writeJsonAtomic } = require("./config");

const SKIP_REASONS = ["known", "narrow", "vague", "off"];
const POSITIVE_TAGS = ["spot_on", "novel", "actionable"];
const COMPACT_THRESHOLD = 4;
const MAX_RULES = 10;
const MAX_LEARNED_RULES = 6;
const MAX_EVENTS = 80;
const MAX_LEXICON = 300;

const REASON_LABEL_ZH = {
  known: "已熟知（基础/常识，跳过这一层）",
  narrow: "太细碎（一次性局部细节，不具跨项目复用性）",
  vague: "太空话（放哪天都成立的套话，缺少具体抓手）",
  off: "说偏了（误读了对话意图或因果判断不准）",
};

const REASON_LABEL_EN = {
  known: "Already known (too basic; raise the depth threshold)",
  narrow: "Too narrow (one-off local detail, not reusable)",
  vague: "Too generic (platitude without concrete leverage)",
  off: "Off-mark (misread the intent or causal mechanism)",
};

const POSITIVE_TAG_ZH = {
  spot_on: "切中要害",
  novel: "视角很新",
  actionable: "立即可用",
};

const POSITIVE_TAG_EN = {
  spot_on: "Spot-on",
  novel: "Sharp angle",
  actionable: "Directly usable",
};

function normalizeRating(raw) {
  if (!raw || typeof raw !== "object") return null;
  const s = Math.round(Number(raw.score) || 0);
  const score = s >= 1 && s <= 5 ? s : 0;
  const tags = [...new Set((Array.isArray(raw.tags) ? raw.tags : []).filter((t) => POSITIVE_TAGS.includes(t)))];
  if (!score && !tags.length) return null;
  return { score, tags };
}

function tasteFile() {
  return path.join(dataDir(), "taste.json");
}

function bare(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[\s\p{P}\p{S}]+/gu, "");
}

function cleanLine(text, max = 140) {
  const t = String(text || "").replace(/\s+/g, " ").trim();
  return t.length > max ? t.slice(0, max - 1) + "…" : t;
}

function termId(term) {
  const key = bare(term) || String(term || "").trim().toLowerCase();
  return "lx_" + crypto.createHash("sha1").update(`term:${key}`).digest("hex").slice(0, 10);
}

function ruleId(text) {
  const key = bare(text) || String(text || "").trim().toLowerCase();
  return "tr_" + crypto.createHash("sha1").update(`rule:${key}`).digest("hex").slice(0, 10);
}

function emptyProfile() {
  return {
    version: 1,
    updatedAt: null,
    lastCompactedAt: null,
    uncompactedCount: 0,
    rules: [],
    lexicon: [],
    events: [],
  };
}

function normalizeRule(raw) {
  if (!raw) return null;
  const obj = typeof raw === "string" ? { text: raw } : raw;
  const text = cleanLine(obj.text, 160);
  if (!text) return null;
  const source = obj.source === "manual" ? "manual" : "learned";
  const pinned = source === "manual" ? obj.pinned !== false : Boolean(obj.pinned);
  return {
    id: obj.id && /^tr_[0-9a-f]{6,}$/.test(obj.id) ? obj.id : ruleId(text),
    text,
    source,
    pinned,
    createdAt: Number(obj.createdAt) || Date.now(),
    updatedAt: Number(obj.updatedAt) || Date.now(),
  };
}

function normalizeLexiconEntry(raw, fallbackDay = "") {
  if (!raw || typeof raw !== "object") return null;
  const term = cleanLine(raw.term, 64);
  const domain = cleanLine(raw.domain, 40);
  if (!term) return null;
  const status = ["kept", "known", "open"].includes(raw.status) ? raw.status : "open";
  return {
    id: raw.id && /^lx_[0-9a-f]{6,}$/.test(raw.id) ? raw.id : termId(term),
    domain: domain || "通用工程",
    term,
    en: cleanLine(raw.en, 80),
    contrast: cleanLine(raw.contrast, 100),
    bridge: cleanLine(raw.bridge, 220),
    promptHandle: cleanLine(raw.promptHandle, 220),
    projects: (Array.isArray(raw.projects) ? raw.projects : [])
      .map((p) => cleanLine(p, 48))
      .filter(Boolean)
      .slice(0, 4),
    day: /^\d{4}-\d{2}-\d{2}$/.test(String(raw.day || "")) ? raw.day : fallbackDay,
    status,
    decidedAt: Number(raw.decidedAt) || null,
  };
}

function load() {
  try {
    const raw = JSON.parse(fs.readFileSync(tasteFile(), "utf8"));
    const rules = [];
    const seenRules = new Set();
    for (const r of Array.isArray(raw.rules) ? raw.rules : []) {
      const norm = normalizeRule(r);
      if (norm && !seenRules.has(norm.id)) {
        seenRules.add(norm.id);
        rules.push(norm);
      }
    }
    const lexicon = [];
    const seenTerms = new Set();
    for (const t of Array.isArray(raw.lexicon) ? raw.lexicon : []) {
      const norm = normalizeLexiconEntry(t);
      if (norm && (norm.status === "kept" || norm.status === "known") && !seenTerms.has(norm.id)) {
        seenTerms.add(norm.id);
        lexicon.push(norm);
      }
    }
    return {
      ...emptyProfile(),
      ...raw,
      uncompactedCount: Number(raw.uncompactedCount) || 0,
      rules: rules.slice(0, MAX_RULES),
      lexicon: lexicon.slice(-MAX_LEXICON),
      events: (Array.isArray(raw.events) ? raw.events : []).filter((e) => e && typeof e === "object").slice(-MAX_EVENTS),
    };
  } catch {
    return emptyProfile();
  }
}

function save(profile) {
  const next = {
    version: 1,
    updatedAt: Date.now(),
    lastCompactedAt: profile.lastCompactedAt || null,
    uncompactedCount: Math.max(0, Number(profile.uncompactedCount) || 0),
    rules: (profile.rules || []).slice(0, MAX_RULES),
    lexicon: (profile.lexicon || []).slice(-MAX_LEXICON),
    events: (profile.events || []).slice(-MAX_EVENTS),
  };
  writeJsonAtomic(tasteFile(), next, { mode: 0o600 });
  return next;
}

// Compute a compact human/LLM-readable delta when the user edits a card or patch
// before keeping/applying it.
function summarizeEditDiff(before, after) {
  if (!before || !after) return "";
  const parts = [];
  const bTitle = cleanLine(before.title, 90);
  const aTitle = cleanLine(after.title, 90);
  if (bTitle && aTitle && bare(bTitle) !== bare(aTitle)) {
    parts.push(`标题由「${cleanLine(bTitle, 30)}」改为「${cleanLine(aTitle, 34)}」`);
  }
  const bBody = String(before.draft ?? before.content ?? "").trim();
  const aBody = String(after.draft ?? after.content ?? "").trim();
  if (bBody && aBody && bare(bBody) !== bare(aBody)) {
    if (aBody.length < bBody.length * 0.75) {
      const cutPct = Math.round((1 - aBody.length / Math.max(1, bBody.length)) * 100);
      parts.push(`删减了 ${cutPct}% 篇幅`);
    }
    const beforeLines = new Set(
      bBody
        .split(/\r?\n/)
        .map((l) => bare(l))
        .filter(Boolean)
    );
    const addedLine = aBody
      .split(/\r?\n/)
      .map((l) => l.replace(/^[#>*\-\d.\s]+/, "").trim())
      .find((l) => l.length >= 6 && !beforeLines.has(bare(l)));
    if (addedLine) parts.push(`改写关键句：「${cleanLine(addedLine, 58)}」`);
    else if (!parts.length) parts.push("微调了表述与边界措辞");
  }
  const bPayoff = cleanLine(before.payoff, 90);
  const aPayoff = cleanLine(after.payoff, 90);
  if (!parts.length && bPayoff !== aPayoff && aPayoff) {
    parts.push(`触发场景改为「${cleanLine(aPayoff, 36)}」`);
  }
  return parts.join("；").slice(0, 220);
}

function pushEvent(profile, event, weight = 0) {
  profile.events.push({ ...event, at: event.at || Date.now() });
  if (profile.events.length > MAX_EVENTS) profile.events = profile.events.slice(-MAX_EVENTS);
  if (weight > 0) profile.uncompactedCount = Number(((profile.uncompactedCount || 0) + weight).toFixed(2));
}

function recordRating(item, rawRating) {
  if (!item || !item.title) return load();
  const profile = load();
  const norm = normalizeRating(rawRating);
  const existingIdx = item.id ? profile.events.findLastIndex((e) => e.itemId === item.id && e.kind === "rate") : -1;
  if (!norm) {
    if (existingIdx !== -1) {
      profile.events.splice(existingIdx, 1);
      return save(profile);
    }
    return profile;
  }
  const weight = norm.score >= 4 || norm.tags.length ? 1.25 : 0.5;
  const payload = {
    kind: "rate",
    itemId: item.id || "",
    itemKind: item.kind || "lesson",
    title: cleanLine(item.title, 90),
    payoff: cleanLine(item.payoff, 70),
    score: norm.score,
    tags: norm.tags,
    projects: (item.projects || []).slice(0, 3),
  };
  if (existingIdx !== -1) {
    profile.events[existingIdx] = { ...profile.events[existingIdx], ...payload, at: Date.now() };
    profile.uncompactedCount = Number(((profile.uncompactedCount || 0) + 0.35).toFixed(2));
    return save(profile);
  }
  pushEvent(profile, payload, weight);
  return save(profile);
}

function recordKeep(item, beforeItem = null) {
  if (!item || !item.title) return load();
  const profile = load();
  const editSummary = beforeItem ? summarizeEditDiff(beforeItem, item) : "";
  // Remove any earlier keep/skip decision for the same itemId, preserving any explicit rating.
  if (item.id) profile.events = profile.events.filter((e) => !(e.itemId === item.id && e.kind !== "rate"));
  pushEvent(
    profile,
    {
      kind: editSummary ? "keep_edited" : "keep",
      itemId: item.id || "",
      itemKind: item.kind || "lesson",
      title: cleanLine(item.title, 90),
      ...(editSummary ? { editSummary } : {}),
      projects: (item.projects || []).slice(0, 3),
    },
    editSummary ? 2 : 0.25
  );
  save(profile);
  if (item.rating) return recordRating(item, item.rating);
  return load();
}

function recordSkip(item, reason = "") {
  if (!item || !item.title) return load();
  const profile = load();
  const cleanReason = SKIP_REASONS.includes(reason) ? reason : "";
  const existingIdx = item.id ? profile.events.findLastIndex((e) => e.itemId === item.id && e.kind === "skip") : -1;
  if (existingIdx !== -1) {
    const prev = profile.events[existingIdx];
    const hadReason = Boolean(prev.reason);
    prev.reason = cleanReason;
    prev.at = Date.now();
    if (!hadReason && cleanReason) profile.uncompactedCount = Number(((profile.uncompactedCount || 0) + 0.5).toFixed(2));
    return save(profile);
  }
  if (item.id) profile.events = profile.events.filter((e) => e.itemId !== item.id);
  pushEvent(
    profile,
    {
      kind: "skip",
      itemId: item.id || "",
      itemKind: item.kind || "lesson",
      title: cleanLine(item.title, 90),
      reason: cleanReason,
      projects: (item.projects || []).slice(0, 3),
    },
    cleanReason ? 1 : 0.5
  );
  return save(profile);
}

function recordReopen(itemId) {
  if (!itemId) return load();
  const profile = load();
  const beforeLen = profile.events.length;
  profile.events = profile.events.filter((e) => e.itemId !== itemId);
  return profile.events.length !== beforeLen ? save(profile) : profile;
}

function recordRemovedFromJar(item) {
  if (!item || !item.title) return load();
  const profile = load();
  pushEvent(
    profile,
    {
      kind: "remove_kept",
      itemId: item.id || "",
      itemKind: item.kind || "note",
      title: cleanLine(item.title, 90),
    },
    1.5
  );
  return save(profile);
}

function recordApplied(appliedList = []) {
  if (!Array.isArray(appliedList) || !appliedList.length) return load();
  const profile = load();
  const recentApplied = new Set(
    profile.events
      .slice(-30)
      .filter((e) => e.kind === "applied")
      .map((e) => bare(e.title))
  );
  let changed = false;
  for (const entry of appliedList) {
    const title = cleanLine(typeof entry === "string" ? entry : entry && entry.title, 90);
    if (!title || recentApplied.has(bare(title))) continue;
    recentApplied.add(bare(title));
    pushEvent(profile, { kind: "applied", title }, 0.5);
    changed = true;
  }
  return changed ? save(profile) : profile;
}

function recordPatchEdit(patch, editedContent) {
  if (!patch || !editedContent) return load();
  const diff = summarizeEditDiff({ content: patch.content }, { content: editedContent });
  if (!diff) return load();
  const profile = load();
  pushEvent(
    profile,
    {
      kind: "keep_edited",
      itemKind: "rule_patch",
      title: cleanLine(patch.section, 72),
      editSummary: diff,
    },
    1.5
  );
  return save(profile);
}

// ------------------------------------------------------------ Domain Lexicon

function decideTerm(entry, status = "kept", dayKey = "") {
  const norm = normalizeLexiconEntry({ ...entry, status }, dayKey);
  if (!norm) throw new Error("无效的术语条目");
  const profile = load();
  const idx = profile.lexicon.findIndex((t) => t.id === norm.id || bare(t.term) === bare(norm.term));
  if (status === "open") {
    if (idx !== -1) profile.lexicon.splice(idx, 1);
    profile.events = profile.events.filter((e) => e.termId !== norm.id);
    return { profile: save(profile), entry: { ...norm, status: "open", decidedAt: null } };
  }
  const savedEntry = { ...norm, status: status === "known" ? "known" : "kept", decidedAt: Date.now() };
  if (idx !== -1) profile.lexicon[idx] = { ...profile.lexicon[idx], ...savedEntry };
  else profile.lexicon.push(savedEntry);

  profile.events = profile.events.filter((e) => e.termId !== savedEntry.id);
  pushEvent(
    profile,
    {
      kind: savedEntry.status === "known" ? "term_known" : "term_keep",
      termId: savedEntry.id,
      itemKind: "term",
      domain: savedEntry.domain,
      title: savedEntry.en ? `${savedEntry.term} (${savedEntry.en})` : savedEntry.term,
    },
    1
  );
  return { profile: save(profile), entry: savedEntry };
}

function removeTerm(id) {
  const profile = load();
  const idx = profile.lexicon.findIndex((t) => t.id === id);
  if (idx === -1) throw new Error("未找到该词条");
  const [removed] = profile.lexicon.splice(idx, 1);
  save(profile);
  return removed;
}

function restoreTerm(entry) {
  const norm = normalizeLexiconEntry(entry);
  if (!norm) throw new Error("无效的词条备份");
  const profile = load();
  const restored = { ...norm, status: norm.status === "known" ? "known" : "kept", decidedAt: norm.decidedAt || Date.now() };
  const idx = profile.lexicon.findIndex((t) => t.id === restored.id);
  if (idx !== -1) profile.lexicon[idx] = restored;
  else profile.lexicon.push(restored);
  save(profile);
  return restored;
}

function syncLexiconStatus(entries = [], profile = load()) {
  const byId = new Map();
  const byTerm = new Map();
  for (const t of profile.lexicon) {
    byId.set(t.id, t);
    byTerm.set(bare(t.term), t);
  }
  return (Array.isArray(entries) ? entries : [])
    .map((e) => normalizeLexiconEntry(e))
    .filter(Boolean)
    .map((e) => {
      const hit = byId.get(e.id) || byTerm.get(bare(e.term));
      return hit ? { ...e, status: hit.status, decidedAt: hit.decidedAt } : e;
    });
}

function keptLexicon(profile = load()) {
  return profile.lexicon
    .filter((t) => t.status === "kept")
    .slice()
    .sort((a, b) => a.domain.localeCompare(b.domain, "zh-Hans-CN") || (b.decidedAt || 0) - (a.decidedAt || 0));
}

// -------------------------------------------------- White-box profile editor

function updateProfile(patch = {}) {
  const profile = load();
  if (patch.resetLearned) {
    profile.rules = profile.rules.filter((r) => r.source === "manual" || r.pinned);
    profile.uncompactedCount = 0;
  }
  if (Array.isArray(patch.rules)) {
    const nextRules = [];
    const seen = new Set();
    for (const raw of patch.rules) {
      const norm = normalizeRule(raw);
      if (norm && !seen.has(norm.id)) {
        seen.add(norm.id);
        nextRules.push(norm);
      }
    }
    profile.rules = nextRules.slice(0, MAX_RULES);
  }
  if (typeof patch.addRule === "string" && patch.addRule.trim()) {
    const norm = normalizeRule({ text: patch.addRule, source: "manual", pinned: true });
    if (norm && !profile.rules.some((r) => r.id === norm.id)) {
      profile.rules.unshift(norm);
      profile.rules = profile.rules.slice(0, MAX_RULES);
    }
  }
  if (patch.deleteRuleId) {
    profile.rules = profile.rules.filter((r) => r.id !== patch.deleteRuleId);
  }
  if (patch.removeTermId) {
    profile.lexicon = profile.lexicon.filter((t) => t.id !== patch.removeTermId);
  }
  if (patch.flipTermId) {
    const hit = profile.lexicon.find((t) => t.id === patch.flipTermId);
    if (hit) {
      hit.status = hit.status === "known" ? "kept" : "known";
      hit.decidedAt = Date.now();
    }
  }
  return save(profile);
}

function summary(profile = load()) {
  const keptTerms = profile.lexicon.filter((t) => t.status === "kept").length;
  const knownTerms = profile.lexicon.filter((t) => t.status === "known").length;
  const rated = profile.events.filter((e) => e.kind === "rate");
  const scored = rated.filter((e) => e.score > 0);
  const positiveCount = rated.filter((e) => e.score >= 4 || (Array.isArray(e.tags) && e.tags.length > 0)).length;
  const avgScore = scored.length ? Number((scored.reduce((s, e) => s + e.score, 0) / scored.length).toFixed(1)) : 0;
  return {
    rulesCount: profile.rules.length,
    keptTerms,
    knownTerms,
    positiveCount,
    ratedCount: rated.length,
    avgScore,
    feedbackCount: profile.events.length,
    uncompactedCount: Math.floor(profile.uncompactedCount || 0),
    lastCompactedAt: profile.lastCompactedAt,
  };
}

// ----------------------------------------- Prompt injection & RSI compaction

function shouldCompact(profile = load()) {
  const learnedCount = profile.rules.filter((r) => r.source === "learned" && !r.pinned).length;
  const signalEvents = profile.events.filter(
    (e) => e.reason || e.kind === "rate" || e.kind === "keep_edited" || e.kind === "remove_kept" || e.kind === "term_known"
  ).length;
  if (!learnedCount && signalEvents >= 3) return true;
  return (profile.uncompactedCount || 0) >= COMPACT_THRESHOLD;
}

function applyCompactedRules(rawList, profile = load()) {
  if (!Array.isArray(rawList)) return profile;
  const cleaned = rawList
    .map((s) => cleanLine(typeof s === "string" ? s : s && s.text, 140))
    .filter((s) => s.length >= 6);
  if (!cleaned.length) return profile;

  const manualOrPinned = profile.rules.filter((r) => r.source === "manual" || r.pinned);
  const pinnedIds = new Set(manualOrPinned.map((r) => r.id));
  const learned = [];
  for (const text of cleaned) {
    const norm = normalizeRule({ text, source: "learned", pinned: false });
    if (norm && !pinnedIds.has(norm.id) && !learned.some((r) => r.id === norm.id)) {
      learned.push(norm);
    }
    if (learned.length >= MAX_LEARNED_RULES) break;
  }
  profile.rules = [...manualOrPinned, ...learned].slice(0, MAX_RULES);
  profile.uncompactedCount = 0;
  profile.lastCompactedAt = Date.now();
  return save(profile);
}

function buildPromptSection(options = {}) {
  const profile = options.profile || load();
  const en = options.language === "en";
  const wantCompaction = options.includeCompaction !== false && shouldCompact(profile);
  const reasonMap = en ? REASON_LABEL_EN : REASON_LABEL_ZH;

  const posTagMap = en ? POSITIVE_TAG_EN : POSITIVE_TAG_ZH;
  const rules = profile.rules || [];
  const editedEvents = profile.events.filter((e) => e.kind === "keep_edited" && e.editSummary).slice(-5);
  const positiveRates = profile.events
    .filter((e) => e.kind === "rate" && (e.score >= 4 || (Array.isArray(e.tags) && e.tags.length > 0)))
    .slice(-6);
  const lowRates = profile.events.filter((e) => e.kind === "rate" && e.score > 0 && e.score <= 2).slice(-4);
  const reasonedSkips = profile.events.filter((e) => e.kind === "skip" && e.reason).slice(-10);
  const removedEvents = profile.events.filter((e) => e.kind === "remove_kept").slice(-5);
  const appliedEvents = profile.events.filter((e) => e.kind === "applied").slice(-5);

  const byDomainKnown = new Map();
  const byDomainKept = new Map();
  for (const t of profile.lexicon) {
    const map = t.status === "known" ? byDomainKnown : byDomainKept;
    if (!map.has(t.domain)) map.set(t.domain, []);
    map.get(t.domain).push(t.en && !en ? `${t.term} (${t.en})` : t.term);
  }

  const hasSignal =
    rules.length ||
    editedEvents.length ||
    positiveRates.length ||
    lowRates.length ||
    reasonedSkips.length ||
    removedEvents.length ||
    appliedEvents.length ||
    byDomainKnown.size ||
    byDomainKept.size;

  if (!hasSignal && !wantCompaction) return { text: "", compacting: false };

  const blocks = [];
  blocks.push(
    en
      ? "## User's Extraction Taste & Vocabulary Frontier (RSI Calibration)"
      : "## 他的挖掘品味与词汇边界（RSI 自演化校准）"
  );

  if (rules.length) {
    blocks.push(
      (en ? "Active extraction rules (strictly respect depth & framing):\n" : "当前生效的挖掘品味准则（请严格按此水位和粒度筛选）：\n") +
        rules
          .map((r) => `- ${r.source === "manual" || r.pinned ? (en ? "[Pinned] " : "[用户置顶] ") : ""}${r.text}`)
          .join("\n")
    );
  }

  if (editedEvents.length) {
    blocks.push(
      (en
        ? "How they edited earlier drafts before keeping (match this style and density):\n"
        : "他收下卡片前亲自做过的微调（请向他的表达密度和切入角度对齐）：\n") +
        editedEvents.map((e) => `- [${e.itemKind}] 《${e.title}》→ ${e.editSummary}`).join("\n")
    );
  }

  if (positiveRates.length) {
    const posLines = positiveRates.map((e) => {
      const scoreText = e.score ? `★${e.score}/5` : "";
      const tagText = (e.tags || []).map((t) => posTagMap[t] || t).join(en ? ", " : "、");
      const meta = [scoreText, tagText].filter(Boolean).join(" · ");
      return en ? `- [${e.itemKind}] "${e.title}" → ${meta}` : `- [${e.itemKind}] 《${e.title}》→ ${meta}`;
    });
    blocks.push(
      (en
        ? "High-rated positive exemplars (align extraction depth, angle, and crisp structure with these):\n"
        : "用户高分正面评价标杆（请主动向这类卡片的切入深度、颗粒度与结构看齐）：\n") + posLines.join("\n")
    );
  }

  if (reasonedSkips.length || removedEvents.length || lowRates.length) {
    const lines = [
      ...reasonedSkips.map((e) => `- [${e.itemKind}] 《${e.title}》→ ${reasonMap[e.reason] || e.reason}`),
      ...lowRates.map((e) =>
        en
          ? `- [${e.itemKind}] "${e.title}" → Rated low (★${e.score}/5; insufficient depth or leverage)`
          : `- [${e.itemKind}] 《${e.title}》→ 用户评分偏低（★${e.score}/5，深度或可复用性不足）`
      ),
      ...removedEvents.map((e) =>
        en
          ? `- [${e.itemKind}] "${e.title}" → Removed from library later (turned out low-utility)`
          : `- [${e.itemKind}] 《${e.title}》→ 事后从知识库移出（实际复用价值低）`
      ),
    ];
    blocks.push((en ? "Explicit negative signals (avoid similar depth/mistakes):\n" : "明确负反馈信号（避免同类浅层或失焦提炼）：\n") + lines.join("\n"));
  }

  if (appliedEvents.length) {
    blocks.push(
      (en ? "High-value keepers confirmed put to use later:\n" : "经实战验证真正用上了的高价值沉淀（正样本标杆）：\n") +
        appliedEvents.map((e) => `- 《${e.title}》`).join("\n")
    );
  }

  if (byDomainKnown.size || byDomainKept.size) {
    const domLines = [];
    const domains = new Set([...byDomainKnown.keys(), ...byDomainKept.keys()]);
    for (const d of [...domains].slice(-12)) {
      const known = (byDomainKnown.get(d) || []).slice(-12);
      const kept = (byDomainKept.get(d) || []).slice(-10);
      const segs = [];
      if (known.length) segs.push((en ? "already mastered: " : "已熟知跳过：") + known.join("、"));
      if (kept.length) segs.push((en ? "already collected: " : "已收进词典：") + kept.join("、"));
      domLines.push(`- 【${d}】${segs.join("；")}`);
    }
    blocks.push(
      (en
        ? "Vocabulary frontier by domain (do NOT re-extract these terms; step past mastered basics to deeper mechanisms or adjacent concepts):\n"
        : "各领域词汇水位（不要重复提炼下列术语；在已熟知领域直接跨过基础层，往更深一层机制或交叉概念挖掘）：\n") + domLines.join("\n")
    );
  }

  blocks.push(
    en
      ? "Anti-echo-chamber guardrail: Taste calibration raises the bar on `craft`, `strategy`, `lesson`, and `lexicon`, NOT on `trap` or `delegationAudit`. Never suppress an unverified assumption or production risk just because the domain is familiar."
      : "防茧房红线：品味校准仅用于拉高「用法 / 策略 / 经验 / 术语」的深度门槛、过滤常识与空话；对于材料中客观存在但尚未验证的工程风险（`trap` 盲点与 `delegationAudit` 委托盲区），即使处在他熟知的领域也必须照常指出，严禁因领域熟悉而漏报风险。"
  );

  if (wantCompaction) {
    blocks.push(
      en
        ? "RSI Rule Compaction: Based on the feedback signals above and any existing non-pinned rules, include `\"tasteRules\": [\"…\"]` (2 to 5 crisp, falsifiable extraction preference rules, <= 24 words each, no overlap with [Pinned] rules) in your JSON output."
        : "RSI 品味规则自演化：请综合上方近期正负反馈与既有非置顶准则，在输出 JSON 中额外附上 `\"tasteRules\": [\"…\"]`（2 到 5 条简明、具体、可证伪的挖掘偏好条款，每条不超过 42 个字，不要重复抄写 `[用户置顶]` 条款）。"
    );
  }

  return { text: blocks.join("\n\n"), compacting: wantCompaction };
}

module.exports = {
  SKIP_REASONS,
  POSITIVE_TAGS,
  COMPACT_THRESHOLD,
  tasteFile,
  termId,
  ruleId,
  load,
  save,
  normalizeRating,
  summarizeEditDiff,
  recordKeep,
  recordRating,
  recordSkip,
  recordReopen,
  recordRemovedFromJar,
  recordApplied,
  recordPatchEdit,
  decideTerm,
  removeTerm,
  restoreTerm,
  syncLexiconStatus,
  keptLexicon,
  updateProfile,
  summary,
  shouldCompact,
  applyCompactedRules,
  buildPromptSection,
};

require("./operations").wrap(module.exports, [
  "save",
  "recordKeep",
  "recordRating",
  "recordSkip",
  "recordReopen",
  "recordRemovedFromJar",
  "recordApplied",
  "recordPatchEdit",
  "decideTerm",
  "removeTerm",
  "restoreTerm",
  "updateProfile",
  "applyCompactedRules",
]);
