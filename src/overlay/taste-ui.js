"use strict";

// Modals for Domain Lexicon concept handles and White-Box RSI Taste calibration.

(function (root) {
  function bindBackdropClose(dialog, onClose) {
    dialog.addEventListener("close", () => {
      dialog.remove();
      if (onClose) onClose();
    });
    dialog.addEventListener("keydown", (e) => e.stopPropagation());
    dialog.addEventListener("click", (e) => {
      if (e.target.closest("[data-close]")) return dialog.close();
      if (e.target === dialog) {
        const r = dialog.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close();
      }
    });
  }

  function openTerm(entry, deps) {
    if (!entry) return;
    const { getT, esc, onDecide, onCopy } = deps;
    const T = getT();
    const prevFocus = document.activeElement;
    const dialog = document.createElement("dialog");
    dialog.className = "update-dialog term-dialog";
    dialog.setAttribute("aria-labelledby", "term-dialog-heading");

    function paint(cur) {
      const isKept = cur.status === "kept";
      const isKnown = cur.status === "known";
      dialog.innerHTML = `
        <button class="update-action update-close" type="button" data-close>${esc(T.overviewClose)}</button>
        <p class="term-domain-line">
          <span class="term-domain-pill">${esc(cur.domain)}</span>
          ${cur.projects && cur.projects.length ? `<span class="term-from">${esc(T.from(cur.projects))}</span>` : ""}
        </p>
        <h2 id="term-dialog-heading" class="term-heading">
          <span>${esc(cur.term)}</span>
          ${cur.en && cur.en !== cur.term ? `<em class="term-en">${esc(cur.en)}</em>` : ""}
        </h2>
        ${
          cur.contrast
            ? `<p class="term-row"><b>${esc(T.lexiconContrast)}</b><span>${esc(cur.contrast)}</span></p>`
            : ""
        }
        ${
          cur.bridge
            ? `<div class="term-block"><h3>${esc(T.lexiconBridge)}</h3><p>${esc(cur.bridge)}</p></div>`
            : ""
        }
        ${
          cur.promptHandle
            ? `<div class="term-block">
                <div class="term-block-head">
                  <h3>${esc(T.lexiconHandle)}</h3>
                  <button class="link" type="button" data-term-copy>${esc(T.lexiconCopyHandle)}</button>
                </div>
                <blockquote class="term-quote">${esc(cur.promptHandle)}</blockquote>
              </div>`
            : ""
        }
        <div class="update-actions term-actions">
          <button class="btn ${isKept ? "" : "primary"}" type="button" data-term-decide="kept" ${isKept ? "disabled" : ""}>
            ${esc(isKept ? `✓ ${T.lexiconKept}` : T.lexiconKeep)}
          </button>
          <button class="update-action" type="button" data-term-decide="known" ${isKnown ? "disabled" : ""}>
            ${esc(isKnown ? `✓ ${T.lexiconKnow}` : T.lexiconKnow)}
          </button>
          ${
            isKept || isKnown
              ? `<button class="link" type="button" data-term-decide="open">${esc(T.lexiconUndoDecision)}</button>`
              : ""
          }
        </div>`;
    }

    let current = { ...entry };
    paint(current);
    bindBackdropClose(dialog, () => {
      if (prevFocus && prevFocus.isConnected) prevFocus.focus();
    });

    dialog.addEventListener("click", async (e) => {
      if (e.target.closest("[data-term-copy]") && current.promptHandle && onCopy) {
        await onCopy(current.promptHandle);
        return;
      }
      const btn = e.target.closest("[data-term-decide]");
      if (!btn || !onDecide) return;
      const nextStatus = btn.dataset.termDecide;
      btn.disabled = true;
      const updated = await onDecide(current, nextStatus);
      if (updated) {
        if (nextStatus === "known") {
          dialog.close();
          return;
        }
        current = { ...current, status: nextStatus };
        paint(current);
      } else {
        btn.disabled = false;
      }
    });

    document.body.appendChild(dialog);
    dialog.showModal();
  }

  function openTaste(api, deps) {
    if (!api || !api.taste) return;
    const { getT, esc, onChanged, toast, errorText } = deps;
    const T = getT();
    const prevFocus = document.activeElement;
    const dialog = document.createElement("dialog");
    dialog.className = "update-dialog taste-dialog";
    dialog.setAttribute("aria-labelledby", "taste-dialog-heading");

    dialog.innerHTML = `
      <button class="update-action update-close" type="button" data-close>${esc(T.overviewClose)}</button>
      <h2 id="taste-dialog-heading">${esc(T.tasteTitle)}</h2>
      <p class="update-muted">${esc(T.tasteSub)}</p>
      <div class="taste-body"><p class="update-muted">…</p></div>`;

    bindBackdropClose(dialog, () => {
      if (prevFocus && prevFocus.isConnected) prevFocus.focus();
    });

    document.body.appendChild(dialog);
    dialog.showModal();

    let profile = null;

    function renderProfile(p) {
      profile = p;
      const body = dialog.querySelector(".taste-body");
      if (!body) return;
      const rules = Array.isArray(p.rules) ? p.rules : [];
      const lexicon = Array.isArray(p.lexicon) ? p.lexicon : [];
      const sum = p.summary || {
        rulesCount: rules.length,
        keptTerms: lexicon.filter((t) => t.status === "kept").length,
        knownTerms: lexicon.filter((t) => t.status === "known").length,
        feedbackCount: (p.events || []).length,
      };
      const hasLearned = rules.some((r) => r.source !== "manual" && !r.pinned);

      const rulesHtml = rules.length
        ? `<ul class="taste-rules">
            ${rules
              .map((r) => {
                const pinned = r.source === "manual" || r.pinned;
                return `<li class="taste-rule-row" data-rule-id="${esc(r.id)}">
                  <span class="taste-badge ${pinned ? "is-pinned" : ""}">${esc(pinned ? T.tastePinned : T.tasteLearned)}</span>
                  <span class="taste-rule-text">${esc(r.text)}</span>
                  <span class="taste-rule-acts">
                    <button class="link" type="button" data-taste-pin="${esc(r.id)}">${esc(pinned ? T.tasteUnpin : T.tastePin)}</button>
                    <button class="link is-danger" type="button" data-taste-del="${esc(r.id)}">${esc(T.tasteDelete)}</button>
                  </span>
                </li>`;
              })
              .join("")}
          </ul>`
        : `<p class="update-muted">${esc(T.tasteRulesEmpty)}</p>`;

      const byDomain = new Map();
      for (const item of lexicon) {
        const d = item.domain || "General";
        if (!byDomain.has(d)) byDomain.set(d, []);
        byDomain.get(d).push(item);
      }

      const termsHtml = byDomain.size
        ? `<div class="taste-domains">
            ${[...byDomain.entries()]
              .map(
                ([dom, list]) => `<div class="taste-dom-group">
                  <h4>${esc(dom)}</h4>
                  <div class="taste-term-chips">
                    ${list
                      .map((t) => {
                        const isKept = t.status === "kept";
                        return `<span class="taste-term-chip ${isKept ? "is-kept" : "is-known"}">
                          <b>${esc(t.term)}</b>
                          <small>${esc(isKept ? T.lexiconKept : T.lexiconKnow)}</small>
                          <button type="button" class="taste-chip-act" data-taste-flip="${esc(t.id)}" title="${esc(
                            isKept ? T.tasteFlipToKnown : T.tasteFlipToKept
                          )}">⇄</button>
                          <button type="button" class="taste-chip-act" data-taste-rm-term="${esc(t.id)}" title="${esc(T.tasteDelete)}">×</button>
                        </span>`;
                      })
                      .join("")}
                  </div>
                </div>`
              )
              .join("")}
          </div>`
        : `<p class="update-muted">${esc(T.tasteTermsEmpty)}</p>`;

      const posRates = (Array.isArray(p.events) ? p.events : [])
        .filter((e) => e && e.kind === "rate" && (e.score >= 4 || (Array.isArray(e.tags) && e.tags.length)))
        .slice(-8)
        .reverse();
      const posHtml = posRates.length
        ? `<ul class="taste-rules taste-pos-list">
            ${posRates
              .map((e) => {
                const tags = (e.tags || [])
                  .map((t) => (T.posTags && T.posTags[t]) || t)
                  .filter(Boolean)
                  .join(" · ");
                const badge = [e.score ? `★${e.score}` : "", tags].filter(Boolean).join(" · ");
                return `<li class="taste-rule-row">
                  <span class="taste-badge is-pos">${esc(badge || "★")}</span>
                  <span class="taste-rule-text">${esc(e.title)}</span>
                </li>`;
              })
              .join("")}
          </ul>`
        : `<p class="update-muted">${esc(T.tastePosEmpty || "")}</p>`;

      body.innerHTML = `
        <p class="taste-stats-bar">${esc(T.tasteStats(sum.rulesCount, sum.keptTerms, sum.knownTerms, sum.feedbackCount))}</p>

        <section class="taste-sec">
          <div class="taste-sec-head">
            <h3>${esc(T.tasteRulesHead)}</h3>
            ${hasLearned ? `<button class="link" type="button" data-taste-reset>${esc(T.tasteResetLearned)}</button>` : ""}
          </div>
          <form class="taste-add-form">
            <input class="sf-input" type="text" name="ruleText" maxlength="140" placeholder="${esc(T.tasteRulePh)}">
            <button class="btn primary" type="submit">${esc(T.tasteAddRule)}</button>
          </form>
          ${rulesHtml}
        </section>

        <section class="taste-sec">
          <h3>${esc(T.tastePosHead || "")}</h3>
          ${posHtml}
        </section>

        <section class="taste-sec">
          <h3>${esc(T.tasteTermsHead)}</h3>
          ${termsHtml}
        </section>`;

      const form = body.querySelector(".taste-add-form");
      form?.addEventListener("submit", async (e) => {
        e.preventDefault();
        const input = form.elements.ruleText;
        const val = String((input && input.value) || "").trim();
        if (!val) return;
        await mutate({ addRule: val });
      });
    }

    async function mutate(patch) {
      try {
        const res = await api.saveTaste(patch);
        renderProfile(res.profile);
        if (onChanged && res.view) onChanged(res.view);
      } catch (err) {
        if (toast && errorText) toast(errorText(err));
      }
    }

    dialog.addEventListener("click", async (e) => {
      if (!profile) return;
      const pinBtn = e.target.closest("[data-taste-pin]");
      if (pinBtn) {
        const id = pinBtn.dataset.tastePin;
        const nextRules = (profile.rules || []).map((r) => {
          if (r.id !== id) return r;
          const wasPinned = r.source === "manual" || r.pinned;
          return { ...r, source: wasPinned ? "learned" : r.source, pinned: !wasPinned };
        });
        return void mutate({ rules: nextRules });
      }
      const delBtn = e.target.closest("[data-taste-del]");
      if (delBtn) return void mutate({ deleteRuleId: delBtn.dataset.tasteDel });
      if (e.target.closest("[data-taste-reset]")) return void mutate({ resetLearned: true });
      const flipBtn = e.target.closest("[data-taste-flip]");
      if (flipBtn) return void mutate({ flipTermId: flipBtn.dataset.tasteFlip });
      const rmTermBtn = e.target.closest("[data-taste-rm-term]");
      if (rmTermBtn) return void mutate({ removeTermId: rmTermBtn.dataset.tasteRmTerm });
    });

    api
      .taste()
      .then((p) => renderProfile(p))
      .catch((err) => {
        const body = dialog.querySelector(".taste-body");
        if (body) body.innerHTML = `<p class="update-error">${esc((errorText && errorText(err)) || err.message || String(err))}</p>`;
      });
  }

  const mod = { openTerm, openTaste };
  if (typeof module !== "undefined" && module.exports) module.exports = mod;
  else root.DotjarTaste = mod;
})(typeof window !== "undefined" ? window : globalThis);
