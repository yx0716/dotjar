"use strict";

// What the interface can ask for, independent of what hosts it. The desktop
// shell answers the page over IPC and the local web server answers it over
// HTTP; both hand the request to one of these.

const fs = require("fs");
const path = require("path");

const config = require("./config");
const ledger = require("./ledger");
const library = require("./library");
const dotjar = require("./dotjar");
const projects = require("./projects");
const taste = require("./taste");
const { engines, resolveEngine } = require("./distill");
const { dayWindow } = require("./sources");
const { createRest } = require("./rest");
const words = require("../overlay/words");

function createSession(options = {}) {
  let cfg = config.load();
  // "zh" or "en": what kept notes and the library page are written in.
  let language = options.language || config.resolveLanguage(cfg);
  let lastScan = null; // the most recent scan, reused to answer keep / skip without rescanning
  let distilling = null;
  const onView = options.onView || (() => {});
  // Where an undone note goes. Never deleted outright.
  const discard = options.discard || moveToDotjarTrash;

  function present(view) {
    onView(view);
    return view;
  }

  let libraryDirty = true;
  let lastSettledStamp = "";

  function rebuildLibrary(force = true) {
    if (!force && !libraryDirty && fs.existsSync(library.libraryPath())) return library.libraryPath();
    try {
      const built = library.build(cfg, new Date(), language);
      libraryDirty = false;
      return built;
    } catch (err) {
      console.error(`汇总页没能生成：${err.message}`);
      return null;
    }
  }

  // A day that is over reads the same every time, and reading it means going
  // through every transcript touched since. So what was read for it is kept
  // while this session runs: going back to a day already looked at is then
  // immediate. A day still in progress is always read afresh.
  const SETTLED_AFTER = 2 * 3600 * 1000;
  const settledDays = new Map();
  function dayCache(win, read) {
    if (win.end > Date.now() - SETTLED_AFTER) return read();
    if (!settledDays.has(win.key)) {
      if (settledDays.size >= 14) settledDays.delete(settledDays.keys().next().value);
      const reading = read();
      reading.catch(() => settledDays.delete(win.key)); // a failed read is tried again next time
      settledDays.set(win.key, reading);
    }
    return settledDays.get(win.key);
  }

  // The day to show: a key like "2026-10-12" once one has been picked,
  // otherwise whichever the scan settles on (today, or yesterday first thing
  // in the morning). A pick sticks until another is made; "auto" clears it.
  let picked;

  async function today(pick) {
    if (pick === "auto") picked = undefined;
    else if (typeof pick === "string" && /^\d{4}-\d{2}-\d{2}$/.test(pick)) picked = pick;
    lastScan = await dotjar.scan(cfg, new Date(), { day: picked, cache: dayCache });
    const stamp = `${lastScan.window.key}:${JSON.stringify(lastScan.day.settled || [])}`;
    if (stamp !== lastSettledStamp) {
      lastSettledStamp = stamp;
      libraryDirty = true;
    }
    if (!fs.existsSync(library.libraryPath())) rebuildLibrary(true);
    return present(dotjar.view(cfg, lastScan));
  }

  // A decision may land in an earlier day's ledger (a candidate carried over),
  // so the day on screen is read back rather than assumed.
  function afterEdit(rebuild = true) {
    if (!lastScan) return today();
    lastScan = { ...lastScan, day: ledger.loadDay(lastScan.window.key) };
    if (rebuild) {
      libraryDirty = true;
      rebuildLibrary(true);
    }
    return present(dotjar.view(cfg, lastScan));
  }

  function dayKey() {
    if (!lastScan) throw new Error("还没有读到今天的数据");
    return lastScan.window.key;
  }

  // Go through the day on screen, several picked days, or a project campaign.
  let progress = null; // Active job, including complete provisional cards or retro stage.
  let lastJob = null;
  let jobAbort = null;
  const runDay = options.distillToday || dotjar.distillToday;
  const runProject = options.distillProject || projects.distillProject;

  function distill(days) {
    if (distilling) return distilling;
    const releaseLock = require("./operations").acquireModelLock("day", Array.isArray(days) ? days.join(",") : "today");
    const valid = (k) => typeof k === "string" && /^\d{4}-\d{2}-\d{2}$/.test(k);
    const list = Array.isArray(days) && days.some(valid) ? [...new Set(days.filter(valid))].sort() : null;
    const controller = new AbortController();
    jobAbort = controller;
    progress = {
      id: require("crypto").randomUUID(),
      kind: "day",
      startedAt: Date.now(),
      status: "running",
      done: 0,
      total: list ? list.length : 1,
      day: list ? list[0] : lastScan ? lastScan.window.key : picked || null,
      usage: null,
      preview: [],
      revision: 0,
    };
    const job = progress;
    lastJob = job;
    const onProgress = (items) => { job.preview = items; job.revision++; };
    const onUsage = (measured) => { job.usage = measured; job.revision++; };
    if (!list) {
      distilling = runDay(cfg, { language, day: lastScan ? lastScan.window.key : picked, signal: controller.signal, onProgress, onUsage })
        .then(async (res) => ({
          view: await today(),
          found: res.found,
          again: res.again,
          costUsd: res.costUsd,
          durationMs: res.durationMs ?? Math.max(0, Date.now() - job.startedAt),
          usage: res.usage || job.usage || null,
          days: 1,
          failed: [],
        }));
    } else {
      distilling = (async () => {
        let found = 0;
        let totalTokens = 0;
        let hasTokens = false;
        const failed = [];
        for (const day of list) {
          if (controller.signal.aborted) throw new Error("已取消");
          progress.day = day;
          progress.preview = []; progress.revision++;
          try {
            const res = await runDay(cfg, { language, day, signal: controller.signal, onProgress, onUsage });
            found += res.found;
            if (typeof res.usage?.total === "number") {
              totalTokens += res.usage.total;
              hasTokens = true;
            }
          } catch (err) {
            if (controller.signal.aborted || err.message === "已取消") throw err;
            failed.push({ day, error: err.message, code: err.code });
          }
          progress.done++;
          progress.preview = []; progress.revision++;
        }
        return {
          view: await today(),
          found,
          days: list.length,
          durationMs: Math.max(0, Date.now() - job.startedAt),
          usage: hasTokens ? { total: totalTokens } : null,
          failed,
        };
      })();
    }
    distilling = distilling.then((result) => {
      job.status = "succeeded"; job.done = job.total; job.preview = []; job.result = result;
      return result;
    }, (error) => {
      const cancelled = controller.signal.aborted || error?.message === "已取消";
      job.status = cancelled ? "cancelled" : "failed";
      job.error = cancelled ? "已取消" : error.message;
      job.code = cancelled ? "CANCELLED" : error.code;
      throw error;
    }).finally(() => {
      releaseLock();
      distilling = null;
      progress = null;
      if (jobAbort === controller) jobAbort = null;
    });
    return distilling;
  }

  function projectRetro(projectId, days) {
    if (distilling) return distilling;
    const releaseLock = require("./operations").acquireModelLock("project", String(projectId || ""));
    const controller = new AbortController();
    jobAbort = controller;
    progress = {
      id: require("crypto").randomUUID(),
      kind: "project",
      projectId: String(projectId || ""),
      days: Number(days) || 14,
      startedAt: Date.now(),
      status: "running",
      done: 0,
      total: 1,
      stage: "analyzing",
      chars: 0,
      usage: null,
      preview: [],
      revision: 0,
    };
    const job = progress;
    lastJob = job;
    const onProgress = (info) => {
      if (info && typeof info === "object") {
        job.stage = info.stage || job.stage;
        job.chars = info.chars || job.chars;
        job.revision++;
      }
    };
    const onUsage = (measured) => { job.usage = measured; job.revision++; };
    distilling = runProject(cfg, projectId, { language, days, signal: controller.signal, onProgress, onUsage })
      .then((result) => {
        job.status = "succeeded";
        job.done = 1;
        job.result = result;
        return result;
      }, (error) => {
        const cancelled = controller.signal.aborted || error?.message === "已取消";
        job.status = cancelled ? "cancelled" : "failed";
        job.error = cancelled ? "已取消" : error.message;
        job.code = cancelled ? "CANCELLED" : error.code;
        throw error;
      })
      .finally(() => {
        releaseLock();
        distilling = null;
        progress = null;
        if (jobAbort === controller) jobAbort = null;
      });
    return distilling;
  }

  // Counts of work per day for months that are over do not change; keep them.
  const pastMonths = new Map();

  // The timed rest and the look back that comes with it. Whatever hosts the
  // session calls `rest.tick()` now and then and is told when one falls due.
  const rest = createRest({
    getConfig: () => cfg,
    saveConfig: (patch) => {
      cfg = config.save(patch);
    },
    collect: (from, to) => dotjar.sessionsBetween(cfg, from, to),
    onDue: (status) => (options.onRestDue || (() => {}))(status),
    now: options.now,
    idle: options.idle,
  });

  const api = {
    get config() {
      return cfg;
    },
    today,
    distill,
    rest,
    usage: (day) => require("./runs").list(day || dayKey()),
    startDistill(days) {
      // Keep the writer registration alive for the entire background promise,
      // not just for the HTTP request that accepts the job.
      const task = require("./operations").run(() => distill(days));
      task.catch(() => {}); // error is available through jobStatus, never unhandled
      return { id: lastJob.id, kind: lastJob.kind || "day", startedAt: lastJob.startedAt };
    },
    startProjectRetro(projectId, days) {
      const task = require("./operations").run(() => projectRetro(projectId, days));
      task.catch(() => {});
      return { id: lastJob.id, kind: "project", projectId: lastJob.projectId, startedAt: lastJob.startedAt };
    },
    projectRetro,
    projects: (days) => projects.listProjects(cfg, { days }),
    projectDetail: (projectId, days) => projects.getProjectDetail(cfg, projectId, { days }),
    applyRulePatch: (projectId, patchId, opts) => projects.applyRulePatch(cfg, projectId, patchId, opts),
    undoRulePatch: (projectId, patchId) => projects.undoRulePatch(cfg, projectId, patchId),
    skipRulePatch: (projectId, patchId) => projects.skipRulePatch(cfg, projectId, patchId),
    saveProjectRetro(projectId, payload) {
      const res = projects.saveProjectSynthesis(cfg, projectId, payload);
      if (payload?.archive !== false) {
        libraryDirty = true;
        rebuildLibrary(true);
      }
      return res;
    },
    cancelJob(id) {
      if (!progress || (id && progress.id !== id)) return { cancelled: false };
      const activeId = progress.id;
      progress.status = "cancelled";
      if (jobAbort) jobAbort.abort();
      return { cancelled: true, id: activeId };
    },
    jobStatus(id) {
      if (!lastJob || (id && id !== lastJob.id)) return null;
      return { ...lastJob, preview: [...(lastJob.preview || [])] };
    },
    isDistilling: () => (progress ? { ...progress } : false),
    async calendar(month) {
      const now = new Date();
      const thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
      const cached = month < thisMonth ? pastMonths.get(month) : null;
      const result = await dotjar.calendar(cfg, month, new Date(), cached || null);
      if (month < thisMonth) pastMonths.set(month, result.activity);
      delete result.activity;
      return result;
    },

    keep(id, edits) {
      const res = ledger.keep(ledger.dayOf(id, dayKey()), id, config.depositDir(cfg), language, edits);
      taste.recordKeep(res.item, res.before);
      return afterEdit();
    },

    skip(id, reason) {
      const res = ledger.skip(ledger.dayOf(id, dayKey()), id, reason);
      taste.recordSkip(res.item, reason);
      return afterEdit(false);
    },

    rateItem(id, rating) {
      const res = ledger.rate(ledger.dayOf(id, dayKey()), id, rating);
      taste.recordRating(res.item, rating);
      libraryDirty = true;
      return afterEdit(false);
    },

    reviewNote(file, patch = {}) {
      if (typeof file !== "string" || !path.isAbsolute(file)) throw new Error("没有这个条目");
      const res = ledger.reviewKept(file, patch);
      if (res && "rating" in patch) taste.recordRating(res.item, patch.rating);
      libraryDirty = true;
      rebuildLibrary(true);
      return res ? { id: res.item.id, day: res.day, rating: res.item.rating || null, reviewedAt: res.item.reviewedAt || null } : { reviewedAt: Date.now() };
    },

    async reopen(id) {
      const { file } = ledger.reopen(ledger.dayOf(id, dayKey()), id);
      taste.recordReopen(id);
      if (file && fs.existsSync(file)) await Promise.resolve(discard(file)).catch(() => {});
      return afterEdit();
    },

    decideTerm(entryOrId, status = "kept") {
      const currentDayKey = lastScan ? lastScan.window.key : dayWindow(new Date(), cfg.dayStartHour).key;
      const dayEntries = (lastScan && lastScan.day && lastScan.day.lexicon) || ledger.loadDay(currentDayKey).lexicon || [];
      const base =
        typeof entryOrId === "string"
          ? dayEntries.find((t) => t.id === entryOrId) || taste.load().lexicon.find((t) => t.id === entryOrId)
          : entryOrId;
      if (!base) throw new Error("未找到对应的术语条目");
      const { entry } = taste.decideTerm(base, status, currentDayKey);
      ledger.setDayLexiconStatus(entry.day || currentDayKey, entry.id, entry.status);
      return afterEdit(true);
    },

    removeLexiconTerm(id) {
      const removed = taste.removeTerm(id);
      if (removed.day) ledger.setDayLexiconStatus(removed.day, removed.id, "open");
      libraryDirty = true;
      rebuildLibrary(true);
      return removed;
    },

    restoreLexiconTerm(snapshot) {
      const restored = taste.restoreTerm(snapshot);
      if (restored.day) ledger.setDayLexiconStatus(restored.day, restored.id, restored.status);
      libraryDirty = true;
      rebuildLibrary(true);
      return true;
    },

    taste() {
      const profile = taste.load();
      return { ...profile, summary: taste.summary(profile) };
    },

    async saveTaste(patch) {
      const profile = taste.updateProfile(patch || {});
      if (patch && (patch.removeTermId || patch.flipTermId)) {
        libraryDirty = true;
        rebuildLibrary(true);
      }
      const view = lastScan ? present(dotjar.view(cfg, { ...lastScan, day: ledger.loadDay(lastScan.window.key) })) : await today();
      return { profile: { ...profile, summary: taste.summary(profile) }, view };
    },

    // Add text from anywhere to today's material.
    capture(text, from) {
      if (!text || !String(text).trim()) throw new Error("没有可存的文字");
      dotjar.capture(String(text), { from }, cfg);
      return today();
    },

    setDepositDir(dir) {
      const target = config.expandHome(String(dir || "").trim());
      if (!target || !path.isAbsolute(target)) throw new Error("请填写完整的文件夹路径，例如 ~/笔记/收件箱");
      require("./instance").assertWrite(target);
      fs.mkdirSync(target, { recursive: true });
      cfg = config.save({ depositDir: target });
      rebuildLibrary();
      return lastScan ? dotjar.view(cfg, lastScan) : today();
    },

    library: () => {
      const file = rebuildLibrary();
      if (!file) throw new Error("汇总页没能生成");
      return file;
    },

    // Out of the library. A kept note is set aside in dotjar's trash and its
    // candidate counts as passed over; something an agent wrote is only no
    // longer listed, its file untouched. Returns what puts it back.
    removeFromLibrary(file) {
      require("./instance").assertWrite(file);
      if (typeof file !== "string" || !path.isAbsolute(file)) throw new Error("没有这个条目");
      const kept = ledger.findKept(file);
      const inStore = path.dirname(file) === config.depositDir(cfg) && /\.(md|markdown)$/i.test(file);
      if (kept || inStore) {
        if (!fs.existsSync(file)) throw new Error("这篇笔记已经不在了");
        const setAside = moveToDotjarTrash(file);
        if (kept) {
          const item = ledger.loadDay(kept.day).items.find((i) => i.id === kept.id);
          ledger.markRemoved(kept.day, kept.id, setAside);
          if (item) taste.recordRemovedFromJar(item);
        }
        rebuildLibrary();
        return { file, setAside, ...(kept || {}) };
      }
      ledger.setHidden(file, true);
      rebuildLibrary();
      return { file, hidden: true };
    },

    restoreToLibrary(undo) {
      if (undo?.file) require("./instance").assertWrite(undo.file);
      if (!undo || typeof undo.file !== "string") throw new Error("没有可撤销的");
      if (undo.hidden) {
        ledger.setHidden(undo.file, false);
      } else {
        const trash = path.join(config.dataDir(), "trash");
        const from = String(undo.setAside || "");
        if (path.dirname(from) !== trash || !fs.existsSync(from)) throw new Error("放回去的那篇已经找不到了");
        if (path.dirname(undo.file) !== config.depositDir(cfg) || fs.existsSync(undo.file)) throw new Error("原来的位置已经有别的文件了");
        fs.renameSync(from, undo.file);
        if (undo.day && undo.id) ledger.markRestored(undo.day, undo.id, undo.file);
      }
      rebuildLibrary();
      return true;
    },

    // A cheap summary for a desktop companion that asks every minute or so:
    // read from today's ledger, no rescanning of transcripts.
    pulse() {
      // The real today, whatever day the page happens to be showing.
      const key = dayWindow(new Date(), cfg.dayStartHour).key;
      const day = ledger.loadDay(key);
      const own = day.items;
      const count = (status) => own.filter((i) => i.status === status).length;
      const dots = own.filter((i) => i.status !== "skipped").map((i) => ({ id: i.id, kind: i.kind, status: i.status }));
      const view = lastScan && lastScan.window.key === key ? dotjar.view(cfg, lastScan) : null;
      return {
        day: key,
        distilledAt: day.distilledAt || null,
        dots,
        open: count("open") + ledger.backlog(key).length,
        kept: count("kept"),
        turnsSince: view ? view.turnsSince : 0,
        distilling: progress ? { ...progress } : false,
      };
    },

    get language() {
      return language;
    },
    // Which engine goes through the day, and which others could.
    engine() {
      const engine = resolveEngine(cfg);
      const engineModel =
        engine === "neon-cli"
          ? cfg.neonModel || "gemini-4-neon-high"
          : engine === "openai"
            ? cfg.api.model || ""
            : "";
      return { engine, configuredEngine: cfg.engine, neonModel: cfg.neonModel || "gemini-4-neon-high", engineModel, engines: engines(cfg) };
    },

    setEngine(id, model) {
      const target = id === "neon" ? "neon-cli" : id;
      if (target === "auto") {
        const patch = { engine: "auto" };
        if (typeof model === "string" && model.trim()) patch.neonModel = model.trim();
        cfg = config.save(patch);
        return this.engine();
      }
      const choice = engines(cfg).find((e) => e.id === target);
      if (!choice) throw new Error("没有这个选项");
      if (!choice.available) {
        const cmdName = target === "neon-cli" ? "agy" : target === "codex-cli" ? "codex" : "claude";
        throw new Error(target === "openai" ? "模型接口还没配置" : `这台机器上没找到 ${cmdName} 命令`);
      }
      const patch = { engine: target };
      if (target === "neon-cli" && typeof model === "string" && model.trim()) patch.neonModel = model.trim();
      cfg = config.save(patch);
      return this.engine();
    },

    settings() {
      return {
        engine: cfg.engine,
        neonModel: cfg.neonModel || "gemini-4-neon-high",
        model: cfg.model || "sonnet",
        codexModel: cfg.codexModel || "",
        codexEffort: cfg.codexEffort || "low",
        api: {
          baseUrl: cfg.api?.baseUrl || "",
          model: cfg.api?.model || "",
          apiKeyEnv: cfg.api?.apiKeyEnv || "",
          hasApiKey: Boolean(cfg.api?.apiKey),
        },
        depositDir: config.tildify(config.depositDir(cfg)),
        noteDirs: (cfg.noteDirs || []).map(config.tildify),
        dayStartHour: cfg.dayStartHour,
        language: cfg.language || "auto",
        wording: words.names.includes(cfg.wording) ? cfg.wording : words.DEFAULT,
        wordings: words.names,
        theme: cfg.theme || "dark",
        fontFamily: cfg.fontFamily || "sans",
        fontScale: cfg.fontScale || 100,
        engines: engines(cfg),
      };
    },

    saveSettings(patch = {}) {
      if (!patch || typeof patch !== "object") throw new Error("无效的设置项");
      const next = {};
      if ("engine" in patch) {
        const eng = patch.engine === "neon" ? "neon-cli" : patch.engine;
        if (!["auto", "neon-cli", "claude-cli", "codex-cli", "openai"].includes(eng)) throw new Error("无效的模型引擎");
        next.engine = eng;
      }
      if (typeof patch.neonModel === "string") next.neonModel = patch.neonModel.trim() || "gemini-4-neon-high";
      if (typeof patch.model === "string") next.model = patch.model.trim() || "sonnet";
      if (typeof patch.codexModel === "string") next.codexModel = patch.codexModel.trim();
      if ("codexEffort" in patch && ["low", "medium", "high"].includes(patch.codexEffort)) next.codexEffort = patch.codexEffort;
      if (patch.api && typeof patch.api === "object") {
        const api = {
          baseUrl: typeof patch.api.baseUrl === "string" ? patch.api.baseUrl.trim() : cfg.api?.baseUrl || "",
          model: typeof patch.api.model === "string" ? patch.api.model.trim() : cfg.api?.model || "",
          apiKeyEnv: typeof patch.api.apiKeyEnv === "string" ? patch.api.apiKeyEnv.trim() : cfg.api?.apiKeyEnv || "",
          apiKey: cfg.api?.apiKey || "",
        };
        if (patch.api.clearApiKey === true) api.apiKey = "";
        else if (typeof patch.api.apiKey === "string" && patch.api.apiKey.trim()) api.apiKey = patch.api.apiKey.trim();
        next.api = api;
      }
      if (typeof patch.depositDir === "string" && patch.depositDir.trim()) {
        const target = config.expandHome(patch.depositDir.trim());
        if (!path.isAbsolute(target)) throw new Error("请填写完整的文件夹路径，例如 ~/笔记/收件箱");
        require("./instance").assertWrite(target);
        fs.mkdirSync(target, { recursive: true });
        next.depositDir = target;
      }
      if (Array.isArray(patch.noteDirs)) {
        next.noteDirs = patch.noteDirs
          .map((d) => config.expandHome(String(d || "").trim()))
          .filter((d) => d && path.isAbsolute(d));
      }
      if ("dayStartHour" in patch) {
        const h = Number(patch.dayStartHour);
        if (!Number.isInteger(h) || h < 0 || h > 23) throw new Error("作息切天时间需要是 0 到 23 之间的整数");
        next.dayStartHour = h;
      }
      if ("language" in patch && ["auto", "zh", "en"].includes(patch.language)) {
        next.language = patch.language;
      }
      if (typeof patch.wording === "string" && words.names.includes(patch.wording)) {
        next.wording = patch.wording;
      }
      if (typeof patch.theme === "string" && ["auto", "dark", "light"].includes(patch.theme)) {
        next.theme = patch.theme;
      }
      if (typeof patch.fontFamily === "string" && ["sans", "kai", "serif", "mono"].includes(patch.fontFamily)) {
        next.fontFamily = patch.fontFamily;
      }
      if ("fontScale" in patch) {
        const sc = Math.round(Number(patch.fontScale));
        if (Number.isFinite(sc)) next.fontScale = Math.min(135, Math.max(85, sc));
      }
      cfg = config.save(next);
      language = options.language || config.resolveLanguage(cfg);
      libraryDirty = true;
      return {
        settings: this.settings(),
        meta: {
          ...this.engine(),
          wording: cfg.wording,
          language: cfg.language,
          theme: cfg.theme,
          fontFamily: cfg.fontFamily,
          fontScale: cfg.fontScale,
        },
      };
    },
  };
  const operations = require("./operations");
  operations.wrap(rest, ["tick", "start", "skip", "snooze", "done", "set"]);
  return operations.wrap(api, [
    "today",
    "distill",
    "projectRetro",
    "applyRulePatch",
    "undoRulePatch",
    "skipRulePatch",
    "saveProjectRetro",
    "keep",
    "rateItem",
    "reviewNote",
    "skip",
    "reopen",
    "capture",
    "setDepositDir",
    "library",
    "removeFromLibrary",
    "restoreToLibrary",
    "setEngine",
    "saveSettings",
  ]);
}

// Outside the desktop shell there is no system trash to hand a file to, so
// an undone note is set aside in the data folder instead.
function moveToDotjarTrash(file) {
  const dir = path.join(config.dataDir(), "trash");
  fs.mkdirSync(dir, { recursive: true });
  let target = path.join(dir, path.basename(file));
  for (let n = 2; fs.existsSync(target); n++) target = path.join(dir, `${path.basename(file, ".md")} ${n}.md`);
  fs.renameSync(file, target);
  return target;
}

module.exports = { createSession, moveToDotjarTrash };
