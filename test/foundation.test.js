"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const { redactSecrets } = require("../src/core/redact");
const sources = require("../src/core/sources");
const { buildDigest } = require("../src/core/day");
const rest = require("../src/core/rest");

function tmp(prefix = "dotjar-found-") {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function writeJsonl(file, records, when) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, records.map((r) => JSON.stringify(r)).join("\n") + "\n");
  if (when) fs.utimesSync(file, when, when);
}

test("monthly activity scans Codex rollouts across the entire month, not only the first week", async () => {
  const home = tmp();
  process.env.DOTJAR_HOME = path.join(home, "data");
  const config = require("../src/core/config");
  const dotjar = require("../src/core/dotjar");
  const codexDir = path.join(home, ".codex");
  const cfg = config.save({
    claudeDir: path.join(home, ".claude"),
    codexDir,
    agentHome: home,
  });

  const makeRollout = (dayNum, id) => {
    const dt = new Date(2026, 9, dayNum, 11, 0, 0);
    const dd = String(dayNum).padStart(2, "0");
    const file = path.join(codexDir, "sessions", "2026", "10", dd, `rollout-2026-10-${dd}T11-00-00-${id}.jsonl`);
    writeJsonl(
      file,
      [
        { timestamp: dt.toISOString(), type: "session_meta", payload: { cwd: "/w/app", thread_source: "user" } },
        {
          timestamp: dt.toISOString(),
          type: "event_msg",
          payload: { type: "item_completed", item: { type: "UserMessage", content: [{ type: "text", text: `十月 ${dayNum} 号的提问` }] } },
        },
      ],
      dt
    );
  };

  makeRollout(2, "00000000-0000-4000-8000-000000000002");
  makeRollout(18, "00000000-0000-4000-8000-000000000018");
  makeRollout(29, "00000000-0000-4000-8000-000000000029");

  const asks = await dotjar.monthActivity(cfg, "2026-10", new Date(2026, 10, 2, 12));
  assert.equal(asks["2026-10-02"], 1);
  assert.equal(asks["2026-10-18"], 1);
  assert.equal(asks["2026-10-29"], 1);
});

test("Codex 0.17x subagents, turn_aborted, activeTs and apply_patch file edits are handled accurately", async () => {
  const home = tmp();
  const codexDir = path.join(home, ".codex");
  const win = sources.dayWindow(new Date(2026, 5, 10, 14, 0, 0), 4);
  const t = (h, m) => new Date(2026, 5, 10, h, m, 0);

  // Guardian review subagent where thread_source is a non-subagent string while source is { subagent: ... }
  const subFile = path.join(codexDir, "sessions", "2026", "06", "10", "rollout-2026-06-10T10-00-00-00000000-0000-4000-8000-000000000091.jsonl");
  writeJsonl(
    subFile,
    [
      {
        timestamp: t(10, 0).toISOString(),
        type: "session_meta",
        payload: { cwd: "/w/app", thread_source: "guardian_review", source: { subagent: { other: "guardian" } } },
      },
      {
        timestamp: t(10, 1).toISOString(),
        type: "event_msg",
        payload: { type: "item_completed", item: { type: "UserMessage", content: [{ type: "text", text: "Internal subagent review" }] } },
      },
    ],
    t(10, 2)
  );

  // Main session with apply_patch + aborted second turn
  const mainFile = path.join(codexDir, "sessions", "2026", "06", "10", "rollout-2026-06-10T10-10-00-00000000-0000-4000-8000-000000000092.jsonl");
  writeJsonl(
    mainFile,
    [
      { timestamp: t(10, 10).toISOString(), type: "session_meta", payload: { cwd: "/w/app", thread_source: "user" } },
      {
        timestamp: t(10, 11).toISOString(),
        type: "event_msg",
        payload: { type: "item_completed", item: { type: "UserMessage", content: [{ type: "text", text: "把部署约束写进 AGENTS.md" }] } },
      },
      {
        timestamp: t(10, 12).toISOString(),
        type: "response_item",
        payload: {
          type: "custom_tool_call",
          name: "apply_patch",
          input: "*** Begin Patch\n*** Update File: AGENTS.md\n@@\n+## 部署约束\n+严禁裸改远端代码\n*** End Patch",
        },
      },
      { timestamp: t(10, 13).toISOString(), type: "event_msg", payload: { type: "task_complete", last_agent_message: "已更新 AGENTS.md。" } },
      {
        timestamp: t(10, 20).toISOString(),
        type: "event_msg",
        payload: { type: "item_completed", item: { type: "UserMessage", content: [{ type: "text", text: "再跑一下压测" }] } },
      },
      {
        timestamp: t(10, 21).toISOString(),
        type: "event_msg",
        payload: { type: "item_completed", item: { type: "AgentMessage", content: [{ type: "text", text: "正在准备压测环境…" }] } },
      },
      { timestamp: t(10, 22).toISOString(), type: "event_msg", payload: { type: "turn_aborted" } },
    ],
    t(10, 23)
  );
  fs.writeFileSync(path.join(codexDir, "session_index.jsonl"), JSON.stringify({ id: "00000000-0000-4000-8000-000000000092", thread_name: "补部署规范" }) + "\n");

  const collected = await sources.collectDay({ window: win, claudeDir: path.join(home, ".claude"), codexDir, home });
  assert.equal(collected.sessions.length, 1);
  const s = collected.sessions[0];
  assert.equal(s.title, "补部署规范");
  assert.equal(s.touched.length, 1);
  assert.equal(s.touched[0].path, "/w/app/AGENTS.md");
  assert.match(s.touched[0].added, /严禁裸改远端代码/);
  assert.equal(s.turns[1].open, false, "turn_aborted closes open state");
  assert.ok(s.turns[1].activeTs > 0);
});

test("Antigravity transcripts and titles are read while subagents are skipped", async () => {
  const home = tmp();
  const repo = path.join(home, "repos", "dotjar");
  fs.mkdirSync(repo, { recursive: true });
  const win = sources.dayWindow(new Date(2026, 5, 10, 14, 0, 0), 4);
  const t = (h, m) => new Date(2026, 5, 10, h, m, 0);

  const agy = path.join(home, ".gemini", "antigravity");
  fs.mkdirSync(path.join(agy, "annotations"), { recursive: true });
  fs.writeFileSync(path.join(agy, "annotations", "conv-main.pbtxt"), 'title:"Dotjar Architecture Refactor"  last_user_view_time:{seconds:1}\n');

  writeJsonl(
    path.join(agy, "brain", "conv-main", ".system_generated", "logs", "transcript.jsonl"),
    [
      {
        step_index: 0,
        source: "USER_EXPLICIT",
        type: "USER_INPUT",
        status: "DONE",
        created_at: t(11, 0).toISOString(),
        content: "<USER_REQUEST>\n帮我重构项目复盘模块\n</USER_REQUEST>\n<ADDITIONAL_METADATA>\ntime\n</ADDITIONAL_METADATA>",
      },
      {
        step_index: 1,
        source: "MODEL",
        type: "PLANNER_RESPONSE",
        status: "DONE",
        created_at: t(11, 1).toISOString(),
        tool_calls: [{ name: "write_file", args: { Path: path.join(repo, "AGENTS.md"), Content: "# 规范\n先对齐工作树" } }],
      },
      {
        step_index: 2,
        source: "MODEL",
        type: "GENERIC",
        status: "DONE",
        created_at: t(11, 1).toISOString(),
        content: "Created file.",
      },
      {
        step_index: 3,
        source: "MODEL",
        type: "PLANNER_RESPONSE",
        status: "DONE",
        created_at: t(11, 2).toISOString(),
        content: "已完成项目复盘模块重构并更新规范。",
      },
    ],
    t(11, 3)
  );

  // Subagent transcript without USER_EXPLICIT must be ignored.
  writeJsonl(
    path.join(agy, "brain", "conv-sub", ".system_generated", "logs", "transcript.jsonl"),
    [
      { step_index: 0, source: "SYSTEM", type: "SYSTEM_MESSAGE", status: "DONE", created_at: t(11, 1).toISOString(), content: "Audit codebase" },
      { step_index: 1, source: "MODEL", type: "PLANNER_RESPONSE", status: "DONE", created_at: t(11, 2).toISOString(), content: "Subagent report" },
    ],
    t(11, 2)
  );

  const day = await sources.collectDay({ window: win, claudeDir: path.join(home, ".claude"), codexDir: path.join(home, ".codex"), agentHome: home, home });
  assert.equal(day.sessions.length, 1);
  assert.equal(day.sessions[0].agent, "antigravity");
  assert.equal(day.sessions[0].title, "Dotjar Architecture Refactor");
  assert.equal(day.sessions[0].project, "repos/dotjar");
  assert.deepEqual(day.sessions[0].turns.map((x) => [x.user, x.reply, x.open]), [["帮我重构项目复盘模块", "已完成项目复盘模块重构并更新规范。", false]]);
  assert.equal(day.touched.length, 1);
  assert.equal(day.touched[0].path, path.join(repo, "AGENTS.md"));
});

test("giant inline base64 images in Claude transcripts are stripped without losing user text", async () => {
  const dir = tmp();
  const win = sources.dayWindow(new Date(2026, 5, 10, 14, 0, 0), 4);
  const file = path.join(dir, "img.jsonl");
  const bigBase64 = "A".repeat(300000);
  writeJsonl(file, [
    {
      type: "user",
      uuid: "u-img",
      timestamp: new Date(2026, 5, 10, 11, 0, 0).toISOString(),
      origin: { kind: "human" },
      cwd: "/w/ui",
      message: {
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: "image/png", data: bigBase64 } },
          { type: "text", text: "截图里按钮偏了，修一下对齐" },
        ],
      },
    },
  ]);
  const s = await sources.readClaudeSession(file, win);
  assert.deepEqual(s.turns.map((t) => t.user), ["截图里按钮偏了，修一下对齐"]);
});

test("secrets are scrubbed from digests while normal code and placeholders remain intact", () => {
  const raw = [
    "把 OPENAI_API_KEY=sk-proj-abcdefghijklmnopqrstuvwxyz123456 配好了",
    "GitHub token 是 ghp_1234567890abcdefghijklmnopqrstuv",
    "Header: Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.c2lnbmF0dXJlX3Rva2VuX3ZhbHVl",
    "连接串 postgres://admin:SuperSecret99@10.0.0.5:5432/prod",
    "-----BEGIN OPENSSH PRIVATE KEY-----\nb3BlbnNzaC1rZXktdjEAAAAABG5vbmU=\n-----END OPENSSH PRIVATE KEY-----",
    "示例占位 OPENAI_API_KEY=YOUR_API_KEY 与 commit 67ffd50af75e844340063771f2729954683a4aa9 保留",
  ].join("\n");
  const cleaned = redactSecrets(raw);
  assert.doesNotMatch(cleaned, /sk-proj-|ghp_12345|SuperSecret99|b3BlbnNzaC|eyJhbGci/);
  assert.match(cleaned, /OPENAI_API_KEY=YOUR_API_KEY/);
  assert.match(cleaned, /67ffd50af75e844340063771f2729954683a4aa9/);

  const digest = buildDigest([
    {
      agent: "claude-code",
      project: "a/b",
      title: "排障",
      firstTs: 1,
      lastTs: 2,
      turns: [{ ts: 1, user: "用了 sk-ant-api03-abcdefghijklmnopqrstuvwxyz987654", reply: "已换用环境变量" }],
    },
  ]);
  assert.doesNotMatch(digest.text, /sk-ant-api03/);
  assert.match(digest.text, /\[REDACTED:TOKEN\]/);
});

test("config.json is written with 0600 permissions, Claude gets --strict-mcp-config, and unconfigured distill does not pollute runs", async () => {
  const home = tmp();
  process.env.DOTJAR_HOME = home;
  const config = require("../src/core/config");
  const runs = require("../src/core/runs");
  const distill = require("../src/core/distill");

  config.save({ engine: "openai", api: { baseUrl: "", model: "", apiKey: "top-secret" } });
  if (process.platform !== "win32") {
    assert.equal(fs.statSync(config.configPath()).mode & 0o777, 0o600);
  }

  // Unconfigured OpenAI endpoint throws NO_API before creating any run record.
  await assert.rejects(
    distill.distill({ config: config.load(), cwd: home, dayKey: "2026-06-10", digest: "hello", kept: [] }),
    (err) => err.code === "NO_API"
  );
  assert.equal(runs.list("2026-06-10").records.length, 0);

  // Fake Claude CLI advertising --strict-mcp-config receives that flag.
  const binDir = tmp();
  const fakeClaude = path.join(binDir, "claude");
  const argsOut = path.join(binDir, "args.json");
  fs.writeFileSync(
    fakeClaude,
    `#!${process.execPath}
const fs = require("fs");
if (process.argv.includes("--help")) {
  console.log("--include-partial-messages --strict-mcp-config");
  process.exit(0);
}
fs.writeFileSync(${JSON.stringify(argsOut)}, JSON.stringify(process.argv.slice(2)));
process.stdin.resume();
process.stdin.on("end", () => {
  console.log(JSON.stringify({ type: "result", result: '{"items":[]}', total_cost_usd: 0.001, usage: { input_tokens: 5, cache_read_input_tokens: 0, cache_creation_input_tokens: 0, output_tokens: 5 } }));
});
`,
    { mode: 0o755 }
  );
  await distill.runClaude({ claudePath: fakeClaude, cwd: binDir, prompt: "hi" });
  const passedArgs = JSON.parse(fs.readFileSync(argsOut, "utf8"));
  assert.ok(passedArgs.includes("--strict-mcp-config"));
});

test("rest day rollover honours configured dayStartHour instead of midnight", () => {
  process.env.DOTJAR_HOME = tmp();
  let cfg = { dayStartHour: 4, rest: { enabled: true, everyMin: 50, forMin: 5 } };
  let clock = new Date(2026, 5, 10, 23, 30, 0).getTime();
  const r = rest.createRest({
    getConfig: () => cfg,
    saveConfig: (p) => (cfg = { ...cfg, ...p }),
    now: () => clock,
    idle: () => 0,
    collect: async () => [],
  });
  r.start();
  clock = new Date(2026, 5, 10, 23, 40, 0).getTime();
  assert.equal(r.done().count, 1);
  // At 02:00 AM it is still the same workday (rolls over at 04:00).
  clock = new Date(2026, 5, 11, 2, 0, 0).getTime();
  assert.equal(r.status().count, 1);
  // After 04:00 AM the new workday begins at 0.
  clock = new Date(2026, 5, 11, 4, 30, 0).getTime();
  assert.equal(r.status().count, 0);
});
