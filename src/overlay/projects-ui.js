"use strict";

// Project-centric retrospective workbench: multi-day campaign selector,
// in-repo rule patch editor/writer (AGENTS.md / CLAUDE.md), editable
// first-principles synthesis with knowledge-base note merging, and
// anti-cognitive-offloading delegation audit.

(function (root) {
  function createWorkbench(deps) {
    const { api, stage, getT, esc, renderMarkdown, toast, errorText, openSettings, openLibrary, onJobState } = deps;

    const st = {
      days: 14,
      loading: false,
      list: [],
      selectedId: "",
      detail: null,
      detailLoading: false,
      error: "",
      errorCode: "",
      editingSyn: false,
      draftTitle: "",
      draftMd: "",
      patchEdits: new Map(), // patchId -> { targetFile, content }
      auditEdits: new Map(), // auditId -> { checked, userNote }
      job: null,
      pollTimer: null,
    };

    function isActiveTab() {
      return deps.isActive();
    }

    async function loadList(preserveSelection = true) {
      if (!api.projects) return;
      st.loading = true;
      st.error = "";
      if (isActiveTab()) render();
      try {
        const res = await api.projects(st.days);
        st.list = res.projects || [];
        if (!preserveSelection || !st.list.some((p) => p.id === st.selectedId)) {
          st.selectedId = st.list[0]?.id || "";
        }
        st.loading = false;
        if (st.selectedId) await selectProject(st.selectedId, false);
        else if (isActiveTab()) render();
      } catch (err) {
        st.loading = false;
        st.error = errorText(err);
        st.errorCode = err && err.code;
        if (isActiveTab()) render();
      }
    }

    async function selectProject(id, shouldRender = true) {
      st.selectedId = id;
      st.detailLoading = true;
      st.editingSyn = false;
      st.error = "";
      if (shouldRender && isActiveTab()) render();
      try {
        const detail = await api.projectDetail(id, st.days);
        applyDetail(detail);
      } catch (err) {
        st.error = errorText(err);
        st.errorCode = err && err.code;
      } finally {
        st.detailLoading = false;
        if (isActiveTab()) render();
      }
    }

    function applyDetail(detail) {
      st.detail = detail;
      const retro = detail?.retro;
      st.draftTitle = retro?.synthesis?.title || "";
      st.draftMd = retro?.synthesis?.markdown || "";
      st.patchEdits.clear();
      st.auditEdits.clear();
      for (const p of retro?.rulePatches || []) {
        st.patchEdits.set(p.id, { targetFile: p.targetFile || detail.primaryRuleTarget || "AGENTS.md", content: p.content || "" });
      }
      for (const a of retro?.delegationAudit || []) {
        st.auditEdits.set(a.id, { checked: Boolean(a.checked), userNote: a.userNote || "" });
      }
    }

    function syncInputsFromDom() {
      if (!isActiveTab()) return;
      const titleInput = stage.querySelector("[data-syn-title]");
      const mdInput = stage.querySelector("[data-syn-md]");
      if (titleInput) st.draftTitle = titleInput.value;
      if (mdInput) st.draftMd = mdInput.value;
      stage.querySelectorAll("[data-patch-card]").forEach((card) => {
        const id = card.dataset.patchCard;
        const target = card.querySelector("[data-patch-target]")?.value;
        const content = card.querySelector("[data-patch-content]")?.value;
        if (id && (target || content != null)) {
          const prev = st.patchEdits.get(id) || {};
          st.patchEdits.set(id, { targetFile: target || prev.targetFile || "AGENTS.md", content: content != null ? content : prev.content || "" });
        }
      });
      stage.querySelectorAll("[data-audit-row]").forEach((row) => {
        const id = row.dataset.auditRow;
        const check = row.querySelector("[data-audit-check]");
        const note = row.querySelector("[data-audit-note]");
        if (id) {
          st.auditEdits.set(id, { checked: Boolean(check?.checked), userNote: note ? note.value : "" });
        }
      });
    }

    async function startRetro() {
      if (!st.selectedId || st.job) return;
      st.error = "";
      st.errorCode = "";
      if (api.startProjectRetro) {
        try {
          const accepted = await api.startProjectRetro(st.selectedId, st.days);
          watchJob({ ...accepted, status: "running", stage: "analyzing" });
        } catch (err) {
          st.error = errorText(err);
          st.errorCode = err && err.code;
          render();
        }
        return;
      }
      // Demo or legacy synchronous fallback.
      st.job = { id: "local", startedAt: Date.now(), stage: "analyzing", projectId: st.selectedId };
      onJobState?.(st.job);
      render();
      try {
        const res = await api.projectRetro(st.selectedId, st.days);
        st.job = null;
        onJobState?.(null);
        if (res?.detail) applyDetail(res.detail);
        await loadList(true);
      } catch (err) {
        st.job = null;
        onJobState?.(null);
        st.error = errorText(err);
        st.errorCode = err && err.code;
        render();
      }
    }

    function watchJob(initial) {
      st.job = { ...initial, startedAt: initial.startedAt || Date.now(), stage: initial.stage || "analyzing" };
      onJobState?.(st.job);
      if (isActiveTab()) render();
      clearInterval(st.pollTimer);
      let busy = false;
      st.pollTimer = setInterval(async () => {
        if (busy || !st.job) return;
        busy = true;
        try {
          const next = await api.jobStatus(st.job.id);
          if (!next) {
            clearInterval(st.pollTimer);
            st.job = null;
            onJobState?.(null);
            if (isActiveTab()) render();
            return;
          }
          st.job = next;
          if (next.status === "running") {
            updateRunningIndicator();
          } else {
            clearInterval(st.pollTimer);
            st.job = null;
            onJobState?.(null);
            if (next.status === "succeeded") {
              if (next.result?.detail && next.result.detail.id === st.selectedId) applyDetail(next.result.detail);
              await loadList(true);
              const T = getT();
              const runSum = root.DotjarUsage?.summary
                ? root.DotjarUsage.summary({ usage: next.result?.usage || next.result?.detail?.retro?.usage, durationMs: next.result?.durationMs || next.result?.detail?.retro?.durationMs }, T.lang !== "en")
                : "";
              if (T.projDoneToast) toast(T.projDoneToast(runSum));
            } else if (next.status === "cancelled") {
              toast(getT().cancelled);
              if (isActiveTab()) render();
            } else {
              st.error = errorText({ message: next.error, code: next.code });
              st.errorCode = next.code || "";
              if (isActiveTab()) render();
            }
          }
        } catch {
          // Transient poll glitch: keep watching.
        } finally {
          busy = false;
        }
      }, 900);
    }

    function updateRunningIndicator() {
      if (!isActiveTab() || !st.job) return;
      const T = getT();
      const node = stage.querySelector("[data-proj-progress]");
      if (node) {
        const secs = Math.max(0, Math.round((Date.now() - st.job.startedAt) / 1000));
        const stageText = T.projStages[st.job.stage] || T.projStages.analyzing;
        const tok = st.job.usage?.total;
        const tokText = typeof tok === "number" ? ` · ${tok.toLocaleString(T.lang === "en" ? "en-US" : "zh-CN")} tokens` : "";
        node.textContent = T.projRunning(secs, stageText) + tokText;
      }
    }

    async function cancelRetro() {
      if (!st.job || !api.cancelJob) return;
      try {
        await api.cancelJob(st.job.id);
        clearInterval(st.pollTimer);
        st.job = null;
        onJobState?.(null);
        toast(getT().cancelled);
        if (isActiveTab()) render();
      } catch (err) {
        toast(errorText(err));
      }
    }

    function collectAuditPayload() {
      syncInputsFromDom();
      return [...st.auditEdits.entries()].map(([id, val]) => ({ id, checked: val.checked, userNote: val.userNote }));
    }

    function render() {
      if (!isActiveTab()) return;
      const T = getT();
      const windows = [3, 7, 14, 30]
        .map((d) => `<button class="chip${st.days === d ? " is-on" : ""}" type="button" data-proj-days="${d}" aria-pressed="${st.days === d}">${esc(T.projWindow(d))}</button>`)
        .join("");

      if (st.loading && !st.list.length) {
        stage.innerHTML = `<section class="card is-lead"><h2 class="card-title">${esc(T.tabProjects)}</h2><p class="lead-text">${esc(T.projLead)}</p><div class="reading" aria-hidden="true"><i></i><i></i><i></i></div></section>`;
        return;
      }

      if (!st.list.length) {
        stage.innerHTML = `<section class="card is-lead">
          <h2 class="card-title">${esc(T.tabProjects)}</h2>
          <p class="lead-text">${esc(st.error || T.projEmpty)}</p>
          <div class="proj-windows">${windows}</div>
        </section>`;
        return;
      }

      const currentSummary = st.list.find((p) => p.id === st.selectedId) || st.list[0];
      const detail = st.detail && st.detail.id === currentSummary.id ? st.detail : null;
      const retro = detail?.retro || null;
      const runningThis = st.job && (!st.job.projectId || st.job.projectId === currentSummary.id);
      const needsConfig = ["NO_CLI", "NO_CODEX", "NO_API"].includes(st.errorCode);

      const projectPills = st.list
        .map((p) => {
          const active = p.id === currentSummary.id;
          const badge = p.retro?.openPatches ? `<b>${p.retro.openPatches}</b>` : p.correctionTurns ? `<small class="corr-dot">⚡${p.correctionTurns}</small>` : "";
          return `<button class="proj-pill${active ? " is-on" : ""}" type="button" data-proj-pick="${esc(p.id)}" aria-pressed="${active}">
            <span class="proj-pill-name">${esc(p.name)}</span>
            <span class="proj-pill-sub">${esc(p.label)}</span>
            ${badge}
          </button>`;
        })
        .join("");

      let bodyHtml = "";
      if (st.detailLoading && !detail) {
        bodyHtml = `<div class="reading" aria-hidden="true"><i></i><i></i><i></i></div>`;
      } else if (!retro) {
        bodyHtml = `<div class="proj-blank">
          <p>${esc(T.projNotYet)}</p>
        </div>`;
      } else {
        bodyHtml = renderRetroPanels(T, currentSummary, detail, retro);
      }

      const secs = st.job ? Math.max(0, Math.round((Date.now() - st.job.startedAt) / 1000)) : 0;
      const stageText = st.job ? T.projStages[st.job.stage] || T.projStages.analyzing : "";

      stage.innerHTML = `
        <section class="proj-workbench">
          <header class="proj-top">
            <div class="proj-top-text">
              <h2 class="proj-heading">${esc(T.tabProjects)}</h2>
              <p class="proj-lead">${esc(T.projLead)}</p>
            </div>
            <div class="proj-windows" role="group">${windows}</div>
          </header>

          <div class="proj-layout">
            <aside class="proj-sidebar" aria-label="${esc(T.tabProjects)}">${projectPills}</aside>
            <div class="proj-main card">
              <header class="proj-head">
                <div>
                  <h3 class="proj-title">${esc(currentSummary.label)}</h3>
                  <p class="proj-meta">${esc(T.projMeta(currentSummary.sessions, currentSummary.turns, currentSummary.correctionTurns, currentSummary.activeDays))}${
                    currentSummary.ruleFiles?.length ? ` · ${esc(currentSummary.ruleFiles.join(" / "))}` : ""
                  }${retro ? ` · ${esc(T.projSince(currentSummary.turnsSinceRetro))}` : ""}${
                    retro && root.DotjarUsage?.summary && root.DotjarUsage.summary(retro, T.lang !== "en")
                      ? ` · ⚡ ${esc(root.DotjarUsage.summary(retro, T.lang !== "en"))}`
                      : ""
                  }</p>
                </div>
                <div class="proj-cta">
                  ${
                    st.job
                      ? `<span class="proj-running-text" data-proj-progress>${esc(T.projRunning(secs, stageText))}</span>
                         <button class="btn" type="button" data-proj-act="cancel">${esc(T.cancel)}</button>`
                      : `<button class="btn primary" type="button" data-proj-act="run">${esc(retro ? T.projRerun : T.projRun)}</button>`
                  }
                </div>
              </header>

              ${
                st.error
                  ? `<div class="error-banner" role="alert">
                      <span>${esc(st.error)}</span>
                      ${needsConfig ? `<button class="btn" type="button" data-proj-act="settings">${esc(T.openSettings)}</button>` : ""}
                    </div>`
                  : ""
              }

              ${runningThis && !retro ? `<div class="reading" aria-hidden="true"><i></i><i></i><i></i></div>` : bodyHtml}
            </div>
          </div>
        </section>`;
    }

    function renderRetroPanels(T, summary, detail, retro) {
      const patches = retro.rulePatches || [];
      const rulesHtml = !patches.length
        ? `<p class="proj-muted">${esc(T.projRulesNone)}</p>`
        : patches
            .map((p) => {
              const edit = st.patchEdits.get(p.id) || { targetFile: p.targetFile || "AGENTS.md", content: p.content || "" };
              const applied = p.status === "applied";
              const skipped = p.status === "skipped";
              return `<article class="patch-card${applied ? " is-applied" : ""}${skipped ? " is-skipped" : ""}" data-patch-card="${esc(p.id)}">
                <div class="patch-head">
                  <strong>${esc(p.section)}</strong>
                  <select class="sf-input sf-narrow" data-patch-target ${applied ? "disabled" : ""}>
                    ${["AGENTS.md", "CLAUDE.md", "GEMINI.md"].map((f) => `<option value="${f}"${edit.targetFile === f ? " selected" : ""}>${f}</option>`).join("")}
                  </select>
                </div>
                ${p.evidence ? `<p class="patch-evidence"><b>${esc(T.projRuleEvidence)}</b>${esc(p.evidence)}</p>` : ""}
                <textarea class="sf-input sf-textarea patch-editor" rows="4" data-patch-content ${applied ? "readonly" : ""}>${esc(edit.content)}</textarea>
                <div class="patch-foot">
                  ${
                    applied
                      ? `<span class="patch-done">✓ ${esc(T.projRuleApplied(p.targetFile))}</span>
                         ${p.backupId ? `<button class="link" type="button" data-proj-act="undoPatch" data-id="${esc(p.id)}">${esc(T.projRuleUndo)}</button>` : ""}
                         ${p.targetPath ? `<button class="link" type="button" data-proj-act="reveal" data-file="${esc(p.targetPath)}">${esc(T.reveal)}</button>` : ""}`
                      : `<button class="btn primary" type="button" data-proj-act="applyPatch" data-id="${esc(p.id)}"${detail.repoRoot ? "" : " disabled"}>${esc(T.projRuleApply(edit.targetFile))}</button>
                         <button class="btn" type="button" data-proj-act="copyPatch" data-id="${esc(p.id)}">${esc(T.copy)}</button>
                         <button class="link" type="button" data-proj-act="skipPatch" data-id="${esc(p.id)}">${esc(skipped ? T.undo : T.skip)}</button>`
                  }
                </div>
              </article>`;
            })
            .join("");

      const notes = detail.knowledgeNotes || [];
      const noteOptions = notes
        .map((n) => `<option value="${esc(n.file)}">${n.matched ? "★ " : ""}${esc(n.title)} (${esc(n.folder)})</option>`)
        .join("");

      const synBody = st.editingSyn
        ? `<div class="syn-editor">
            <input class="sf-input" type="text" data-syn-title value="${esc(st.draftTitle)}">
            <textarea class="sf-input sf-textarea syn-textarea" rows="12" data-syn-md>${esc(st.draftMd)}</textarea>
          </div>`
        : `<h4 class="syn-title">${esc(st.draftTitle || retro.synthesis?.title || "")}</h4>
           <div class="md syn-md">${renderMarkdown(st.draftMd || retro.synthesis?.markdown || "")}</div>`;

      const audits = retro.delegationAudit || [];
      const auditHtml = audits.length
        ? `<section class="proj-block">
            <div class="proj-block-head">
              <h4>${esc(T.projAuditHead)}</h4>
              <p class="proj-muted">${esc(T.projAuditSub)}</p>
            </div>
            <div class="audit-list">
              ${audits
                .map((a) => {
                  const ed = st.auditEdits.get(a.id) || { checked: Boolean(a.checked), userNote: a.userNote || "" };
                  return `<div class="audit-item${ed.checked ? " is-checked" : ""}" data-audit-row="${esc(a.id)}">
                    <label class="audit-check-row">
                      <input type="checkbox" data-audit-check ${ed.checked ? "checked" : ""}>
                      <strong>${esc(a.decision)}</strong>
                    </label>
                    ${a.risk ? `<p class="audit-line"><b>${esc(T.projAuditRisk)}</b>${esc(a.risk)}</p>` : ""}
                    <p class="audit-line is-ask"><b>${esc(T.projAuditAsk)}</b>${esc(a.question)}</p>
                    <input class="sf-input audit-note" type="text" data-audit-note value="${esc(ed.userNote)}" placeholder="${esc(T.projAuditNotePh)}">
                  </div>`;
                })
                .join("")}
            </div>
            <div class="patch-foot">
              <button class="btn" type="button" data-proj-act="saveAudit">${esc(T.projSaveAudit)}</button>
            </div>
          </section>`
        : "";

      return `
        <div class="proj-campaign-bar">
          <strong>${esc(retro.campaignTitle || "")}</strong>
          ${retro.summary ? `<span>${esc(retro.summary)}</span>` : ""}
        </div>

        <section class="proj-block">
          <div class="proj-block-head">
            <h4>1. ${esc(T.projRulesHead)}</h4>
            <p class="proj-muted">${esc(T.projRulesSub)}</p>
          </div>
          <div class="patch-list">${rulesHtml}</div>
        </section>

        <section class="proj-block">
          <div class="proj-block-head is-split">
            <div>
              <h4>2. ${esc(T.projSynHead)}</h4>
              ${retro.synthesis?.topicHint ? `<p class="proj-muted">${esc(T.projTopic)}<b>${esc(retro.synthesis.topicHint)}</b></p>` : ""}
            </div>
            <div class="syn-tools">
              <button class="btn" type="button" data-proj-act="toggleEdit">${esc(st.editingSyn ? T.projPreview : T.projEdit)}</button>
              <button class="btn" type="button" data-proj-act="copySyn">${esc(T.copy)}</button>
            </div>
          </div>
          ${synBody}
          <div class="syn-archive-bar">
            <button class="btn primary" type="button" data-proj-act="saveDoc">${esc(T.projSaveDoc)}</button>
            ${
              retro.savedFile
                ? `<span class="patch-done">${esc(T.projSavedTo(retro.savedFileLabel || retro.savedFile))}</span>
                   <button class="link" type="button" data-proj-act="openLibFile" data-file="${esc(retro.savedFile)}">${esc(T.openLib(T))}</button>
                   <button class="link" type="button" data-proj-act="reveal" data-file="${esc(retro.savedFile)}">${esc(T.reveal)}</button>`
                : ""
            }
          </div>
          ${
            notes.length
              ? `<div class="syn-merge-bar">
                  <span class="proj-muted">${esc(T.projMergeLabel)}</span>
                  <select class="sf-input syn-note-select" data-merge-target>${noteOptions}</select>
                  <button class="btn" type="button" data-proj-act="mergeNote">${esc(T.projMergeBtn)}</button>
                  <button class="link" type="button" data-proj-act="revealSelectedNote">${esc(T.reveal)}</button>
                </div>`
              : ""
          }
        </section>

        ${auditHtml}`;
    }

    async function handleClick(e) {
      const daysBtn = e.target.closest("[data-proj-days]");
      if (daysBtn) {
        syncInputsFromDom();
        st.days = Number(daysBtn.dataset.projDays) || 14;
        await loadList(true);
        return true;
      }
      const pickBtn = e.target.closest("[data-proj-pick]");
      if (pickBtn) {
        syncInputsFromDom();
        await selectProject(pickBtn.dataset.projPick, true);
        return true;
      }
      const actBtn = e.target.closest("[data-proj-act]");
      if (!actBtn) return false;

      syncInputsFromDom();
      const act = actBtn.dataset.projAct;
      const T = getT();

      if (act === "run") return (await startRetro(), true);
      if (act === "cancel") return (await cancelRetro(), true);
      if (act === "settings") return (openSettings(), true);
      if (act === "toggleEdit") {
        st.editingSyn = !st.editingSyn;
        render();
        return true;
      }
      if (act === "copySyn") {
        await api.copy(`# ${st.draftTitle}\n\n${st.draftMd}\n`);
        toast(T.copied);
        return true;
      }
      if (act === "copyPatch") {
        const edit = st.patchEdits.get(actBtn.dataset.id);
        if (edit) {
          await api.copy(edit.content + "\n");
          toast(T.copied);
        }
        return true;
      }
      if (act === "applyPatch") {
        const id = actBtn.dataset.id;
        const edit = st.patchEdits.get(id) || {};
        try {
          const res = await api.applyRulePatch(st.selectedId, id, edit);
          if (res?.detail) applyDetail(res.detail);
          await loadList(true);
          toast(T.projRuleApplied(res.targetLabel || edit.targetFile));
        } catch (err) {
          toast(errorText(err));
        }
        return true;
      }
      if (act === "undoPatch") {
        try {
          const res = await api.undoRulePatch(st.selectedId, actBtn.dataset.id);
          if (res?.detail) applyDetail(res.detail);
          await loadList(true);
          toast(T.putBack);
        } catch (err) {
          toast(errorText(err));
        }
        return true;
      }
      if (act === "skipPatch") {
        try {
          const res = await api.skipRulePatch(st.selectedId, actBtn.dataset.id);
          if (res?.detail) applyDetail(res.detail);
          await loadList(true);
        } catch (err) {
          toast(errorText(err));
        }
        return true;
      }
      if (act === "saveDoc" || act === "saveAudit") {
        try {
          const archive = act === "saveDoc";
          const res = await api.saveProjectRetro(st.selectedId, {
            title: st.draftTitle,
            markdown: st.draftMd,
            delegationAudit: collectAuditPayload(),
            archive,
            mode: "project-doc",
          });
          st.editingSyn = false;
          if (res?.detail) applyDetail(res.detail);
          toast(archive ? T.projSavedTo(res.savedFileLabel || "") : T.projSaveAudit);
          render();
        } catch (err) {
          toast(errorText(err));
        }
        return true;
      }
      if (act === "mergeNote") {
        const target = stage.querySelector("[data-merge-target]")?.value;
        if (!target) return true;
        try {
          const res = await api.saveProjectRetro(st.selectedId, {
            title: st.draftTitle,
            markdown: st.draftMd,
            delegationAudit: collectAuditPayload(),
            archive: true,
            mode: "append-note",
            targetNoteFile: target,
          });
          if (res?.detail) applyDetail(res.detail);
          toast(T.projSavedTo(res.savedFileLabel || target));
          render();
        } catch (err) {
          toast(errorText(err));
        }
        return true;
      }
      if (act === "reveal") {
        if (actBtn.dataset.file && api.reveal) await api.reveal(actBtn.dataset.file);
        return true;
      }
      if (act === "revealSelectedNote") {
        const target = stage.querySelector("[data-merge-target]")?.value;
        if (target && api.reveal) await api.reveal(target);
        return true;
      }
      if (act === "openLibFile") {
        const file = actBtn.dataset.file;
        openLibrary(file && window.DotjarMarkdown ? window.DotjarMarkdown.anchorFor(file) : undefined);
        return true;
      }
      return false;
    }

    function onChange(e) {
      if (e.target.matches("[data-patch-target]")) {
        const card = e.target.closest("[data-patch-card]");
        const applyBtn = card?.querySelector('[data-proj-act="applyPatch"]');
        if (applyBtn) applyBtn.textContent = getT().projRuleApply(e.target.value);
      }
    }

    return {
      enter(runningJob) {
        if (runningJob && runningJob.kind === "project" && !st.job) watchJob(runningJob);
        if (!st.list.length && !st.loading) loadList(true);
        else render();
      },
      render,
      refresh: () => loadList(true),
      handleClick,
      onChange,
      attachRunningJob(runningJob) {
        if (runningJob && runningJob.kind === "project" && !st.job) watchJob(runningJob);
      },
    };
  }

  const mod = { createWorkbench };
  if (typeof module !== "undefined" && module.exports) module.exports = mod;
  else root.DotjarProjects = mod;
})(typeof window !== "undefined" ? window : globalThis);
