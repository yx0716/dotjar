"use strict";

// Galaxy river layout, constellation SVG and 2D Canvas fluid/starfield simulation.
// Standalone zero-build module used by overlay.js and importable by node --test.

(function (root) {
  const STAR = "M0,-1 L0.78,0 L0,1 L-0.78,0 Z";

  const isLightTheme = () =>
    typeof document !== "undefined" && document.documentElement && document.documentElement.dataset.theme === "light";

  function speckDefs(light) {
    const stops = light
      ? [
          ["white", "#2563eb", "#1d4ed8"],
          ["cool", "#0f766e", "#0d9488"],
          ["warm", "#b45309", "#d97706"],
        ]
      : [
          ["white", "#fff", "#fff"],
          ["cool", "#cfe0ff", "#fff"],
          ["warm", "#ffeccf", "#fff"],
        ];
    return stops
      .map(
        ([name, colour, center]) =>
          `<radialGradient id="speck-${name}"><stop offset="0" stop-color="${center}" stop-opacity="${light ? "0.75" : "1"}"/><stop offset="0.24" stop-color="${colour}" stop-opacity="${light ? "0.55" : "0.95"}"/>` +
          `<stop offset="0.42" stop-color="${colour}" stop-opacity="${light ? "0.2" : "0.3"}"/><stop offset="1" stop-color="${colour}" stop-opacity="0"/></radialGradient>`
      )
      .join("");
  }

  function speck(x, y, heart, rnd) {
    const f = (n) => n.toFixed(1);
    const tone = ["white", "white", "white", "cool", "warm"][Math.floor(rnd() * 5)];
    const level = Math.floor(rnd() * 3);
    return `<g class="s${level}"><circle cx="${f(x)}" cy="${f(y)}" r="${f(heart * 3.2)}" fill="url(#speck-${tone})"/></g>`;
  }

  function riverTints() {
    const css = getComputedStyle(document.documentElement);
    const rgb = (text) => String(text).trim().split(/\s+/).join(",");
    const valid = (c) => /^\d+,\d+,\d+$/.test(c);
    const body = css.getPropertyValue("--river").split(",").map(rgb).filter(valid);
    const core = rgb(css.getPropertyValue("--river-core"));
    return [...(body.length ? body : ["142,156,255"]), valid(core) ? core : "214,216,255"];
  }

  function minutesOf(hhmm) {
    const m = /^(\d{2}):(\d{2})$/.exec(hhmm || "");
    if (!m) return null;
    const v = Number(m[1]) * 60 + Number(m[2]);
    return v < 240 ? v + 1440 : v;
  }

  function hhmmOf(minutes) {
    const v = Math.round(minutes) % 1440;
    return `${String(Math.floor(v / 60)).padStart(2, "0")}:${String(v % 60).padStart(2, "0")}`;
  }

  function overviewTaskLabel(p, side, T, esc) {
    const t = p.t;
    const when = t?.from ? (t.to && t.to !== t.from ? `${t.from}–${t.to}` : t.from) : "";
    const title = t ? t.title : T.overviewLoose;
    const index = t ? t.overviewIndex : -1;
    const count = p.dots.filter((d) => d.status !== "skipped").length;
    const stateBadge =
      t && (t.state === "running" || t.state === "waiting")
        ? `<i class="flow-live is-${esc(t.state)}" title="${esc(T.recapCols[t.state] || t.state)}"></i>`
        : "";
    const sub = count
      ? T.overviewStars(count)
      : t && Number.isFinite(t.asks)
        ? [t.agent, T.asks(t.asks)].filter(Boolean).join(" · ")
        : T.overviewStars(0);
    return `<div class="flow-item is-${side}"><button class="flow-task" type="button" data-act="task" data-index="${index}" aria-haspopup="dialog">
      ${when ? `<span class="flow-time">${stateBadge}${esc(when)}</span>` : ""}
      <span class="flow-title">${esc(title)}</span>
      <span class="flow-count">${esc(sub)}<span aria-hidden="true"> ›</span></span>
    </button></div>`;
  }

  function starNode(d, x, y, R, T, esc) {
    const f = (n) => n.toFixed(1);
    const size = d.status === "skipped" ? R * 0.5 : R;
    const label = [T.kinds[d.kind], d.title].filter(Boolean).join(" · ");
    const actionable = d.status === "open" || (d.status === "kept" && d.file);
    const a11y = actionable ? ` tabindex="0" role="button" aria-label="${esc(label)}"` : "";
    return (
      `<g class="star is-${esc(d.status)}" data-kind="${esc(d.kind)}" data-act="dot" data-id="${esc(d.id)}"${a11y} transform="translate(${f(x)} ${f(y)})"><title>${esc(label)}</title><g class="inner">` +
      `<circle class="halo" r="${f(R * 1.15)}" filter="url(#glow)"/>` +
      `<path class="body" d="${STAR}" transform="scale(${f(size)})"/>` +
      `<circle class="core" r="${f(R * 0.16)}"/>` +
      `<circle class="hoop" r="${f(R * 1.5)}"/>` +
      `<circle class="hit" r="${f(Math.max(12, R * 1.55))}"/></g></g>`
    );
  }

  function drawGalaxy(box, tasks, activity, dots, arriving, height, opts = {}) {
    const { T, esc, reducedMotion = () => false, isResting = () => false } = opts;
    if (box.clientWidth < 760) return drawGalaxyTall(box, tasks, activity, dots, arriving, height, opts);
    const W = box.clientWidth;
    const vw = window.innerWidth;
    const H = Math.round(height);
    const x0 = 70;
    const x1 = W - 70;
    const left = (W - vw) / 2;
    const cyAt = (x) => {
      const k = (x - W / 2) / (vw / 2);
      return H / 2 + 44 * k * k - 6 * k;
    };
    const times = [];
    if (activity) times.push(minutesOf(activity.from), minutesOf(activity.to));
    for (const t of tasks) times.push(minutesOf(t.from), minutesOf(t.to));
    const known = times.filter((t) => t != null);
    const t0 = known.length ? Math.min(...known) : 9 * 60;
    const t1 = Math.max(t0 + 60, known.length ? Math.max(...known) : 18 * 60);
    const placed = tasks.map((t, i) => ({ t, i, at: minutesOf(t.from), dots: dots.filter((d) => d.task === i) }));
    placed.sort((p, q) => (p.at == null) - (q.at == null) || (p.at || 0) - (q.at || 0));
    const loose = dots.filter((d) => d.task < 0 || d.task >= tasks.length);
    if (loose.length) placed.push({ t: null, i: -1, at: null, dots: loose });

    let labelWidth = 220;
    let gap = 84;
    const offsets = () => placed.map((p, n) => Math.floor(n / 2) * Math.max(labelWidth + 18, 2 * gap) + (n % 2) * gap);
    let offsetsAt = offsets();
    while (labelWidth > 140 && x0 + offsetsAt.at(-1) + 12 + labelWidth > W) {
      labelWidth--;
      offsetsAt = offsets();
    }
    const end = Math.min(x1, W - labelWidth - 12);
    const crowded = x0 + offsetsAt.at(-1) > end;
    if (crowded) gap = (end - x0) / Math.max(1, placed.length - 1);
    const caps = new Array(placed.length);
    for (let n = placed.length - 1; n >= 0; n--) {
      caps[n] = Math.min(end, n + 1 < placed.length ? caps[n + 1] - gap : end, !crowded && n + 2 < placed.length ? caps[n + 2] - labelWidth - 18 : end);
    }
    placed.forEach((p, n) => {
      const want = p.at != null ? x0 + ((p.at - t0) / (t1 - t0)) * (x1 - x0) : p.t ? x0 + ((n + 0.5) / placed.length) * (x1 - x0) : end;
      const min = Math.max(x0, n ? placed[n - 1].x + gap : x0, !crowded && n > 1 ? placed[n - 2].x + labelWidth + 18 : x0);
      p.x = Math.max(min, Math.min(want, caps[n]));
    });
    const marks = [[x0, t0], ...placed.filter((p) => p.at != null).map((p) => [p.x, p.at]), [x1, t1]];
    const xAt = (t) => {
      if (t <= t0) return x0;
      for (let k = 1; k < marks.length; k++) {
        const [xa, ta] = marks[k - 1];
        const [xb, tb] = marks[k];
        if (t <= tb) return tb > ta ? xa + ((t - ta) / (tb - ta)) * (xb - xa) : xb;
      }
      return x1;
    };
    const a0 = activity ? minutesOf(activity.from) : null;
    const spans = ((activity && activity.bins) || []).map((count, k) => ({ count, xa: xAt(a0 + k * 30), xb: xAt(a0 + (k + 1) * 30) }));

    const STEP = 4;
    const samples = Math.ceil(vw / STEP) + 2;
    const wide = new Float32Array(samples);
    const glow = new Float32Array(samples);
    for (let i = 0; i < samples; i++) {
      const x = left + i * STEP;
      wide[i] = 46;
      glow[i] = 0.4;
      for (const sp of spans) {
        if (!sp.count) continue;
        const reach = (sp.xb - sp.xa) / 2 + 40;
        const near = Math.exp(-Math.pow((x - (sp.xa + sp.xb) / 2) / reach, 2));
        wide[i] = Math.max(wide[i], 46 + Math.min(50, sp.count * 8) * near);
        glow[i] = Math.max(glow[i], 0.4 + Math.min(0.6, 0.18 + sp.count * 0.08) * near);
      }
    }
    for (const arr of [wide, glow]) {
      for (let pass = 0; pass < 2; pass++) {
        const src = Float32Array.from(arr);
        for (let i = 0; i < samples; i++) {
          let sum = 0;
          let count = 0;
          for (let k = -4; k <= 4; k++) if (i + k >= 0 && i + k < samples) (sum += src[i + k]), count++;
          arr[i] = sum / count;
        }
      }
    }
    const at = (arr, x) => {
      const pos = Math.max(0, Math.min(samples - 1.001, (x - left) / STEP));
      const i = Math.floor(pos);
      return arr[i] + (arr[i + 1] - arr[i]) * (pos - i);
    };
    const halfAt = (x) => at(wide, x);
    const glowAt = (x) => at(glow, x);
    let rowUp = Infinity;
    let rowDown = -Infinity;
    for (let x = x0; x <= x1; x++) {
      rowUp = Math.min(rowUp, cyAt(x) - halfAt(x) - 16);
      rowDown = Math.max(rowDown, cyAt(x) + halfAt(x) + 16);
    }
    const f = (n) => n.toFixed(1);
    const R = 8.5;
    const clusters = placed.map((p) => {
      const x = p.x;
      p.y = cyAt(x);
      const shown = p.dots.slice(0, 8);
      const k = shown.length;
      const ring = k <= 1 ? 0 : R * (0.98 + 0.24 * k);
      const pts = shown.map((d, j) => {
        const a = (k === 2 ? 0 : -Math.PI / 2) + (j / Math.max(1, k)) * Math.PI * 2;
        return [x + ring * Math.cos(a), p.y + ring * Math.sin(a)];
      });
      const parts = shown.map((d, j) => starNode(d, pts[j][0], pts[j][1], R, T, esc));
      if (k >= 2) parts.unshift(`<polyline class="constel" points="${[...pts, ...(k > 2 ? [pts[0]] : [])].map(([px, py]) => `${f(px)},${f(py)}`).join(" ")}"/>`);
      if (!k) parts.push(`<circle class="mark" cx="${f(x)}" cy="${f(p.y)}" r="3.2"/>`);
      const reach = (k ? ring + R : 4) + 5;
      return { p, x, reach, html: parts.join("") };
    });

    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const taken = clusters.map((c) => [c.x, c.p.y, c.reach + 4]);
    const specks = [];
    spans.forEach((sp) => {
      const html = [];
      for (let n = 0; n < sp.count; n++) {
        const r = 0.85 + rnd() * rnd() * 1.25;
        for (let tries = 0; tries < 160; tries++) {
          const x = sp.xa + rnd() * (sp.xb - sp.xa);
          const side = rnd() * 2 - 1;
          const y = cyAt(x) + Math.sign(side) * Math.pow(Math.abs(side), 1.5) * 0.8 * halfAt(x);
          if (taken.some(([tx, ty, tr]) => Math.hypot(x - tx, y - ty) < r + tr + 1.4)) continue;
          taken.push([x, y, r]);
          html.push(speck(x, y, r, rnd));
          break;
        }
      }
      if (html.length) specks.push({ x: (sp.xa + sp.xb) / 2, html: html.join("") });
    });
    const cards = [];
    clusters.forEach((c, n) => {
      const { p } = c;
      const side = n % 2 === 0 ? "up" : "down";
      const html = overviewTaskLabel(p, side, T, esc);
      const next = clusters[n + 2];
      const width = Math.max(140, Math.min(220, next ? next.x - c.x - 18 : labelWidth));
      cards.push({ side, x: c.x + 12, width, html });
    });
    box.classList.add("is-wide");
    box.classList.toggle("is-arriving", Boolean(arriving));
    box.style.height = `${H}px`;
    box.innerHTML = `
      <canvas class="current" aria-hidden="true"></canvas>
      <svg class="galaxy" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
        <defs><filter id="glow" x="-150%" y="-150%" width="400%" height="400%"><feGaussianBlur stdDeviation="6"/></filter>${speckDefs(isLightTheme())}</defs>
        <g class="specks" aria-hidden="true">${specks.map((g) => `<g class="ht-row">${g.html}</g>`).join("")}</g>
        <text class="ends is-start" x="${x0 - 12}" y="${f(cyAt(x0) + 4)}" aria-hidden="true">${esc(hhmmOf(t0))}</text>
        <text class="ends is-end" x="${x1 + 12}" y="${f(cyAt(x1) + 4)}" aria-hidden="true">${esc(hhmmOf(t1))}</text>
        <g aria-hidden="true">${clusters.map((c) => `<line class="tie" x1="${f(c.x)}" x2="${f(c.x)}"/>`).join("")}</g>
        ${clusters.map((c) => `<g class="cluster">${c.html}</g>`).join("")}
      </svg>
      ${cards.map((c) => c.html).join("")}`;
    const delay = (x) => `${((x / W) * 1.1).toFixed(2)}s`;
    box.querySelectorAll(".ht-row").forEach((g, n) => (g.style.animationDelay = delay(specks[n].x)));
    box.querySelectorAll(".specks .tw").forEach((c, n) => (c.style.animationDelay = `${((n * 0.83) % 3.4).toFixed(2)}s`));
    box.querySelectorAll(".cluster").forEach((g, n) => (g.style.animationDelay = delay(clusters[n].x)));
    const nodes = [...box.querySelectorAll(".flow-item")];
    const ties = box.querySelectorAll(".tie");
    nodes.forEach((node, n) => {
      node.style.left = `${cards[n].x}px`;
      node.style.setProperty("--w", `${cards[n].width}px`);
      node.style.animationDelay = delay(clusters[n].x);
    });
    let above = 0;
    let below = H;
    nodes.forEach((node, n) => {
      const c = cards[n];
      const up = c.side === "up";
      c.edge = up ? rowUp : rowDown;
      c.height = node.offsetHeight;
      for (let j = 0; j < n; j++) {
        const prev = cards[j];
        if (prev.side !== c.side || prev.x + prev.width + 18 <= c.x + 0.5) continue;
        c.edge = up ? Math.min(c.edge, prev.edge - prev.height - 18) : Math.max(c.edge, prev.edge + prev.height + 18);
      }
      if (up) node.style.bottom = `${H - c.edge}px`;
      else node.style.top = `${c.edge}px`;
      above = Math.min(above, up ? c.edge - c.height : c.edge);
      below = Math.max(below, up ? c.edge : c.edge + c.height);
      ties[n].setAttribute("y1", f(clusters[n].p.y + (up ? -1 : 1) * clusters[n].reach));
      ties[n].setAttribute("y2", f(c.edge + (up ? 4 : -4)));
    });
    box.style.marginTop = `calc(clamp(12px, 2.6vh, 30px) + ${Math.ceil(-above)}px)`;
    box.style.marginBottom = `${Math.ceil(below - H)}px`;
    flowRiver(box.querySelector(".current"), { W, H, vw, left, cyAt, halfAt, glowAt, reducedMotion, isResting });
  }

  function drawGalaxyTall(box, tasks, activity, dots, arriving, height, opts = {}) {
    const { T, esc, reducedMotion = () => false, isResting = () => false } = opts;
    const W = Math.max(300, box.clientWidth);
    const narrow = W < 760;
    const cx = narrow ? 30 : W / 2;
    const amp = narrow ? 4 : 30;
    const top = 22;
    const pad = 46;
    let H = Math.round(height);

    const times = [];
    if (activity) times.push(minutesOf(activity.from), minutesOf(activity.to));
    for (const t of tasks) times.push(minutesOf(t.from), minutesOf(t.to));
    const known = times.filter((x) => x != null);
    const t0 = known.length ? Math.min(...known) : 9 * 60;
    const t1 = Math.max(t0 + 60, known.length ? Math.max(...known) : 18 * 60);

    const placed = tasks.map((t, i) => ({ t, i, at: minutesOf(t.from), dots: dots.filter((d) => d.task === i) }));
    const timed = placed.some((p) => p.at != null);
    if (timed) placed.sort((p, q) => (p.at == null) - (q.at == null) || (p.at || 0) - (q.at || 0));
    const loose = dots.filter((d) => d.task < 0 || d.task >= tasks.length);
    if (loose.length) placed.push({ t: null, i: -1, at: null, dots: loose });
    const tail = 92;
    const gap = narrow ? 140 : Math.min(72, Math.max(58, (H - pad - tail) / Math.max(1, placed.length - 1)));
    let last = -Infinity;
    placed.forEach((p, n) => {
      const want = p.at != null ? pad + ((p.at - t0) / (t1 - t0)) * (H - 2 * pad) : p.t ? pad + (n + 0.5) * ((H - 2 * pad) / placed.length) : H - pad;
      const cap = H - tail - (placed.length - 1 - n) * gap;
      p.y = Math.max(Math.min(Math.max(want, last + gap), Math.max(cap, last + gap)), pad);
      last = p.y;
    });
    if (last > H - tail) H = Math.round(last + tail);

    const marks = [[pad, t0], ...placed.filter((p) => p.at != null).map((p) => [p.y, p.at]), [H - pad, t1]];
    const raw = activity && activity.bins.length ? activity.bins : null;
    const a0 = activity ? minutesOf(activity.from) : null;
    const xAt = (y) => cx + amp * (0.72 * Math.sin(y / 150 + 0.6) + 0.28 * Math.sin(y / 57 + 2.2));
    const f = (n) => n.toFixed(1);

    const R = narrow ? 6.5 : 8.5;
    const clusters = placed.map((p) => {
      const x = xAt(p.y);
      const shown = p.dots.slice(0, 8);
      const k = shown.length;
      const ring = k <= 1 ? 0 : R * (0.98 + 0.24 * k);
      const pts = shown.map((d, j) => {
        const a = (k === 2 ? 0 : -Math.PI / 2) + (j / Math.max(1, k)) * Math.PI * 2;
        return [x + ring * Math.cos(a), p.y + ring * Math.sin(a)];
      });
      const parts = shown.map((d, j) => starNode(d, pts[j][0], pts[j][1], R, T, esc));
      if (k >= 2) parts.unshift(`<polyline class="constel" points="${[...pts, ...(k > 2 ? [pts[0]] : [])].map(([px, py]) => `${f(px)},${f(py)}`).join(" ")}"/>`);
      if (!k) parts.push(`<circle class="mark" cx="${f(x)}" cy="${f(p.y)}" r="${narrow ? 2.8 : 3.2}"/>`);
      const reach = (k ? ring + R : 4) + 5;
      return { p, x, reach, html: parts.join("") };
    });

    const yAt = (t) => {
      if (t <= marks[0][1]) return marks[0][0];
      for (let k = 1; k < marks.length; k++) {
        const [ya, ta] = marks[k - 1];
        const [yb, tb] = marks[k];
        if (t <= tb) return tb > ta ? ya + ((t - ta) / (tb - ta)) * (yb - ya) : yb;
      }
      return marks[marks.length - 1][0];
    };
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const spans = (raw || []).map((count, k) => {
      const ya = Math.max(top + 6, yAt(a0 + k * 30));
      const yb = Math.min(H - top - 6, yAt(a0 + (k + 1) * 30));
      const tall = Math.max(8, yb - ya);
      const half = Math.min(narrow ? 34 : 96, Math.max(narrow ? 5 : 8, (count * (narrow ? 34 : 44)) / (2 * tall)));
      return { count, ya, yb: ya + tall, half };
    });
    const specks = [];
    const taken = clusters.map((c) => [c.x, c.p.y, c.reach + 4]);
    spans.forEach((sp) => {
      const html = [];
      for (let n = 0; n < sp.count; n++) {
        const r = 0.85 + rnd() * rnd() * 1.25;
        for (let tries = 0; tries < 24; tries++) {
          const y = sp.ya + rnd() * (sp.yb - sp.ya);
          const side = rnd() * 2 - 1;
          const x = xAt(y) + Math.sign(side) * Math.pow(Math.abs(side), 0.85) * (sp.half + tries * 1.5);
          if (taken.some(([tx, ty, tr]) => Math.hypot(x - tx, y - ty) < r + tr + 1.4)) continue;
          taken.push([x, y, r]);
          html.push(speck(x, y, r, rnd));
          break;
        }
      }
      if (html.length) specks.push({ y: (sp.ya + sp.yb) / 2, html: html.join("") });
    });

    const cards = [];
    const ties = [];
    clusters.forEach((c, n) => {
      const { p } = c;
      const side = narrow || n % 2 === 0 ? "right" : "left";
      let widest = 0;
      for (const [x, y, r] of taken.slice(clusters.length)) {
        if (y > p.y - 18 && y < p.y + 86 && (side === "right") === x > xAt(y)) widest = Math.max(widest, Math.abs(x - xAt(y)) + r);
      }
      const room = Math.max(c.reach + 14, widest + 12);
      const end = side === "right" ? c.x + room : c.x - room;
      ties.push(`<line class="tie" x1="${f(side === "right" ? c.x + c.reach : c.x - c.reach)}" y1="${f(p.y)}" x2="${f(end)}" y2="${f(p.y)}"/>`);
      const html = overviewTaskLabel(p, side, T, esc);
      cards.push({ side, x: end, y: p.y, html });
    });

    box.classList.remove("is-wide");
    box.classList.toggle("is-arriving", Boolean(arriving));
    box.style.height = `${H}px`;
    box.style.marginTop = "";
    box.style.marginBottom = "";
    box.innerHTML = `
      <canvas class="current" aria-hidden="true"></canvas>
      <svg class="galaxy" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
        <defs>
          <filter id="glow" x="-150%" y="-150%" width="400%" height="400%"><feGaussianBlur stdDeviation="${narrow ? 4 : 6}"/></filter>${SPECK_LIGHT}
        </defs>
        <g class="specks" aria-hidden="true">${specks.map((g) => `<g class="ht-row">${g.html}</g>`).join("")}</g>
        <text class="ends" x="${f(xAt(top))}" y="12" aria-hidden="true">${esc(hhmmOf(t0))}</text>
        <text class="ends" x="${f(xAt(H - top))}" y="${H - 4}" aria-hidden="true">${esc(hhmmOf(t1))}</text>
        <g aria-hidden="true">${ties.join("")}</g>
        ${clusters.map((c) => `<g class="cluster">${c.html}</g>`).join("")}
      </svg>
      ${cards.map((c) => c.html).join("")}`;
    flowRiverTall(box.querySelector(".current"), { W, H, top, narrow, xAt, spans, reducedMotion, isResting });
    const delay = (y) => `${((y / H) * 1.1).toFixed(2)}s`;
    box.querySelectorAll(".ht-row").forEach((g, n) => (g.style.animationDelay = delay(specks[n].y)));
    box.querySelectorAll(".specks .tw").forEach((c, n) => (c.style.animationDelay = `${((n * 0.83) % 3.4).toFixed(2)}s`));
    box.querySelectorAll(".cluster").forEach((g, n) => (g.style.animationDelay = delay(clusters[n].p.y + 30)));
    box.querySelectorAll(".flow-item").forEach((node, n) => {
      const c = cards[n];
      node.style.top = `${c.y - 12}px`;
      node.style.animationDelay = delay(c.y + 40);
      if (c.side === "right") node.style.left = `${c.x + 8}px`;
      else node.style.right = `${W - c.x + 8}px`;
      const room = c.side === "right" ? W - c.x - 8 : c.x - 8;
      node.style.setProperty("--w", `${Math.max(140, Math.min(330, room - 12))}px`);
    });
  }

  function makeSprites(TINTS) {
    const sprites = new Map();
    for (const rgb of new Set(TINTS)) {
      const sprite = document.createElement("canvas");
      sprite.width = sprite.height = 128;
      const sg = sprite.getContext("2d");
      const light = sg.createRadialGradient(64, 64, 0, 64, 64, 64);
      for (const [stop, alpha] of [[0, 1], [0.2, 0.78], [0.45, 0.36], [0.7, 0.1], [1, 0]]) light.addColorStop(stop, `rgba(${rgb},${alpha})`);
      sg.fillStyle = light;
      sg.beginPath();
      sg.arc(64, 64, 64, 0, Math.PI * 2);
      sg.fill();
      sprites.set(rgb, sprite);
    }
    return sprites;
  }

  function flowRiver(canvas, river) {
    const { W, H, vw, left, cyAt, halfAt, glowAt, reducedMotion, isResting } = river;
    const ext = 40;
    const full = H + 2 * ext;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(vw * dpr);
    canvas.height = Math.round(full * dpr);
    canvas.style.width = `${vw}px`;
    canvas.style.height = `${full}px`;
    canvas.style.left = `${(W - vw) / 2}px`;
    canvas.style.top = `${-ext}px`;
    let seed = 20261110;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const gauss = () => Math.sqrt(-2 * Math.log(rnd() || 1e-9)) * Math.cos(Math.PI * 2 * rnd());
    const noise = (x, phase = 0) => Math.max(0, Math.min(1, 0.35 + 0.36 * Math.sin(x / 93 + phase) + 0.24 * Math.sin(x / 41 + 1.7 + phase) + 0.16 * Math.sin(x / 173 + 2.4)));
    const fade = (u) => {
      const k = Math.max(0, Math.min(1, u / (vw * 0.1), (vw - u) / (vw * 0.1)));
      return k * k * (3 - 2 * k);
    };
    const TINTS = riverTints();
    const tint = () => TINTS[Math.floor(rnd() * (TINTS.length - 1))];
    const sprites = makeSprites(TINTS);
    const puff = (g, x, y, radius, rgb, alpha, ry = radius) => {
      g.globalAlpha = Math.min(1, alpha);
      g.drawImage(sprites.get(rgb), x - radius, y - ry, radius * 2, ry * 2);
    };
    const light = isLightTheme();
    const blendOp = light ? "source-over" : "lighter";
    const dustRgb = light ? "37,99,235" : "244,240,230";
    const SMALL = 0.5;
    const STRONG = light ? 1.45 : 2;
    const still = document.createElement("canvas");
    still.width = Math.ceil(vw * SMALL);
    still.height = Math.ceil(full * SMALL);
    const bed = still.getContext("2d");
    bed.scale(SMALL, SMALL);
    bed.globalCompositeOperation = blendOp;
    for (let u = 0; u <= vw; u += 18) {
      const x = u + left;
      const w = halfAt(x);
      puff(bed, u, cyAt(x) + ext + gauss() * w * 0.28, 1.65 * w + 36, tint(), 0.009 * glowAt(x) * STRONG);
    }
    for (let u = 0; u <= vw; u += 9) {
      const x = u + left;
      const w = halfAt(x);
      const b = glowAt(x) * STRONG;
      for (let k = 0; k < 2; k++) {
        puff(bed, u + gauss() * 7, cyAt(x) + ext + gauss() * 0.42 * w, (0.52 + rnd() * 0.65) * w + 12, tint(), (0.021 + rnd() * 0.032) * b * Math.pow(46 / w, 1.25));
      }
    }
    for (let u = 0; u <= vw; u += 9) {
      const x = u + left;
      const w = halfAt(x);
      puff(bed, u, cyAt(x) + ext + gauss() * 0.09 * w, w * 0.28 + 8, TINTS[TINTS.length - 1], 0.048 * noise(x) * glowAt(x) * STRONG);
    }
    bed.globalCompositeOperation = "destination-out";
    for (let u = 0; u <= vw; u += 8) {
      const x = u + left;
      const w = halfAt(x);
      for (const [side, phase] of [[-0.22, 0.4], [0.3, 2.7]]) {
        const strength = noise(x, phase);
        if (strength < 0.18) continue;
        const y = cyAt(x) + ext + side * w + Math.sin(x / 73 + phase) * w * 0.09 + Math.sin(x / 31 + phase) * 3;
        puff(bed, u, y, 26 + rnd() * 8, TINTS[TINTS.length - 1], (0.035 + rnd() * 0.035) * strength, 9 + rnd() * 3);
      }
    }
    bed.globalCompositeOperation = "source-over";
    for (let n = 0; n < Math.round(vw * 0.95); n++) {
      const u = rnd() * vw;
      const x = u + left;
      const y = cyAt(x) + ext + gauss() * 0.62 * halfAt(x);
      const colour = rnd();
      bed.fillStyle = light
        ? colour < 0.8 ? "#3b82f6" : colour < 0.93 ? "#0d9488" : "#d97706"
        : colour < 0.85 ? "#eef2ff" : colour < 0.94 ? "#cfe0ff" : "#fff0d4";
      bed.globalAlpha = Math.min(1, (light ? 0.1 + rnd() * 0.25 : 0.15 + rnd() * 0.55) * STRONG);
      bed.beginPath();
      bed.arc(u, y, 0.3 + rnd() * 0.8, 0, Math.PI * 2);
      bed.fill();
    }
    const clouds = Array.from({ length: 14 }, () => ({
      u: rnd() * vw, side: gauss() * 0.42, size: 0.6 + rnd() * 0.8, speed: 4 + rnd() * 6, alpha: 0.035 + rnd() * 0.035, rgb: tint(),
    }));
    const dust = Array.from({ length: 220 }, () => ({
      u: rnd() * vw, side: gauss() * 0.62, speed: 6 + rnd() * 16, size: 0.35 + rnd() * rnd() * 0.8, alpha: 0.15 + rnd() * 0.55, phase: rnd() * Math.PI * 2, streak: rnd() < 0.08,
    }));
    const g = canvas.getContext("2d");
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const ends = g.createLinearGradient(0, 0, vw, 0);
    for (const [stop, alpha] of [[0, 0], [0.1, 1], [0.9, 1], [1, 0]]) ends.addColorStop(stop, `rgba(255,255,255,${alpha})`);
    function paint(t) {
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.globalCompositeOperation = "source-over";
      g.globalAlpha = 1;
      g.clearRect(0, 0, vw, full);
      g.imageSmoothingQuality = "high";
      g.globalAlpha = 1 / STRONG;
      g.drawImage(still, 0, 0, vw, full);
      g.globalCompositeOperation = blendOp;
      for (const c of clouds) {
        const u = (c.u + c.speed * t) % vw;
        const x = u + left;
        const w = halfAt(x);
        puff(g, u, cyAt(x) + ext + c.side * w, (w * 1.1 + 20) * c.size, c.rgb, c.alpha * glowAt(x) * fade(u));
      }
      g.globalAlpha = 1;
      g.lineCap = "round";
      for (const d of dust) {
        const u = (d.u + d.speed * t) % vw;
        const x = u + left;
        const y = cyAt(x) + ext + (d.side + 0.05 * Math.sin(t * 0.3 + d.phase)) * halfAt(x);
        const alpha = d.alpha * fade(u) * (0.8 + 0.2 * Math.sin(t * 0.7 + d.phase));
        const dAlpha = light ? alpha * 0.48 : alpha;
        if (d.streak) {
          g.strokeStyle = `rgba(${dustRgb},${(dAlpha * 0.34).toFixed(3)})`;
          g.lineWidth = d.size * 1.2;
          g.beginPath();
          g.moveTo(u - d.speed * 0.32, y);
          g.lineTo(u, y);
          g.stroke();
        }
        g.fillStyle = `rgba(${dustRgb},${dAlpha.toFixed(3)})`;
        g.beginPath();
        g.arc(u, y, d.size, 0, Math.PI * 2);
        g.fill();
      }
      g.globalCompositeOperation = "destination-in";
      g.fillStyle = ends;
      g.fillRect(0, 0, vw, full);
    }
    paint(0);
    if (reducedMotion()) return;
    let t = 0;
    let last = performance.now();
    const frame = (now) => {
      if (!canvas.isConnected) return;
      requestAnimationFrame(frame);
      if (now - last < 30) return;
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (document.hidden || isResting()) return;
      t += dt;
      paint(t);
    };
    requestAnimationFrame(frame);
  }

  function flowRiverTall(canvas, river) {
    const { W, H, top, narrow, xAt, spans, reducedMotion, isResting } = river;
    const ext = 60;
    const full = H + 2 * ext;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(full * dpr);
    canvas.style.top = `${-ext}px`;
    canvas.style.height = `${full}px`;

    let seed = 20261110;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const gauss = () => Math.sqrt(-2 * Math.log(rnd() || 1e-9)) * Math.cos(Math.PI * 2 * rnd());
    const ease = (a, b, v) => {
      const k = Math.max(0, Math.min(1, (v - a) / (b - a)));
      return k * k * (3 - 2 * k);
    };

    const STEP = 4;
    const n = Math.ceil(full / STEP) + 2;
    const wide = new Float32Array(n);
    const glow = new Float32Array(n);
    const thin = narrow ? 8 : 19;
    const most = narrow ? 34 : 108;
    for (let i = 0; i < n; i++) {
      const y = i * STEP - ext;
      let w = thin;
      let b = 0.4;
      for (const sp of spans) {
        if (!sp.count) continue;
        const reach = (sp.yb - sp.ya) / 2 + (narrow ? 16 : 30);
        const near = Math.exp(-Math.pow((y - (sp.ya + sp.yb) / 2) / reach, 2));
        w = Math.max(w, thin + (Math.min(most, sp.half + (narrow ? 8 : 24)) - thin) * near);
        b = Math.max(b, 0.4 + Math.min(0.6, 0.18 + sp.count * 0.08) * near);
      }
      wide[i] = w;
      glow[i] = b;
    }
    for (const arr of [wide, glow]) {
      for (let pass = 0; pass < 2; pass++) {
        const src = Float32Array.from(arr);
        for (let i = 0; i < n; i++) {
          let sum = 0;
          let count = 0;
          for (let k = -4; k <= 4; k++) if (i + k >= 0 && i + k < n) (sum += src[i + k]), count++;
          arr[i] = sum / count;
        }
      }
    }
    const at = (arr, y) => {
      const pos = Math.max(0, Math.min(n - 1.001, (y + ext) / STEP));
      const i = Math.floor(pos);
      return arr[i] + (arr[i + 1] - arr[i]) * (pos - i);
    };
    const fade = (y) => Math.min(ease(-ext, top + 14, y), 1 - ease(H - top - 14, H + ext, y));

    const TINTS = riverTints();
    const tint = () => TINTS[Math.floor(rnd() * (TINTS.length - 1))];
    const sprites = makeSprites(TINTS);
    const puff = (g, x, y, radius, rgb, alpha) => {
      g.globalAlpha = Math.min(1, alpha);
      g.drawImage(sprites.get(rgb), x - radius, y - radius, radius * 2, radius * 2);
    };

    const light = isLightTheme();
    const blendOp = light ? "source-over" : "lighter";
    const dustRgb = light ? "37,99,235" : "244,240,230";
    const SMALL = 0.5;
    const STRONG = light ? 1.45 : 2;
    const still = document.createElement("canvas");
    still.width = Math.ceil(W * SMALL);
    still.height = Math.ceil(full * SMALL);
    const bed = still.getContext("2d");
    bed.scale(SMALL, SMALL);
    bed.globalCompositeOperation = blendOp;
    for (let y = -ext; y <= H + ext; y += 9) {
      const w = at(wide, y);
      const b = at(glow, y) * fade(y) * STRONG;
      if (b < 0.02) continue;
      for (let k = 0; k < 2; k++) puff(bed, xAt(y) + gauss() * w * 0.42, y + ext + gauss() * 7, w * (0.52 + rnd() * 0.65) + 12, tint(), (0.024 + rnd() * 0.035) * b);
      puff(bed, xAt(y) + gauss() * w * 0.12, y + ext, w * 0.36 + 8, TINTS[TINTS.length - 1], 0.058 * b);
      if (!narrow) puff(bed, xAt(y) + gauss() * w * 0.55, y + ext + gauss() * 10, w * 1.45 + 34, tint(), 0.009 * b);
    }

    const clouds = Array.from({ length: narrow ? 8 : 16 }, () => ({ u: rnd() * full, side: gauss() * 0.42, size: 0.6 + rnd() * 0.8, speed: 5 + rnd() * 7, alpha: 0.05 + rnd() * 0.07, rgb: tint() }));
    const dust = Array.from({ length: narrow ? 70 : Math.max(130, Math.min(260, Math.round(full / 2.4))) }, () => ({
      u: rnd() * full, side: gauss() * 0.6, speed: 7 + rnd() * 19, size: 0.35 + rnd() * rnd() * 0.8, alpha: 0.14 + rnd() * 0.46, phase: rnd() * Math.PI * 2, streak: rnd() < 0.08,
    }));

    const g = canvas.getContext("2d");
    function paint(t) {
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.globalCompositeOperation = "source-over";
      g.globalAlpha = 1;
      g.clearRect(0, 0, W, full);
      g.imageSmoothingQuality = "high";
      g.globalAlpha = 1 / STRONG;
      g.drawImage(still, 0, 0, W, full);
      g.globalCompositeOperation = blendOp;
      for (const c of clouds) {
        const yc = (c.u + c.speed * t) % full;
        const y = yc - ext;
        const b = at(glow, y) * fade(y);
        if (b < 0.02) continue;
        const w = at(wide, y);
        puff(g, xAt(y) + c.side * w, yc, (w * 1.1 + 20) * c.size, c.rgb, c.alpha * b);
      }
      g.globalAlpha = 1;
      g.lineCap = "round";
      for (const d of dust) {
        const yc = (d.u + d.speed * t) % full;
        const y = yc - ext;
        const seen = fade(y);
        if (seen < 0.02) continue;
        const sway = d.side + 0.05 * Math.sin(t * 0.5 + d.phase);
        const x = xAt(y) + sway * at(wide, y);
        const alpha = d.alpha * seen * (0.72 + 0.28 * Math.sin(t * 1.3 + d.phase));
        const dAlpha = light ? alpha * 0.48 : alpha;
        if (d.streak) {
          const back = y - d.speed * 0.32;
          g.strokeStyle = `rgba(${dustRgb},${(dAlpha * 0.34).toFixed(3)})`;
          g.lineWidth = d.size * 1.2;
          g.beginPath();
          g.moveTo(xAt(back) + sway * at(wide, back), back + ext);
          g.lineTo(x, yc);
          g.stroke();
        }
        g.fillStyle = `rgba(${dustRgb},${dAlpha.toFixed(3)})`;
        g.beginPath();
        g.arc(x, yc, d.size, 0, Math.PI * 2);
        g.fill();
      }
    }

    paint(0);
    if (reducedMotion()) return;
    let t = 0;
    let last = performance.now();
    const frame = (now) => {
      if (!canvas.isConnected) return;
      requestAnimationFrame(frame);
      if (now - last < 30) return;
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (document.hidden || isResting()) return;
      t += dt;
      paint(t);
    };
    requestAnimationFrame(frame);
  }

  function paintSky(canvas, near) {
    if (!canvas) return;
    const light = isLightTheme();
    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const g = canvas.getContext("2d");
    g.scale(dpr, dpr);
    let seed = 20261110;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    if (light) {
      const step = 28;
      g.fillStyle = "rgba(15, 23, 42, 0.045)";
      for (let x = 18; x < w; x += step) {
        for (let y = 18; y < h; y += step) {
          g.fillRect(x, y, 1, 1);
        }
      }
    } else {
      const count = Math.round((w * h) / 22000);
      for (let i = 0; i < count; i++) {
        const alpha = 0.05 + rnd() * 0.16;
        g.fillStyle = rnd() < 0.4 ? `rgba(176,204,255,${alpha})` : `rgba(232,242,255,${alpha})`;
        g.beginPath();
        g.arc(rnd() * w, rnd() * h, 0.35 + Math.pow(rnd(), 3) * 0.85, 0, Math.PI * 2);
        g.fill();
      }
    }
    if (near && near.childElementCount) near.replaceChildren();
  }

  const api = { STAR, minutesOf, hhmmOf, drawGalaxy, drawGalaxyTall, paintSky };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.DotjarGalaxy = api;
})(typeof window !== "undefined" ? window : globalThis);
