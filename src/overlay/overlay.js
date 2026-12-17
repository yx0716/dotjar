"use strict";

(function () {
  const { render: renderMarkdown, renderCard: renderCardMarkdown, escapeHtml: esc } = window.DotjarMarkdown;

  // `window.dotjarBridge` comes from the desktop shell's preload script, or
  // from web-bridge.js when the page is served by `dotjar web`. In demo mode,
  // or opened as a plain file, a made-up day stands in for it.
  const host = window.dotjarBridge;
  const api = host && !host.demo ? host : window.DotjarDemo.createBridge(host);
  const inBrowser = Boolean(host && host.web);
  // The page is its own surface, sky and all, whenever it is not laid over a
  // desktop: served to a browser, or opened as a plain file.
  const ownSurface = inBrowser || !host;
  if (host && host.demo) document.body.classList.add("demo");
  if (ownSurface) document.body.classList.add("web");

  const $ = (id) => document.getElementById(id);
  const el = {
    date: $("date"),
    cal: $("cal"),
    tabs: $("tabs"),
    stage: $("stage"),
    status: $("status"),
    engine: $("pick-engine"),
    enginePop: $("engine-pop"),
    fontBtn: $("font-btn"),
    fontPop: $("font-pop"),
    themeBtn: $("toggle-theme"),
    lang: $("toggle-lang"),
    taste: $("open-taste"),
    settings: $("open-settings"),
    library: $("open-library"),
    close: $("put-away"),
    rest: $("rest"),
    restBtn: $("rest-btn"),
    restPop: $("rest-pop"),
  };

  // A four-pointed star about the origin, one unit from centre to tip.
  const STAR = window.DotjarGalaxy.STAR;
  // The jar that kept stars go into, a net for going through the day, a moon
  // for the rests, a spark for the analysis engine, a globe for language, and a gear for preferences.
  const JAR = `<svg class="ico" viewBox="0 0 20 20" aria-hidden="true"><rect x="2.6" y="3" width="14.8" height="3.4" rx="1"/><path d="M3.8 6.4h12.4v9.2a2 2 0 0 1-2 2H5.8a2 2 0 0 1-2-2z"/><path d="M7.6 10.2h4.8"/><path class="in s2" d="M10 12.2l1.4 1.5-1.4 1.5-1.4-1.5z"/></svg>`;
  const NET = `<svg class="ico" viewBox="0 0 18 18" aria-hidden="true"><path d="M2.4 3.4h13.2L10.6 9.4v4.6l-3.2 1.4V9.4z"/></svg>`;
  const MOON = `<svg class="ico" viewBox="0 0 20 20" aria-hidden="true"><path d="M16 12.4A7 7 0 0 1 7.6 4 7 7 0 1 0 16 12.4z"/></svg>`;
  const SPARK = `<svg class="ico is-spark" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2.2l1.6 5.1 5.2 1.7-5.2 1.7L10 15.8l-1.6-5.1-5.2-1.7 5.2-1.7z"/><circle cx="15.8" cy="4.4" r="1" class="in s2"/></svg>`;
  const GLOBE = `<svg class="ico" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7.2"/><path d="M2.9 10h14.2M10 2.8c2.1 2 3.2 4.4 3.2 7.2S12.1 15.2 10 17.2c-2.1-2-3.2-4.4-3.2-7.2S7.9 4.8 10 2.8z"/></svg>`;
  const SUN = `<svg class="ico" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="3.6"/><path d="M10 2.2v2.1M10 15.7v2.1M2.2 10h2.1M15.7 10h2.1M4.5 4.5l1.5 1.5M14 14l1.5 1.5M15.5 4.5L14 6M6 14l-1.5 1.5"/></svg>`;
  const TYPE_AA = `<svg class="ico" viewBox="0 0 20 20" aria-hidden="true"><path d="M2.6 15.5L6.8 4.8h1.1l4.2 10.7M4.1 11.8h6.4M14.2 8.8c1.6-.6 3.5 0 3.5 1.8v4.9M17.7 11.7c-2.3 0-4.2.5-4.2 2.1 0 1.2 1.1 1.8 2.4 1.7 1-.1 1.8-.8 1.8-1.8"/></svg>`;
  const TUNER = `<svg class="ico" viewBox="0 0 20 20" aria-hidden="true"><path d="M3 6h14M3 14h14"/><circle cx="7.5" cy="6" r="2.2" fill="var(--sky-mid)"/><circle cx="12.5" cy="14" r="2.2" fill="var(--sky-mid)"/></svg>`;
  const GEAR = `<svg class="ico" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="2.7"/><path d="M10 2.5v2M10 15.5v2M2.5 10h2M15.5 10h2M4.7 4.7l1.4 1.4M13.9 13.9l1.4 1.4M15.3 4.7l-1.4 1.4M6.1 13.9l-1.4 1.4"/><circle cx="10" cy="10" r="5.6"/></svg>`;

  const params = new URLSearchParams(location.search);
  const growthStore = window.DotjarGrowth.createStore(() => window.localStorage, `dotjar.growth.read.v1${!host || host.demo ? ".demo" : ""}`);
  let growthExpandedDay = null;
  let growthMoreDay = null;
  let overviewPage = { day: null, index: 0 };
  let growthBusy = false;
  const nativeRest = params.has("nativeRest") && window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.dotjarRest;
  const tellRestWindow = (message) => { if (nativeRest) nativeRest.postMessage(message); };
  // All the interface's text, in the language and wording in use. Until the
  // host says otherwise, the language is the browser's.
  let T = window.DotjarWords.copy(params.get("lang") || navigator.language, params.get("words"));
  const state = {
    view: null,
    meta: {
      engine: "neon-cli",
      neonModel: "gemini-4-neon-high",
      engineModel: "gemini-4-neon-high",
      engines: [],
      theme: params.get("theme") || "dark",
      fontFamily: params.get("font") || "sans",
      fontScale: Number(params.get("scale")) || 100,
      hotkey: "Alt+Shift+S",
      captureHotkey: "Alt+Shift+C",
      mac: true,
    },
    enginePop: false,
    fontPop: false,
    phase: "loading", // loading | ready | distilling
    error: null,
    errorCode: "",
    // today: the day at a glance · projects: cross-day campaign retro · open: candidates · settled: what is kept
    tab: ["projects", "open", "settled"].includes(params.get("view")) ? params.get("view") : "today",
    focusId: null,
    editingCardId: null,
    cardDrafts: new Map(), // itemId -> { title, payoff, draft }
    settledAgent: "all",
    toast: null, // { text, undoId, skipId }
    distillStart: 0,
    busy: false,
    pick: undefined, // a day to look at ("2026-10-12"); undefined: today, or whichever has work
    switching: false,
    // The calendar under the date: which month it shows, what it knows, what is ticked.
    cal: { open: false, month: "", data: null, loading: false, ticked: new Set() },
    job: null,
    projectJob: null,
    preview: [],
    batch: null, // { done, total, day } while picked days are being gone through
  };
  let ticker = null;
  let toastTimer = null;

  // ------------------------------------------------------------- helpers

  function keyLabel(accelerator) {
    const mac = state.meta.mac;
    return String(accelerator || "")
      .split("+")
      .map((k) => {
        if (k === "Alt") return mac ? "⌥" : "Alt+";
        if (k === "Shift") return mac ? "⇧" : "Shift+";
        if (k === "Command" || k === "Cmd" || k === "CommandOrControl" || k === "CmdOrCtrl") return mac ? "⌘" : "Ctrl+";
        if (k === "Control" || k === "Ctrl") return mac ? "⌃" : "Ctrl+";
        return k;
      })
      .join("");
  }

  // The engine's name as it sits inside a sentence. In Chinese it is spaced
  // where Latin meets Chinese and flush where Chinese meets Chinese.
  function engineInline() {
    const name = String(T.engineFull(state.meta.engine, state.meta.engineModel));
    if (T.lang !== "zh") return name;
    const cjk = /[\u4e00-\u9fff]/;
    return `${cjk.test(name[0] || "") ? "" : " "}${name}${cjk.test(name[name.length - 1] || "") ? "" : " "}`;
  }

  // What went wrong, in the interface's language where it is a known case.
  function errorText(err) {
    if (err && err.code === "DEMO_ONLY") return T.demoOnly;
    return (err && err.code && T.errors[err.code]) || (err && err.message) || String(err);
  }

  function hhmm(ts) {
    const d = new Date(ts);
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  }

  // Keep both ends of a long path: where it starts and the folder it ends in.
  function shortPath(p, max = 40) {
    const t = String(p || "");
    if (t.length <= max) return t;
    const tail = Math.floor(max * 0.62);
    return `${t.slice(0, max - tail - 1)}…${t.slice(-tail)}`;
  }

  function dayOffset(key, delta) {
    const [y, m, d] = key.split("-").map(Number);
    const date = new Date(y, m - 1, d + delta);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  }

  // Wrap each phrase so a line breaks at punctuation rather than mid-word.
  function phrased(title) {
    return String(title)
      .split(/(?<=[，、；：。！？,;:])/)
      .map((part) => `<span class="ph">${esc(part)}</span>`)
      .join("");
  }

  // Soften a leading conditional/context setup clause ("…时，", "一句…，", "When …,")
  // so the imperative punchline immediately stands out.
  function formatCardTitle(title) {
    const raw = String(title || "").trim();
    const m = /^([^，,]{4,20}[，,])\s*(.{5,})$/.exec(raw);
    if (m) {
      const [, setup, main] = m;
      const isCondition =
        /(?:[时后前下中里]|让\s*agent.*)[，,]$/.test(setup) ||
        /^(?:一句|遇到|面对|当|如果|若|When\s|If\s|After\s|Before\s|On\s)/i.test(setup);
      if (isCondition) {
        return `<span class="title-setup">${phrased(setup)}</span><span class="title-main">${phrased(main)}</span>`;
      }
    }
    return `<span class="title-main">${phrased(raw)}</span>`;
  }

  function candidates() {
    if (!state.view) return [];
    const known = new Set([...state.view.candidates, ...state.view.kept].map((item) => item.id));
    const preview = state.job?.day === state.view.day ? state.preview.filter((item) => !known.has(item.id)) : [];
    return [...state.view.candidates, ...preview];
  }

  function focused() {
    const list = candidates();
    return list.find((c) => c.id === state.focusId) || list[0] || null;
  }

  function settledRows() {
    const v = state.view;
    if (!v) return [];
    return [
      ...v.kept.map((k) => ({ id: k.id, kind: k.kind, title: k.title, where: T.mine, path: k.file, rating: k.rating || null, by: "you" })),
      ...v.settled.map((s) => {
        const agents = Array.isArray(s.agents) && s.agents.length ? s.agents : ["unknown"];
        const agentNames = Array.isArray(s.agentNames) && s.agentNames.length ? s.agentNames : [];
        return {
          by: "agent",
          kind: s.kind,
          title: s.title,
          where: (s.title !== s.name ? s.name : s.isNew ? T.rowNew : T.rowUpdated) + (s.more ? T.rowMore(s.more) : ""),
          path: s.path,
          agents,
          agentNames,
          trigger: s.trigger || "",
        };
      }),
    ];
  }

  function resolveEffectiveTheme(pref) {
    if (pref === "light" || pref === "dark") return pref;
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  }

  function applyTheme(themePref) {
    const pref = ["auto", "dark", "light"].includes(themePref) ? themePref : "dark";
    state.meta.theme = pref;
    const effective = resolveEffectiveTheme(pref);
    document.documentElement.dataset.theme = effective;
    const metaScheme = document.querySelector('meta[name="color-scheme"]');
    if (metaScheme) metaScheme.setAttribute("content", effective);
  }

  async function toggleTheme() {
    const current = resolveEffectiveTheme(state.meta.theme);
    const next = current === "light" ? "dark" : "light";
    applyTheme(next);
    paintSky();
    lastDrawn = "";
    renderBar();
    if (state.tab === "today" && state.view) renderOverview(state.view);
    try {
      if (window.localStorage) window.localStorage.setItem("dotjar.theme", next);
    } catch {}
    if (api.saveSettings) {
      try {
        await api.saveSettings({ theme: next });
      } catch (err) {
        toast(errorText(err));
      }
    }
  }

  function applyTypography(fontFamily, fontScale) {
    const fam = ["sans", "kai", "serif", "mono"].includes(fontFamily) ? fontFamily : "sans";
    const raw = Math.round(Number(fontScale) || 100);
    const sc = Math.min(135, Math.max(85, raw));
    state.meta.fontFamily = fam;
    state.meta.fontScale = sc;
    document.documentElement.dataset.font = fam;
    document.documentElement.style.setProperty("--font-scale", (sc / 100).toFixed(3));
  }

  function closeFontPop() {
    if (!state.fontPop) return;
    state.fontPop = false;
    if (el.fontPop) el.fontPop.hidden = true;
    if (el.fontBtn) el.fontBtn.setAttribute("aria-expanded", "false");
  }

  function renderFontPop() {
    if (!el.fontPop || !el.fontBtn) return;
    const fam = state.meta.fontFamily || "sans";
    const sc = state.meta.fontScale || 100;
    const isLight = resolveEffectiveTheme(state.meta.theme) === "light";
    el.fontBtn.innerHTML = `${GEAR}<span class="lbl">${esc(T.fontBtn)}</span><i class="chev"></i>`;
    el.fontBtn.title = T.fontHint;
    el.fontBtn.setAttribute("aria-label", T.fontHint);
    el.fontBtn.setAttribute("aria-expanded", String(Boolean(state.fontPop)));
    el.fontPop.hidden = !state.fontPop;
    if (!state.fontPop) return;
    el.fontPop.setAttribute("aria-label", T.fontTitle);
    const fams = T.fontFamilies || { sans: "Sans", kai: "Kai", serif: "Serif", mono: "Mono" };
    const canTaste = Boolean(api.taste && window.DotjarTaste);
    const canSet = Boolean(api.settings && window.DotjarSettings);
    const updBtn = document.querySelector(".update-tool");
    const rulesCount = (state.view && state.view.taste && state.view.taste.rulesCount) || 0;
    el.fontPop.innerHTML = `
      <div class="ep-title">${esc(T.themeLabel)}</div>
      <div class="prefs-quick-row">
        <button class="prefs-quick-btn" type="button" data-pref-act="theme">${isLight ? MOON : SUN}<span>${esc(
          isLight ? T.themeBtnDark : T.themeBtnLight
        )}</span></button>
        <button class="prefs-quick-btn" type="button" data-pref-act="lang">${GLOBE}<span>${esc(T.langToggle)}</span></button>
      </div>
      <div class="ep-title ep-sub">${esc(T.fontFamilyLabel)}</div>
      <div class="font-fam-grid">
        ${["sans", "kai", "serif", "mono"]
          .map(
            (id) =>
              `<button class="font-fam-btn is-${id}${fam === id ? " is-active" : ""}" type="button" data-set-font="${id}"><span>Aa</span><b>${esc(fams[id])}</b></button>`
          )
          .join("")}
      </div>
      <div class="ep-title ep-sub">${esc(T.fontScaleLabel)}</div>
      <div class="font-scale-bar">
        <button class="font-step-btn" type="button" data-step-scale="-5" aria-label="${esc(T.fontSmaller)}" ${sc <= 85 ? "disabled" : ""}>A-</button>
        <input class="font-scale-slider" type="range" min="85" max="135" step="5" value="${sc}" aria-label="${esc(T.fontScaleLabel)}">
        <button class="font-step-btn" type="button" data-step-scale="5" aria-label="${esc(T.fontLarger)}" ${sc >= 135 ? "disabled" : ""}>A+</button>
        <button class="font-reset-btn" type="button" data-reset-scale="100" title="${esc(T.fontReset)}">${sc}%</button>
      </div>
      ${
        canTaste || canSet || updBtn
          ? `<div class="ep-title ep-sub">${esc(T.prefsMoreLabel)}</div>
             <div class="prefs-menu-list">
               ${
                 canTaste
                   ? `<button class="prefs-menu-item" type="button" data-pref-act="taste">${TUNER}<span>${esc(T.tasteBtn(0))}</span>${
                       rulesCount ? `<b class="taste-count">${rulesCount}</b>` : ""
                     }</button>`
                   : ""
               }
               ${canSet ? `<button class="prefs-menu-item" type="button" data-pref-act="settings">${GEAR}<span>${esc(T.settingsBtn)}</span></button>` : ""}
               ${
                 updBtn
                   ? `<button class="prefs-menu-item" type="button" data-pref-act="updates">${SPARK}<span>${esc(T.prefsUpdatesBtn)}</span>${
                       updBtn.classList.contains("is-alert") ? `<b class="taste-count">${esc(updBtn.textContent)}</b>` : ""
                     }</button>`
                   : ""
               }
             </div>`
          : ""
      }`;
  }

  async function persistTypography(patch) {
    const fam = patch.fontFamily || state.meta.fontFamily || "sans";
    const sc = patch.fontScale != null ? patch.fontScale : state.meta.fontScale || 100;
    applyTypography(fam, sc);
    renderFontPop();
    if (state.tab === "today" && state.view) renderOverview(state.view);
    try {
      if (window.localStorage) {
        window.localStorage.setItem("dotjar.font", state.meta.fontFamily);
        window.localStorage.setItem("dotjar.fontScale", String(state.meta.fontScale));
      }
    } catch {}
    if (api.saveSettings) {
      try {
        await api.saveSettings({ fontFamily: state.meta.fontFamily, fontScale: state.meta.fontScale });
      } catch (err) {
        toast(errorText(err));
      }
    }
  }

  function reducedMotion() {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function openSettings() {
    if (!window.DotjarSettings || !api.settings) return;
    window.DotjarSettings.open(api, {
      onSaved: async () => {
        await refresh();
        if (projectsWorkbench && state.tab === "projects") projectsWorkbench.refresh();
      },
    });
  }

  function openTaste() {
    if (!window.DotjarTaste || !api.taste) return;
    window.DotjarTaste.openTaste(api, {
      getT: () => T,
      esc,
      toast,
      errorText,
      onChanged: (nextView) => {
        setView(nextView);
        render();
      },
    });
  }

  async function decideLexiconTerm(entryOrId, status) {
    if (!api.decideTerm) return false;
    try {
      const list = (state.view && state.view.lexicon) || [];
      const item = typeof entryOrId === "string" ? list.find((t) => t.id === entryOrId) : entryOrId;
      const nextView = await api.decideTerm(item || entryOrId, status);
      setView(nextView);
      if (status === "kept") state.bumpJar = true;
      render();
      if (item && status === "kept") toast(T.lexiconKeptToast(item.term));
      else if (item && status === "known") toast(T.lexiconKnownToast(item.term));
      return true;
    } catch (err) {
      toast(errorText(err));
      return false;
    }
  }

  function openTermById(id) {
    if (!window.DotjarTaste || !state.view) return;
    const entry = (state.view.lexicon || []).find((t) => t.id === id);
    if (!entry) return;
    window.DotjarTaste.openTerm(entry, {
      getT: () => T,
      esc,
      onDecide: (cur, nextStatus) => decideLexiconTerm(cur, nextStatus),
      onCopy: async (text) => {
        await api.copy(text);
        toast(T.copied);
      },
    });
  }

  const projectsWorkbench = window.DotjarProjects
    ? window.DotjarProjects.createWorkbench({
        api,
        stage: el.stage,
        getT: () => T,
        esc,
        renderMarkdown,
        toast,
        errorText,
        openSettings,
        openLibrary: (anchor) => openLibrary(anchor),
        isActive: () => state.tab === "projects",
        onJobState: (job) => {
          state.projectJob = job;
          renderStatus();
        },
      })
    : null;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const pause = (ms) => sleep(reducedMotion() ? 0 : ms);

  function toast(text, undoId, skipId, rateId) {
    state.toast = { text, undoId: undoId || null, skipId: skipId || null, rateId: rateId || null };
    clearTimeout(toastTimer);
    toastTimer = setTimeout(
      () => {
        state.toast = null;
        renderStatus();
      },
      undoId ? 7500 : 2600
    );
    renderStatus();
  }

  // -------------------------------------------------------------- render

  function render() {
    renderBar();
    renderStage();
    renderStatus();
  }

  function renderBar() {
    const v = state.view;
    document.title = T.title;
    document.documentElement.lang = T.lang === "zh" ? "zh-CN" : "en";
    const badgeEl = document.querySelector(".instance-badge");
    if (badgeEl) {
      if (!badgeEl.dataset.zhText) badgeEl.dataset.zhText = badgeEl.textContent || "";
      badgeEl.textContent =
        T.lang === "en"
          ? badgeEl.dataset.zhText
              .replace("开发版", "Dev")
              .replace("安装验收", "Verify")
              .replace("演示数据", "Demo data")
              .replace("真实记录", "Live data")
          : badgeEl.dataset.zhText;
    }
    el.cal.setAttribute("aria-label", T.pickDay);
    el.restPop.setAttribute("aria-label", T.restSet);
    // The jar, with how many stars it holds by now.
    const jar = (v && v.jar) || { total: 0, week: 0 };
    el.library.innerHTML = `${JAR}<span class="lbl">${esc(T.library)}</span>${jar.total ? `<b>${jar.total}</b>` : ""} <kbd>L</kbd>`;
    el.library.title = jar.total ? [T.jarTotal(jar.total), jar.week ? T.jarWeek(jar.week) : ""].filter(Boolean).join(T.lang === "zh" ? "，" : ", ") : T.openLib(T);
    if (state.bumpJar) el.library.querySelector("b") && el.library.querySelector("b").classList.add("is-bumped");
    state.bumpJar = false;
    renderRestButton();
    renderFontPop();
    if (el.themeBtn) el.themeBtn.hidden = true;
    if (el.lang) el.lang.hidden = true;
    if (el.taste) el.taste.hidden = true;
    if (el.settings) el.settings.hidden = true;
    const allEngines = state.meta.engines || [];
    const choices = usableEngines();
    el.engine.hidden = !allEngines.length;
    if (allEngines.length) {
      const next = choices.length > 1 ? choices[(choices.findIndex((e) => e.id === state.meta.engine) + 1) % choices.length] : state.meta;
      const currentName = T.engineShort(state.meta.engine, state.meta.engineModel);
      el.engine.innerHTML = `${SPARK}<span>${esc(T.engineBtn(currentName))}</span><i class="chev"></i>`;
      el.engine.title = T.engineHint(T.engineShort(next.id || state.meta.engine, next.model || state.meta.engineModel));
      el.engine.setAttribute("aria-expanded", String(Boolean(state.enginePop)));
      el.engine.classList.toggle("is-neon", state.meta.engine === "neon-cli");
    }
    renderEnginePop();
    el.close.innerHTML = `${esc(T.close)} <kbd>esc</kbd>`;
    el.close.hidden = ownSurface; // a tab is put away like any other tab
    renderDate(v);
    if (!v) {
      el.tabs.hidden = true;
      return;
    }
    el.tabs.hidden = false;
    const tab = (id, label, n, key) =>
      `<button class="tab" type="button" role="tab" data-tab="${id}" aria-selected="${state.tab === id}" title="${esc(T.tabHint(key))}">${label}${n === null ? "" : `<b>${n}</b>`}</button>`;
    el.tabs.innerHTML =
      tab("today", esc(T.tabToday), null, "1") +
      (projectsWorkbench ? tab("projects", esc(T.tabProjects), null, "2") : "") +
      tab("open", esc(T.tabOpen), candidates().length, projectsWorkbench ? "3" : "2") +
      tab("settled", esc(T.tabDone), settledRows().length, projectsWorkbench ? "4" : "3");
    if (state.bump) el.tabs.querySelector('.tab[data-tab="settled"] b')?.classList.add("is-bumped");
    state.bump = false;
  }

  // The date opens a calendar: look at another day, or tick several to go
  // through in one go.
  function renderDate(v) {
    el.date.hidden = !v;
    if (!v) return;
    el.date.innerHTML = `<span>${esc(T.date(v.day))}</span><i class="chev"></i>`;
    el.date.setAttribute("aria-label", T.pickDay);
    el.date.setAttribute("aria-expanded", String(state.cal.open));
  }

  function monthOf(key) {
    return key.slice(0, 7);
  }

  function shiftMonth(month, delta) {
    const [y, m] = month.split("-").map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  }

  function openCal() {
    const v = state.view;
    if (!v || state.cal.open) return;
    state.cal.open = true;
    renderDate(v);
    loadCal(monthOf(v.day));
  }

  function closeCal() {
    if (!state.cal.open) return;
    state.cal.open = false;
    el.cal.hidden = true;
    renderDate(state.view);
  }

  async function loadCal(month) {
    state.cal.month = month;
    state.cal.loading = true;
    renderCal();
    try {
      const data = await api.calendar(month);
      if (state.cal.month !== month) return; // moved on to another month meanwhile
      state.cal.data = data;
    } catch (err) {
      toast(errorText(err));
    }
    state.cal.loading = false;
    renderCal();
  }

  function renderCal() {
    const c = state.cal;
    el.cal.hidden = !c.open;
    if (!c.open) return;
    const v = state.view;
    const [y, m] = c.month.split("-").map(Number);
    const data = c.data && c.data.month === c.month ? c.data : null;
    const todayKey = (data && data.todayKey) || v.todayKey || v.day;
    const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7; // Monday first
    const cells = [];
    for (let i = 0; i < lead; i++) cells.push(`<span class="cell is-blank"></span>`);
    const days = data ? data.days : Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => ({ day: `${c.month}-${String(i + 1).padStart(2, "0")}`, future: false }));
    for (const d of days) {
      const n = Number(d.day.slice(8));
      const work = d.asks > 0 || d.things > 0;
      const classes = ["cell", work ? "has-work" : "", d.day === todayKey ? "is-today" : "", d.day === v.day ? "is-current" : "", d.future ? "is-future" : ""].filter(Boolean).join(" ");
      // One short line per day: what is still undecided, else what was done, else that it was never gone through.
      const note = d.open ? T.calOpen(d.open) : d.things ? T.calThings(d.things) : work && !d.distilled ? T.calNotYet : "";
      const ticked = c.ticked.has(d.day);
      cells.push(
        `<span class="${classes}">
          <button class="cell-day" type="button" data-open-day="${d.day}"${d.future ? " disabled" : ""} aria-label="${esc(T.date(d.day))}">
            <b>${n}</b>${note ? `<small${d.open ? ' class="is-open"' : ""}>${esc(note)}</small>` : ""}
          </button>
          ${work && !d.future ? `<button class="tick${ticked ? " is-on" : ""}" type="button" data-tick="${d.day}" aria-pressed="${ticked}" aria-label="${esc(T.calTick(T.date(d.day)))}"></button>` : ""}
        </span>`
      );
    }
    const n = c.ticked.size;
    const canGoForward = c.month < monthOf(todayKey);
    el.cal.innerHTML = `
      <header class="cal-head">
        <button class="cal-nav" type="button" data-month="-1" aria-label="${esc(T.calPrevMonth)}"></button>
        <span class="cal-title">${esc(T.calTitle(y, m))}</span>
        <button class="cal-nav is-next" type="button" data-month="1" aria-label="${esc(T.calNextMonth)}"${canGoForward ? "" : " disabled"}></button>
      </header>
      <div class="cal-week">${T.calWeek.map((w) => `<span>${esc(w)}</span>`).join("")}</div>
      <div class="cal-grid${c.loading ? " is-loading" : ""}">${cells.join("")}</div>
      <p class="cal-note">${esc(c.loading ? T.calLoading : T.calNote(engineInline()))}</p>
      <footer class="cal-foot">
        <button class="link" type="button" data-cal-act="tick-all"${data ? "" : " disabled"}>${esc(T.calTickAll)}</button>
        <button class="btn primary" type="button" data-cal-act="go"${n ? "" : " disabled"}>${esc(T.calGo(n))}</button>
      </footer>`;
  }

  // Clicks inside the calendar.
  function onCalClick(e) {
    const nav = e.target.closest("[data-month]");
    if (nav) return void loadCal(shiftMonth(state.cal.month, Number(nav.dataset.month)));
    const tick = e.target.closest("[data-tick]");
    if (tick) {
      const key = tick.dataset.tick;
      if (state.cal.ticked.has(key)) state.cal.ticked.delete(key);
      else state.cal.ticked.add(key);
      return void renderCal();
    }
    const open = e.target.closest("[data-open-day]");
    if (open) {
      closeCal();
      return void showDay(open.dataset.openDay);
    }
    const act = e.target.closest("[data-cal-act]");
    if (!act) return;
    if (act.dataset.calAct === "tick-all" && state.cal.data) {
      for (const d of state.cal.data.days) if (d.asks > 0 && !d.distilled && !d.future) state.cal.ticked.add(d.day);
      renderCal();
    } else if (act.dataset.calAct === "go" && state.cal.ticked.size) {
      const days = [...state.cal.ticked].sort();
      state.cal.ticked.clear();
      closeCal();
      distill(days);
    }
  }

  function lead(title, body) {
    el.stage.innerHTML = `<section class="card is-lead"><h2 class="card-title">${esc(title)}</h2>${body || ""}</section>`;
  }

  function renderStage() {
    const v = state.view;
    if (!v) {
      if (state.error) {
        lead(T.loadFail, `<p class="lead-error">${esc(state.error)}</p><div class="card-foot"><button class="btn primary" type="button" data-act="reload">${esc(T.reload)} <kbd>↵</kbd></button></div>`);
      } else {
        lead(T.loading, reading());
      }
      return;
    }
    if (state.tab === "projects" && projectsWorkbench) {
      return projectsWorkbench.enter(state.projectJob);
    }
    if (state.switching) {
      return lead(T.switchingTo(T.date(state.switching)), `<p class="lead-text">${esc(T.switchingText)}</p>${reading()}`);
    }
    const readable = candidates().length || v.kept.length || (v.tasks && v.tasks.length);
    const cancelBtn = api.cancelJob ? `<div class="card-foot"><button class="btn" type="button" data-act="cancelJob">${esc(T.cancel)}</button></div>` : "";
    if (state.phase === "distilling" && !readable && state.tab !== "settled") {
      if (state.batch) return lead(T.batching, `<p class="lead-text">${esc(T.batchText(state.batch.total))}</p>${fishing()}${cancelBtn}`);
      return lead(T.distilling, `<p class="lead-text">${esc(T.distillingText(engineInline()))}</p>${fishing()}${cancelBtn}`);
    }
    if (state.error && !readable) {
      const needsConfig = ["NO_CLI", "NO_NEON", "NO_CODEX", "NO_API"].includes(state.errorCode) && api.settings && window.DotjarSettings;
      return lead(
        T.distillFail,
        `<p class="lead-error">${esc(state.error)}</p><div class="card-foot"><button class="btn primary" type="button" data-act="distill">${esc(T.retry)} <kbd>↵</kbd></button>${
          needsConfig ? `<button class="btn" type="button" data-act="settings">${esc(T.openSettings)}</button>` : ""
        }</div>`
      );
    }
    if (state.tab === "settled") return renderSettled();
    if (state.tab === "today" && v.tasks && v.tasks.length) return renderOverview(v);
    if (candidates().length) return renderDeck(v);

    if (!v.stats.sessions) {
      // Nothing of their own to look at yet: the made-up day shows what a
      // full one is like.
      const demo = inBrowser ? `<a class="btn" href="/?demo">${esc(T.demoLink)}</a>` : "";
      const pasteKey = state.meta.mac ? "⌘V" : "Ctrl+V";
      return lead(
        T.nothingYet,
        `<p class="lead-text">${esc(T.pasteText(state.meta.captureHotkey ? keyLabel(state.meta.captureHotkey) : pasteKey))}</p>
         <div class="card-foot"><button class="btn" type="button" data-act="paste">${esc(T.pasteBtn)} <kbd>${esc(pasteKey)}</kbd></button>${demo}${
           projectsWorkbench ? `<button class="btn" type="button" data-act="projects">${esc(T.openProjectsCta)} <kbd>2</kbd></button>` : ""
         }</div>`
      );
    }
    if (!v.distilledAt) {
      return lead(
        T.roughTitle,
        `<p class="lead-text">${esc(T.notYetText(engineInline()))}</p>
         <div class="card-foot"><button class="btn primary" type="button" data-act="distill">${NET}${esc(T.distill)} <kbd>↵</kbd></button>${
           projectsWorkbench ? `<button class="btn" type="button" data-act="projects">${esc(T.openProjectsCta)} <kbd>2</kbd></button>` : ""
         }</div>`
      );
    }
    if (v.kept.length || v.skipped) {
      // Everything decided: what the jar holds now, and the one thing to try next.
      const jar = v.jar && v.jar.total ? [T.jarTotal(v.jar.total), v.jar.week ? T.jarWeek(v.jar.week) : ""].filter(Boolean).join(T.lang === "zh" ? "，" : ", ") + (T.lang === "zh" ? "。" : ".") : "";
      const next = v.growth && v.growth.next ? `<p class="lead-text">${esc(T.growthNext)}${T.lang === "zh" ? "：" : ": "}${esc(v.growth.next)}</p>` : "";
      return lead(
        T.decidedTitle,
        `<p class="lead-text">${esc(T.decided(v.kept.length, v.skipped))}${jar ? ` ${esc(jar)}` : ""}</p>${next}
         <div class="card-foot"><button class="btn" type="button" data-act="library">${JAR}${esc(T.openLib(T))} <kbd>L</kbd></button>${
           projectsWorkbench ? `<button class="btn" type="button" data-act="projects">${esc(T.openProjectsCta)} <kbd>2</kbd></button>` : ""
         }</div>`
      );
    }
    lead(T.nothingTitle, `<p class="lead-text">${esc(T.nothingText)}</p>`);
  }

  function renderDeck(v) {
    const list = candidates();
    const cur = focused();
    state.focusId = cur.id;
    const i = list.indexOf(cur);
    const peek = (c, side) =>
      c
        ? `<button class="peek is-${side}" type="button" data-go="${esc(c.id)}" data-kind="${esc(c.kind)}" aria-label="${esc(side === "prev" ? T.prev : T.next)}: ${esc(c.title)}">
             <i class="dot"></i><span class="peek-title">${phrased(c.title)}</span>
           </button>`
        : "";
    const pips =
      list.length > 1
        ? `<span class="pips">${list
            .map((c) => `<button type="button" class="pip${c.id === cur.id ? " is-on" : ""}" data-go="${esc(c.id)}" data-kind="${esc(c.kind)}" aria-label="${esc(c.title)}"></button>`)
            .join("")}</span>`
        : "";
    // Arrows either side: looking through the cards does not require deciding on any of them.
    const arrow = (c, side, step) => (c ? `<button class="nav is-${side}" type="button" data-step="${step}" aria-label="${esc(side === "prev" ? T.prev : T.next)}"></button>` : "");
    const from = cur.projects && cur.projects.length ? T.from(cur.projects) : "";
    // A card left over from an earlier day says so.
    const carried = cur.day && cur.day !== v.day ? T.leftFrom(cur.day, dayOffset(v.todayKey || v.day, -1)) : "";
    const isEditing = !cur.preview && state.editingCardId === cur.id;
    const ed = state.cardDrafts.get(cur.id) || { title: cur.title, payoff: cur.payoff || "", draft: cur.draft || "" };
    const hasEdits =
      ed.title.trim() !== cur.title ||
      ed.payoff.trim() !== (cur.payoff || "") ||
      ed.draft.trim() !== String(cur.draft || "").trim();
    const shownTitle = ed.title.trim() || cur.title;
    const shownPayoff = ed.payoff.trim();
    const shownDraft = ed.draft.trim() || cur.draft;

    const cardBodyHtml = isEditing
      ? `<div class="card-editor" data-card-editor="${esc(cur.id)}">
          <input class="sf-input card-edit-title" type="text" data-card-field="title" value="${esc(ed.title)}" placeholder="${esc(T.cardEditTitlePh)}">
          <input class="sf-input card-edit-payoff" type="text" data-card-field="payoff" value="${esc(ed.payoff)}" placeholder="${esc(T.cardEditPayoffPh)}">
          <textarea class="sf-input sf-textarea syn-textarea card-edit-draft" rows="9" data-card-field="draft">${esc(ed.draft)}</textarea>
        </div>`
      : `<h2 class="card-title${shownTitle.length > 26 ? " is-long" : ""}">${formatCardTitle(shownTitle)}</h2>
         ${shownPayoff ? `<p class="payoff"><b>${esc(T.usefulWhen)}</b><span>${esc(shownPayoff)}</span></p>` : ""}
         <div class="md" tabindex="0">${(renderCardMarkdown || renderMarkdown)(shownDraft, {
           payoff: shownPayoff,
           lang: T.lang,
           copyLabel: T.cardCopySnippet,
           episodeLabel: T.cardEpisode,
           unverifiedLabel: T.cardUnverified,
         })}</div>`;

    const curScore = (cur.rating && cur.rating.score) || 0;
    const curTags = (cur.rating && Array.isArray(cur.rating.tags) && cur.rating.tags) || [];
    const feedbackBar =
      !cur.preview && !isEditing
        ? `<div class="card-feedback">
            <div class="pos-feedback">
              <span>${esc(T.rateLabel)}</span>
              <span class="rate-gems" role="group" aria-label="${esc(T.rateLabel)}">
                ${[1, 2, 3, 4, 5]
                  .map(
                    (n) =>
                      `<button class="rate-gem${curScore >= n ? " is-lit" : ""}${curScore === n ? " is-exact" : ""}" type="button" data-rate-score="${n}" title="${esc(
                        T.rateScoreTitle(n)
                      )}" aria-label="${esc(T.rateScoreTitle(n))}">◆</button>`
                  )
                  .join("")}
              </span>
              ${
                T.posTags
                  ? ["spot_on", "novel", "actionable"]
                      .map(
                        (tag) =>
                          `<button class="pos-chip${curTags.includes(tag) ? " is-on" : ""}" type="button" data-rate-tag="${tag}">${esc(T.posTags[tag])}</button>`
                      )
                      .join("")
                  : ""
              }
            </div>
            ${
              T.skipReasons
                ? `<div class="skip-reasons">
                    <span>${esc(T.skipWhy)}</span>
                    ${["known", "narrow", "vague", "off"]
                      .map((r) => `<button class="skip-chip" type="button" data-skip-reason="${r}">${esc(T.skipReasons[r])}</button>`)
                      .join("")}
                  </div>`
                : ""
            }
          </div>`
        : "";

    const keepLabel = cur.preview
      ? state.phase === "distilling"
        ? T.previewWait
        : T.previewIncomplete
      : hasEdits
        ? T.cardKeepEdited
        : T.keep;

    el.stage.innerHTML = `
      <div class="aura" data-kind="${esc(cur.kind)}"></div>
      ${peek(list[i - 1], "prev")}
      ${arrow(list[i - 1], "prev", -1)}
      ${arrow(list[i + 1], "next", 1)}
      <article class="card" data-kind="${esc(cur.kind)}" data-id="${esc(cur.id)}">
        <header class="card-head">
          <span class="kind" title="${esc((T.kindHints && T.kindHints[cur.kind]) || "")}"><i class="dot"></i>${esc(T.kinds[cur.kind] || cur.kind)}${cur.preview ? ` · ${esc(T.previewLabel)}` : ""}</span>
          ${carried ? `<span class="carried">${esc(carried)}</span>` : ""}
          <span class="from">${esc(from)}</span>
          ${pips}
        </header>
        ${cardBodyHtml}
        ${feedbackBar}
        <footer class="card-foot">
          <button class="btn primary" type="button" data-act="keep" ${cur.preview ? "disabled" : ""}>${esc(keepLabel)} <kbd>↵</kbd></button>
          ${!cur.preview ? `<button class="btn" type="button" data-act="toggleCardEdit">${esc(isEditing ? T.cardPreview : T.cardEdit)}</button>` : ""}
          <button class="btn" type="button" data-act="skip" ${cur.preview ? "disabled" : ""}>${esc(T.skip)} <kbd>⌫</kbd></button>
          <button class="btn" type="button" data-act="copy">${esc(T.copy)} <kbd>C</kbd></button>
          <span class="dest" title="${esc(v.depositDir)}">${esc(T.savesTo(shortPath(v.depositDir)))}<button class="link" type="button" data-act="dest">${esc(T.change)}</button></span>
        </footer>
      </article>
      ${peek(list[i + 1], "next")}`;
    fitPhrases(el.stage.querySelector(".card-title"));
  }

  // A phrase wider than its line has wrapped inside itself, which strands
  // its last characters; let those phrases flow like ordinary text instead.
  function fitPhrases(title) {
    if (!title) return;
    const line = parseFloat(getComputedStyle(title).lineHeight) || 40;
    for (const ph of title.querySelectorAll(".ph")) {
      if (ph.offsetHeight > line * 1.5) ph.classList.add("is-flowing");
    }
  }

  function renderSettled() {
    const rows = settledRows();
    if (!rows.length) {
      return lead(T.noneToday, `<p class="lead-text">${esc(T.settledHint)}</p>`);
    }
    const mineRows = rows.filter((r) => r.by === "you");
    const agentRows = rows.filter((r) => r.by === "agent");
    const agentCounts = new Map();
    const agentLabelMap = new Map();
    for (const r of agentRows) {
      r.agents.forEach((id, idx) => {
        agentCounts.set(id, (agentCounts.get(id) || 0) + 1);
        if (!agentLabelMap.has(id)) {
          agentLabelMap.set(id, id === "unknown" ? T.agentUnknown : (r.agentNames && r.agentNames[idx]) || id);
        }
      });
    }
    if (state.settledAgent !== "all" && !agentCounts.has(state.settledAgent)) {
      state.settledAgent = "all";
    }
    const filteredAgentRows =
      state.settledAgent === "all" ? agentRows : agentRows.filter((r) => r.agents.includes(state.settledAgent));

    const agentChips =
      agentRows.length > 0
        ? `<div class="settled-ag-bar">
            <button class="settled-ag-chip${state.settledAgent === "all" ? " is-on" : ""}" type="button" data-settled-agent="all">${esc(T.agentAll)} <b>${agentRows.length}</b></button>
            ${[...agentCounts.entries()]
              .sort((a, b) => (a[0] === "unknown") - (b[0] === "unknown") || b[1] - a[1])
              .map(
                ([id, count]) =>
                  `<button class="settled-ag-chip${state.settledAgent === id ? " is-on" : ""}" type="button" data-settled-agent="${esc(id)}" data-ag="${esc(id)}"><i class="ag-dot"></i>${esc(
                    agentLabelMap.get(id) || id
                  )} <b>${count}</b></button>`
              )
              .join("")}
          </div>`
        : "";

    el.stage.innerHTML = `
      <section class="card is-list is-settled-split">
        <h2 class="card-title">${esc(T.doneToday(rows.length))}</h2>
        <div class="settled-cols">
          <div class="settled-col is-mine">
            <header class="settled-col-head">
              <h3><i class="settled-col-mark is-mine"></i>${esc(T.colMineTitle)} <b>${mineRows.length}</b></h3>
              <p>${esc(T.colMineSub)}</p>
            </header>
            ${
              mineRows.length
                ? `<ul class="rows">
                    ${mineRows
                      .map(
                        (r) => `
                      <li class="settled-item">
                        <button class="row" type="button" data-kind="${esc(r.kind)}"${r.path ? ` data-path="${esc(r.path)}"` : ""} title="${esc(T.openLib(T))}">
                          <i class="dot"></i>
                          <span class="row-title">${esc(r.title)}</span>
                          <span class="row-where">${esc(T.kinds[r.kind] || r.where)}</span>
                        </button>
                        ${
                          r.id
                            ? `<span class="settled-rate" data-rate-target="${esc(r.id)}">${[1, 2, 3, 4, 5]
                                .map((n) => {
                                  const sc = (r.rating && r.rating.score) || 0;
                                  return `<button class="rate-gem${sc >= n ? " is-lit" : ""}${sc === n ? " is-exact" : ""}" type="button" data-settled-score="${n}" data-item-id="${esc(
                                    r.id
                                  )}" title="${esc(T.rateScoreTitle(n))}" aria-label="${esc(T.rateScoreTitle(n))}">◆</button>`;
                                })
                                .join("")}</span>`
                            : ""
                        }
                      </li>`
                      )
                      .join("")}
                  </ul>`
                : `<p class="settled-col-empty">${esc(T.colMineEmpty)}</p>`
            }
          </div>
          <div class="settled-col is-agents">
            <header class="settled-col-head">
              <h3><i class="settled-col-mark is-agent"></i>${esc(T.colAgentTitle)} <b>${agentRows.length}</b></h3>
              <p>${esc(T.colAgentSub)}</p>
              ${agentChips}
            </header>
            ${
              filteredAgentRows.length
                ? `<ul class="rows">
                    ${filteredAgentRows
                      .map((r) => {
                        const agBadges = r.agents
                          .map((id, idx) => {
                            const lbl = id === "unknown" ? T.agentUnknown : (r.agentNames && r.agentNames[idx]) || id;
                            return `<span class="row-ag-pill" data-ag="${esc(id)}">${esc(lbl)}</span>`;
                          })
                          .join("");
                        const trigLbl = r.trigger && T.writeTriggers && T.writeTriggers[r.trigger] ? T.writeTriggers[r.trigger] : "";
                        return `
                      <li class="settled-item is-agent-row">
                        <button class="row by-agent" type="button" data-kind="${esc(r.kind)}"${r.path ? ` data-path="${esc(r.path)}"` : ""} title="${esc(T.openLib(T))}">
                          <i class="dot"></i>
                          <span class="row-main">
                            <span class="row-title">${esc(r.title)}</span>
                            <span class="row-sub">${agBadges}<span class="row-kind-tag">${esc(T.kinds[r.kind] || r.kind)}</span>${
                              trigLbl ? `<span class="row-trig-tag" data-trig="${esc(r.trigger)}">${esc(trigLbl)}</span>` : ""
                            }<span class="row-where">${esc(r.where)}</span></span>
                          </span>
                        </button>
                      </li>`;
                      })
                      .join("")}
                  </ul>`
                : `<p class="settled-col-empty">${esc(T.colAgentEmpty)}</p>`
            }
          </div>
        </div>
      </section>`;
  }

  // Which agents the work was read from, so it is plain what was looked at.
  function fromAgents(v) {
    return T.agents((v.stats && v.stats.agents) || []);
  }

  function renderStatus() {
    for (const button of document.querySelectorAll('[data-act="distill"]')) button.disabled = state.phase === "distilling";
    const v = state.view;
    if (state.toast) {
      el.status.className = "status is-toast";
      const reasonPills =
        state.toast.skipId && T.skipReasons
          ? `<span class="toast-reasons">${["known", "narrow", "vague", "off"]
              .map((r) => `<button class="skip-chip" type="button" data-toast-reason="${r}" data-skip-id="${esc(state.toast.skipId)}">${esc(T.skipReasons[r])}</button>`)
              .join("")}</span>`
          : "";
      const ratePills =
        state.toast.rateId && T.posTags
          ? `<span class="toast-reasons"><span class="toast-ask">${esc(T.rateToastAsk)}</span>${[4, 5]
              .map(
                (n) =>
                  `<button class="pos-chip" type="button" data-toast-score="${n}" data-rate-id="${esc(state.toast.rateId)}">★${n}</button>`
              )
              .join("")}${["spot_on", "novel", "actionable"]
              .map(
                (tag) =>
                  `<button class="pos-chip" type="button" data-toast-pos="${tag}" data-rate-id="${esc(state.toast.rateId)}">${esc(T.posTags[tag])}</button>`
              )
              .join("")}</span>`
          : "";
      el.status.innerHTML =
        `<span>${esc(state.toast.text)}</span>` +
        reasonPills +
        ratePills +
        (state.toast.undoId ? `<button class="link" type="button" data-act="undo">${esc(T.undo)}</button><kbd>Z</kbd>` : "");
      return;
    }
    el.status.className = "status";
    if (!v) {
      el.status.textContent = "";
      return;
    }
    if (state.switching) {
      el.status.textContent = T.switching;
      return;
    }
    if (state.phase === "distilling") {
      const secs = Math.max(0, Math.round((Date.now() - state.distillStart) / 1000));
      const count = candidates().filter((item) => item.preview).length;
      const liveTok = typeof state.job?.usage?.total === "number" ? state.job.usage.total : 0;
      const status = state.batch ? T.batchStatus(state.batch.done, state.batch.total, T.date(state.batch.day)) : T.distillingStatus(secs, liveTok);
      const timerNode = el.status.querySelector("[data-distill-timer]");
      const stamp = `${count}|${Boolean(api.cancelJob)}`;
      if (timerNode && el.status.dataset.distillStamp === stamp) {
        timerNode.textContent = status;
        return;
      }
      el.status.dataset.distillStamp = stamp;
      el.status.innerHTML =
        `<span data-distill-timer>${esc(status)}</span>` +
        (count ? `<button class="link" type="button" data-act="preview">${esc(T.previewCount(count))}</button>` : "") +
        (api.cancelJob ? `<button class="link" type="button" data-act="cancelJob">${esc(T.cancel)}</button>` : "");
      return;
    }
    delete el.status.dataset.distillStamp;
    const parts = [];
    if (state.error) parts.push(`<span class="is-warn">${esc(T.distillFail)}：${esc(state.error)}</span>`);
    if (!host && /^https?:$/.test(location.protocol)) parts.push(`<span>${esc(T.demoNote)}</span><a class="link" href="/">${esc(T.backToToday)}</a>`);
    // The server behind the page is older than its files: what it answers may
    // not match what the page asks.
    if (state.meta && state.meta.stale) parts.push(`<span class="is-warn">${esc(T.stale)}</span><button class="link" type="button" data-act="restart">${esc(T.restartNow)}</button>`);
    if (state.tab === "open" && v.candidates.length > 1) parts.push(`<kbd>←</kbd><kbd>→</kbd><span>${esc(T.browse)}</span>`);
    if (v.distilledAt) {
      parts.push(`<span>${esc(T.statusDone(hhmm(v.distilledAt), v.stats.projects, v.stats.sessions, fromAgents(v), v.turnsSince))}</span>`);
      parts.push(`<button class="link" type="button" data-act="distill">${esc(T.distillAgain)}</button><kbd>R</kbd>`);
    } else if (v.stats.sessions) {
      parts.push(`<span>${esc(T.statusFresh(v.stats.projects, v.stats.sessions, fromAgents(v)))}</span>`);
    }
    // The way to the other day: yesterday's leftovers from today, and back.
    if (v.daysBack) parts.push(`<button class="link" type="button" data-act="otherDay">${esc(T.backToToday)}</button><kbd>Y</kbd>`);
    else if (v.earlier) parts.push(`<button class="link" type="button" data-act="otherDay">${esc(T.seeYesterday)}</button><kbd>Y</kbd>`);
    if (api.usage && window.DotjarUsage) parts.push(`<button class="link usage-link" type="button" data-act="usage" aria-haspopup="dialog">${esc(window.DotjarUsage.label(v.latestRun, document.documentElement.lang !== "en"))}</button>`);
    el.status.innerHTML = parts.join("");
  }

  // While records are being read: three stars taking turns to light up.
  function reading() {
    return `<div class="reading" aria-hidden="true"><i></i><i></i><i></i></div>`;
  }

  // While the model reads: a net going back and forth through a stretch of
  // the river, and a star of each kind coming up out of it in turn.
  function fishing() {
    let seed = 11;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const dust = Array.from({ length: 28 }, () => `<circle cx="${(6 + rnd() * 308).toFixed(1)}" cy="${(40 + rnd() * 32).toFixed(1)}" r="${(0.6 + rnd() * 1.1).toFixed(1)}" opacity="${(0.25 + rnd() * 0.6).toFixed(2)}"/>`).join("");
    const stars = ["craft", "strategy", "lesson", "trap"]
      .map((k, i) => `<g class="f-star" data-kind="${k}"><path d="${STAR}" transform="translate(${62 + i * 66} ${46 - (i % 2) * 7}) scale(8)"/></g>`)
      .join("");
    return `<div class="fishing" aria-hidden="true"><svg viewBox="0 0 320 84">
      <g class="f-dust">${dust}</g>
      <g class="f-catch">${stars}</g>
      <g class="f-net"><path class="f-pole" d="M0 -24V-11M0 11V24"/><polygon class="f-hoop" points="0,-10 9,0 0,10 -9,0"/><circle class="f-mesh" r="16"/></g>
    </svg></div>`;
  }

  // The first thing shown: the day as a river of stars (see drawGalaxy), its
  // title, what it says about how the person is getting on, and one way on.
  let lastDrawn = "";

  function renderOverview(v) {
    const n = v.candidates.length;
    let title;
    let key;
    let foot;
    if (v.tasksAreRough) {
      // Every conversation of the day, though only the busiest are drawn.
      title = v.distilledAt ? T.roughTitleDone(v.stats.projects || v.tasks.length) : T.overviewRough(v.stats.sessions || v.tasks.length);
      key = `<span>${esc(T.roughKey)}</span>`;
      foot = `<button class="btn primary" type="button" data-act="distill">${NET}${esc(v.distilledAt ? T.distillAgain : T.distill)} <kbd>↵</kbd></button>`;
      if (projectsWorkbench) foot += ` <button class="btn" type="button" data-act="projects">${esc(T.openProjectsCta)} <kbd>2</kbd></button>`;
    } else {
      const found = (v.dots || []).filter((d) => d.status !== "skipped").length;
      title = T.overviewTitle(v.tasks.length, found);
      // What the marks on the river are, then the four kinds of star.
      key =
        T.dotsKey(`<i class="key-star"></i>`, `<svg class="key-open" viewBox="-1.3 -1.3 2.6 2.6" aria-hidden="true"><path d="${STAR}"/></svg>`, T, `<i class="key-ask"></i>`) +
        `<i class="sep"></i>` +
        ["craft", "strategy", "lesson", "trap"].map((k) => `<span data-kind="${k}" title="${esc(T.kindHints[k])}"><i class="key-star"></i>${esc(T.kinds[k])}</span>`).join("");
      foot = n
        ? `<button class="btn primary" type="button" data-act="deck">${esc(T.seeOpen(n))} <kbd>↵</kbd></button>`
        : `<button class="btn" type="button" data-act="library">${JAR}${esc(T.openLib(T))} <kbd>L</kbd></button>`;
      // Work kept coming after the last pass: offer to pick up what is new.
      if (v.turnsSince) foot += ` <button class="btn" type="button" data-act="distill">${esc(T.refreshNew(v.turnsSince))} <kbd>R</kbd></button>`;
      if (projectsWorkbench) foot += ` <button class="btn" type="button" data-act="projects">${esc(T.openProjectsCta)} <kbd>2</kbd></button>`;
    }
    const growth = renderGrowth(v);
    const lexiconBar = renderLexiconStrip(v);
    const needsConfig = ["NO_CLI", "NO_CODEX", "NO_API"].includes(state.errorCode) && api.settings && window.DotjarSettings;
    const errBanner = state.error
      ? `<div class="error-banner" role="alert"><span>${esc(state.error)}</span>${
          needsConfig ? `<button class="btn" type="button" data-act="settings">${esc(T.openSettings)}</button>` : ""
        }</div>`
      : "";
    if (overviewPage.day !== v.day) overviewPage = { day: v.day, index: 0 };
    const stageStyle = getComputedStyle(el.stage);
    const availableWidth = el.stage.clientWidth - parseFloat(stageStyle.paddingLeft) - parseFloat(stageStyle.paddingRight);
    const page = window.DotjarOverview.page(v.tasks, v.dots || [], overviewPage.index, availableWidth < 760 ? 3 : 6);
    overviewPage.index = page.current;
    const paging = page.pages > 1 ? `<nav class="overview-pages" aria-label="${esc(T.overviewPages)}">
      <button class="link" type="button" data-act="overviewPrev" ${page.current === 0 ? "disabled" : ""}>${esc(T.overviewPrev)}</button>
      <span>${esc(T.overviewPage(page.current + 1, page.pages))}</span>
      <button class="link" type="button" data-act="overviewNext" ${page.current === page.pages - 1 ? "disabled" : ""}>${esc(T.overviewNext)}</button>
    </nav>` : "";
    const fresh = candidates().filter((item) => item.preview);
    const arrivingCards = fresh.length ? `<div class="arriving-cards"><span>${esc(T.previewLabel)}</span>${fresh.map((item) => `<button class="link" type="button" data-act="preview" data-preview-id="${esc(item.id)}">◆ ${esc(item.title)}</button>`).join("")}</div>` : "";
    const runSum = v.latestRun && window.DotjarUsage?.summary ? window.DotjarUsage.summary(v.latestRun, T.lang !== "en") : "";
    const telemetryChip =
      runSum && api.usage && window.DotjarUsage
        ? `<div><button class="overview-telemetry" type="button" data-act="usage" aria-haspopup="dialog">⚡ ${esc(runSum)}</button></div>`
        : "";
    el.stage.innerHTML = `
      <section class="overview">
        ${v.tasksAreRough ? `<p class="epigraph">${esc(T.epigraph)}</p>` : ""}
        <h2 class="overview-title">${esc(title)}</h2>
        ${telemetryChip}
        ${errBanner}
        ${growth}
        ${lexiconBar}
        ${arrivingCards}
        <div class="overview-guide"><span>${esc(T.overviewHint)}</span>
          <details class="overview-legend"><summary>${esc(T.overviewLegend)}</summary><div class="overview-key">${key}</div></details>
        </div>
        ${paging}
        <div class="flow"></div>
        <div class="overview-foot">${foot}</div>
      </section>`;
    // The stars come in from the top when the page is shown or what is drawn
    // changes, not on every redraw.
    const drawn = `${v.day}|${page.current}|${v.tasks.length}|${(v.dots || []).map((d) => d.id + d.status).join()}`;
    const arriving = drawn !== lastDrawn;
    lastDrawn = drawn;
    // The river takes the height the rest of the view leaves it.
    const overview = el.stage.querySelector(".overview");
    const box = getComputedStyle(el.stage);
    const room = el.stage.clientHeight - parseFloat(box.paddingTop) - parseFloat(box.paddingBottom) - overview.scrollHeight;
    const flow = overview.querySelector(".flow");
    const wide = flow.clientWidth >= 760;
    window.DotjarGalaxy.drawGalaxy(flow, page.tasks, v.activity, page.dots, arriving, Math.min(wide ? 500 : 600, Math.max(wide ? 380 : 300, room - 4)), {
      T,
      esc,
      reducedMotion,
      isResting: () => !el.rest.hidden,
    });
  }

  function renderLexiconStrip(v) {
    const list = !v.tasksAreRough && Array.isArray(v.lexicon) ? v.lexicon : [];
    if (!list.length) return "";
    const visible = list.filter((t) => t.status !== "known");
    const knownCount = list.length - visible.length;
    const chips = visible
      .map((t) => {
        const isKept = t.status === "kept";
        return `<span class="lex-chip${isKept ? " is-kept" : ""}">
          <span class="lex-chip-dom">${esc(t.domain)}</span>
          <button class="lex-chip-btn" type="button" data-act="openTerm" data-term-id="${esc(t.id)}">
            <b>${esc(t.term)}</b>${t.en && t.en !== t.term ? `<em>${esc(t.en)}</em>` : ""}
          </button>
          ${
            isKept
              ? `<span class="lex-chip-ok" title="${esc(T.lexiconKept)}">✓</span>`
              : `<button class="lex-chip-act" type="button" data-act="keepTerm" data-term-id="${esc(t.id)}" title="${esc(T.lexiconKeep)}" aria-label="${esc(T.lexiconKeep)}">+</button>
                 <button class="lex-chip-act is-x" type="button" data-act="knowTerm" data-term-id="${esc(t.id)}" title="${esc(T.lexiconKnow)}" aria-label="${esc(T.lexiconKnow)}">×</button>`
          }
        </span>`;
      })
      .join("");
    const knownLink = knownCount
      ? `<button class="link lex-known-link" type="button" data-act="taste">${esc(T.lexiconKnownCount(knownCount))}</button>`
      : "";
    return `<div class="lex-strip">
      <span class="lex-strip-head">${esc(T.lexiconHead)}</span>
      <div class="lex-strip-list">${chips}${knownLink}</div>
    </div>`;
  }

  function renderGrowth(v) {
    const rows = window.DotjarGrowth.entries(v.tasksAreRough ? null : v.growth);
    if (!rows.length) return "";
    const expanded = growthExpandedDay === v.day;
    const count = rows.filter((row) => growthStore.has(v.day, row.key)).length;
    const more = growthMoreDay === v.day;
    const selection = window.DotjarOverview.feedback(rows, (row) => growthStore.has(v.day, row.key), more);
    const colon = T.lang === "zh" ? "：" : ": ";
    return `<div class="growth">${rows.map((row, i) => {
      const read = growthStore.has(v.day, row.key);
      if (read ? !expanded : !selection.visible.has(i)) return "";
      const label = { good: T.growthGood, applied: T.growthUsed, next: T.growthNext }[row.kind];
      const text = row.kind === "applied" ? T.growthUsedText(row.title) + (row.text ? colon + row.text : "") : row.text;
      const body = `<b>${esc(label)}</b><span>${esc(text)}</span>`;
      return `<div class="growth-line is-${row.kind}${read ? " is-read" : ""}" data-growth-row="${i}">
        <input class="growth-check" type="checkbox" data-growth-read="${i}" ${read ? "checked" : ""} ${growthBusy ? "disabled" : ""} aria-label="${esc((read ? T.growthUnread : T.growthRead) + colon + text)}" title="${esc(T.growthReadHint)}">
        ${row.kind === "applied" ? `<button class="growth-content" type="button" data-act="applied" data-n="${row.n}">${body}</button>` : `<div class="growth-content">${body}</div>`}
      </div>`;
    }).join("")}<div class="growth-controls">${selection.hidden || more ? `<button class="growth-toggle link" type="button" data-act="growthMore" aria-expanded="${more}">${esc(more ? T.growthLess : T.growthMore(selection.hidden))}</button>` : ""}${count ? `<button class="growth-toggle link" type="button" data-act="growthToggle" aria-expanded="${expanded}">${esc(expanded ? T.growthCollapse : T.growthHidden(count))}</button>` : ""}</div></div>`;
  }

  // Small sparks lift out of the words, then leave the sky quiet again.
  async function scatterGrowth(row, applied) {
    if (reducedMotion() || document.hidden || !row.animate) return;
    const layer = document.createElement("div");
    layer.className = "growth-burst";
    layer.setAttribute("aria-hidden", "true");
    const text = row.querySelector(".growth-content span");
    const rects = text ? [...text.getClientRects()] : [row.getBoundingClientRect()];
    const color = getComputedStyle(row).getPropertyValue("--c");
    document.body.appendChild(layer);
    const animations = [];
    try {
      for (let i = 0; i < (applied ? 42 : 14); i++) {
        const box = rects[i % rects.length];
        const spark = document.createElement("i");
        spark.style.left = `${box.left + Math.random() * box.width}px`;
        spark.style.top = `${box.top + Math.random() * box.height}px`;
        spark.style.color = color;
        layer.appendChild(spark);
        const angle = Math.random() * Math.PI * 2;
        const distance = 20 + Math.random() * (applied ? 85 : 30);
        const dx = Math.cos(angle) * distance;
        const dy = Math.sin(angle) * distance * 0.6 - 25;
        const size = 0.6 + Math.random() * 0.9;
        animations.push(spark.animate([
          { opacity: 0, transform: `translate(0,0) scale(${size * 0.3})` },
          { opacity: 0.85, offset: 0.18, transform: `translate(${dx * 0.18}px,${dy * 0.18}px) scale(${size})` },
          { opacity: 0, transform: `translate(${dx}px,${dy}px) scale(0.1)` },
        ], { duration: 520 + Math.random() * 260, easing: "cubic-bezier(.15,.6,.3,1)", fill: "both" }));
      }
      animations.push(row.animate([{ opacity: 1, filter: "blur(0)" }, { opacity: 0, filter: "blur(3px)", transform: "translateY(-4px)" }], { duration: 420, fill: "forwards" }));
      await Promise.race([Promise.all(animations.map((a) => a.finished.catch(() => {}))), sleep(850)]);
    } finally {
      animations.forEach((a) => a.cancel());
      layer.remove();
    }
  }

  async function readGrowth(input) {
    if (growthBusy || !state.view) return;
    const day = state.view.day;
    const rows = window.DotjarGrowth.entries(state.view.growth);
    const row = rows[Number(input.dataset.growthRead)];
    if (!row) return;
    const seen = input.checked;
    const saved = growthStore.set(day, row.key, seen);
    if (seen || !rows.some((item) => growthStore.has(day, item.key))) growthExpandedDay = null;
    growthBusy = true;
    el.stage.querySelectorAll(".growth-check").forEach((item) => item.disabled = true);
    try {
      if (seen) await scatterGrowth(input.closest(".growth-line"), row.kind === "applied");
    } finally {
      growthBusy = false;
      if (state.tab === "today" && state.view && state.view.day === day && state.phase === "ready") {
        renderOverview(state.view);
        const next = el.stage.querySelector(`.growth-check[data-growth-read="${Number(input.dataset.growthRead) + 1}"]`) || el.stage.querySelector(".growth-toggle") || el.stage.querySelector(".growth-check");
        if (next) next.focus({ preventScroll: true });
      }
      if (!saved) toast(T.growthLocalOnly);
    }
  }

  function openTask(index) {
    const v = state.view;
    const task = v.tasks[index];
    if (index !== -1 && !task) return;
    const dots = (v.dots || []).filter((d) => index === -1 ? !window.DotjarOverview.belongs(d, v.tasks) : d.task === index);
    const focus = document.activeElement;
    const dialog = document.createElement("dialog");
    dialog.className = "update-dialog task-dialog";
    dialog.setAttribute("aria-labelledby", "task-detail-title");
    const when = task?.from ? [task.from, task.to !== task.from ? task.to : null].filter(Boolean).join("–") : "";
    const stateLabel = task?.state && T.recapCols[task.state] ? T.recapCols[task.state] : null;
    const meta = task
      ? [when, task.project, task.agent, stateLabel, Number.isFinite(task.asks) ? T.asks(task.asks) : null].filter(Boolean).join(" · ")
      : T.dotsLoose(dots.length);
    const lines = task?.share
      ? [[T.you, task.human, "you"], [T.ai, task.ai, "ai"], [T.doubt, task.doubt, "doubt"]]
      : [[T.you, task?.lastAsk, "you"], [T.ai, task?.lastReply, "ai"]];
    const details = lines
      .filter(([, text]) => text)
      .map(([label, text, kind]) => `<p class="task-detail-line"><b class="who is-${kind}">${esc(label)}</b><span>${esc(text)}</span></p>`)
      .join("");
    const starsBlock = !v.tasksAreRough || dots.length
      ? `<h3>${esc(T.overviewRelated)}</h3>${
          dots.length
            ? `<ul class="task-stars">${dots
                .map((d) => {
                  const actionable = d.status === "open" || (d.status === "kept" && d.file);
                  const content = `<span class="task-star-kind" data-kind="${esc(d.kind)}">✦ ${esc(T.kinds[d.kind] || d.kind)}</span><span>${esc(d.title)}</span><span class="task-star-status">${esc(d.status === "open" ? T.tabOpen : d.status === "kept" ? T.tabDone : T.overviewSkipped)}</span>`;
                  return `<li>${actionable ? `<button type="button" data-task-dot="${esc(d.id)}">${content}</button>` : `<div>${content}</div>`}</li>`;
                })
                .join("")}</ul>`
            : `<p class="task-meta">${esc(T.overviewNoStars)}</p>`
        }`
      : "";
    dialog.innerHTML = `<button class="update-action update-close" type="button" data-task-close>${esc(T.overviewClose)}</button>
      <p class="task-meta">${esc(meta)}</p><h2 id="task-detail-title">${esc(task ? task.title : T.overviewLoose)}</h2>
      ${details}${starsBlock}`;
    dialog.addEventListener("click", (event) => {
      if (event.target.closest("[data-task-close]")) return dialog.close();
      const dot = event.target.closest("[data-task-dot]");
      if (dot) { dialog.close(); openDot(dot.dataset.taskDot); return; }
      if (event.target === dialog) {
        const r = dialog.getBoundingClientRect();
        if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.close();
      }
    });
    dialog.addEventListener("keydown", (event) => event.stopPropagation());
    dialog.addEventListener("close", () => { dialog.remove(); if (focus?.isConnected) focus.focus(); });
    document.body.append(dialog);
    dialog.showModal();
  }

  function turnOverview(delta) {
    overviewPage.index += delta;
    renderOverview(state.view);
    const target = el.stage.querySelector(`[data-act="${delta > 0 ? "overviewNext" : "overviewPrev"}"]:not(:disabled)`)
      || el.stage.querySelector(".overview-pages button:not(:disabled)");
    target?.focus({ preventScroll: true });
  }

  const paintSky = () => window.DotjarGalaxy.paintSky($("sky"), $("twinkles"));

  // ---------------------------------------------------------------- rest

  // Asked to step away every so often. While a rest runs the page gives way
  // to a quiet sky and the time left; as it runs out, what the stretch
  // before it held comes up underneath, so going back starts from knowing
  // where everything stands.
  const rest = { status: null, recap: null, loading: false, error: false, retryAt: 0, atEnd: false, over: false, ticker: null, offset: 0, pop: false, adjusting: false };
  let restTab = params.has("rest"); // a tab the host opened just for this rest

  const notifies = () => inBrowser && typeof Notification !== "undefined" && Notification.permission === "granted";

  async function pollRest() {
    if (!api.rest) return;
    try {
      applyRest(await api.rest({ visible: !document.hidden, notifies: notifies() }));
    } catch {
      // the host is away; the next asking will tell
      tellRestWindow("close");
    }
  }

  function applyRest(s) {
    if (!s) return;
    if (nativeRest && s.phase !== "resting") return tellRestWindow("close");
    const was = rest.status ? rest.status.phase : "idle";
    const previousStart = rest.status && rest.status.startedAt;
    rest.status = s;
    rest.offset = Date.now() - s.now; // this page's clock against the host's
    if (s.phase === "resting" && (was !== "resting" || previousStart !== s.startedAt)) enterRest();
    else if (s.phase !== "resting" && was === "resting") leaveRest();
    renderRestButton();
    renderRestPop();
  }

  function restLeft() {
    return Math.max(0, rest.status.endsAt + rest.offset - Date.now());
  }

  function mmss(ms) {
    const secs = Math.ceil(ms / 1000);
    return `${String(Math.floor(secs / 60)).padStart(2, "0")}:${String(secs % 60).padStart(2, "0")}`;
  }

  function enterRest() {
    rest.recap = null;
    rest.loading = false;
    rest.error = false;
    rest.retryAt = 0;
    rest.atEnd = false;
    closeCal();
    closeRestPop();
    el.rest.hidden = false;
    renderRest();
    tellRestWindow("ready");
    clearInterval(rest.ticker);
    rest.ticker = setInterval(tickRest, 1000);
    tickRest();
    // In a tab nobody is looking at: say so where it will be seen.
    if (document.hidden && notifies()) {
      try {
        const note = new Notification(T.restNotifyTitle, { body: T.restNotifyBody, tag: "dotjar-rest" });
        note.onclick = () => {
          window.focus();
          note.close();
        };
      } catch {
        // the browser would not; the page still shows it
      }
    }
  }

  function leaveRest() {
    tellRestWindow("close");
    clearInterval(rest.ticker);
    el.rest.hidden = true;
    el.rest.innerHTML = "";
  }

  function tickRest() {
    const s = rest.status;
    if (!s || s.phase !== "resting") return;
    const left = restLeft();
    // The look back comes up as the rest runs out: in its last minute, or
    // its last third when it is a short one.
    const over = left <= 0;
    if (!rest.loading && Date.now() >= rest.retryAt && (!rest.recap || (over && !rest.atEnd)) && left <= Math.min(60000, (s.endsAt - s.startedAt) / 3)) loadRecap();
    if (over !== rest.over) return void renderRest();
    const count = el.rest.querySelector(".rest-count");
    if (count) count.textContent = over ? "" : mmss(left);
  }

  async function loadRecap() {
    if (rest.loading) return;
    const startedAt = rest.status.startedAt;
    const atEnd = restLeft() <= 0;
    const current = () => rest.status && rest.status.phase === "resting" && rest.status.startedAt === startedAt;
    rest.loading = true;
    rest.error = false;
    renderRest();
    try {
      const recap = await api.restRecap();
      if (!current()) return;
      if (!recap) throw new Error("recap unavailable");
      rest.recap = recap;
      rest.atEnd = atEnd;
    } catch {
      if (current()) rest.error = true;
    } finally {
      if (current()) {
        rest.loading = false;
        rest.retryAt = Date.now() + (rest.error ? 5000 : 0);
        renderRest();
      }
    }
  }

  // What the stretch held, as a board: what waits on the person first, then
  // what an agent is still on, then what is wrapped up.
  function recapHtml(r) {
    const card = (t) => `
      <article class="thing">
        <b class="thing-title">${esc(t.title)}</b>
        <span class="thing-meta">${esc([t.project, t.agent, t.asks ? T.asks(t.asks) : T.recapEarlier].filter(Boolean).join(" · "))}</span>
        ${t.ask ? `<p><b class="who is-you">${esc(T.you)}</b><span>${esc(t.ask)}${t.latest ? ` … ${esc(t.latest)}` : ""}</span></p>` : ""}
        ${t.reply ? `<p><b class="who is-ai">${esc(T.ai)}</b><span>${esc(t.reply)}</span></p>` : ""}
        <div class="strip" title="${esc(t.from)}–${esc(t.to)}">${(t.marks || []).map((m) => `<i data-at="${Number(m) || 0}"></i>`).join("")}</div>
      </article>`;
    const board = ["waiting", "running", "done"]
      .map((state) => {
        const list = r.things.filter((t) => t.state === state);
        return `<div class="col" data-state="${state}"><h4><i></i>${esc(T.recapCols[state])}<b>${list.length}</b></h4>${list.map(card).join("") || `<p class="col-none">${esc(T.recapEmptyCol)}</p>`}</div>`;
      })
      .join("");
    const stop = T.lang === "zh" ? "。" : ". ";
    const more = [r.waiting ? `<b>${esc(T.recapWaiting(r.waiting))}</b>` : "", r.running ? esc(T.recapRunning(r.running)) : ""].filter(Boolean).join(T.lang === "zh" ? "，" : ", ");
    return `
      <section class="recap">
        <h3 class="recap-title">${esc(T.recapTitle(r.minutes))}<span>${esc(r.from)}–${esc(r.to)}</span></h3>
        ${
          r.things.length
            ? `<p class="recap-sum">${esc(T.recapSum(r.asks, r.things.length + (r.more || 0)))}${more ? stop + more : ""}</p>
               <div class="board">${board}</div>
               <p class="recap-ask">${esc(T.recapAsk)}</p>`
            : `<p class="recap-sum">${esc(T.recapNone)}</p>`
        }
      </section>`;
  }

  function renderRest() {
    const s = rest.status;
    if (!s || s.phase !== "resting") return;
    const left = restLeft();
    const over = left <= 0;
    const showRecap = Boolean(rest.recap);
    const statusKind = rest.error ? "err" : (over || showRecap) && rest.loading && !rest.recap ? "load" : "none";
    const stamp = `${over}|${showRecap ? rest.recap.from + rest.recap.to + rest.recap.asks : ""}|${statusKind}|${T.lang}`;
    if (el.rest.dataset.stamp === stamp && el.rest.querySelector(".rest-inner")) {
      rest.over = over;
      const count = el.rest.querySelector(".rest-count");
      if (count) count.textContent = over ? "" : mmss(left);
      return;
    }
    el.rest.dataset.stamp = stamp;
    rest.over = over;
    el.rest.classList.toggle("has-recap", over || showRecap);
    const foot = over
      ? `<button class="btn primary" type="button" data-rest="done">${esc(T.restBack)} <kbd>↵</kbd></button>`
      : `<button class="btn" type="button" data-rest="skip">${esc(T.restSkip)} <kbd>esc</kbd></button>
         <button class="btn" type="button" data-rest="snooze">${esc(T.restSnooze(5))}</button>`;
    el.rest.innerHTML = `
      <div class="rest-inner">
        <h2 class="rest-head">${esc(over ? T.restOver : T.restHead)}</h2>
        <div class="rest-rule"></div>
        <p class="rest-count">${over ? "" : mmss(left)}</p>
        ${showRecap ? recapHtml(rest.recap) : ""}
        ${rest.error ? `<p class="recap-sum" role="status">${esc(T.recapFailed)} <button class="link" type="button" data-rest-retry>${esc(T.recapRetry)}</button></p>` : over && rest.loading && !rest.recap ? `<p class="recap-sum" role="status">${esc(T.recapLoading)}</p>` : ""}
        <div class="rest-foot">${foot}</div>
      </div>`;
    el.rest.querySelectorAll(".strip i").forEach((tick) => (tick.style.left = `${Math.min(1, Math.max(0, Number(tick.dataset.at))) * 100}%`));
  }

  async function restAct(name) {
    const call = { done: api.restDone, skip: api.restSkip, snooze: api.restSnooze, start: api.restStart }[name];
    if (!call) return;
    try {
      applyRest(await call());
    } catch (err) {
      toast(errorText(err));
      return;
    }
    // A tab opened only for this rest closes again where the browser lets
    // it; otherwise it carries on as the page.
    if (name !== "start" && restTab) {
      restTab = false;
      try {
        history.replaceState(null, "", location.pathname);
      } catch {
        // a plain file has no address to tidy
      }
      window.close();
    }
  }

  function renderRestButton() {
    const s = rest.status;
    el.restBtn.hidden = !s;
    if (!s) return;
    const mins = s.dueAt ? Math.max(0, Math.round((s.dueAt + rest.offset - Date.now()) / 60000)) : 0;
    el.restBtn.classList.toggle("is-on", Boolean(s.enabled));
    el.restBtn.innerHTML = `${MOON}<span class="lbl">${esc(T.restBtn)}</span><small>${esc(s.enabled ? T.restIn(mins) : T.restOff)}</small>`;
    el.restBtn.setAttribute("aria-expanded", String(rest.pop));
    el.restBtn.title = T.restSet;
  }

  function renderRestPop() {
    const s = rest.status;
    el.restPop.hidden = !rest.pop || !s;
    if (el.restPop.hidden) return;
    // Update in place if already mounted in the same language, preserving keyboard focus on range sliders!
    if (el.restPop.dataset.lang === T.lang && el.restPop.querySelector('[data-rest-slider="everyMin"]')) {
      el.restPop.querySelectorAll('[data-rest-set="enabled"]').forEach((btn) => {
        btn.setAttribute("aria-pressed", String((btn.dataset.v === "1") === Boolean(s.enabled)));
      });
      for (const [name, val] of [["everyMin", s.everyMin], ["forMin", s.forMin]]) {
        const input = el.restPop.querySelector(`[data-rest-slider="${name}"]`);
        if (input && !(rest.adjusting && document.activeElement === input)) {
          input.value = String(val);
          input.setAttribute("aria-valuetext", T.restMin(val));
          const out = input.closest("label")?.querySelector("output");
          if (out) out.textContent = T.restMin(val);
        }
        el.restPop.querySelectorAll(`[data-rest-set="${name}"]`).forEach((chip) => {
          chip.setAttribute("aria-pressed", String(Number(chip.dataset.v) === Number(val)));
        });
      }
      return;
    }
    el.restPop.dataset.lang = T.lang;
    const presets = (name, list, current) =>
      `<div class="rest-presets">${list
        .map((v) => `<button type="button" data-rest-set="${name}" data-v="${v}" aria-pressed="${Number(current) === v}">${esc(T.restMin(v))}</button>`)
        .join("")}</div>`;
    const slider = (name, label, min, max, step, current, quick) =>
      `<div class="rest-group"><label class="rest-slider"><span>${esc(label)} <output>${esc(T.restMin(current))}</output></span>
        <input type="range" data-rest-slider="${name}" min="${min}" max="${max}" step="${step}" value="${current}" aria-label="${esc(label)}" aria-valuetext="${esc(T.restMin(current))}"></label>${presets(name, quick, current)}</div>`;
    el.restPop.innerHTML = `
      <h3>${esc(T.restSet)}</h3>
      <div class="seg">
        <button type="button" data-rest-set="enabled" data-v="1" aria-pressed="${Boolean(s.enabled)}">${esc(T.restOn)}</button>
        <button type="button" data-rest-set="enabled" data-v="0" aria-pressed="${!s.enabled}">${esc(T.restOff)}</button>
      </div>
      ${slider("everyMin", T.restEvery, 1, 240, 1, s.everyMin, [25, 50, 90])}
      ${slider("forMin", T.restFor, 0.5, 60, 0.5, s.forMin, [0.5, 3, 5, 10])}
      <p class="pop-note">${esc(T.restHint)}</p>
      <div class="pop-foot"><button class="btn" type="button" data-rest="start">${esc(T.restNow)}</button></div>`;
  }

  function closeRestPop() {
    closeEnginePop();
    if (!rest.pop) return;
    rest.pop = false;
    rest.adjusting = false;
    renderRestPop();
    renderRestButton();
  }

  async function setRest(name, value) {
    const patch = { [name]: name === "enabled" ? value === "1" : Number(value) };
    try {
      const was = rest.status && rest.status.enabled;
      applyRest(await api.setRest(patch));
      const s = rest.status;
      if (name === "enabled" && s.enabled && !was) {
        // Asked for while there is a click to hang it on: with it, a rest
        // that falls due while the tab is in the background can say so.
        if (inBrowser && typeof Notification !== "undefined" && Notification.permission === "default") Notification.requestPermission().catch(() => {});
        toast(T.restSaved(s.everyMin));
      } else if (name === "enabled" && !s.enabled) toast(T.restStopped);
    } catch (err) {
      toast(errorText(err));
    }
  }

  // ------------------------------------------------------------- actions  // ------------------------------------------------------------- actions

  function setView(v) {
    state.view = v;
    if (!candidates().some((c) => c.id === state.focusId)) state.focusId = candidates()[0]?.id || null;
  }

  let refreshing = null;

  // One scan at a time; a second request while one is running shares it.
  function refresh() {
    if (!refreshing) refreshing = load().finally(() => (refreshing = null));
    return refreshing;
  }

  async function load() {
    if (!state.view) {
      state.error = null;
      state.errorCode = "";
    }
    try {
      const [meta, v, running] = await Promise.all([api.meta(), api.today(state.pick || "auto"), api.distilling()]);
      let storedTheme = "";
      let storedFont = "";
      let storedScale = 0;
      try {
        if (window.localStorage) {
          storedTheme = window.localStorage.getItem("dotjar.theme") || "";
          storedFont = window.localStorage.getItem("dotjar.font") || "";
          storedScale = Number(window.localStorage.getItem("dotjar.fontScale")) || 0;
        }
      } catch {}
      state.meta = meta;
      const prevEffective = document.documentElement.dataset.theme;
      applyTheme(params.get("theme") || meta.theme || storedTheme || "dark");
      if (document.documentElement.dataset.theme !== prevEffective) {
        paintSky();
        lastDrawn = "";
      }
      applyTypography(params.get("font") || meta.fontFamily || storedFont || "sans", Number(params.get("scale")) || meta.fontScale || storedScale || 100);
      // An explicit language wins; "auto" leaves it to the browser's own.
      const lang = params.get("lang") || window.DotjarWords.language(meta.language) || navigator.language;
      T = window.DotjarWords.copy(lang, params.get("words") || meta.wording, v.daysBack, v.day);
      setView(v);
      if (running && running.kind === "project") {
        state.phase = "ready";
        projectsWorkbench?.attachRunningJob(running);
      } else if (running && state.phase !== "distilling") {
        watchDistill(running);
      } else if (state.phase === "loading") {
        state.phase = "ready";
        // Reopening the tab while/after a background run should recover its outcome.
        if (api.jobStatus) {
          const last = await api.jobStatus();
          if (last?.status === "failed" && last.kind !== "project") {
            state.job = last;
            state.preview = (last.preview || []).map((item) => ({ ...item, preview: true }));
            state.error = errorText({ message: last.error, code: last.code });
            state.errorCode = last.code || "";
          }
        }
      }
    } catch (err) {
      state.phase = "ready";
      state.error = errorText(err);
      state.errorCode = (err && err.code) || "";
    }
    render();
  }

  // Something kept earlier that was put to use today opens where it is kept.
  function openApplied(n) {
    const a = state.view && state.view.growth && (state.view.growth.applied || [])[n];
    if (a && a.file) actions.library(window.DotjarMarkdown.anchorFor(a.file));
    else actions.library();
  }

  // A star on the river opens what it stands for: the card if it still
  // waits, its page in the jar if it was kept.
  function openDot(id) {
    const d = ((state.view && state.view.dots) || []).find((x) => x.id === id);
    if (!d) return;
    if (d.status === "kept" && d.file) return void actions.library(window.DotjarMarkdown.anchorFor(d.file));
    if (d.status === "open") {
      state.focusId = id;
      return void actions.deck();
    }
  }

  // Ask the server to make way for a fresh copy of itself, wait for it to
  // answer on the same address, then load the page again from it.
  async function restartServer() {
    if (!api.restart || state.restarting) return;
    state.restarting = true;
    state.toast = { text: T.restarting };
    render();
    try {
      await api.restart();
    } catch (err) {
      state.restarting = false;
      toast(errorText(err));
      return;
    }
    for (let waited = 0; waited < 20000; waited += 500) {
      await new Promise((r) => setTimeout(r, 500));
      try {
        const meta = await api.meta();
        if (!meta.stale) return location.reload();
      } catch {
        // not back yet
      }
    }
    state.restarting = false;
    toast(T.restartFail);
  }

  function syncCardEditor() {
    const box = el.stage.querySelector("[data-card-editor]");
    if (!box) return;
    const id = box.dataset.cardEditor;
    if (!id) return;
    const prev = state.cardDrafts.get(id) || {};
    const titleEl = box.querySelector('[data-card-field="title"]');
    const payoffEl = box.querySelector('[data-card-field="payoff"]');
    const draftEl = box.querySelector('[data-card-field="draft"]');
    state.cardDrafts.set(id, {
      title: titleEl ? titleEl.value : prev.title || "",
      payoff: payoffEl ? payoffEl.value : prev.payoff || "",
      draft: draftEl ? draftEl.value : prev.draft || "",
    });
  }

  function toggleCardEdit() {
    const cur = focused();
    if (!cur || cur.preview || state.tab !== "open") return;
    if (state.editingCardId === cur.id) {
      syncCardEditor();
      state.editingCardId = null;
    } else {
      if (!state.cardDrafts.has(cur.id)) {
        state.cardDrafts.set(cur.id, { title: cur.title, payoff: cur.payoff || "", draft: cur.draft || "" });
      }
      state.editingCardId = cur.id;
    }
    renderStage();
    if (state.editingCardId === cur.id) {
      el.stage.querySelector('[data-card-field="draft"]')?.focus();
    }
  }

  function go(delta) {
    const list = candidates();
    if (state.tab !== "open" || list.length < 2 || state.busy) return;
    syncCardEditor();
    state.editingCardId = null;
    const i = Math.max(0, list.findIndex((c) => c.id === state.focusId));
    const next = Math.min(list.length - 1, Math.max(0, i + delta));
    if (next === i) return;
    const from = measureDeck();
    state.focusId = list[next].id;
    renderStage();
    if (!reducedMotion()) glideDeck(from, delta);
  }

  function measureDeck() {
    const rect = (selector) => {
      const node = el.stage.querySelector(selector);
      return node ? node.getBoundingClientRect() : null;
    };
    return { card: rect(".card"), prev: rect(".peek.is-prev"), next: rect(".peek.is-next") };
  }

  // Turning a card moves the whole row at once, one motion and no copies:
  // the card that was peeking glides to the middle and grows into the card,
  // the card that was open shrinks back into a peek on the other side, a new
  // peek slides in from beyond the edge. While they move they are bare glass;
  // the words fill in once each has landed, so nothing is seen stretched.
  function glideDeck(from, delta) {
    const ms = 420;
    const easing = "cubic-bezier(0.22, 0.8, 0.24, 1)";
    const fillIn = (node, delay) => {
      for (const part of node.children) part.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, delay, easing: "ease-out", fill: "backwards" });
    };
    // From one box to another: where it was, as big as it was.
    const travel = (r0, r1) => ({
      dx: r0.left + r0.width / 2 - (r1.left + r1.width / 2),
      dy: r0.top + r0.height / 2 - (r1.top + r1.height / 2),
      sx: r0.width / r1.width,
      sy: r0.height / r1.height,
    });
    const card = el.stage.querySelector(".card");
    const source = delta > 0 ? from.next : delta < 0 ? from.prev : null;
    if (card && !source) {
      // Put back, or no peek to come from: it settles in where it is.
      card.animate([{ opacity: 0, transform: "scale(0.97)" }, { opacity: 1, transform: "none" }], { duration: 300, easing });
    }
    if (card && source) {
      const m = travel(source, card.getBoundingClientRect());
      card.animate([{ transform: `translate(${m.dx}px, ${m.dy}px) scale(${m.sx}, ${m.sy})`, opacity: 0.42 }, { transform: "none", opacity: 1 }], { duration: ms, easing });
      fillIn(card, 200);
    }
    if (!delta) return;
    // Peeks keep their own resting transform (centred scale); the move is added on top.
    const PEEK_SCALE = 0.94;
    const move = (node, m, opacity) => {
      node.animate(
        [{ transform: `translate(${m.dx / PEEK_SCALE}px, ${m.dy / PEEK_SCALE}px) scale(${m.sx}, ${m.sy})` }, { transform: "translate(0, 0) scale(1, 1)" }],
        { duration: ms, easing, composite: "add" }
      );
      node.animate([{ opacity }, { opacity: 0.42 }], { duration: ms, easing });
    };
    const behind = el.stage.querySelector(delta > 0 ? ".peek.is-prev" : ".peek.is-next");
    if (behind && from.card) {
      move(behind, travel(from.card, behind.getBoundingClientRect()), 0.9);
      fillIn(behind, 260);
    }
    const ahead = el.stage.querySelector(delta > 0 ? ".peek.is-next" : ".peek.is-prev");
    if (ahead) move(ahead, { dx: delta > 0 ? 90 : -90, dy: 0, sx: 1, sy: 1 }, 0);
  }

  function setTab(tab) {
    if (state.tab === tab || !state.view) return;
    state.tab = tab;
    renderBar();
    renderStage();
    renderStatus();
  }

  // The kept card becomes a star and flies up into the jar.
  async function dropDot(kind) {
    const from = el.stage.querySelector(".card .kind .dot");
    const to = el.library.querySelector(".ico");
    if (!from || !to || reducedMotion()) return;
    const a = from.getBoundingClientRect();
    const c = to.getBoundingClientRect();
    const star = document.createElement("i");
    star.className = "fly";
    star.dataset.kind = kind;
    document.body.appendChild(star);
    const anim = star.animate(
      [
        { transform: `translate(${a.left - 2}px, ${a.top - 2}px) scale(1.5) rotate(0deg)`, opacity: 1 },
        { transform: `translate(${(a.left + c.left) / 2}px, ${Math.min(a.top, c.top) - 30}px) scale(1.9) rotate(120deg)`, opacity: 1, offset: 0.55 },
        { transform: `translate(${c.left + c.width / 2 - 8}px, ${c.top + c.height / 2 - 6}px) scale(0.5) rotate(200deg)`, opacity: 0.3 },
      ],
      { duration: 640, easing: "cubic-bezier(0.3, 0, 0.2, 1)", fill: "forwards" }
    );
    // A hidden window produces no frames; never let the keep wait on one.
    await Promise.race([anim.finished.catch(() => {}), sleep(760)]);
    star.remove();
  }

  async function decide(verb, reason) {
    const cur = focused();
    if (!cur || cur.preview || state.busy || state.tab !== "open") return;
    syncCardEditor();
    state.busy = true;
    const card = el.stage.querySelector(".card");
    const list = candidates();
    const i = list.indexOf(cur);
    const next = list[i + 1] || list[i - 1] || null;
    const draftOverride = state.cardDrafts.get(cur.id);
    const edits =
      verb === "keep" &&
      draftOverride &&
      (draftOverride.title.trim() !== cur.title ||
        draftOverride.payoff.trim() !== (cur.payoff || "") ||
        draftOverride.draft.trim() !== String(cur.draft || "").trim())
        ? {
            title: draftOverride.title.trim() || cur.title,
            payoff: draftOverride.payoff.trim(),
            draft: draftOverride.draft.trim() || cur.draft,
          }
        : undefined;
    try {
      if (card) card.classList.add(verb === "keep" ? "is-kept" : "is-skipped");
      const [v] = await Promise.all([
        verb === "keep" ? api.keep(cur.id, edits) : api.skip(cur.id, reason || undefined),
        verb === "keep" ? dropDot(cur.kind) : pause(220),
      ]);
      const from = measureDeck();
      state.editingCardId = null;
      state.cardDrafts.delete(cur.id);
      state.focusId = next ? next.id : null;
      if (verb === "keep") state.bump = state.bumpJar = true;
      setView(v);
      render();
      // The next card glides in from where it was peeking; the decided one is gone.
      if (!reducedMotion() && state.tab === "open") glideDeck({ ...from, card: null }, list[i + 1] ? 1 : -1);
      if (verb === "keep") {
        const kept = v.kept.find((k) => k.id === cur.id);
        const total = v.jar ? v.jar.total : 0;
        const marked = total === 1 ? T.jarFirst : [10, 25, 50, 100, 200, 300, 500, 1000].includes(total) ? T.jarNth(total) : "";
        const alreadyRated = Boolean(kept && kept.rating && (kept.rating.score || (kept.rating.tags && kept.rating.tags.length)));
        toast(marked || T.keptTo(shortPath((kept && kept.fileLabel) || v.depositDir, 60)), cur.id, null, alreadyRated ? null : cur.id);
      } else if (reason && T.skipReasons && T.skipReasons[reason]) {
        toast(T.skipReasonSaved(T.skipReasons[reason]), cur.id);
      } else {
        toast(T.skipped, cur.id, cur.id);
      }
    } catch (err) {
      render();
      toast(errorText(err));
    } finally {
      state.busy = false;
    }
  }

  async function applyItemRating(itemId, patch, showToast = false) {
    if (!itemId || !api.rateItem) return;
    const all = state.view ? [...(state.view.candidates || []), ...(state.view.kept || [])] : [];
    const target = all.find((x) => x.id === itemId);
    const prev = (target && target.rating) || { score: 0, tags: [] };
    let score = prev.score || 0;
    let tags = Array.isArray(prev.tags) ? [...prev.tags] : [];
    if (patch.score != null) {
      score = patch.toggle && score === patch.score ? 0 : patch.score;
    }
    if (patch.tag) {
      if (tags.includes(patch.tag)) tags = tags.filter((t) => t !== patch.tag);
      else {
        tags.push(patch.tag);
        if (!score) score = 5;
      }
    }
    try {
      const v = await api.rateItem(itemId, { score, tags });
      setView(v);
      renderBar();
      renderStage();
      if (showToast && (score || tags.length)) {
        const tagLabels = tags.map((t) => (T.posTags && T.posTags[t]) || t).join(" · ");
        toast(T.rateSaved(score, tagLabels), itemId);
      } else {
        renderStatus();
      }
    } catch (err) {
      toast(errorText(err));
    }
  }

  async function tagRecentSkip(skipId, reason) {
    if (!skipId || !reason) return;
    try {
      const v = await api.skip(skipId, reason);
      setView(v);
      renderBar();
      const label = (T.skipReasons && T.skipReasons[reason]) || reason;
      toast(T.skipReasonSaved(label), skipId);
    } catch (err) {
      toast(errorText(err));
    }
  }

  async function undo() {
    if (!state.toast || !state.toast.undoId || state.busy) return;
    const id = state.toast.undoId;
    state.toast = null;
    try {
      const v = await api.reopen(id);
      state.focusId = id;
      state.tab = "open";
      setView(v);
      render();
      if (!reducedMotion()) glideDeck({}, 0);
      toast(T.putBack);
    } catch (err) {
      toast(errorText(err));
    }
  }

  async function copyDraft() {
    const cur = focused();
    if (!cur || state.tab !== "open") return;
    syncCardEditor();
    const ed = state.cardDrafts.get(cur.id);
    const title = (ed && ed.title.trim()) || cur.title;
    const draft = (ed && ed.draft.trim()) || cur.draft;
    await api.copy(`# ${title}\n\n${draft}\n`);
    toast(T.copied);
  }

  let pollingJob = false;
  function watchDistill(job) {
    state.phase = "distilling";
    state.error = null;
    if (job) { state.job = job; state.batch = job.total > 1 ? job : null; state.preview = (job.preview || []).map((item) => ({ ...item, day: job.day, preview: true })); }
    if (!state.distillStart) state.distillStart = job?.startedAt || Date.now();
    clearInterval(ticker);
    ticker = setInterval(async () => {
      if (pollingJob) return;
      pollingJob = true;
      try {
        if (api.jobStatus && state.job?.id) {
          const id = state.job.id;
          const next = await api.jobStatus(id);
          if (state.job?.id !== id) return;
          if (!next) {
            clearInterval(ticker); state.phase = "ready"; state.error = T.jobLost; render(); return;
          }
          const changed = next.revision !== state.job.revision || next.day !== state.job.day;
          state.job = next; state.batch = next.total > 1 ? next : null;
          state.preview = (next.preview || []).map((item) => ({ ...item, day: next.day, preview: true }));
          if (next.status !== "running") {
            clearInterval(ticker); state.phase = "ready"; state.distillStart = 0; state.batch = null;
            if (next.status === "succeeded") {
              state.preview = [];
              const result = next.result;
              setView(result.view.day === state.view.day ? result.view : await api.today(state.view.day));
              render();
              const runSum = window.DotjarUsage?.summary
                ? window.DotjarUsage.summary({ usage: result.usage || state.view?.latestRun?.usage, durationMs: result.durationMs ?? (state.view?.latestRun ? undefined : null) }, T.lang !== "en")
                : "";
              const suffix = T.runTelemetrySuffix ? T.runTelemetrySuffix(runSum) : "";
              toast((result.days > 1 ? T.batchDone(result.days, result.found) + (result.failed?.length ? T.batchFailed(result.failed.length) : "") : result.found ? T.distillDone(result.found) : T.distillNone) + suffix);
            } else if (next.status === "cancelled") {
              state.preview = [];
              toast(T.cancelled);
              render();
            } else {
              state.error = errorText({ message: next.error, code: next.code });
              state.errorCode = next.code || "";
              if (api.usage) { try { state.view.latestRun = (await api.usage(state.view.day)).records[0] || null; } catch {} }
              render();
            }
          } else if (changed) {
            // New cards may arrive while someone is reading an older one.
            const scroll = el.stage.querySelector(".md")?.scrollTop;
            render();
            const body = el.stage.querySelector(".md"); if (body && scroll != null) body.scrollTop = scroll;
          }
        } else {
          const p = await api.distilling();
          if (p && p.total > 1) state.batch = p;
          if (!p) { clearInterval(ticker); state.phase = "ready"; await refresh(); }
        }
        renderStatus();
      } catch {
        // Losing the connection never restarts a chargeable job. Poll again.
        renderStatus();
      } finally { pollingJob = false; }
    }, 1000);
  }

  // Go through the day on screen, or, given days, each of them in turn.
  async function distill(days) {
    if (state.phase === "distilling" || !state.view) return;
    const many = Array.isArray(days) && days.length ? days : null;
    state.distillStart = Date.now();
    state.preview = []; state.job = null; state.toast = null;
    // New servers return immediately. The long-lived promise belongs to the
    // session, so closing/reloading a browser never resubmits the model call.
    if (api.startDistill) {
      state.phase = "distilling"; state.error = null; state.errorCode = ""; render();
      try {
        const accepted = await api.startDistill(many || undefined);
        watchDistill({ ...accepted, total: many ? many.length : 1, done: 0, day: many ? many[0] : state.view.day });
      } catch (error) {
        // The response might have been lost after acceptance: recover, don't retry.
        try {
          const running = await api.distilling();
          if (running && running.kind !== "project") watchDistill(running);
          else { state.phase = "ready"; state.error = errorText(error); state.errorCode = (error && error.code) || ""; render(); }
        } catch { state.phase = "ready"; state.error = T.jobLost; state.errorCode = ""; render(); }
      }
      return;
    }
    watchDistill(many ? { done: 0, total: many.length, day: many[0] } : null);
    render();
    try {
      const res = await api.distill(many || undefined);
      setView(res.view);
      state.phase = "ready";
      render();
      const runSum = window.DotjarUsage?.summary
        ? window.DotjarUsage.summary({ usage: res.usage || res.view?.latestRun?.usage, durationMs: res.durationMs }, T.lang !== "en")
        : "";
      const suffix = T.runTelemetrySuffix ? T.runTelemetrySuffix(runSum) : "";
      if (many) toast(T.batchDone(res.days || many.length, res.found || 0) + (res.failed && res.failed.length ? T.batchFailed(res.failed.length) : "") + suffix);
      else if (res.again) toast(T.distillMore(res.found) + suffix);
      else toast((res.found ? T.distillDone(res.found) : T.distillNone) + suffix);
    } catch (err) {
      state.phase = "ready";
      state.error = errorText(err);
      state.errorCode = (err && err.code) || "";
      // A failed answer may still have consumed quota. Refresh just its record.
      if (api.usage && state.view) {
        try { state.view.latestRun = (await api.usage(state.view.day)).records[0] || null; }
        catch { /* keep the original failure visible; details can be retried */ }
      }
      render();
    } finally {
      clearInterval(ticker);
      state.distillStart = 0;
      state.batch = null;
    }
  }

  async function paste() {
    try {
      setView(await api.paste());
      render();
      toast(T.captured);
    } catch (err) {
      toast(errorText(err));
    }
  }

  async function cancelDistill() {
    if (state.phase !== "distilling" || !api.cancelJob) return;
    try {
      await api.cancelJob(state.job?.id);
      clearInterval(ticker);
      state.phase = "ready";
      state.distillStart = 0;
      state.batch = null;
      state.preview = [];
      toast(T.cancelled);
      render();
    } catch (err) {
      toast(errorText(err));
    }
  }

  async function chooseDest() {
    try {
      const next = await api.chooseDepositDir(state.view ? state.view.depositDir : "");
      if (next) {
        setView(next);
        render();
      }
    } catch (err) {
      toast(errorText(err));
    }
  }

  async function openLibrary(anchor) {
    try {
      await api.library(typeof anchor === "string" ? anchor : undefined);
    } catch (err) {
      toast(errorText(err));
    }
  }

  function usableEngines() {
    return (state.meta.engines || []).filter((e) => e.available);
  }

  function renderEnginePop() {
    if (!el.enginePop) return;
    const list = state.meta.engines || [];
    el.enginePop.hidden = !state.enginePop || !list.length;
    if (el.enginePop.hidden) return;
    el.enginePop.setAttribute("aria-label", T.enginePickTitle);
    const activeId = state.meta.engine;
    const neonModel = state.meta.neonModel || "gemini-4-neon-high";
    const tiers = [
      ["gemini-4-neon-high", "High"],
      ["gemini-4-neon-xhigh", "XHigh"],
      ["gemini-4-neon-medium", "Medium"],
      ["gemini-4-neon-low", "Low"],
    ];
    const rows = list
      .map((e) => {
        const metaDesc = {
          "neon-cli": ["Neon", "Gemini 4 Neon · agy", true],
          "claude-cli": ["Claude", "Claude Code CLI", false],
          "codex-cli": ["Codex", "Codex CLI", false],
          openai: [e.model ? T.engineShort("openai", e.model) : T.lang === "en" ? "OpenAI API" : "模型接口", "OpenAI-compatible HTTP", false],
        };
        const [title, sub, isDefault] = metaDesc[e.id] || [e.id, "", false];
        const isActive = e.id === activeId;
        const canConfigApi = e.id === "openai" && !e.available && api.settings && window.DotjarSettings;
        const disabled = !e.available && !canConfigApi;
        const badge = isDefault
          ? `<em class="eng-tag">${esc(T.engineDefaultTag)}</em>`
          : !e.available && !canConfigApi
            ? `<em class="eng-tag is-off">${esc(T.engineNotFound)}</em>`
            : "";
        return `<button class="eng-option${isActive ? " is-on" : ""}" type="button" ${
          canConfigApi ? 'data-eng-config="1"' : `data-eng-pick="${esc(e.id)}"`
        } ${disabled ? "disabled" : ""} aria-pressed="${isActive}">
          <span class="eng-main">
            <span class="eng-title">${esc(title)} ${badge}</span>
            <span class="eng-sub">${esc(canConfigApi ? T.engineConfigApi : e.model && e.id !== "neon-cli" ? `${sub} · ${e.model}` : sub)}</span>
          </span>
          <span class="eng-check" aria-hidden="true">${isActive ? "✓" : ""}</span>
        </button>${
          e.id === "neon-cli" && e.available
            ? `<div class="eng-tiers" role="group" aria-label="${esc(T.neonTierLabel)}">
                <span>${esc(T.neonTierLabel)}</span>
                <div class="rest-presets">${tiers
                  .map(([m, lbl]) => `<button type="button" data-neon-tier="${m}" aria-pressed="${activeId === "neon-cli" && neonModel === m}">${esc(lbl)}</button>`)
                  .join("")}</div>
              </div>`
            : ""
        }`;
      })
      .join("");
    el.enginePop.innerHTML = `<h3>${esc(T.enginePickTitle)}</h3><div class="eng-list">${rows}</div>`;
  }

  function closeEnginePop() {
    if (!state.enginePop) return;
    state.enginePop = false;
    renderEnginePop();
    if (el.engine) el.engine.setAttribute("aria-expanded", "false");
  }

  async function selectEngine(id, model) {
    if (state.phase === "distilling") return;
    try {
      state.meta = { ...state.meta, ...(await api.setEngine(id, model)) };
      closeEnginePop();
      render();
      toast(T.engineSwitched(T.engineShort(state.meta.engine, state.meta.engineModel)));
    } catch (err) {
      toast(errorText(err));
    }
  }

  // Hand the going-through to the next engine this machine has.
  async function switchEngine() {
    const choices = usableEngines();
    if (choices.length < 2 || state.phase === "distilling") return;
    const next = choices[(choices.findIndex((e) => e.id === state.meta.engine) + 1) % choices.length];
    await selectEngine(next.id);
  }

  async function toggleLanguage() {
    const next = T.lang === "zh" ? "en" : "zh";
    if (params.has("lang")) {
      params.delete("lang");
      try {
        const q = params.toString();
        history.replaceState(null, "", location.pathname + (q ? `?${q}` : "") + location.hash);
      } catch {
        // file:// or restricted history
      }
    }
    try {
      if (api.saveSettings) await api.saveSettings({ language: next });
      state.meta = { ...state.meta, language: next };
      lastDrawn = "";
      await refresh();
      if (projectsWorkbench) await projectsWorkbench.refresh();
    } catch (err) {
      toast(errorText(err));
    }
  }

  // Switch between today and yesterday.
  function otherDay() {
    const v = state.view;
    if (!v || state.switching) return;
    if (!v.daysBack && !v.earlier) return;
    showDay(v.daysBack ? v.todayKey : dayOffset(v.todayKey, -1));
  }

  // Look at another day. Picking today goes back to following the calendar.
  async function showDay(key) {
    const v = state.view;
    if (!v || state.switching || key === v.day) return;
    // Asked for by name, today is shown even while it is still empty; left
    // alone, the page shows the last day that had work in it.
    state.pick = key;
    state.focusId = null;
    state.tab = "today";
    // Reading another day can take seconds. The page says so in the middle
    // of the screen straight away, with something moving, so that it is never
    // taken for having frozen.
    state.switching = key;
    render();
    await refresh();
    state.switching = false;
    render();
  }

  const actions = {
    overviewPrev: () => turnOverview(-1),
    overviewNext: () => turnOverview(1),
    growthMore: () => {
      growthMoreDay = growthMoreDay === state.view.day ? null : state.view.day;
      renderOverview(state.view);
      el.stage.querySelector('[data-act="growthMore"]')?.focus({ preventScroll: true });
    },
    growthToggle: () => {
      growthExpandedDay = growthExpandedDay === state.view.day ? null : state.view.day;
      renderOverview(state.view);
      el.stage.querySelector(".growth-toggle")?.focus({ preventScroll: true });
    },
    keep: () => decide("keep"),
    toggleCardEdit,
    skip: () => decide("skip"),
    copy: copyDraft,
    undo,
    taste: openTaste,
    preview: (id) => {
      const item = candidates().find((candidate) => candidate.preview && (!id || candidate.id === id));
      if (item) { state.focusId = item.id; state.tab = "open"; render(); }
    },
    usage: () => window.DotjarUsage.open(api, state.view.day, document.documentElement.lang !== "en"),
    distill: () => distill(),
    cancelJob: cancelDistill,
    settings: openSettings,
    projects: () => setTab("projects"),
    paste,
    dest: chooseDest,
    library: openLibrary,
    deck: () => setTab("open"),
    otherDay,
    engine: switchEngine,
    reload: () => refresh(),
    restart: () => restartServer(),
  };

  // -------------------------------------------------------------- events

  el.stage.addEventListener("input", (e) => {
    if (e.target.matches("[data-card-field]")) syncCardEditor();
  });

  el.stage.addEventListener("change", (e) => {
    if (e.target.matches(".growth-check")) readGrowth(e.target);
    if (projectsWorkbench && state.tab === "projects") projectsWorkbench.onChange(e);
  });

  document.addEventListener("click", async (e) => {
    const toastReason = e.target.closest("[data-toast-reason]");
    if (toastReason) {
      e.stopPropagation();
      return void tagRecentSkip(toastReason.dataset.skipId, toastReason.dataset.toastReason);
    }
    const toastScore = e.target.closest("[data-toast-score]");
    if (toastScore) {
      e.stopPropagation();
      return void applyItemRating(toastScore.dataset.rateId, { score: Number(toastScore.dataset.toastScore) }, true);
    }
    const toastPos = e.target.closest("[data-toast-pos]");
    if (toastPos) {
      e.stopPropagation();
      return void applyItemRating(toastPos.dataset.rateId, { tag: toastPos.dataset.toastPos }, true);
    }
    const rateScoreBtn = e.target.closest("[data-rate-score]");
    if (rateScoreBtn && focused()) {
      return void applyItemRating(focused().id, { score: Number(rateScoreBtn.dataset.rateScore), toggle: true }, false);
    }
    const rateTagBtn = e.target.closest("[data-rate-tag]");
    if (rateTagBtn && focused()) {
      return void applyItemRating(focused().id, { tag: rateTagBtn.dataset.rateTag }, false);
    }
    const settledScoreBtn = e.target.closest("[data-settled-score]");
    if (settledScoreBtn) {
      return void applyItemRating(settledScoreBtn.dataset.itemId, { score: Number(settledScoreBtn.dataset.settledScore), toggle: true }, true);
    }
    const settledAgBtn = e.target.closest("[data-settled-agent]");
    if (settledAgBtn) {
      const target = settledAgBtn.dataset.settledAgent || "all";
      state.settledAgent = target === state.settledAgent && target !== "all" ? "all" : target;
      renderStage();
      return;
    }

    const copySnippetBtn = e.target.closest("[data-copy-snippet]");
    if (copySnippetBtn) {
      await api.copy(copySnippetBtn.dataset.copySnippet);
      toast(T.copied);
      return;
    }
    const skipChip = e.target.closest("[data-skip-reason]");
    if (skipChip) {
      return void decide("skip", skipChip.dataset.skipReason);
    }
    if (projectsWorkbench && state.tab === "projects" && el.stage.contains(e.target)) {
      if (await projectsWorkbench.handleClick(e)) return;
    }
    const act = e.target.closest("[data-act]");
    if (act && act.dataset.act === "task") return void openTask(Number(act.dataset.index));
    if (act && act.dataset.act === "openTerm") return void openTermById(act.dataset.termId);
    if (act && act.dataset.act === "keepTerm") return void decideLexiconTerm(act.dataset.termId, "kept");
    if (act && act.dataset.act === "knowTerm") return void decideLexiconTerm(act.dataset.termId, "known");
    if (act && act.dataset.act === "preview") return void actions.preview(act.dataset.previewId);
    if (act && act.dataset.act === "dot") return void openDot(act.dataset.id);
    if (act && act.dataset.act === "applied") return void openApplied(Number(act.dataset.n));
    if (act && actions[act.dataset.act]) return void actions[act.dataset.act]();
    const tab = e.target.closest("[data-tab]");
    if (tab) return void setTab(tab.dataset.tab);
    const step = e.target.closest("[data-step]");
    if (step) return void go(Number(step.dataset.step));
    const peek = e.target.closest("[data-go]");
    if (peek) {
      const list = candidates();
      const to = list.findIndex((c) => c.id === peek.dataset.go);
      const from = list.findIndex((c) => c.id === state.focusId);
      if (to !== -1) go(to - from);
      return;
    }
    // An entry opens in the library, scrolled to and unfolded.
    const row = e.target.closest(".row[data-path]");
    if (row) openLibrary(window.DotjarMarkdown.anchorFor(row.dataset.path));
  });

  el.close.addEventListener("click", () => api.hide());
  el.library.addEventListener("click", openLibrary);
  if (el.themeBtn) el.themeBtn.addEventListener("click", toggleTheme);
  if (el.lang) el.lang.addEventListener("click", toggleLanguage);
  if (el.taste) el.taste.addEventListener("click", openTaste);
  if (el.settings) el.settings.addEventListener("click", openSettings);
  el.date.addEventListener("click", (e) => {
    e.stopPropagation();
    closeRestPop();
    closeEnginePop();
    closeFontPop();
    if (state.cal.open) closeCal();
    else openCal();
  });
  el.cal.addEventListener("click", (e) => {
    e.stopPropagation();
    onCalClick(e);
  });
  // A click anywhere else puts the calendar away, and the popovers too.
  document.addEventListener("click", () => {
    closeCal();
    closeRestPop();
    closeEnginePop();
    closeFontPop();
  });
  if (el.fontBtn && el.fontPop) {
    el.fontBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      closeCal();
      closeRestPop();
      closeEnginePop();
      state.fontPop = !state.fontPop;
      renderFontPop();
    });
    el.fontPop.addEventListener("click", (e) => {
      e.stopPropagation();
      const prefBtn = e.target.closest("[data-pref-act]");
      if (prefBtn) {
        const act = prefBtn.dataset.prefAct;
        if (act === "theme") return void toggleTheme().then(() => renderFontPop());
        if (act === "lang") return void Promise.resolve(toggleLanguage()).then(() => renderFontPop());
        closeFontPop();
        if (act === "taste") return void openTaste();
        if (act === "settings") return void openSettings();
        if (act === "updates") return void document.querySelector(".update-tool")?.click();
      }
      const famBtn = e.target.closest("[data-set-font]");
      if (famBtn) return void persistTypography({ fontFamily: famBtn.dataset.setFont });
      const stepBtn = e.target.closest("[data-step-scale]");
      if (stepBtn) {
        const nextSc = Math.min(135, Math.max(85, (state.meta.fontScale || 100) + Number(stepBtn.dataset.stepScale)));
        return void persistTypography({ fontScale: nextSc });
      }
      const rstBtn = e.target.closest("[data-reset-scale]");
      if (rstBtn) return void persistTypography({ fontScale: 100 });
    });
    el.fontPop.addEventListener("input", (e) => {
      if (!e.target.matches(".font-scale-slider")) return;
      const sc = Number(e.target.value);
      applyTypography(state.meta.fontFamily, sc);
      const rst = el.fontPop.querySelector("[data-reset-scale]");
      if (rst) rst.textContent = `${state.meta.fontScale}%`;
      if (el.fontBtn) {
        const pill = el.fontBtn.querySelector(".font-scale-pill");
        if (sc === 100 && pill) pill.remove();
        else if (sc !== 100 && pill) pill.textContent = `${sc}%`;
      }
    });
    el.fontPop.addEventListener("change", (e) => {
      if (!e.target.matches(".font-scale-slider")) return;
      persistTypography({ fontScale: Number(e.target.value) });
    });
  }
  el.restBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    closeCal();
    closeEnginePop();
    closeFontPop();
    rest.pop = !rest.pop;
    renderRestPop();
    renderRestButton();
  });
  el.restPop.addEventListener("input", (e) => {
    if (!e.target.matches("[data-rest-slider]")) return;
    rest.adjusting = true;
    const text = T.restMin(Number(e.target.value));
    e.target.setAttribute("aria-valuetext", text);
    e.target.closest("label").querySelector("output").textContent = text;
  });
  el.restPop.addEventListener("change", (e) => {
    if (!e.target.matches("[data-rest-slider]")) return;
    rest.adjusting = false;
    setRest(e.target.dataset.restSlider, e.target.value);
  });
  for (const ev of ["pointerup", "keyup", "focusout"]) {
    el.restPop.addEventListener(ev, (e) => {
      if (e.target && e.target.matches && e.target.matches("[data-rest-slider]")) rest.adjusting = false;
    });
  }
  el.restPop.addEventListener("click", (e) => {
    e.stopPropagation();
    const set = e.target.closest("[data-rest-set]");
    if (set) return void setRest(set.dataset.restSet, set.dataset.v);
    const go = e.target.closest("[data-rest]");
    if (go) {
      closeRestPop();
      restAct(go.dataset.rest);
    }
  });
  el.rest.addEventListener("click", (e) => {
    if (e.target.closest("[data-rest-retry]")) return void loadRecap();
    e.stopPropagation();
    const go = e.target.closest("[data-rest]");
    if (go) restAct(go.dataset.rest);
  });
  el.engine.addEventListener("click", (e) => {
    e.stopPropagation();
    closeCal();
    if (rest.pop) {
      rest.pop = false;
      rest.adjusting = false;
      renderRestPop();
      renderRestButton();
    }
    state.enginePop = !state.enginePop;
    renderEnginePop();
    el.engine.setAttribute("aria-expanded", String(state.enginePop));
  });
  if (el.enginePop) {
    el.enginePop.addEventListener("click", (e) => {
      e.stopPropagation();
      if (e.target.closest("[data-eng-config]")) {
        closeEnginePop();
        openSettings();
        return;
      }
      const tier = e.target.closest("[data-neon-tier]");
      if (tier) {
        selectEngine("neon-cli", tier.dataset.neonTier);
        return;
      }
      const pick = e.target.closest("[data-eng-pick]");
      if (pick) selectEngine(pick.dataset.engPick);
    });
  }

  document.addEventListener("keydown", (e) => {
    // When a modal dialog is open, let the dialog own all keys.
    if (document.querySelector("dialog[open]")) return;
    // During a rest the keys belong to it: out early, or back when it is over.
    if (rest.status && rest.status.phase === "resting") {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "Escape") restAct(rest.over ? "done" : "skip");
      else if (e.key === "Enter" && rest.over && !(document.activeElement && document.activeElement.tagName === "BUTTON")) restAct("done");
      return;
    }
    if (state.enginePop) {
      if (e.key === "Escape") {
        closeEnginePop();
        el.engine?.focus();
      }
      return;
    }
    if (state.fontPop) {
      if (e.key === "Escape") {
        closeFontPop();
        el.fontBtn?.focus();
      }
      return;
    }
    if (rest.pop) {
      if (e.key === "Escape") {
        closeRestPop();
        el.restBtn?.focus();
      }
      return;
    }
    if (state.cal.open) {
      if (e.key === "Escape") {
        closeCal();
        el.date?.focus();
      }
      return; // while the calendar is open, it has the keyboard
    }
    const active = document.activeElement;
    const tag = active && active.tagName ? active.tagName.toUpperCase() : "";
    const inEditable = ["INPUT", "TEXTAREA", "SELECT"].includes(tag) || Boolean(active && active.isContentEditable);
    if (inEditable) {
      if (e.key === "Escape") active.blur();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "v") {
      e.preventDefault();
      paste();
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    // Focused SVG stars on the galaxy river respond to Enter and Space.
    if ((e.key === "Enter" || e.key === " ") && active && active.closest && active.closest('.star[data-act="dot"]')) {
      e.preventDefault();
      openDot(active.closest('.star[data-act="dot"]').dataset.id);
      return;
    }
    // A focused button, link, or details summary handles its own Enter and Space.
    const onInteractive = ["BUTTON", "INPUT", "SUMMARY", "A"].includes(tag);
    const deciding = state.tab === "open" && candidates().length > 0 && !focused()?.preview && !state.error;
    switch (e.key) {
      case "Escape":
        // Out of the cards or the list first; from the day itself, put the veil away.
        if (state.tab !== "today") setTab("today");
        else api.hide();
        break;
      case "ArrowRight":
      case "j":
        go(1);
        e.preventDefault();
        break;
      case "ArrowLeft":
      case "k":
        go(-1);
        e.preventDefault();
        break;
      case "Enter":
        if (onInteractive) return;
        if (deciding) decide("keep");
        else if (state.tab !== "projects") {
          const primary = el.stage.querySelector(".btn.primary[data-act]");
          if (primary && actions[primary.dataset.act]) actions[primary.dataset.act]();
        }
        break;
      case "Backspace":
      case "Delete":
      case "x":
        if (deciding) decide("skip");
        break;
      case "c":
        if (state.tab === "open" && focused()) copyDraft();
        break;
      case "r":
        if (state.tab !== "projects" && state.view && state.view.stats.sessions) distill();
        break;
      case "z":
        undo();
        break;
      case "l":
        openLibrary();
        break;
      case "y":
        otherDay();
        break;
      case "e":
        switchEngine();
        break;
      case "1":
        setTab("today");
        break;
      case "2":
        setTab(projectsWorkbench ? "projects" : "open");
        break;
      case "3":
        setTab(projectsWorkbench ? "open" : "settled");
        break;
      case "4":
        if (projectsWorkbench) setTab("settled");
        break;
      default:
        return;
    }
  });

  // Sideways on a trackpad, or a swipe on a touch screen, turns the card. The
  // card follows the fingers a little and turns after a short pull; the
  // coasting that follows is ignored, but a fresh flick is not.
  const swipe = { travelled: 0, turned: false, idle: null, last: 0 };
  const settleCard = () => {
    const card = el.stage.querySelector(".card");
    if (card) {
      card.style.transition = "transform 0.28s cubic-bezier(0.2, 0.9, 0.3, 1)";
      card.style.transform = "";
    }
  };
  el.stage.addEventListener(
    "wheel",
    (e) => {
      if (state.tab !== "open" || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      e.preventDefault();
      const size = Math.abs(e.deltaX);
      // A new flick: the coasting had died down, or the push turned around.
      if (swipe.turned && ((size > 4 && size > swipe.last * 1.8) || Math.sign(e.deltaX) !== Math.sign(swipe.travelled))) {
        swipe.turned = false;
        swipe.travelled = 0;
      }
      swipe.last = size;
      clearTimeout(swipe.idle);
      swipe.idle = setTimeout(() => {
        if (!swipe.turned) settleCard();
        swipe.travelled = 0;
        swipe.turned = false;
        swipe.last = 0;
      }, 90);
      if (swipe.turned) return;
      swipe.travelled += e.deltaX;
      const card = el.stage.querySelector(".card");
      if (card && !reducedMotion()) {
        card.style.transition = "none";
        card.style.transform = `translateX(${(-Math.sign(swipe.travelled) * Math.min(60, Math.abs(swipe.travelled) * 0.5)).toFixed(1)}px)`;
      }
      if (Math.abs(swipe.travelled) > 34) {
        swipe.turned = true;
        go(swipe.travelled > 0 ? 1 : -1);
        settleCard();
      }
    },
    { passive: false }
  );
  let touchAt = null;
  el.stage.addEventListener("touchstart", (e) => (touchAt = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null), { passive: true });
  el.stage.addEventListener(
    "touchend",
    (e) => {
      if (!touchAt || state.tab !== "open") return;
      const dx = e.changedTouches[0].clientX - touchAt.x;
      const dy = e.changedTouches[0].clientY - touchAt.y;
      touchAt = null;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1);
    },
    { passive: true }
  );

  // When the page was last looked at; after a long absence it starts on today again.
  let lastSeen = Date.now();
  let enteringTimer = null;

  // Each time the veil is lowered: replay the entrance and look again.
  function entered() {
    if (nativeRest) return void pollRest();
    if (Date.now() - lastSeen > 30 * 60 * 1000) state.pick = undefined;
    lastSeen = Date.now();
    document.body.classList.remove("is-entering");
    void document.body.offsetWidth;
    document.body.classList.add("is-entering");
    // Only for the entrance: left on, every card rendered later would play it again.
    clearTimeout(enteringTimer);
    enteringTimer = setTimeout(() => document.body.classList.remove("is-entering"), 1200);
    lastDrawn = ""; // the stars come in again
    refresh();
    pollRest();
  }

  if (api.onShown) api.onShown(entered);
  if (api.onCaptured) api.onCaptured(refresh);
  let resizeFrame = 0;
  window.addEventListener("resize", () => {
    if (resizeFrame) return;
    resizeFrame = requestAnimationFrame(() => {
      resizeFrame = 0;
      paintSky();
      if (state.tab === "today") renderStage(); // the river is drawn to the window's size
      else if (state.tab === "open") fitPhrases(el.stage.querySelector(".card-title"));
    });
  });

  // The river is painted in the sky's colours; when the system changes
  // between light and dark it is painted again.
  window.matchMedia("(prefers-color-scheme: light)").addEventListener("change", () => {
    if (state.meta.theme === "auto") {
      applyTheme("auto");
      paintSky();
      lastDrawn = "";
      renderBar();
    }
    if (state.tab === "today") renderStage();
  });

  // Asked now and then whether a rest is due; a tab in the background is
  // only let run about once a minute, which is often enough.
  setInterval(pollRest, nativeRest ? 1000 : 15000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) pollRest();
  });

  if (nativeRest) {
    // A reminder must not wait for a transcript scan or change the day the
    // person's normal browser is looking at.
    document.body.classList.add("native-rest");
    api.meta().then((meta) => {
      T = window.DotjarWords.copy(meta.language === "auto" ? navigator.language : meta.language, meta.wording);
      document.documentElement.lang = T.lang;
      pollRest();
    }).catch(() => tellRestWindow("close"));
    return;
  }
  try {
    const bootTheme = params.get("theme") || (window.localStorage && window.localStorage.getItem("dotjar.theme")) || "dark";
    applyTheme(bootTheme);
  } catch {}
  paintSky();
  render();
  if (host && !inBrowser) refresh(); // the desktop app announces each showing itself
  else entered();
})();
