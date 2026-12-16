"use strict";

const { contextBridge, ipcRenderer } = require("electron");

async function call(channel, ...args) {
  const res = await ipcRenderer.invoke(channel, ...args);
  if (res && res.ok) return res.value;
  const err = new Error((res && res.error) || "出错了");
  err.code = res && res.code;
  throw err;
}

// Not `dotjar`: the page has an element with that id, and ids become window
// properties, which would shadow or be mistaken for the bridge.
contextBridge.exposeInMainWorld("dotjarBridge", {
  demo: process.argv.includes("--dotjar-demo"),
  meta: () => call("dotjar:meta"),
  updateStatus: () => call("dotjar:update-status"),
  updateCheck: () => call("dotjar:update-check"),
  updateInstall: (version) => call("dotjar:update-install", version),
  updatePreferences: (patch) => call("dotjar:update-preferences", patch),
  today: (daysBack) => call("dotjar:today", daysBack),
  distill: (days) => call("dotjar:distill", days),
  calendar: (month) => call("dotjar:calendar", month),
  usage: (day) => call("dotjar:usage", day),
  startDistill: (days) => call("dotjar:start-distill", days),
  startProjectRetro: (projectId, days) => call("dotjar:start-project-retro", projectId, days),
  projectRetro: (projectId, days) => call("dotjar:project-retro", projectId, days),
  projects: (days) => call("dotjar:projects", days),
  projectDetail: (projectId, days) => call("dotjar:project-detail", projectId, days),
  applyRulePatch: (projectId, patchId, opts) => call("dotjar:apply-rule-patch", projectId, patchId, opts),
  undoRulePatch: (projectId, patchId) => call("dotjar:undo-rule-patch", projectId, patchId),
  skipRulePatch: (projectId, patchId) => call("dotjar:skip-rule-patch", projectId, patchId),
  saveProjectRetro: (projectId, payload) => call("dotjar:save-project-retro", projectId, payload),
  cancelJob: (id) => call("dotjar:cancel-job", id),
  jobStatus: (id) => call("dotjar:job-status", id),
  distilling: () => call("dotjar:distilling"),
  setEngine: (id, model) => call("dotjar:set-engine", id, model),
  settings: () => call("dotjar:settings"),
  saveSettings: (patch) => call("dotjar:save-settings", patch),
  rest: (beat) => call("dotjar:rest", beat),
  restRecap: () => call("dotjar:rest-recap"),
  restStart: () => call("dotjar:rest-start"),
  restSkip: () => call("dotjar:rest-skip"),
  restSnooze: () => call("dotjar:rest-snooze"),
  restDone: () => call("dotjar:rest-done"),
  setRest: (patch) => call("dotjar:set-rest", patch),
  keep: (id, edits) => call("dotjar:keep", id, edits),
  rateItem: (id, rating) => call("dotjar:rate-item", id, rating),
  skip: (id, reason) => call("dotjar:skip", id, reason),
  reopen: (id) => call("dotjar:reopen", id),
  decideTerm: (entryOrId, status) => call("dotjar:decide-term", entryOrId, status),
  removeLexiconTerm: (id) => call("dotjar:remove-lexicon-term", id),
  restoreLexiconTerm: (snapshot) => call("dotjar:restore-lexicon-term", snapshot),
  taste: () => call("dotjar:taste"),
  saveTaste: (patch) => call("dotjar:save-taste", patch),
  copy: (text) => call("dotjar:copy", text),
  paste: () => call("dotjar:paste"),
  chooseDepositDir: () => call("dotjar:choose-deposit-dir"),
  reveal: (file) => call("dotjar:reveal", file),
  library: (anchor) => call("dotjar:library", anchor),
  hide: () => call("dotjar:hide"),
  onShown: (fn) => ipcRenderer.on("dotjar:shown", () => fn()),
  onCaptured: (fn) => ipcRenderer.on("dotjar:captured", () => fn()),
});
