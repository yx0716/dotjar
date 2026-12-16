"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

function freshHome() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "dotjar-taste-"));
  process.env.DOTJAR_HOME = home;
  process.env.DOTJAR_ALLOW_MODEL = "1";
  fs.writeFileSync(
    path.join(home, "config.json"),
    JSON.stringify({
      claudeDir: path.join(home, "no-claude"),
      codexDir: path.join(home, "no-codex"),
      agentHome: path.join(home, "no-agents"),
      noteDirs: [],
    }),
    { mode: 0o600 }
  );
  return home;
}

const config = require("../src/core/config");
const taste = require("../src/core/taste");
const distill = require("../src/core/distill");
const ledger = require("../src/core/ledger");
const library = require("../src/core/library");
const { createSession } = require("../src/core/session");

test("edit diffs, skip reasons, library removals and vocabulary frontier build white-box RSI prompt context", () => {
  freshHome();
  assert.deepEqual(taste.buildPromptSection({ language: "zh" }), { text: "", compacting: false });

  // 1. Inline edit before keep records high-weight editSummary.
  const original = {
    id: "item-1",
    kind: "craft",
    title: "加缓存前要沟通好",
    payoff: "优化性能时",
    draft: "**今天这一幕**：来回四轮。\n\n**下次这样说**：\n> 请优化缓存，先分析一下原因再告诉我方案，确保性能达标并且不影响其他接口。",
    projects: ["web/console"],
  };
  const edited = {
    ...original,
    title: "性能交办先锁基线延迟与慢查询子集",
    draft: "**今天这一幕**：来回四轮。\n\n**下次这样说**：\n> 带筛选查询 >3s，目标 P99 <500ms；先给耗时加权命中率方案。",
  };
  taste.recordKeep(edited, original);

  // 2. Skip first without reason, then tag reason in-place (toast flow).
  taste.recordSkip({ id: "item-2", kind: "lesson", title: "环境变量用 process.env 读取" }, "");
  let prof = taste.load();
  assert.equal(prof.events.filter((e) => e.itemId === "item-2").length, 1);
  taste.recordSkip({ id: "item-2", kind: "lesson", title: "环境变量用 process.env 读取" }, "known");
  prof = taste.load();
  assert.equal(prof.events.filter((e) => e.itemId === "item-2").length, 1);
  assert.equal(prof.events.find((e) => e.itemId === "item-2").reason, "known");

  // 3. Domain Lexicon decisions: one kept, one marked known.
  taste.decideTerm(
    {
      domain: "缓存与性能工程",
      term: "耗时加权命中率",
      en: "Cost-Weighted Hit Rate",
      contrast: "请求次数命中率",
      bridge: "按耗时加权度量真实数据库卸载比例",
      promptHandle: "请同时汇报次数命中率与耗时加权命中率",
      projects: ["web/console"],
    },
    "kept",
    "2026-06-10"
  );
  taste.decideTerm(
    {
      domain: "缓存与性能工程",
      term: "TTL 过期淘汰",
      en: "Time-To-Live Eviction",
      bridge: "固定过期窗口",
      promptHandle: "设置 60s TTL",
    },
    "known",
    "2026-06-10"
  );

  // 4. Add a pinned manual rule.
  taste.updateProfile({ addRule: "拒绝单点 API 语法备忘，只保留跨模块不变量" });

  // Uncompacted count crossed COMPACT_THRESHOLD -> piggybacks tasteRules compaction!
  const zhPrompt = taste.buildPromptSection({ language: "zh", includeCompaction: true });
  assert.equal(zhPrompt.compacting, true);
  assert.ok(zhPrompt.text.includes("[用户置顶] 拒绝单点 API 语法备忘，只保留跨模块不变量"));
  assert.ok(zhPrompt.text.includes("性能交办先锁基线延迟与慢查询子集"));
  assert.ok(zhPrompt.text.includes("已熟知（基础/常识，跳过这一层）"));
  assert.ok(zhPrompt.text.includes("【缓存与性能工程】已熟知跳过：TTL 过期淘汰 (Time-To-Live Eviction)；已收进词典：耗时加权命中率 (Cost-Weighted Hit Rate)"));
  assert.ok(zhPrompt.text.includes("防茧房红线"));
  assert.ok(zhPrompt.text.includes('"tasteRules"'));

  const enPrompt = taste.buildPromptSection({ language: "en", includeCompaction: true });
  assert.equal(enPrompt.compacting, true);
  assert.ok(enPrompt.text.includes("Anti-echo-chamber guardrail"));

  // 5. Piggybacked compaction updates learned rules while preserving pinned manual rules.
  const afterCompact = taste.applyCompactedRules([
    "跳过环境变量与常规语法常识，聚焦并发与一致性边界",
    "性能优化卡片必须包含具体度量口径与目标阈值",
  ]);
  assert.equal(afterCompact.uncompactedCount, 0);
  assert.equal(afterCompact.rules.length, 3);
  assert.equal(afterCompact.rules[0].source, "manual");
  assert.equal(afterCompact.rules[0].pinned, true);
  assert.equal(afterCompact.rules.filter((r) => r.source === "learned").length, 2);
});

test("session integrates inline card edit on keep, skip reasons, lexicon frontier and Domain Lexicon in library.html", async () => {
  const home = freshHome();
  const cfg = config.load();
  const dayKey = require("../src/core/sources").dayWindow(new Date(), cfg.dayStartHour).key;

  const candidate = {
    id: distill.itemId("lesson", "原稿标题"),
    kind: "lesson",
    title: "原稿标题",
    payoff: "设计写接口时",
    projects: ["billing/ledger"],
    draft: "**发生了什么**：重复扣款。\n\n**原来是这样**：服务端生成键无法跨超时保持稳定。",
  };
  const candidate2 = {
    id: distill.itemId("craft", "太基础的一条"),
    kind: "craft",
    title: "太基础的一条",
    payoff: "平时",
    projects: ["billing/ledger"],
    draft: "正文",
  };
  const lexItems = distill.normalizeLexicon(
    {
      lexicon: [
        {
          domain: "Distributed Consistency",
          term: "Caller-Anchored Idempotency Key",
          en: "Caller-Anchored Idempotency Key",
          contrast: "Server Ingress Request ID",
          bridge: "Only the caller holds a stable retry token across timeout uncertainty.",
          promptHandle: "Use a caller-supplied Idempotency-Key with a unique storage constraint.",
          projects: ["billing/ledger"],
        },
        {
          domain: "Caching & Performance",
          term: "Cost-Weighted Hit Rate",
          en: "Cost-Weighted Hit Rate",
          contrast: "Count-Based Hit Rate",
          bridge: "Weights cache hits by baseline query cost instead of request count.",
          promptHandle: "Measure cost-weighted hit rate on the filtered query subset.",
          projects: ["web/console"],
        },
      ],
    },
    dayKey
  );
  assert.equal(lexItems.length, 2);

  ledger.saveDay(
    ledger.applyDistilled(ledger.loadDay(dayKey), [candidate, candidate2], {
      at: new Date(2026, 5, 10, 12).getTime(),
      model: "gemini-4-neon-high",
      tasks: [{ title: "Double charge", effort: 5, human: "Key ownership", ai: "Load test", share: "high", from: "10:00", to: "11:00" }],
      lexicon: lexItems,
    })
  );

  const session = createSession({ language: "en" });
  const initialView = await session.today(dayKey);
  assert.equal(initialView.lexicon.length, 2);

  // Keep candidate 1 with inline micro-edits.
  const afterKeep = session.keep(candidate.id, {
    title: "Idempotency keys must be caller-minted",
    payoff: "retrying write endpoints",
    draft: "**What happened**: Double charge.\n\n**Why**: Only client-minted keys survive gateway timeout retries.",
  });
  assert.equal(afterKeep.kept[0].title, "Idempotency keys must be caller-minted");
  const writtenMd = fs.readFileSync(afterKeep.kept[0].file, "utf8");
  assert.ok(writtenMd.includes("# Idempotency keys must be caller-minted"));
  assert.ok(writtenMd.includes("Only client-minted keys survive gateway timeout retries."));

  // Skip candidate 2 with RSI reason.
  session.skip(candidate2.id, "narrow");
  const prof = session.taste();
  assert.ok(prof.events.some((e) => e.kind === "keep_edited" && e.editSummary));
  assert.ok(prof.events.some((e) => e.kind === "skip" && e.reason === "narrow"));

  // Collect term 1 into Domain Lexicon, mark term 2 as already known.
  session.decideTerm(lexItems[0].id, "kept");
  const afterLex = session.decideTerm(lexItems[1].id, "known");
  assert.equal(afterLex.taste.keptTerms, 1);
  assert.equal(afterLex.taste.knownTerms, 1);

  // Build English library.html and verify Domain Lexicon section + zero Chinese characters!
  const libFile = library.build(cfg, new Date(2026, 5, 10, 18, 0), "en");
  assert.equal(libFile, path.join(home, "library.html"));
  const html = fs.readFileSync(libFile, "utf8");
  assert.ok(html.includes("Domain Lexicon · By Discipline"));
  assert.ok(html.includes("Distributed Consistency"));
  assert.ok(html.includes("Caller-Anchored Idempotency Key"));
  assert.ok(!html.includes("Cost-Weighted Hit Rate"), "terms marked Known do not clutter the collected lexicon");
  assert.ok(!/[\u4e00-\u9fff]/.test(html.replace(/<style>[\s\S]*?<\/style>/, "")), "English library with lexicon has zero Chinese characters");

  // Remove & restore lexicon term round-trip.
  const snapshot = session.removeLexiconTerm(lexItems[0].id);
  assert.equal(session.taste().summary.keptTerms, 0);
  session.restoreLexiconTerm(snapshot);
  assert.equal(session.taste().summary.keptTerms, 1);

  // Verify HTTP server serves /taste-ui.js and exposes RSI/Lexicon endpoints.
  const { createServer, listen } = require("../src/server");
  const instance = require("../src/core/instance");
  const token = "b".repeat(48);
  const server = createServer({ session, token });
  const port = await listen(server, 0);
  try {
    const cookie = `${instance.current().cookie}=${token}`;
    const scriptRes = await fetch(`http://127.0.0.1:${port}/taste-ui.js`, { headers: { cookie } });
    assert.equal(scriptRes.status, 200);
    assert.ok((await scriptRes.text()).includes("DotjarTaste"));

    const call = async (name, ...args) => {
      const r = await fetch(`http://127.0.0.1:${port}/api/${name}`, {
        method: "POST",
        headers: { cookie, "content-type": "application/json", "x-dotjar": "1" },
        body: JSON.stringify({ args }),
      });
      assert.equal(r.status, 200);
      return r.json();
    };
    const saved = await call("saveTaste", { addRule: "Prioritize cross-process state invariants" });
    assert.equal(saved.ok, true);
    assert.ok(saved.value.profile.rules.some((r) => r.text.includes("cross-process state invariants")));

    // Positive evaluation rating & highlight tags feed into RSI prompt exemplars + typography settings persist.
    const ratedRes = await call("rateItem", candidate.id, { score: 5, tags: ["spot_on", "actionable"] });
    assert.equal(ratedRes.ok, true);
    assert.equal(ratedRes.value.kept[0].rating.score, 5);
    assert.deepEqual(ratedRes.value.kept[0].rating.tags, ["spot_on", "actionable"]);

    const enPromptWithRate = taste.buildPromptSection({ language: "en" });
    assert.ok(enPromptWithRate.text.includes("High-rated positive exemplars"));
    assert.ok(enPromptWithRate.text.includes("★5/5 · Spot-on, Directly usable"));

    const zhPromptWithRate = taste.buildPromptSection({ language: "zh" });
    assert.ok(zhPromptWithRate.text.includes("用户高分正面评价标杆"));
    assert.ok(zhPromptWithRate.text.includes("★5/5 · 切中要害、立即可用"));

    const typoSaved = await call("saveSettings", { fontFamily: "kai", fontScale: 115 });
    assert.equal(typoSaved.ok, true);
    assert.equal(typoSaved.value.settings.fontFamily, "kai");
    assert.equal(typoSaved.value.settings.fontScale, 115);

    const kaiLib = fs.readFileSync(library.build(config.load(), new Date(2026, 5, 10, 19, 0), "en"), "utf8");
    assert.ok(kaiLib.includes('data-font="kai"') && kaiLib.includes("--font-scale:1.150"));
  } finally {
    server.close();
    server.closeAllConnections();
  }
});
