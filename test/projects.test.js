"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

function tmp(prefix = "dotjar-proj-") {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeJsonl(file, records, when) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, records.map((r) => JSON.stringify(r)).join("\n") + "\n");
  if (when) fs.utimesSync(file, when, when);
}

test("multi-day sessions across agents and git worktrees fold into one project with git evidence and friction priority", async () => {
  const home = tmp();
  process.env.DOTJAR_HOME = path.join(home, "data");
  const config = require("../src/core/config");
  const projects = require("../src/core/projects");

  const repo = path.join(home, "repos", "relay-engine");
  fs.mkdirSync(repo, { recursive: true });
  execFileSync("git", ["init"], { cwd: repo, stdio: "ignore" });
  execFileSync("git", ["config", "user.email", "dev@example.com"], { cwd: repo, stdio: "ignore" });
  execFileSync("git", ["config", "user.name", "Dev"], { cwd: repo, stdio: "ignore" });

  fs.writeFileSync(path.join(repo, "AGENTS.md"), "# AGENTS\n\n- 默认使用 Node 20+\n");
  fs.writeFileSync(path.join(repo, "index.js"), "module.exports = { retry: false };\n");
  execFileSync("git", ["add", "."], { cwd: repo, stdio: "ignore" });
  execFileSync("git", ["commit", "-m", "Initial engine"], { cwd: repo, stdio: "ignore" });

  // Create a real git worktree under a separate folder; its sessions must fold into relay-engine.
  const wt = path.join(home, "worktrees", "fix-race");
  execFileSync("git", ["worktree", "add", "-b", "fix/race", wt], { cwd: repo, stdio: "ignore" });
  fs.writeFileSync(path.join(wt, "index.js"), "// token sk-proj-abcdefghijklmnopqrstuvwxyz999999\nmodule.exports = { retry: true, atomic: true };\n");
  execFileSync("git", ["add", "."], { cwd: wt, stdio: "ignore" });
  execFileSync("git", ["commit", "-m", "Fix race condition on concurrent retry"], { cwd: wt, stdio: "ignore" });

  const now = new Date();
  const threeDaysAgo = new Date(now.getTime() - 3 * 24 * 3600 * 1000);
  const yesterday = new Date(now.getTime() - 24 * 3600 * 1000);

  const claudeDir = path.join(home, ".claude");
  const codexDir = path.join(home, ".codex");
  const cfg = config.save({ claudeDir, codexDir, agentHome: home, noteDirs: [path.join(home, "vault")] });

  // Day -3 in main repo via Claude Code (with many routine turns + 1 critical correction in the middle).
  const manyTurns = [];
  for (let i = 0; i < 20; i++) {
    const ts = new Date(threeDaysAgo.getTime() + i * 60000).toISOString();
    const ask =
      i === 9
        ? "不对，你理解反了！重试锁必须由外层监督进程持有，严禁在即将退出的子服务内自锁。"
        : `常规推进步骤 ${i} ` + "背景描述".repeat(60);
    manyTurns.push({ type: "user", uuid: `u-${i}`, timestamp: ts, origin: { kind: "human" }, cwd: repo, message: { role: "user", content: ask } });
    manyTurns.push({
      type: "assistant",
      uuid: `a-${i}`,
      timestamp: ts,
      message: { model: "m", content: [{ type: "text", text: `步骤 ${i} 完成 ` + "结果".repeat(80) }] },
    });
  }
  writeJsonl(path.join(claudeDir, "projects", "p1", "s1.jsonl"), manyTurns, threeDaysAgo);

  // Yesterday in git worktree via Codex.
  const yDay = `${yesterday.getFullYear()}/${String(yesterday.getMonth() + 1).padStart(2, "0")}/${String(yesterday.getDate()).padStart(2, "0")}`;
  writeJsonl(
    path.join(codexDir, "sessions", yDay, "rollout-2026-01-01T10-00-00-00000000-0000-4000-8000-000000000077.jsonl"),
    [
      { timestamp: yesterday.toISOString(), type: "session_meta", payload: { cwd: wt, thread_source: "user" } },
      {
        timestamp: yesterday.toISOString(),
        type: "event_msg",
        payload: { type: "item_completed", item: { type: "UserMessage", content: [{ type: "text", text: "验证并发重试的竞态修复" }] } },
      },
      { timestamp: yesterday.toISOString(), type: "event_msg", payload: { type: "task_complete", last_agent_message: "并发重试压测通过。" } },
    ],
    yesterday
  );

  const listed = await projects.listProjects(cfg, { days: 7, now });
  assert.equal(listed.projects.length, 1, "main repo and git worktree fold into a single project");
  const proj = listed.projects[0];
  assert.equal(proj.label, "repos/relay-engine");
  assert.equal(proj.sessions, 2);
  assert.equal(proj.turns, 21);
  assert.ok(proj.correctionTurns >= 1);
  assert.equal(proj.hasGit, true);
  assert.deepEqual(proj.ruleFiles, ["AGENTS.md"]);

  // Run project retrospective with a deterministic mock model runner and verify prompt contents.
  let seenPrompt = "";
  const mockAnswer = JSON.stringify({
    campaignTitle: "跨进程重试锁与监督隔离",
    summary: "解决了子进程退出导致的自锁死锁问题。",
    rulePatches: [
      {
        targetFile: "AGENTS.md",
        section: "跨进程锁归属规范",
        evidence: "三天前第 9 轮返工：子服务持锁自重启导致死锁",
        content: "## 跨进程锁归属规范\n\n- 跨重启生命周期的互斥锁必须由外层独立监督进程持有，严禁在被替换的子服务内持锁自重启。",
      },
    ],
    synthesis: {
      title: "跨重启事务锁必须脱离被替换进程生命周期",
      topicHint: "并发锁与进程监督",
      markdown:
        "## 核心矛盾与约束边界\n旧服务退出的瞬间仍需保证新老版本互斥。\n\n## 关键转折与证伪过程\n最初把锁放在子进程内，重启时锁状态悬空。\n\n## 底层机制与可复用模型\n监督者持有事务状态机 → 子进程无状态承接流量。\n\n## 适用边界与失效反例\n不适用于无独立监督进程的单二进制裸跑场景。",
    },
    delegationAudit: [
      {
        decision: "Agent 默认采用 PID 存活探测回收陈旧锁",
        risk: "操作系统短时间内 PID 复用可能误判死锁仍存活",
        question: "是否在锁文件中同时写入了启动时间戳或唯一实例 UUID 做二次校验？",
      },
    ],
  });

  const res = await projects.distillProject(
    { ...cfg, engine: "openai", api: { baseUrl: "https://mock.local/v1", model: "mock-sonnet" } },
    proj.id,
    {
      days: 7,
      now,
      run: async ({ prompt }) => {
        seenPrompt = prompt;
        return { text: mockAnswer, costUsd: 0.012, durationMs: 420, model: "mock-sonnet" };
      },
    }
  );

  assert.match(seenPrompt, /默认使用 Node 20\+/, "existing AGENTS.md is fed to prevent duplicate rules");
  assert.match(seenPrompt, /Fix race condition on concurrent retry/, "git commit log from worktree branch is included");
  assert.match(seenPrompt, /\[⚡ 纠偏\/关键约束\]：不对，你理解反了/, "middle correction turn survives budget clipping");
  assert.doesNotMatch(seenPrompt, /sk-proj-abcdefgh/, "secrets inside git diffs are redacted");

  // Apply rule patch to repo AGENTS.md, verify idempotency and undo rollback.
  const patchId = res.detail.retro.rulePatches[0].id;
  const applied = projects.applyRulePatch(cfg, proj.id, patchId);
  const updatedAgentsMd = fs.readFileSync(path.join(repo, "AGENTS.md"), "utf8");
  assert.match(updatedAgentsMd, /默认使用 Node 20\+/);
  assert.match(updatedAgentsMd, /跨进程锁归属规范/);
  assert.ok(applied.backupId);

  // Rejects path traversal targetFile names.
  assert.throws(() => projects.applyRulePatch(cfg, proj.id, patchId, { targetFile: "../evil.md" }), /只允许写回/);

  // Undo restores exact original AGENTS.md.
  projects.undoRulePatch(cfg, proj.id, patchId);
  assert.equal(fs.readFileSync(path.join(repo, "AGENTS.md"), "utf8"), "# AGENTS\n\n- 默认使用 Node 20+\n");

  // Save edited synthesis + user audit reflection to project retrospective doc, and also test merging into a vault note.
  const vaultNote = path.join(home, "vault", "并发锁与进程架构.md");
  fs.mkdirSync(path.dirname(vaultNote), { recursive: true });
  fs.writeFileSync(vaultNote, "# 并发锁与进程架构\n\n既有核心模型。\n");

  const detailWithNotes = await projects.getProjectDetail(cfg, proj.id, { days: 7, now });
  assert.equal(detailWithNotes.knowledgeNotes[0].file, vaultNote, "matching vault topic note is ranked first");

  const auditId = res.detail.retro.delegationAudit[0].id;
  const savedDoc = projects.saveProjectSynthesis(cfg, proj.id, {
    title: "跨重启事务锁必须脱离被替换进程生命周期",
    delegationAudit: [{ id: auditId, checked: true, userNote: "已核对 operations.js，锁内含 UUID 与实例校验。" }],
  });
  assert.ok(fs.existsSync(savedDoc.savedFile));
  const savedText = fs.readFileSync(savedDoc.savedFile, "utf8");
  assert.match(savedText, /个人核验与思考批注/);
  assert.match(savedText, /已核对 operations\.js/);

  const merged = projects.saveProjectSynthesis(cfg, proj.id, {
    mode: "append-note",
    targetNoteFile: vaultNote,
  });
  assert.equal(merged.savedFile, vaultNote);
  assert.match(fs.readFileSync(vaultNote, "utf8"), /既有核心模型[\s\S]*跨重启事务锁必须脱离被替换进程生命周期/);

  // Rejects merging into arbitrary files outside depositDir / noteDirs.
  const outsideFile = path.join(home, "outside.md");
  fs.writeFileSync(outsideFile, "# Outside\n");
  assert.throws(
    () => projects.saveProjectSynthesis(cfg, proj.id, { mode: "append-note", targetNoteFile: outsideFile }),
    /必须位于你配置的笔记目录/
  );
});

test("session supports cancelling an active background job and safely masks API keys in settings", async () => {
  const home = tmp();
  process.env.DOTJAR_HOME = path.join(home, "data");
  const config = require("../src/core/config");
  const { createSession } = require("../src/core/session");

  config.save({
    engine: "openai",
    api: { baseUrl: "https://api.example.invalid/v1", model: "test-m", apiKey: "sk-super-secret-value-1234567890" },
    claudeDir: path.join(home, ".claude"),
    codexDir: path.join(home, ".codex"),
    agentHome: home,
  });

  let aborted = false;
  const session = createSession({
    language: "zh",
    distillProject: async (_cfg, _id, opts) => {
      await new Promise((_resolve, reject) => {
        opts.signal.addEventListener("abort", () => {
          aborted = true;
          reject(new Error("已取消"));
        });
      });
    },
  });

  // Settings never leak cleartext apiKey, and saving other fields preserves existing apiKey.
  const initialSettings = session.settings();
  assert.equal(initialSettings.api.hasApiKey, true);
  assert.equal(initialSettings.api.apiKey, undefined);

  session.saveSettings({ dayStartHour: 5, api: { baseUrl: "https://api.example.invalid/v2", model: "test-m2" } });
  assert.equal(config.load().dayStartHour, 5);
  assert.equal(config.load().api.apiKey, "sk-super-secret-value-1234567890");

  session.saveSettings({ api: { baseUrl: "https://api.example.invalid/v2", model: "test-m2", clearApiKey: true } });
  assert.equal(config.load().api.apiKey, "");

  // Start background project retro and cancel it mid-flight.
  const job = session.startProjectRetro("deadbeef1234", 7);
  assert.equal(session.jobStatus(job.id).status, "running");

  // Cross-process model lock rejects a second independent session while running.
  const secondSession = createSession({ language: "zh" });
  assert.throws(() => secondSession.startDistill(), (err) => err.code === "MODEL_BUSY");

  const cancelRes = session.cancelJob(job.id);
  assert.equal(cancelRes.cancelled, true);
  for (let i = 0; i < 30 && session.isDistilling(); i++) await new Promise((r) => setTimeout(r, 10));
  assert.equal(aborted, true);
  assert.equal(session.jobStatus(job.id).status, "cancelled");
});
