"use strict";

// When the page is served by the local web server (`dotjar web`), this is
// what answers it: the same calls the desktop shell's preload provides, sent
// over HTTP. In the desktop app, or opened as a plain file, it does nothing.

(function () {
  if (window.dotjarBridge || !/^https?:$/.test(location.protocol)) return;
  // `?demo` asks for the made-up day even when served: a look at what a full
  // day is like before there is one of your own.
  if (new URLSearchParams(location.search).has("demo")) return;

  // The page sets its language on <html>; these few messages follow it.
  const say = (zh, en) => (document.documentElement.lang === "en" ? en : zh);

  async function call(name, ...args) {
    const controller = new AbortController();
    const timeout = name === "restRecap" ? 20000 : name === "rest" ? 5000 : 0;
    const timer = timeout ? setTimeout(() => controller.abort(), timeout) : null;
    const res = await fetch(`/api/${name}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-dotjar": "1" },
      body: JSON.stringify({ args }),
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));
    let data;
    try {
      data = await res.json();
    } catch {
      throw new Error(
        res.status === 403
          ? say("这个页面的授权失效了，在终端再运行一次 dotjar", "This page is no longer authorized. Run dotjar again in a terminal.")
          : say(`本机的 dotjar 服务没回应（${res.status}）`, `The local dotjar server did not answer (${res.status}).`)
      );
    }
    if (data.ok) return data.value;
    const err = new Error(data.error || "出错了");
    err.code = data.code;
    throw err;
  }

  window.dotjarBridge = {
    demo: false,
    web: true,
    meta: () => call("meta"),
    updateStatus: () => call("updateStatus"),
    updateCheck: () => call("updateCheck"),
    updateInstall: (version) => call("updateInstall", version),
    updatePreferences: (patch) => call("updatePreferences", patch),
    today: (daysBack) => call("today", daysBack),
    distill: (days) => call("distill", days),
    calendar: (month) => call("calendar", month),
    usage: (day) => call("usage", day),
    startDistill: (days) => call("startDistill", days),
    startProjectRetro: (projectId, days) => call("startProjectRetro", projectId, days),
    projectRetro: (projectId, days) => call("projectRetro", projectId, days),
    projects: (days) => call("projects", days),
    projectDetail: (projectId, days) => call("projectDetail", projectId, days),
    applyRulePatch: (projectId, patchId, opts) => call("applyRulePatch", projectId, patchId, opts),
    undoRulePatch: (projectId, patchId) => call("undoRulePatch", projectId, patchId),
    skipRulePatch: (projectId, patchId) => call("skipRulePatch", projectId, patchId),
    saveProjectRetro: (projectId, payload) => call("saveProjectRetro", projectId, payload),
    cancelJob: (id) => call("cancelJob", id),
    jobStatus: (id) => call("jobStatus", id),
    distilling: () => call("distilling"),
    setEngine: (id, model) => call("setEngine", id, model),
    settings: () => call("settings"),
    saveSettings: (patch) => call("saveSettings", patch),
    restart: () => call("restart"),
    rest: (beat) => call("rest", beat),
    restRecap: () => call("restRecap"),
    restStart: () => call("restStart"),
    restSkip: () => call("restSkip"),
    restSnooze: () => call("restSnooze"),
    restDone: () => call("restDone"),
    setRest: (patch) => call("setRest", patch),
    keep: (id, edits) => call("keep", id, edits),
    rateItem: (id, rating) => call("rateItem", id, rating),
    skip: (id, reason) => call("skip", id, reason),
    reopen: (id) => call("reopen", id),
    decideTerm: (entryOrId, status) => call("decideTerm", entryOrId, status),
    removeLexiconTerm: (id) => call("removeLexiconTerm", id),
    restoreLexiconTerm: (snapshot) => call("restoreLexiconTerm", snapshot),
    taste: () => call("taste"),
    saveTaste: (patch) => call("saveTaste", patch),
    copy: (text) => navigator.clipboard.writeText(text),
    // The browser owns the clipboard here, so the page reads it and hands the text over.
    paste: async () => {
      let text = "";
      try {
        text = await navigator.clipboard.readText();
      } catch {
        throw new Error(say("浏览器没允许读剪贴板", "The browser did not allow reading the clipboard."));
      }
      if (!text.trim()) throw new Error(say("剪贴板里没有文字", "The clipboard has no text."));
      return call("capture", text);
    },
    chooseDepositDir: async (current) => {
      const dir = window.prompt(say("笔记存到哪个文件夹？填完整路径", "Folder for kept notes (full path)"), current || "");
      if (dir == null || !dir.trim()) return null;
      return call("setDepositDir", dir.trim());
    },
    reveal: (file) => call("reveal", file),
    library: async (anchor) => {
      window.open(`/library${anchor ? `#${encodeURIComponent(anchor)}` : ""}`, "_blank", "noopener");
      return true;
    },
    hide: async () => true,
    // A tab has no "shown" event from a shell; coming back to it is the cue.
    onShown: (fn) =>
      document.addEventListener("visibilitychange", () => {
        if (!document.hidden) fn();
      }),
    onCaptured: () => {},
  };
})();
