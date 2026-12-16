"use strict";

// Readers for the other agents that keep their conversations on this machine.
// Each returns sessions in the same shape sources.js builds for Claude Code
// and Codex: what the person asked, and how the agent closed each ask.
//
//   omp          ~/.omp/agent/sessions/<project>/<timestamp>_<id>.jsonl
//   Cursor       ~/.cursor/projects/<project>/agent-transcripts/<id>/<id>.jsonl
//   OpenClaw     ~/.openclaw/agents/<agent>/sessions/<id>.jsonl
//   Antigravity  ~/.gemini/antigravity/brain/<id>/.system_generated/logs/transcript.jsonl
//   Gemini CLI   ~/.gemini/tmp/<project>/chats/session-*.json
//   Qwen Code    ~/.qwen/tmp/<project>/chats/session-*.json   (a Gemini CLI fork)
//   opencode     ~/.local/share/opencode/storage/{session,message,part}
//
// Agents that write Claude Code's own transcript format under a different
// folder are listed in CLAUDE_COMPATIBLE and read by the Claude reader.

const fs = require("fs");
const path = require("path");

const CLAUDE_COMPATIBLE = [
  { agent: "claude-code", dir: ".claude" },
  { agent: "claude-internal", dir: ".claude-internal" },
  { agent: "tclaude", dir: ".tclaude" },
  { agent: "codebuddy", dir: ".codebuddy" },
];

const AGENT_NAME = {
  "claude-code": "Claude Code",
  "claude-internal": "Claude Internal",
  tclaude: "tclaude",
  codebuddy: "CodeBuddy",
  codex: "Codex",
  cursor: "Cursor",
  openclaw: "OpenClaw",
  antigravity: "Antigravity",
  "gemini-cli": "Gemini CLI",
  "qwen-code": "Qwen Code",
  opencode: "opencode",
  omp: "omp",
  inbox: "手动存入",
};

// How many closing turns to keep from a session that began before today and
// whose messages carry no times of their own.
const UNDATED_TAIL = 6;

function list(dir) {
  try {
    return fs.readdirSync(dir);
  } catch {
    return [];
  }
}

function stat(file) {
  try {
    return fs.statSync(file);
  } catch {
    return null;
  }
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

function textOf(content) {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((c) => (typeof c === "string" ? c : c && c.type !== "toolCall" && c.type !== "tool_use" && typeof c.text === "string" ? c.text : ""))
    .filter(Boolean)
    .join("\n");
}

// Folder names like "Users-me-repos-my-app" stand for a path, but a dash can
// be a separator or part of a name; the file system says which.
function decodeDashedPath(name, startDir = path.sep) {
  const tokens = String(name).split("-").filter(Boolean);
  if (!tokens.length) return "";
  let current = startDir;
  let i = 0;
  while (i < tokens.length) {
    let next = null;
    for (let j = tokens.length; j > i && !next; j--) {
      const segment = tokens.slice(i, j).join("-");
      for (const candidate of [segment, "." + segment]) {
        if (fs.existsSync(path.join(current, candidate))) {
          next = { dir: path.join(current, candidate), upto: j };
          break;
        }
      }
    }
    if (!next) return "";
    current = next.dir;
    i = next.upto;
  }
  return current;
}

function createReaders(helpers) {
  const { newSession, pushTurn, setReply, cleanHumanText, inWindow } = helpers;

  // --------------------------------------------------------------- Cursor

  function readCursor(home, win) {
    const root = path.join(home, ".cursor", "projects");
    const sessions = [];
    for (const dir of list(root)) {
      const transcripts = path.join(root, dir, "agent-transcripts");
      for (const id of list(transcripts)) {
        const file = path.join(transcripts, id, `${id}.jsonl`);
        const st = stat(file);
        if (!st) continue;
        // No time on any message: a transcript counts toward the day it was
        // last written, or else the day it began, and only those.
        const when = inWindow(st.mtimeMs, win) ? st.mtimeMs : inWindow(st.birthtimeMs, win) ? st.birthtimeMs : null;
        if (when == null) continue;
        const session = newSession("cursor", id);
        session.cwd = decodeDashedPath(dir);
        if (!session.cwd) session.project = dir.split("-").slice(-2).join("-");
        let text;
        try {
          text = fs.readFileSync(file, "utf8");
        } catch {
          continue;
        }
        for (const line of text.split(/\r?\n/)) {
          if (!line) continue;
          let rec;
          try {
            rec = JSON.parse(line);
          } catch {
            continue;
          }
          const body = textOf(rec.message && rec.message.content);
          if (rec.role === "user") {
            // Cursor wraps what was typed; the rest is context it attached.
            const typed = /<user_query>\s*([\s\S]*?)\s*<\/user_query>/.exec(body);
            const ask = cleanHumanText(typed ? typed[1] : body);
            if (ask) pushTurn(session, when, ask);
          } else if (rec.role === "assistant") {
            const reply = body.replace(/\[REDACTED\]/g, "").trim();
            if (reply) setReply(session, when, reply);
          }
        }
        // No per-message times: a session begun earlier contributes its end.
        if (st.birthtimeMs < win.start) session.turns = session.turns.slice(-UNDATED_TAIL);
        sessions.push(session);
      }
    }
    return sessions;
  }

  // ------------------------------------------------------------- OpenClaw

  function readOpenClaw(home, win) {
    const root = path.join(home, ".openclaw", "agents");
    const sessions = [];
    for (const agent of list(root)) {
      const dir = path.join(root, agent, "sessions");
      for (const name of list(dir)) {
        if (!name.endsWith(".jsonl")) continue;
        const file = path.join(dir, name);
        const st = stat(file);
        if (!st || st.mtimeMs < win.start) continue;
        const session = newSession("openclaw", name.replace(/\.jsonl$/, ""));
        let text;
        try {
          text = fs.readFileSync(file, "utf8");
        } catch {
          continue;
        }
        for (const line of text.split(/\r?\n/)) {
          if (!line) continue;
          let rec;
          try {
            rec = JSON.parse(line);
          } catch {
            continue;
          }
          if (rec.type === "session") {
            if (rec.cwd && !session.cwd) session.cwd = rec.cwd;
            continue;
          }
          if (rec.type !== "message" || !rec.message) continue;
          const ts = Date.parse(rec.timestamp);
          if (!inWindow(ts, win)) continue;
          const body = textOf(rec.message.content).trim();
          if (rec.message.role === "user") {
            const ask = cleanHumanText(body);
            if (ask) pushTurn(session, ts, ask);
          } else if (rec.message.role === "assistant" && body) {
            setReply(session, ts, body);
          }
        }
        sessions.push(session);
      }
    }
    return sessions;
  }

  // ------------------------------------------------- Gemini CLI, Qwen Code

  function readGeminiFamily(root, agent, win) {
    const sessions = [];
    const cwdOf = {};
    const projects = readJson(path.join(root, "projects.json"));
    if (projects && projects.projects) for (const [cwd, dirName] of Object.entries(projects.projects)) cwdOf[dirName] = cwd;

    for (const project of list(path.join(root, "tmp"))) {
      const chats = path.join(root, "tmp", project, "chats");
      for (const name of list(chats)) {
        if (!name.startsWith("session-") || !name.endsWith(".json")) continue;
        const file = path.join(chats, name);
        const st = stat(file);
        if (!st || st.mtimeMs < win.start) continue;
        const data = readJson(file);
        if (!data || !Array.isArray(data.messages)) continue;
        const session = newSession(agent, data.sessionId || name.replace(/\.json$/, ""));
        session.cwd = cwdOf[project] || "";
        if (!session.cwd) session.project = project;
        let dated = false;
        for (const msg of data.messages) {
          if (!msg || (msg.type !== "user" && msg.type !== "gemini")) continue;
          const raw = msg.timestamp || msg.ts;
          let ts = typeof raw === "number" ? raw : raw ? Date.parse(raw) : NaN;
          if (Number.isFinite(ts)) {
            dated = true;
            if (!inWindow(ts, win)) continue;
          } else {
            ts = st.mtimeMs;
          }
          const body = (typeof msg.text === "string" ? msg.text : textOf(msg.content)).trim();
          if (msg.type === "user") {
            const ask = cleanHumanText(body);
            if (ask) pushTurn(session, ts, ask);
          } else if (body) {
            setReply(session, ts, body);
          }
        }
        if (!dated && st.birthtimeMs < win.start) session.turns = session.turns.slice(-UNDATED_TAIL);
        sessions.push(session);
      }
    }
    return sessions;
  }

  // -------------------------------------------------------------- opencode

  function readOpencode(storage, win) {
    const sessions = [];
    const partsText = (messageId) =>
      list(path.join(storage, "part", messageId))
        .filter((f) => f.startsWith("prt_") && f.endsWith(".json"))
        .sort()
        .map((f) => readJson(path.join(storage, "part", messageId, f)))
        .filter((p) => p && p.type === "text" && p.text)
        .map((p) => p.text)
        .join("\n")
        .trim();

    for (const project of list(path.join(storage, "session"))) {
      for (const name of list(path.join(storage, "session", project))) {
        if (!name.startsWith("ses_") || !name.endsWith(".json")) continue;
        const sessionFile = path.join(storage, "session", project, name);
        const st = stat(sessionFile);
        if (!st || st.mtimeMs < win.start) continue;
        const meta = readJson(sessionFile);
        if (!meta || !meta.id) continue;
        const updated = (meta.time && (meta.time.updated || meta.time.created)) || 0;
        if (updated && updated < win.start) continue;
        const session = newSession("opencode", meta.id);
        session.cwd = meta.directory || "";
        session.title = meta.title || "";
        const messages = list(path.join(storage, "message", meta.id))
          .filter((f) => f.startsWith("msg_") && f.endsWith(".json"))
          .map((f) => readJson(path.join(storage, "message", meta.id, f)))
          .filter((m) => m && (m.role === "user" || m.role === "assistant"))
          .sort((a, b) => ((a.time && a.time.created) || 0) - ((b.time && b.time.created) || 0));
        for (const m of messages) {
          const ts = (m.time && m.time.created) || updated;
          if (!inWindow(ts, win)) continue;
          const body = partsText(m.id);
          if (!body) continue;
          if (m.role === "user") {
            const ask = cleanHumanText(body);
            if (ask) pushTurn(session, ts, ask);
          } else {
            setReply(session, ts, body);
          }
        }
        sessions.push(session);
      }
    }
    return sessions;
  }

  // ----------------------------------------------------------- Antigravity

  function antigravityTitle(agyRoot, id) {
    try {
      const pb = fs.readFileSync(path.join(agyRoot, "annotations", `${id}.pbtxt`), "utf8");
      const m = /\btitle:\s*"((?:[^"\\]|\\.)*)"/.exec(pb);
      if (!m) return "";
      return JSON.parse(`"${m[1]}"`);
    } catch {
      return "";
    }
  }

  function extractAntigravityPrompt(raw) {
    const text = String(raw || "");
    const tag = /<USER_REQUEST>\s*([\s\S]*?)\s*<\/USER_REQUEST>/.exec(text);
    if (tag) {
      const inner = cleanHumanText(tag[1]);
      if (inner) return inner;
      if (text.includes("The user has approved this document.")) return "批准方案继续执行";
      return "";
    }
    const stripped = text
      .replace(/<ADDITIONAL_METADATA>[\s\S]*?<\/ADDITIONAL_METADATA>/g, "")
      .replace(/<USER_SETTINGS_CHANGE>[\s\S]*?<\/USER_SETTINGS_CHANGE>/g, "");
    return cleanHumanText(stripped);
  }

  function parseToolArgObject(rawArgs) {
    if (!rawArgs) return {};
    if (typeof rawArgs === "object") return rawArgs;
    if (typeof rawArgs === "string") {
      try { return JSON.parse(rawArgs); } catch { return {}; }
    }
    return {};
  }

  function unquoteArg(val) {
    if (typeof val !== "string") return "";
    const trimmed = val.trim();
    if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
      try { return JSON.parse(trimmed); } catch { return trimmed.slice(1, -1); }
    }
    return trimmed;
  }

  function readAntigravity(home, win) {
    const agyRoot = path.join(home, ".gemini", "antigravity");
    const brainRoot = path.join(agyRoot, "brain");
    const geminiDir = path.join(home, ".gemini");
    const sessions = [];
    for (const id of list(brainRoot)) {
      const file = path.join(brainRoot, id, ".system_generated", "logs", "transcript.jsonl");
      const st = stat(file);
      if (!st || st.mtimeMs < win.start) continue;
      let text;
      try {
        text = fs.readFileSync(file, "utf8");
      } catch {
        continue;
      }
      if (!text.includes('"USER_EXPLICIT"')) continue; // skip subagent transcripts
      if (text.includes("[dotjar-distill]") || text.includes("[dotjar-project-retro]")) continue; // skip dotjar's own headless runs
      const session = newSession("antigravity", id);
      session.title = antigravityTitle(agyRoot, id);
      for (const line of text.split(/\r?\n/)) {
        if (!line || line.includes('"type":"GENERIC"') || line.includes('"type":"SYSTEM_MESSAGE"')) continue;
        if (!line.includes('"USER_INPUT"') && !line.includes('"PLANNER_RESPONSE"')) continue;
        let rec;
        try {
          rec = JSON.parse(line);
        } catch {
          continue;
        }
        const ts = Date.parse(rec.created_at || rec.timestamp);
        if (rec.source === "USER_EXPLICIT" && rec.type === "USER_INPUT") {
          const ask = extractAntigravityPrompt(rec.content);
          if (ask) session.human = true;
          if (ask && inWindow(ts, win)) pushTurn(session, ts, ask);
          continue;
        }
        if (rec.source !== "MODEL" || rec.type !== "PLANNER_RESPONSE") continue;
        const calls = Array.isArray(rec.tool_calls) ? rec.tool_calls : [];
        // Infer workspace directory even from earlier steps if not yet known.
        if (!session.cwd && calls.length) {
          for (const call of calls) {
            const args = parseToolArgObject(call && call.args);
            const dirCandidate = unquoteArg(args.Cwd || args.DirectoryPath || args.SearchPath);
            const fileCandidate = unquoteArg(args.Path);
            const probe = dirCandidate || (fileCandidate ? path.dirname(fileCandidate) : "");
            if (probe && path.isAbsolute(probe) && !probe.startsWith(geminiDir + path.sep)) {
              session.cwd = probe;
              break;
            }
          }
        }
        if (!inWindow(ts, win)) continue;
        let current = session.turns[session.turns.length - 1];
        if (!current) {
          current = { ts, user: "", reply: "" };
          session.turns.push(current);
        }
        current.activeTs = ts;
        current.open = rec.status !== "CANCELED" && rec.status !== "FAILED" && calls.length > 0;
        if (typeof rec.content === "string" && rec.content.trim()) {
          setReply(session, ts, rec.content.trim());
        }
        for (const call of calls) {
          if (!call || (call.name !== "write_file" && call.name !== "edit_file")) continue;
          const args = parseToolArgObject(call.args);
          const targetPath = unquoteArg(args.Path);
          if (!targetPath || !path.isAbsolute(targetPath) || targetPath.startsWith(brainRoot + path.sep)) continue;
          let added = "";
          if (call.name === "write_file") added = unquoteArg(args.Content);
          else if (Array.isArray(args.Edits)) added = args.Edits.map((e) => unquoteArg(e && e.Replacement)).filter(Boolean).join("\n");
          else added = unquoteArg(args.Replacement);
          session.touched.push({
            path: path.normalize(targetPath),
            action: call.name === "write_file" ? "write" : "update",
            added: String(added || "").slice(0, 4000),
            ts,
          });
        }
      }
      if (session.human) sessions.push(session);
    }
    return sessions;
  }

  // --------------------------------------------------------------------- omp

  const OMP_PUA_PREFIX = /^[\uE000-\uF8FF\u{F0000}-\u{10FFFD}\uFE00-\uFE0F\s]+/u;
  const URI_SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;

  function cleanOmpTitle(raw) {
    return String(raw || "").replace(OMP_PUA_PREFIX, "").trim();
  }

  function resolveOmpLocalPath(filePath, cwd) {
    const raw = String(filePath || "").trim();
    if (!raw || URI_SCHEME.test(raw)) return "";
    if (path.isAbsolute(raw)) return path.normalize(raw);
    return cwd ? path.resolve(cwd, raw) : "";
  }

  function ompChangesFromEdit(input, cwd, ts) {
    const text = String(input || "");
    if (!text.includes("@@:open ")) return [];
    const out = [];
    let current = null;
    let collecting = false;
    const flush = () => {
      if (current && current.path) {
        out.push({
          path: current.path,
          action: "update",
          added: current.added.join("\n").slice(0, 4000),
          ts,
        });
      }
      current = null;
      collecting = false;
    };
    for (const line of text.split(/\r?\n/)) {
      if (line.startsWith("@@:open ")) {
        flush();
        const target = resolveOmpLocalPath(line.slice(8), cwd);
        current = target ? { path: target, added: [] } : null;
      } else if (line === "@@:find") {
        collecting = false;
      } else if (line === "@@:rep" || line === "@@:repn" || line === "@@:before" || line === "@@:after") {
        collecting = true;
      } else if (current && collecting && line !== "…") {
        current.added.push(line.startsWith("\\@@:") ? line.slice(1) : line);
      }
    }
    flush();
    return out;
  }

  function isOmpSubagent(rec) {
    if (rec.parentSession) return true;
    const origin = rec.origin;
    if (!origin) return false;
    if (typeof origin === "string") return /subagent|sub_agent/i.test(origin);
    if (typeof origin === "object") return Boolean(origin.subagent || origin.parentSession || origin.kind === "subagent");
    return false;
  }

  function readOmp(home, win) {
    const root = path.join(home, ".omp", "agent", "sessions");
    const sessions = [];
    for (const dir of list(root)) {
      const dirPath = path.join(root, dir);
      for (const name of list(dirPath)) {
        if (!name.endsWith(".jsonl")) continue;
        const file = path.join(dirPath, name);
        const st = stat(file);
        if (!st || !st.isFile() || st.mtimeMs < win.start) continue;
        let text;
        try {
          text = fs.readFileSync(file, "utf8");
        } catch {
          continue;
        }
        const fallbackId = name.replace(/\.jsonl$/, "").replace(/^[\dT-]+Z_/, "");
        const session = newSession("omp", fallbackId);
        let userNamed = false;
        let subagent = false;
        for (const line of text.split(/\r?\n/)) {
          if (!line) continue;
          if (
            !line.includes('"type":"message"') &&
            !line.includes('"type":"session"') &&
            !line.includes('"type":"title"') &&
            !line.includes('"type":"title_change"') &&
            !line.includes('"foreign_session_import"')
          ) {
            continue;
          }
          let rec;
          try {
            rec = JSON.parse(line);
          } catch {
            continue;
          }
          if (rec.type === "session") {
            if (isOmpSubagent(rec)) {
              subagent = true;
              break;
            }
            if (rec.id) session.id = rec.id;
            if (rec.cwd && !session.cwd) session.cwd = rec.cwd;
            continue;
          }
          if (rec.type === "title" || rec.type === "title_change") {
            const clean = cleanOmpTitle(rec.title);
            if (!clean) continue;
            if (rec.source === "user") {
              session.title = clean;
              userNamed = true;
            } else if (!userNamed) {
              session.title = clean;
            }
            continue;
          }
          if (rec.type === "custom" && rec.customType === "foreign_session_import") {
            // Drop pre-import turns belonging to the foreign agent's own transcript.
            session.turns = [];
            session.touched = [];
            session.human = false;
            continue;
          }
          if (rec.type !== "message" || !rec.message) continue;
          const m = rec.message;
          const rawTs = rec.timestamp || m.completedAt || m.timestamp;
          const ts = typeof rawTs === "number" ? rawTs : Date.parse(rawTs);
          if (m.role === "user") {
            if (m.attribution && m.attribution !== "user") continue;
            const blocks = Array.isArray(m.content)
              ? m.content.filter((b) => b && b.type === "text" && typeof b.text === "string").map((b) => b.text).join("\n")
              : textOf(m.content);
            const ask = cleanHumanText(blocks);
            if (ask) session.human = true;
            if (ask && inWindow(ts, win)) pushTurn(session, ts, ask);
            continue;
          }
          if (m.role !== "assistant" || !inWindow(ts, win)) continue;
          let current = session.turns[session.turns.length - 1];
          if (!current) {
            current = { ts, user: "", reply: "" };
            session.turns.push(current);
          }
          current.activeTs = ts;
          if (m.stopReason === "aborted") {
            current.open = false;
            current.aborted = true;
          } else if (m.stopReason) {
            current.open = m.stopReason === "toolUse" || m.stopReason === "tool_use";
          }
          const content = Array.isArray(m.content) ? m.content : [];
          const replyText = content
            .filter((b) => b && b.type === "text" && typeof b.text === "string")
            .map((b) => b.text)
            .join("\n")
            .trim();
          if (replyText) setReply(session, ts, replyText);
          for (const b of content) {
            if (!b || b.type !== "toolCall") continue;
            const args = parseToolArgObject(b.arguments);
            if (b.name === "write") {
              const target = resolveOmpLocalPath(args.path, session.cwd);
              if (target) {
                session.touched.push({
                  path: target,
                  action: "write",
                  added: String(args.content || "").slice(0, 4000),
                  ts,
                });
              }
            } else if (b.name === "edit") {
              session.touched.push(...ompChangesFromEdit(args.input, session.cwd, ts));
            }
          }
        }
        if (subagent || !session.human) continue;
        if (!session.cwd) session.cwd = decodeDashedPath(dir, home) || decodeDashedPath(dir);
        sessions.push(session);
      }
    }
    return sessions;
  }

  function readAll(home, win) {
    const xdg = process.env.XDG_DATA_HOME;
    const opencodeRoots = [path.join(home, ".local", "share", "opencode", "storage"), xdg ? path.join(xdg, "opencode", "storage") : null].filter(Boolean);
    return [
      ...readOmp(home, win),
      ...readCursor(home, win),
      ...readOpenClaw(home, win),
      ...readAntigravity(home, win),
      ...readGeminiFamily(path.join(home, ".gemini"), "gemini-cli", win),
      ...readGeminiFamily(path.join(home, ".qwen"), "qwen-code", win),
      ...[...new Set(opencodeRoots)].flatMap((root) => readOpencode(root, win)),
    ];
  }

  return { readAll, readOmp, readCursor, readOpenClaw, readAntigravity, readGeminiFamily, readOpencode };
}

module.exports = { CLAUDE_COMPATIBLE, AGENT_NAME, createReaders, decodeDashedPath, textOf };
