"use strict";

// Visual in-app Settings dialog so users never need to hand-edit config.json
// to configure an OpenAI-compatible endpoint, knowledge base note folders,
// workday start hour, language, or Chinese wording set.

(function (root) {
  function open(api, options = {}) {
    if (!api || !api.settings) return;
    const zh = () => document.documentElement.lang !== "en";
    const say = (cn, en) => (zh() ? cn : en);
    const prevFocus = document.activeElement;

    const dialog = document.createElement("dialog");
    dialog.className = "update-dialog settings-dialog";
    dialog.setAttribute("aria-labelledby", "settings-heading");

    const esc = (s) =>
      String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

    dialog.innerHTML = `<button class="update-action update-close" type="button" data-close>${esc(say("关闭", "Close"))}</button>
      <h2 id="settings-heading">${esc(say("偏好与模型设置", "Preferences & model settings"))}</h2>
      <div class="settings-body"><p class="update-muted">${esc(say("正在读取配置…", "Loading settings…"))}</p></div>`;

    const close = () => dialog.close();
    dialog.addEventListener("close", () => {
      dialog.remove();
      if (prevFocus && prevFocus.isConnected) prevFocus.focus();
    });
    dialog.addEventListener("keydown", (e) => e.stopPropagation());
    dialog.addEventListener("click", (e) => {
      if (e.target.closest("[data-close]")) return close();
      if (e.target === dialog) {
        const r = dialog.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close();
      }
    });

    document.body.appendChild(dialog);
    dialog.showModal();

    api
      .settings()
      .then((s) => renderForm(s))
      .catch((err) => {
        dialog.querySelector(".settings-body").innerHTML = `<p class="update-error">${esc(err.message || String(err))}</p>`;
      });

    function renderForm(s) {
      const body = dialog.querySelector(".settings-body");
      const neonAvail = (s.engines || []).find((e) => e.id === "neon-cli")?.available;
      const claudeAvail = (s.engines || []).find((e) => e.id === "claude-cli")?.available;
      const codexAvail = (s.engines || []).find((e) => e.id === "codex-cli")?.available;
      const neonModel = s.neonModel || "gemini-4-neon-high";
      const neonPresets = [
        ["gemini-4-neon-high", "Gemini 4 Neon (High · Default)"],
        ["gemini-4-neon-xhigh", "Gemini 4 Neon (XHigh)"],
        ["gemini-4-neon-medium", "Gemini 4 Neon (Medium)"],
        ["gemini-4-neon-low", "Gemini 4 Neon (Low)"],
      ];
      if (!neonPresets.some(([id]) => id === neonModel)) neonPresets.unshift([neonModel, neonModel]);
      body.innerHTML = `
        <form class="settings-form">
          <div class="sf-row">
            <label class="sf-label">${esc(say("提炼与复盘引擎", "Analysis engine"))}
              <select name="engine" class="sf-input">
                <option value="auto"${s.engine === "auto" ? " selected" : ""}>${esc(say("自动选择（默认优先 Neon）", "Auto (prefers Neon by default)"))}</option>
                <option value="neon-cli"${s.engine === "neon-cli" ? " selected" : ""}>Neon · Gemini 4 ${neonAvail ? `✓ ${say("（默认推荐）", "(Recommended)")}` : say("（未检测到 agy）", "(agy not found)")}</option>
                <option value="claude-cli"${s.engine === "claude-cli" ? " selected" : ""}>Claude CLI ${claudeAvail ? "✓" : say("（未检测到）", "(not found)")}</option>
                <option value="codex-cli"${s.engine === "codex-cli" ? " selected" : ""}>Codex CLI ${codexAvail ? "✓" : say("（未检测到）", "(not found)")}</option>
                <option value="openai"${s.engine === "openai" ? " selected" : ""}>${esc(say("OpenAI 兼容接口（方舟 / DeepSeek / 网关 / Ollama）", "OpenAI-compatible API"))}</option>
              </select>
            </label>
            <label class="sf-label">${esc(say("Neon 模型档位 (agy --model)", "Neon model tier (agy --model)"))}
              <select name="neonModel" class="sf-input">
                ${neonPresets.map(([id, label]) => `<option value="${esc(id)}"${id === neonModel ? " selected" : ""}>${esc(label)}</option>`).join("")}
              </select>
            </label>
          </div>

          <div class="sf-row">
            <label class="sf-label">Claude --model
              <input name="model" class="sf-input" type="text" value="${esc(s.model || "sonnet")}" placeholder="sonnet / opus">
            </label>
            <label class="sf-label">${esc(say("Codex 模型与思考强度", "Codex model & effort"))}
              <div class="sf-inline">
                <input name="codexModel" class="sf-input" type="text" value="${esc(s.codexModel || "")}" placeholder="${esc(say("留空用默认", "default"))}">
                <select name="codexEffort" class="sf-input sf-narrow">
                  <option value="low"${s.codexEffort === "low" ? " selected" : ""}>low</option>
                  <option value="medium"${s.codexEffort === "medium" ? " selected" : ""}>medium</option>
                  <option value="high"${s.codexEffort === "high" ? " selected" : ""}>high</option>
                </select>
              </div>
            </label>
          </div>

          <fieldset class="sf-fieldset">
            <legend>${esc(say("OpenAI 兼容接口配置", "OpenAI-compatible endpoint"))}</legend>
            <label class="sf-label">Base URL
              <input name="apiBaseUrl" class="sf-input" type="url" value="${esc(s.api?.baseUrl || "")}" placeholder="https://ark.cn-beijing.volces.com/api/v3">
            </label>
            <div class="sf-row">
              <label class="sf-label">${esc(say("模型 / 接入点 ID", "Model ID"))}
                <input name="apiModel" class="sf-input" type="text" value="${esc(s.api?.model || "")}" placeholder="deepseek-v3 / gpt-4.1">
              </label>
              <label class="sf-label">${esc(say("环境变量名（推荐）", "API key env var"))}
                <input name="apiKeyEnv" class="sf-input" type="text" value="${esc(s.api?.apiKeyEnv || "")}" placeholder="OPENAI_API_KEY">
              </label>
            </div>
            <label class="sf-label">${esc(say("或直接保存 API Key（0600 本地文件权限）", "Or direct API key (0600 local file)"))}
              <input name="apiKey" class="sf-input" type="password" autocomplete="off" placeholder="${esc(s.api?.hasApiKey ? say("已保存密钥（留空保持不变）", "Saved (leave blank to keep)") : "sk-...")}">
            </label>
            ${s.api?.hasApiKey ? `<label class="sf-check"><input type="checkbox" name="clearApiKey"> ${esc(say("清除已保存的明文密钥", "Clear stored API key"))}</label>` : ""}
          </fieldset>

          <div class="sf-group">
            <label class="sf-label">${esc(say("复盘与笔记归档目录", "Folder for saved retrospectives & notes"))}
              <input name="depositDir" class="sf-input" type="text" value="${esc(s.depositDir || "")}" placeholder="~/.dotjar/deposits">
            </label>
            <label class="sf-label">${esc(say("既有知识库目录（每行一个，用于匹配专题笔记与识别 Agent 写入）", "Existing knowledge base folders (one per line)"))}
              <textarea name="noteDirs" class="sf-input sf-textarea" rows="2" placeholder="~/Documents/notes">${esc((s.noteDirs || []).join("\n"))}</textarea>
            </label>
          </div>

          <div class="sf-row">
            <label class="sf-label">${esc(say("作息切天时间（0–23 点）", "Workday rollover hour"))}
              <input name="dayStartHour" class="sf-input" type="number" min="0" max="23" value="${Number(s.dayStartHour ?? 4)}">
            </label>
            <label class="sf-label">${esc(say("界面语言", "Language"))}
              <select name="language" class="sf-input">
                <option value="auto"${s.language === "auto" ? " selected" : ""}>${esc(say("跟随系统", "System"))}</option>
                <option value="zh"${s.language === "zh" ? " selected" : ""}>中文</option>
                <option value="en"${s.language === "en" ? " selected" : ""}>English</option>
              </select>
            </label>
            <label class="sf-label">${esc(say("中文界面词组", "Chinese wording"))}
              <select name="wording" class="sf-input">
                ${(s.wordings || ["提炼"]).map((w) => `<option value="${esc(w)}"${w === s.wording ? " selected" : ""}>${esc(w)}</option>`).join("")}
              </select>
            </label>
          </div>

          <div class="sf-row">
            <label class="sf-label">${esc(say("外观配色", "Appearance"))}
              <select name="theme" class="sf-input">
                ${[
                  ["dark", say("深色（深空靛蓝）", "Dark (Sapphire)")],
                  ["light", say("浅色（Codex 纸白）", "Light (Codex Paper)")],
                  ["auto", say("跟随系统", "Follow system")],
                ]
                  .map(([val, lbl]) => `<option value="${val}"${(s.theme || "dark") === val ? " selected" : ""}>${esc(lbl)}</option>`)
                  .join("")}
              </select>
            </label>
            <label class="sf-label">${esc(say("阅读字体", "Reading font"))}
              <select name="fontFamily" class="sf-input">
                ${[
                  ["sans", say("清晰黑体", "System Sans")],
                  ["kai", say("霞鹜文楷", "WenKai Script")],
                  ["serif", say("书卷宋体", "Editorial Serif")],
                  ["mono", say("极客等宽", "Code Mono")],
                ]
                  .map(([val, lbl]) => `<option value="${val}"${(s.fontFamily || "sans") === val ? " selected" : ""}>${esc(lbl)}</option>`)
                  .join("")}
              </select>
            </label>
            <label class="sf-label">${esc(say("字号大小（85%–135%）", "Text size (85%–135%)"))}
              <input name="fontScale" class="sf-input" type="number" min="85" max="135" step="5" value="${Number(s.fontScale ?? 100)}">
            </label>
          </div>

          <p class="sf-error update-error" hidden></p>
          <div class="update-actions">
            <button class="btn primary" type="submit">${esc(say("保存设置", "Save settings"))}</button>
            <button class="update-action" type="button" data-close>${esc(say("取消", "Cancel"))}</button>
          </div>
        </form>`;

      const form = body.querySelector("form");
      const errNode = body.querySelector(".sf-error");
      form.addEventListener("submit", async (e) => {
        e.preventDefault();
        errNode.hidden = true;
        const fd = new FormData(form);
        const submitBtn = form.querySelector('button[type="submit"]');
        submitBtn.disabled = true;
        try {
          const noteDirs = String(fd.get("noteDirs") || "")
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean);
          const res = await api.saveSettings({
            engine: fd.get("engine"),
            neonModel: fd.get("neonModel"),
            model: fd.get("model"),
            codexModel: fd.get("codexModel"),
            codexEffort: fd.get("codexEffort"),
            api: {
              baseUrl: fd.get("apiBaseUrl"),
              model: fd.get("apiModel"),
              apiKeyEnv: fd.get("apiKeyEnv"),
              apiKey: String(fd.get("apiKey") || ""),
              clearApiKey: fd.get("clearApiKey") === "on",
            },
            depositDir: fd.get("depositDir"),
            noteDirs,
            dayStartHour: Number(fd.get("dayStartHour")),
            language: fd.get("language"),
            wording: fd.get("wording"),
            theme: fd.get("theme"),
            fontFamily: fd.get("fontFamily"),
            fontScale: Number(fd.get("fontScale")),
          });
          close();
          if (options.onSaved) options.onSaved(res);
        } catch (err) {
          errNode.textContent = err.message || String(err);
          errNode.hidden = false;
        } finally {
          submitBtn.disabled = false;
        }
      });
    }
  }

  const mod = { open };
  if (typeof module !== "undefined" && module.exports) module.exports = mod;
  else root.DotjarSettings = mod;
})(typeof window !== "undefined" ? window : globalThis);
