"use strict";

const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

const HOME = os.homedir();

const instance = require("./instance");
const dataDir = instance.dataDir;

const FONT_FAMILIES = Object.freeze(["sans", "kai", "serif", "mono"]);
const THEMES = Object.freeze(["auto", "dark", "light"]);

const DEFAULTS = Object.freeze({
  // Global shortcut that lowers and lifts the veil.
  hotkey: "Alt+Shift+S",
  // Global shortcut that adds the clipboard's text to today's material.
  captureHotkey: "Alt+Shift+C",
  // A work day rolls over at this local hour, so 01:00 still counts as "today".
  dayStartHour: 4,
  // Interface language: "zh", "en", or "auto" to follow the system.
  language: "auto",
  // What keeping something is called throughout the app (Chinese only). One of the sets in
  // src/overlay/words.js, e.g. "提炼", "淘金", "落库", "落袋", "归仓".
  wording: "提炼",
  // Visual theme: "dark", "light" (Codex / VS Code Light palette), or "auto" (follow OS).
  theme: "dark",
  // Reading typeface ("sans" | "kai" | "serif" | "mono") and percentage scale (85..135).
  fontFamily: "sans",
  fontScale: 100,
  // Which engine goes through the day: "neon-cli" (local Antigravity `agy`
  // running Gemini 4 Neon — the default priority), "claude-cli" (local `claude`),
  // "codex-cli" (local `codex`), or "openai" (any OpenAI-compatible endpoint).
  // "auto" takes the first of those this machine has, starting with Neon.
  engine: "auto",
  // For engine "neon-cli": Gemini 4 Neon model ID passed to `agy --model`
  // and optional explicit binary path for `agy`.
  neonModel: "gemini-4-neon-high",
  agyPath: "",
  // For engine "codex-cli": model (empty = Codex's own default), how hard it
  // thinks, and where the CLI is if not on PATH.
  codexModel: "",
  codexEffort: "low",
  codexPath: "",
  // Model alias passed to `claude --model`.
  model: "sonnet",
  // For engine "openai". The key can live here, or in the environment
  // variable named by apiKeyEnv.
  api: { baseUrl: "", model: "", apiKey: "", apiKeyEnv: "" },
  // Absolute path to the claude CLI. Empty = find it on PATH / common dirs.
  claudePath: "",
  // Where kept items are written as Markdown. Empty = <dataDir>/deposits.
  depositDir: "",
  // Extra folders whose .md files count as notes, besides any Obsidian vault.
  noteDirs: [],
  // Asking the person to step away every `everyMin` minutes of work, for
  // `forMin` minutes, with a look back at that stretch as the rest runs out.
  // Off until switched on from the interface.
  rest: { enabled: false, everyMin: 50, forMin: 5 },
  claudeDir: path.join(HOME, ".claude"),
  codexDir: path.join(HOME, ".codex"),
});

function configPath() {
  return path.join(dataDir(), "config.json");
}

function load() {
  let stored = {};
  try {
    stored = JSON.parse(fs.readFileSync(configPath(), "utf8"));
  } catch {
    // Missing or unreadable config falls back to defaults.
  }
  const cfg = { ...DEFAULTS, ...(stored && typeof stored === "object" ? stored : {}) };
  if (!Number.isInteger(cfg.dayStartHour) || cfg.dayStartHour < 0 || cfg.dayStartHour > 23) {
    cfg.dayStartHour = DEFAULTS.dayStartHour;
  }
  if (!THEMES.includes(cfg.theme)) cfg.theme = DEFAULTS.theme;
  if (!FONT_FAMILIES.includes(cfg.fontFamily)) cfg.fontFamily = DEFAULTS.fontFamily;
  const rawScale = Math.round(Number(cfg.fontScale));
  cfg.fontScale = Number.isFinite(rawScale) ? Math.min(135, Math.max(85, rawScale)) : DEFAULTS.fontScale;
  if (!Array.isArray(cfg.noteDirs)) cfg.noteDirs = [];
  cfg.api = { ...DEFAULTS.api, ...(cfg.api && typeof cfg.api === "object" ? cfg.api : {}) };
  cfg.rest = { ...DEFAULTS.rest, ...(cfg.rest && typeof cfg.rest === "object" ? cfg.rest : {}) };
  if (cfg.engine === "neon") cfg.engine = "neon-cli";
  if (!["auto", "neon-cli", "claude-cli", "codex-cli", "openai"].includes(cfg.engine)) cfg.engine = "auto";
  if (instance.profile() !== "production") {
    instance.assertWrite(cfg.depositDir ? expandHome(cfg.depositDir) : path.join(dataDir(), "deposits"));
    if (instance.fixtures()) cfg.rest = { ...cfg.rest, enabled: false };
  }
  return cfg;
}

function writeJsonAtomic(file, value, options = {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${crypto.randomUUID()}.tmp`;
  const writeOpts = options.mode ? { mode: options.mode } : {};
  try {
    fs.writeFileSync(tmp, JSON.stringify(value, null, 2), writeOpts);
    if (options.mode) {
      try { fs.chmodSync(tmp, options.mode); } catch { /* Windows ignores POSIX modes */ }
    }
    fs.renameSync(tmp, file);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

// Persist only the keys that differ from defaults, so new defaults keep applying.
function save(patch) {
  if (patch?.depositDir) instance.assertWrite(expandHome(patch.depositDir));
  let stored = {};
  try {
    stored = JSON.parse(fs.readFileSync(configPath(), "utf8")) || {};
  } catch {
    // Start from an empty file.
  }
  const next = { ...stored, ...patch };
  writeJsonAtomic(configPath(), next, { mode: 0o600 });
  return load();
}

// The language the machine itself is set to, as "zh" or "en". A terminal
// often has no LANG at all, so on macOS the system preference is asked too.
let systemLang = null;
function systemLanguage() {
  if (systemLang) return systemLang;
  const fromEnv = process.env.LC_ALL || process.env.LC_MESSAGES || process.env.LANG || "";
  let found = /^zh/i.test(fromEnv) ? "zh" : /^en/i.test(fromEnv) ? "en" : "";
  if (!found && process.platform === "darwin") {
    try {
      const out = spawnSync("defaults", ["read", "-g", "AppleLanguages"], { encoding: "utf8", timeout: 2000 }).stdout || "";
      const first = /"?([A-Za-z]{2})[-_"A-Za-z]*/.exec(out.replace(/[()\s]/g, ""));
      if (first) found = first[1].toLowerCase() === "zh" ? "zh" : "en";
    } catch {
      // fall through
    }
  }
  if (!found) found = /^zh/i.test(Intl.DateTimeFormat().resolvedOptions().locale) ? "zh" : "en";
  systemLang = found;
  return found;
}

// "zh" or "en" for this config. `hint` is what the host knows about the
// person's language (the desktop shell's locale, say) when the config is auto.
function resolveLanguage(cfg, hint) {
  const set = String((cfg && cfg.language) || "").toLowerCase();
  if (set.startsWith("zh")) return "zh";
  if (set.startsWith("en")) return "en";
  const h = String(hint || "").toLowerCase();
  if (h.startsWith("zh")) return "zh";
  if (h.startsWith("en")) return "en";
  return systemLanguage();
}

function depositDir(cfg) {
  const dir = cfg.depositDir ? expandHome(cfg.depositDir) : path.join(dataDir(), "deposits");
  instance.assertWrite(dir);
  return dir;
}

function expandHome(p) {
  if (!p) return p;
  if (p === "~") return HOME;
  if (p.startsWith("~/")) return path.join(HOME, p.slice(2));
  return p;
}

function tildify(p) {
  if (!p) return p;
  return p === HOME || p.startsWith(HOME + path.sep) ? "~" + p.slice(HOME.length) : p;
}

module.exports = {
  DEFAULTS,
  HOME,
  dataDir,
  configPath,
  load,
  save,
  depositDir,
  systemLanguage,
  resolveLanguage,
  expandHome,
  tildify,
  writeJsonAtomic,
};

require("./operations").wrap(module.exports, ["save"]);
