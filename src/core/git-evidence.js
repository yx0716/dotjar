"use strict";

// Read-only Git and rule-file evidence for a project root. Gives the project
// retrospective real commit trajectories, bugfix diffs and existing standing
// instructions (AGENTS.md / CLAUDE.md), so it never invents platitudes or
// re-proposes rules the repository already enforces.

const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");

const { redactSecrets } = require("./redact");

const RULE_CANDIDATES = ["AGENTS.md", "CLAUDE.md", "GEMINI.md"];
const FIX_SIGNAL = /fix|bug|revert|race|leak|deadlock|timeout|fallback|edge|abort|crash|broken|security|回退|修复|排障|超时|阻塞|死锁|并发|越界|漏扫|空指针|脱敏|加固/i;
const DIFF_EXCLUDES = [":(exclude)package-lock.json", ":(exclude)pnpm-lock.yaml", ":(exclude)yarn.lock", ":(exclude)uv.lock", ":(exclude)*.woff", ":(exclude)*.woff2", ":(exclude)*.png", ":(exclude)*.jpg"];

function runGit(repoRoot, args, timeout = 5000) {
  try {
    const res = spawnSync("git", ["--no-optional-locks", ...args], {
      cwd: repoRoot,
      encoding: "utf8",
      timeout,
      maxBuffer: 4 * 1024 * 1024,
    });
    if (res.status !== 0) return "";
    return String(res.stdout || "").trim();
  } catch {
    return "";
  }
}

function inspectRuleFiles(repoRoot) {
  if (!repoRoot || !path.isAbsolute(repoRoot) || !fs.existsSync(repoRoot)) {
    return { files: [], primaryTarget: "AGENTS.md" };
  }
  const files = [];
  for (const name of RULE_CANDIDATES) {
    const file = path.join(repoRoot, name);
    try {
      const st = fs.statSync(file);
      if (!st.isFile()) continue;
      const content = fs.readFileSync(file, "utf8");
      files.push({
        name,
        path: file,
        size: st.size,
        excerpt: redactSecrets(content.slice(0, 6000)),
      });
    } catch {
      // Optional rule file does not exist yet.
    }
  }
  const primaryTarget = files.some((f) => f.name === "AGENTS.md")
    ? "AGENTS.md"
    : files.some((f) => f.name === "CLAUDE.md")
      ? "CLAUDE.md"
      : "AGENTS.md";
  return { files, primaryTarget };
}

function parseCommits(rawLog) {
  if (!rawLog) return [];
  const commits = [];
  const blocks = rawLog.split(/^COMMIT /m).filter(Boolean);
  for (const block of blocks) {
    const lines = block.split("\n");
    const head = /^([0-9a-f]{6,40})\s+(\d{4}-\d{2}-\d{2})\s+(.*)$/.exec(lines[0] || "");
    if (!head) continue;
    const body = lines.slice(1).join("\n").trim();
    commits.push({
      sha: head[1],
      date: head[2],
      subject: head[3].trim(),
      detail: body.slice(0, 900),
    });
  }
  return commits;
}

function collectGitEvidence(repoRoot, options = {}) {
  const sinceMs = options.sinceMs || 0;
  const untilMs = options.untilMs || Date.now();
  const maxCommits = options.maxCommits || 28;
  const budget = options.budget || 18000;

  const rules = inspectRuleFiles(repoRoot);
  if (!repoRoot || !fs.existsSync(path.join(repoRoot, ".git"))) {
    return { hasGit: false, branch: "", headSha: "", commits: [], keyDiffs: [], rules, text: formatEvidenceText({ hasGit: false, commits: [], keyDiffs: [], rules }, budget) };
  }

  const branch = runGit(repoRoot, ["rev-parse", "--abbrev-ref", "HEAD"]);
  const headSha = runGit(repoRoot, ["rev-parse", "--short", "HEAD"]);
  const logArgs = [
    "log",
    "--all",
    "--no-merges",
    `-n`,
    String(maxCommits),
    "--date=short",
    "--format=COMMIT %h %ad %s%n%b",
    "--stat=90,70",
  ];
  if (sinceMs > 0) logArgs.push(`--since=${new Date(sinceMs).toISOString()}`);
  if (untilMs > 0) logArgs.push(`--until=${new Date(untilMs).toISOString()}`);

  let commits = parseCommits(runGit(repoRoot, logArgs));
  // If no commits fell strictly inside the window, include the latest 5 commits for architectural context.
  if (!commits.length) {
    commits = parseCommits(runGit(repoRoot, ["log", "--no-merges", "-n", "5", "--date=short", "--format=COMMIT %h %ad %s", "--stat=90,70"]));
  }

  const interesting = commits.filter((c) => FIX_SIGNAL.test(`${c.subject} ${c.detail}`)).slice(0, 4);
  const chosen = interesting.length ? interesting : commits.slice(0, 2);
  const keyDiffs = [];
  for (const c of chosen) {
    const patch = runGit(repoRoot, ["show", "--format=", "--unified=2", c.sha, "--", ".", ...DIFF_EXCLUDES]);
    if (patch) {
      keyDiffs.push({
        sha: c.sha,
        subject: c.subject,
        patch: redactSecrets(patch.slice(0, 2200)),
      });
    }
  }

  const model = { hasGit: true, branch, headSha, commits, keyDiffs, rules };
  return { ...model, text: formatEvidenceText(model, budget) };
}

function formatEvidenceText(model, budget = 18000) {
  const parts = [];
  if (model.rules.files.length) {
    parts.push(
      "### 仓库现有规则文件（提议补丁前必须比对，严禁重复已有条款）\n" +
        model.rules.files.map((f) => `#### ${f.name}\n${f.excerpt}`).join("\n\n")
    );
  } else {
    parts.push("### 仓库现有规则文件\n（当前仓库根目录尚未创建 AGENTS.md 或 CLAUDE.md）");
  }

  if (model.hasGit) {
    const header = `### Git 代码演进证据（当前分支：${model.branch || "unknown"}${model.headSha ? ` @ ${model.headSha}` : ""}）`;
    if (model.commits.length) {
      const list = model.commits
        .map((c) => `- [${c.sha}] (${c.date}) ${c.subject}${c.detail ? `\n  ${c.detail.replace(/\n/g, "\n  ")}` : ""}`)
        .join("\n");
      parts.push(`${header}\n${list}`);
    } else {
      parts.push(`${header}\n（该时间窗内暂无新 Git 提交）`);
    }
    if (model.keyDiffs.length) {
      parts.push(
        "### 关键修复/重构代码片段（用于定位真实物理根因）\n" +
          model.keyDiffs.map((d) => `#### [${d.sha}] ${d.subject}\n\`\`\`diff\n${d.patch}\n\`\`\``).join("\n\n")
      );
    }
  }

  let out = redactSecrets(parts.join("\n\n"));
  if (out.length > budget) out = out.slice(0, budget) + "\n…（代码证据过长，后续略）…";
  return out;
}

module.exports = { inspectRuleFiles, collectGitEvidence, formatEvidenceText };
