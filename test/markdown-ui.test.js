"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const md = require("../src/overlay/markdown");
const galaxy = require("../src/overlay/galaxy");
const library = require("../src/core/library");
const ledger = require("../src/core/ledger");
const config = require("../src/core/config");
const { createSession } = require("../src/core/session");
const { createServer, listen } = require("../src/server");
const instance = require("../src/core/instance");

test("markdown protects inline code from bold/link parsing and handles multi-line quotes, 4-backtick fences, and table pipes", () => {
  const inline = md.render("Run `glob(\"**/*.js\")` and check `arr[0](x)` or `[[raw]]` with [[Note Title]].");
  assert.ok(inline.includes("<code>glob(&quot;**/*.js&quot;)</code>"), inline);
  assert.ok(!inline.includes("<strong>"), "glob stars inside backticks must not become bold");
  assert.ok(inline.includes("<code>arr[0](x)</code>"), "array call inside backticks must not become a link");
  assert.ok(inline.includes("<code>[[raw]]</code>"), "wikilink syntax inside backticks stays literal");
  assert.ok(inline.includes('<span class="wikilink">Note Title</span>'));

  const quote = md.render(["> First line of the prompt", "> Second line of the prompt"].join("\n"));
  assert.equal((quote.match(/<blockquote>/g) || []).length, 1, "consecutive > lines merge into one blockquote");
  assert.ok(quote.includes("First line of the prompt<br>Second line of the prompt"), quote);

  const nestedFence = md.render(["````markdown", "```js", "const x = 1;", "```", "````"].join("\n"));
  assert.equal((nestedFence.match(/<pre><code>/g) || []).length, 1);
  assert.ok(nestedFence.includes("```js\nconst x = 1;\n```"), nestedFence);

  const table = md.render(["| Check | Command |", "|---|---|", "| Pipe in code | `a | b` |"].join("\n"));
  assert.ok(table.includes("<td><code>a | b</code></td>"), table);
});

test("library deduplicates cross-day pointer anchors, wires /api/reveal, and keeps search index clean", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "dotjar-lib-ui-"));
  const prevHome = process.env.DOTJAR_HOME;
  const prevIsolation = process.env.DOTJAR_TEST_ISOLATION;
  process.env.DOTJAR_HOME = home;
  process.env.DOTJAR_TEST_ISOLATION = "1";
  try {
    const ruleFile = path.join(home, "repo", "CLAUDE.md");
    fs.mkdirSync(path.dirname(ruleFile), { recursive: true });
    fs.writeFileSync(ruleFile, "# Rules\n\n## Day 1 rule\nAlways test.\n\n## Day 2 rule\nNever force push.\n");

    const cfg = config.save({ depositDir: path.join(home, "deposits"), language: "en" });
    ledger.saveDay(
      ledger.snapshotSettled(ledger.loadDay("2026-03-17"), [
        { kind: "rule", name: "CLAUDE.md", gists: ["Day 1 rule"], where: "repo", path: ruleFile, isNew: false, added: ["## Day 1 rule\nAlways test."], ts: 1 },
      ])
    );
    ledger.saveDay(
      ledger.snapshotSettled(ledger.loadDay("2026-03-18"), [
        { kind: "rule", name: "CLAUDE.md", gists: ["Day 2 rule"], where: "repo", path: ruleFile, isNew: false, added: ["## Day 2 rule\nNever force push."], ts: 2 },
      ])
    );

    const out = library.build(cfg);
    const html = fs.readFileSync(out, "utf8");
    const ids = [...html.matchAll(/<article class="item note[^"]*" id="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(ids.length, 2);
    assert.notEqual(ids[0], ids[1], "same file settled on two days must not produce duplicate DOM IDs");
    assert.ok(html.includes('data-reveal="'), "non-Obsidian markdown links include data-reveal hook");
    assert.ok(html.includes('call("reveal", a.dataset.reveal)'), "inline script wires /api/reveal when served over http");
    assert.ok(html.includes('id="q"') && html.includes('aria-label='), "search input carries aria-label");
    assert.ok(html.includes('el.querySelector(".md")') && !html.includes('el.querySelector(".src")'), "search index excludes action button labels");
  } finally {
    if (prevHome === undefined) delete process.env.DOTJAR_HOME;
    else process.env.DOTJAR_HOME = prevHome;
    if (prevIsolation === undefined) delete process.env.DOTJAR_TEST_ISOLATION;
    else process.env.DOTJAR_TEST_ISOLATION = prevIsolation;
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("renderCard structures dense prose cards into scannable steps, dedupes trigger, highlights action copy, and folds provenance", () => {
  const gvcDraft = [
    "**什么时候用**：合入前的代码审阅报出好几个高危隐患，全修会拖慢发版并扩大改动面，全忽略又怕线上踩雷。",
    "",
    "**怎么做**：",
    "",
    "1. 逐条问清每个隐患的触发前提，比如需要几个租户、几路并发、是否复用槽位。",
    "2. 查目标环境的实际配置和数据库现状，确认哪些前提在线上已经成立。",
    "3. 只把当前部署具备触发条件的问题留在这次 PR 里修，其余降级记录，不顺手扩改动面。",
    "",
    "**今天是怎么走的**：11:49 Codex 对 PR #65 提出跨租户覆盖、槽位复用串数据、前端 12 路遥测上限三个问题。你先追问租户定义、槽位是否复用和 12 路指哪儿，Codex 核对 npu-198 数据库（单租户、3 个槽位、已复用 90 次）后重排优先级，你随即拍板只修槽位复用这一条，11:51 干净推送验证通过。",
    "",
    "**什么时候不灵**：面向未知多客户通用发版的公共组件，没法用单个现场的部署规模排除触发条件。",
  ].join("\n");

  const html = md.renderCard(gvcDraft, {
    payoff: "代码审阅报出多个 P1、准备一股脑全改导致 PR 膨胀时",
    lang: "zh",
  });

  // 1. Steps render as numbered step rows with automatic lead-clause bolding.
  assert.ok(html.includes('<ol class="step-list">'), html);
  assert.ok(html.includes('<b class="step-lead">逐条问清每个隐患的触发前提</b>'), html);
  assert.ok(html.includes('<b class="step-lead">查目标环境的实际配置和数据库现状</b>'), html);
  // 2. Duplicate top "什么时候用" is tucked into the folded episode drawer rather than repeated above steps.
  const drawerIdx = html.indexOf('<details class="card-episode">');
  const stepsIdx = html.indexOf('<ol class="step-list">');
  assert.ok(stepsIdx > 0 && drawerIdx > stepsIdx, "steps appear at top; provenance is folded at bottom");
  assert.ok(html.indexOf("什么时候用") > drawerIdx, "redundant trigger section is deferred into folded provenance");
  // 3. Boundary renders as a distinct boundary section before the episode drawer.
  const boundIdx = html.indexOf("is-boundary");
  assert.ok(boundIdx > stepsIdx && boundIdx < drawerIdx);

  // 4. Craft & Trap cards extract 1-click copyable snippets and surface unverified warnings on folded provenance.
  const trapHtml = md.renderCard(
    [
      "**漏了什么**：今天 2000 次压测跑在单实例上，双实例并发收到同一个键没人验过。还没验证。",
      "",
      "**为什么容易漏**：直接拿单机复现脚本当了验收。",
      "",
      "**下次问这一句**：",
      "",
      "> 这次验证跑的环境，和线上比少了什么？",
    ].join("\n"),
    { payoff: "再听到压测过了时", lang: "zh" }
  );
  assert.ok(trapHtml.includes('data-copy-snippet="这次验证跑的环境，和线上比少了什么？"'), trapHtml);
  assert.ok(trapHtml.includes('<span class="ep-warn">待核验</span>'), trapHtml);
});

test("galaxy helpers wrap early-morning hours into workday timeline", () => {
  assert.equal(galaxy.minutesOf("09:30"), 570);
  assert.equal(galaxy.minutesOf("01:15"), 1440 + 75);
  assert.equal(galaxy.hhmmOf(1440 + 75), "01:15");
  assert.ok(galaxy.STAR.startsWith("M0,-1"));
});

test("server serves modular overlay scripts, masks API keys in settings, and cancels active jobs over HTTP", async () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "dotjar-srv-ui-"));
  const prevHome = process.env.DOTJAR_HOME;
  const prevIsolation = process.env.DOTJAR_TEST_ISOLATION;
  process.env.DOTJAR_HOME = home;
  process.env.DOTJAR_TEST_ISOLATION = "1";

  let server = null;
  try {
    config.save({ depositDir: path.join(home, "deposits"), language: "en" });
    const session = createSession();
    const token = "a".repeat(48);
    server = createServer({ session, token });
    const port = await listen(server, 0);
    const cookie = `${instance.current().cookie}=${token}`;

    for (const asset of ["/overlay.js", "/galaxy.js", "/projects-ui.js", "/settings-ui.js"]) {
      const res = await fetch(`http://127.0.0.1:${port}${asset}`, { headers: { cookie } });
      assert.equal(res.status, 200, asset);
      const text = await res.text();
      if (asset === "/overlay.js") assert.ok(text.includes("DotjarWords"), "update worker health invariant");
    }

    const call = async (name, ...args) => {
      const res = await fetch(`http://127.0.0.1:${port}/api/${name}`, {
        method: "POST",
        headers: { cookie, "content-type": "application/json", "x-dotjar": "1" },
        body: JSON.stringify({ args }),
      });
      assert.equal(res.status, 200);
      return res.json();
    };

    const saved = await call("saveSettings", {
      engine: "openai",
      api: { baseUrl: "https://api.example.com/v1", model: "gpt-test", apiKey: "sk-secret-key-1234567890" },
      dayStartHour: 5,
    });
    assert.equal(saved.ok, true);
    assert.equal(saved.value.settings.api.hasApiKey, true);
    assert.equal(saved.value.settings.api.apiKey, undefined, "plaintext apiKey must never be returned to the browser");
    assert.equal(saved.value.settings.dayStartHour, 5);

    const readBack = await call("settings");
    assert.equal(readBack.ok, true);
    assert.equal(readBack.value.api.hasApiKey, true);
    assert.equal(readBack.value.api.apiKey, undefined);

    const projs = await call("projects", 7);
    assert.equal(projs.ok, true);
    assert.ok(Array.isArray(projs.value.projects));

    const cancelIdle = await call("cancelJob");
    assert.equal(cancelIdle.ok, true);
    assert.equal(cancelIdle.value.cancelled, false);

    // Language switch & Neon tier persistence over HTTP API
    const langSwitch = await call("saveSettings", { language: "zh", engine: "neon-cli", neonModel: "gemini-4-neon-xhigh" });
    assert.equal(langSwitch.ok, true);
    assert.equal(langSwitch.value.meta.language, "zh");
    assert.equal(langSwitch.value.meta.engine, "neon-cli");
    assert.equal(langSwitch.value.settings.neonModel, "gemini-4-neon-xhigh");
  } finally {
    if (server) await new Promise((r) => server.close(r));
    if (prevHome === undefined) delete process.env.DOTJAR_HOME;
    else process.env.DOTJAR_HOME = prevHome;
    if (prevIsolation === undefined) delete process.env.DOTJAR_TEST_ISOLATION;
    else process.env.DOTJAR_TEST_ISOLATION = prevIsolation;
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test("demo bridge defaults to Neon and switches zh/en at runtime while preserving decisions", async () => {
  require("../src/overlay/demo-data");
  const bridge = globalThis.DotjarDemo.createBridge({}, "zh");
  const initialMeta = await bridge.meta();
  assert.equal(initialMeta.language, "zh");
  assert.equal(initialMeta.engine, "neon-cli");
  assert.equal(initialMeta.neonModel, "gemini-4-neon-high");

  await bridge.keep("demo-1");
  const switched = await bridge.saveSettings({ language: "en" });
  assert.equal(switched.meta.language, "en");

  const enMeta = await bridge.meta();
  const enToday = await bridge.today();
  assert.equal(enMeta.language, "en");
  const keptEn = enToday.kept.find((i) => i.id === "demo-1");
  assert.ok(keptEn, "keeping a card in zh stays kept when toggled to en");
  assert.ok(!/[\u4e00-\u9fff]/.test(keptEn.title), "en item title uses English copy");

  const tier = await bridge.setEngine("neon-cli", "gemini-4-neon-xhigh");
  assert.equal(tier.engine, "neon-cli");
  assert.equal(tier.neonModel, "gemini-4-neon-xhigh");
});
