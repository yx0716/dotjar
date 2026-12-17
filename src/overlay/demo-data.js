"use strict";

// A made-up day, in Chinese and in English, used by `npm run demo`, by
// screenshots, and when the overlay is opened as a plain file. Nothing here
// is read from the machine.

(function (root) {
  const DAY = "2026-03-18";

  const DATA = {
    zh: {
      candidates: [
        {
          id: "demo-1",
          kind: "craft",
          task: 3,
          title: "一句「加个缓存」让 agent 猜了范围，先说慢在哪、怎样算好",
          payoff: "下次交代一件性能上的事时",
          projects: ["web/console"],
          draft: [
            "**今天这一幕**：15:50 你说「控制台列表太慢了，加个缓存」。agent 给整个列表接口加了一层 60 秒的缓存，命中率 91%。你又回了两次「不对，慢的是带筛选的查询」才对上，前后四轮。",
            "",
            "**下次这样说**：",
            "",
            "> 控制台列表里带筛选条件的查询要 3 秒以上，目标是降到 500 毫秒以内。先别动手：告诉我你打算缓存哪一类请求、怎么量效果，我确认了再改。",
            "",
            "**为什么管用**：agent 缺的是「慢的是哪一类」和「怎样算好」。没有这两样，它只能挑最容易命中的地方下手。",
            "",
            "**一劳永逸**：性能上的事每次都要这两句，可以在 `CLAUDE.md` 里加一行：`性能优化先给基线数字和目标数字，再提方案，等确认后动手。`",
          ].join("\n"),
        },
        {
          id: "demo-2",
          kind: "lesson",
          task: 0,
          title: "幂等键要由调用方生成，服务端生成的键挡不住重试",
          payoff: "再设计会被客户端重试的写接口时",
          projects: ["billing/ledger", "gateway"],
          draft: [
            "**发生了什么**：账本服务明明给每个请求都分了 `request_id` 去重，同一笔钱还是扣了两次。",
            "",
            "**原来是这样**：重试发生在调用方没等到响应的时候。它不知道服务端处理了没有，手里稳定的只有自己发出去的东西。",
            "",
            "网关 3 秒超时 → 重发 `POST /charges` → 账本给第二次请求又分了一个新 `request_id` → 去重表里两个键谁也查不到谁 → 两笔都入账。",
            "",
            "改成客户端生成 `Idempotency-Key`、账本按键做唯一约束之后，压测里 2000 次带超时的重试只落了 2000 笔。",
            "",
            "**下次再遇到**：听到「我们有去重」时，先问去重的键是谁生成的、重试时会不会变。",
            "",
            "**边界**：键只管「同一个意图」。用户改了金额再点一次是新意图，得换键。键还要有保留期，过期后同键再来应该报错，不能重新执行。",
          ].join("\n"),
        },
        {
          id: "demo-3",
          kind: "strategy",
          task: 2,
          title: "排查「本地能过、CI 不过」可以固定成四步",
          payoff: "下次测试只在 CI 上挂的时候",
          projects: ["gateway"],
          draft: [
            "**什么时候用**：同一个提交，本地测试全过，CI 上稳定挂或者偶尔挂。",
            "",
            "**怎么做**：",
            "1. 对一遍运行环境：语言版本、时区、区域设置、CPU 核数。用 CI 的镜像在本地起一次。",
            "2. 把测试顺序固定成 CI 的顺序再跑，排掉测试之间的隐式依赖。",
            "3. 找共享的东西：临时目录、端口、全局单例、没清掉的数据库行。",
            "4. 偶尔挂的，重复跑 50 次数失败率，看改动前后是不是真的变了。",
            "",
            "**今天是怎么走的**：先分环境差异还是共享状态，是你定的；agent 用 CI 镜像重跑了 50 次，问题落在第 3 步，两个用例共用了一个临时目录。",
            "",
            "**什么时候不灵**：失败和外部服务有关（限流、网络抖动）时，这四步都查不到，要先看 CI 那一侧的日志。",
          ].join("\n"),
        },
        {
          id: "demo-4",
          kind: "trap",
          task: 0,
          title: "幂等只在单实例上压过，两个实例同时收到同一个键没验过",
          payoff: "再听到「压测过了」时",
          projects: ["billing/ledger"],
          draft: [
            "**漏了什么**：今天 2000 次重试的压测跑在单实例上。两个实例同时收到同一个 `Idempotency-Key` 时，谁先写入、另一个怎么返回，没人验过。agent 的收尾写的是「压测通过」，你也没问跑在几个实例上。还没验证。",
            "",
            "**为什么容易漏**：复现用的是单机脚本，修好之后顺手拿同一个脚本当了验收。验证的环境跟着复现的环境走，比线上少了一维。",
            "",
            "**下次问这一句**：",
            "",
            "> 这次验证跑的环境，和线上比少了什么？",
            "",
            "**同类还有**：只在空库上跑过的迁移；只用一个时区测过的定时任务。",
          ].join("\n"),
        },
      ],
      settled: [
        { kind: "note", name: "重试与退避", title: "退避要加抖动，不然重试会凑成新的洪峰", more: 1, where: "工程/可靠性", agents: ["codex"], agentNames: ["Codex"], trigger: "global-rule", isNew: false },
        { kind: "note", name: "账本对账设计", title: "对账看流水，余额只是流水的缓存", more: 0, where: "工程/支付", agents: ["antigravity"], agentNames: ["Antigravity"], trigger: "global-rule", isNew: true },
        { kind: "rule", name: "CLAUDE.md", title: "提交前跑受影响模块的测试，别只跑改的那个文件", more: 0, where: "billing/ledger", agents: ["claude-code"], agentNames: ["Claude Code"], trigger: "agent-proactive", isNew: false },
        { kind: "memory", name: "偏好简短的提交说明", title: "提交说明写原因，不用复述改了什么", more: 0, where: "ledger", agents: ["claude-code"], agentNames: ["Claude Code"], trigger: "auto-memory", isNew: true },
        { kind: "skill", name: "release-notes", title: "从合并记录生成发布说明", more: 2, where: "release-notes", agents: ["omp"], agentNames: ["omp"], trigger: "user", isNew: false },
      ],
      tasks: [
        { title: "重复扣款排查", effort: 5, human: "定幂等键该由谁生成", ai: "复现超时重试、写压测", doubt: "压测只覆盖了单实例", share: "high", from: "10:10", to: "12:20" },
        { title: "账本迁移", effort: 4, human: "决定先加可空列再收紧约束", ai: "写迁移脚本和回滚语句", share: "mid", from: "13:40", to: "15:30" },
        { title: "CI 偶发失败", effort: 3, human: "分清是环境差异还是共享状态", ai: "用 CI 镜像在本地重跑 50 次", doubt: "50 次全过不等于修好了", share: "mid", from: "09:15", to: "10:00" },
        { title: "控制台缓存", effort: 2, human: "看出命中率不等于省下的开销", ai: "加缓存层、统计耗时", share: "high", from: "15:50", to: "16:55" },
        { title: "发布说明", effort: 1, human: "挑哪些改动值得告诉用户", ai: "从合并记录生成初稿", share: "low", from: "17:20", to: "17:40" },
      ],
      depositDir: "~/笔记/收件箱",
      // Kept earlier in the made-up day, so the river shows both kinds of star.
      keptEarlier: [
        { kind: "lesson", title: "退避间隔要加随机抖动", task: 0 },
        { kind: "craft", title: "写迁移前先让 agent 给出回滚语句", task: 1 },
        { kind: "strategy", title: "发布说明只写用户能感知的变化", task: 4 },
      ],
      growth: {
        highlight: "账本迁移你坚持先加可空列再收紧约束，线上副本这次没有报错",
        next: "交代性能上的事，先给基线数字和目标数字",
        applied: [{ title: "迁移脚本里不许直接删列", how: "拦下了 agent 写的那条删列语句", file: "" }],
      },
      lexicon: [
        {
          id: "lx_demo_1",
          domain: "缓存与性能工程",
          term: "耗时加权命中率",
          en: "Cost-Weighted Hit Rate",
          contrast: "请求次数命中率 (Count-Based Hit Rate)",
          bridge: "你问「命中率 91% 为什么数据库耗时没降」——高频廉价请求稀释了次数口径，按基线耗时加权才能度量真实卸载量。",
          promptHandle: "请同时统计请求次数命中率与耗时加权命中率（被拦截请求基线耗时之和 / 总基线耗时），确认慢查询子集是否真正命中。",
          projects: ["web/console"],
          status: "open",
        },
        {
          id: "lx_demo_2",
          domain: "分布式一致性",
          term: "调用方锚定幂等键",
          en: "Caller-Anchored Idempotency Key",
          contrast: "服务端入口流水号 (Ingress Request ID)",
          bridge: "超时重试处于调用方未知对端结果的窗口，只有客户端首次签发并落库唯一约束的键才能跨重试绑定同一意图。",
          promptHandle: "写接口按调用方生成的 Idempotency-Key 建立存储唯一约束，并区分网络重发与参数变更的新意图（409 Conflict）。",
          projects: ["billing/ledger", "gateway"],
          status: "kept",
        },
        {
          id: "lx_demo_3",
          domain: "数据库演进",
          term: "扩张—收缩迁移",
          en: "Expand-and-Contract Migration",
          contrast: "停机原地变更 (In-Place Destructive DDL)",
          bridge: "你坚持「先加可空列、双写回填后再收紧约束」，对应滚动发布下新旧实例并存的无锁模式演进。",
          promptHandle: "按 Expand-and-Contract 拆分为「加可空列 → 双读双写 → 限速游标回填 → 收紧约束」四步，并先给出每步回滚 SQL。",
          projects: ["billing/ledger"],
          status: "open",
        },
      ],
      tasteRules: [
        { id: "tr_demo_1", text: "跳过常规命令参数与单点语法细节，优先提炼跨实例并发与滚动发布边界", source: "learned", pinned: false },
        { id: "tr_demo_2", text: "性能相关经验必须给出量化判据口径，拒绝「加缓存/建索引」式空泛建议", source: "manual", pinned: true },
      ],
      // What the stretch before a rest held.
      recap: {
        from: "15:50",
        to: "16:40",
        minutes: 50,
        asks: 12,
        more: 0,
        running: 1,
        waiting: 1,
        done: 2,
        things: [
          { title: "控制台查询慢", project: "console", agent: "Claude Code", asks: 5, from: "15:52", to: "16:31", ask: "控制台列表太慢了，加个缓存", latest: "命中率 91%，库的耗时怎么没降", reply: "按耗时加权后命中率只有 11%。要不要改成只缓存带筛选的查询？", state: "waiting", marks: [0.04, 0.2, 0.38, 0.6, 0.82] },
          { title: "账本对账脚本", project: "ledger", agent: "Codex", asks: 3, from: "16:05", to: "16:35", ask: "把上周的流水和余额对一遍，列出对不上的", latest: "只看 3 月 11 日之后的", reply: "", state: "running", marks: [0.3, 0.52, 0.9] },
          { title: "发布说明", project: "console", agent: "Claude Code", asks: 3, from: "15:55", to: "16:13", ask: "从这周的合并记录生成发布说明初稿", latest: "去掉内部重构那几条", reply: "初稿已写入 docs/release-0.9.md，共 6 条用户能感知的变化。", state: "done", marks: [0.1, 0.24, 0.46] },
          { title: "CI 偶发失败", project: "gateway", agent: "Cursor", asks: 1, from: "16:25", to: "16:28", ask: "把重跑 50 次的结果汇总成表", latest: "", reply: "50 次全部通过，表格放在 PR 描述里了。", state: "done", marks: [0.7] },
        ],
      },
      demoProjects: [
        {
          id: "billing-ledger",
          name: "ledger",
          label: "billing/ledger",
          repoRoot: "/demo/billing/ledger",
          sessions: 5,
          turns: 25,
          correctionTurns: 4,
          activeDays: 4,
          agents: ["Claude Code", "Codex"],
          ruleFiles: ["CLAUDE.md", "AGENTS.md"],
          primaryRuleTarget: "CLAUDE.md",
          turnsSinceRetro: 2,
          knowledgeNotes: [
            { file: "/demo/vault/分布式支付与幂等一致性.md", title: "分布式支付与幂等一致性", folder: "工程/支付", matched: true },
            { file: "/demo/vault/数据库零停机演进.md", title: "数据库零停机演进", folder: "工程/存储", matched: false },
          ],
          retro: {
            campaignTitle: "账本扣款幂等重构与零停机列迁移（跨 4 天战役）",
            summary: "将服务端生成去重键改为调用方 Idempotency-Key 唯一约束，并以「可空列 → 双写回填 → 收紧约束」三步完成在线迁移。",
            rulePatches: [
              {
                id: "patch-1",
                targetFile: "CLAUDE.md",
                section: "写接口幂等与并发验收规范",
                evidence: "排查重复扣款时先后 3 轮纠偏：去重键最初放在服务端生成，且压测仅跑在单实例。",
                content: "- 凡涉及客户端超时重试的写接口，幂等键必须由调用方生成并在存储层建立唯一约束。\n- 幂等与并发修复的验收压测必须至少在 2 个并发实例下运行，禁止仅用单实例复现脚本替代多实例竞争验收。",
                status: "open",
              },
              {
                id: "patch-2",
                targetFile: "AGENTS.md",
                section: "在线数据库表结构变更红线",
                evidence: "账本迁移第 2 轮你拦下了直接加 NOT NULL 列与删旧列的脚本。",
                content: "- 在线核心表禁止单步添加无默认值的 NOT NULL 列或直接 DROP COLUMN；统一按「加可空列 → 代码兼容双读双写 → 后台回填校验 → 收紧约束」分步提交，并先给出回滚 SQL。",
                status: "open",
              },
            ],
            synthesis: {
              title: "分布式扣款幂等边界与零停机 Schema 演进机制",
              topicHint: "分布式支付与幂等一致性",
              markdown: [
                "#### 1. 核心机制：重试意图锚点只能由调用方持有",
                "超时重试发生在本端未知对端状态的不确定窗口内。服务端在入口分配的任何 `request_id` 只能标识「单次物理到达」，无法跨重试绑定「同一次业务扣款意图」。只有调用方在首次发起时生成的 `Idempotency-Key` 并在账本流水表落唯一索引，才能在并发重发时形成确定性互斥。",
                "",
                "#### 2. 边界条件与失效反例",
                "- **意图变更 vs 网络重试**：用户修改金额后再次提交属于新业务意图，必须轮换幂等键；同键不同参应直接返回 `409 Conflict` 而非静默复用旧结果。",
                "- **键保留窗口过期**：幂等键 TTL 必须长于网关最大退避重试窗口；过期键重放应拒绝执行。",
                "",
                "#### 3. 零停机迁移不变量",
                "滚动发布期间新旧实例同时读写同一张表，任何破坏旧实例写入契约的 DDL（直接删列、紧约束）都会在流量切完前击穿线上副本。",
              ].join("\n"),
            },
            delegationAudit: [
              {
                id: "audit-1",
                decision: "Agent 将相同 Idempotency-Key 并发冲突时的响应策略定为直接读库返回首次结果，未区分「首笔仍在执行中」的中间态。",
                risk: "两个实例同时收到同一键且首笔尚未提交事务时，第二个实例可能读不到结果而报错或返回空状态。",
                question: "唯一索引冲突但首笔事务尚处于 processing 时，网关侧约定返回 409 重试还是阻塞等待结果？",
                checked: false,
                userNote: "",
              },
              {
                id: "audit-2",
                decision: "回填历史账本新列时采用了单批次 5000 行的同步事务更新。",
                risk: "高峰期大事务可能拉长主从复制延迟并阻塞在线扣款行锁。",
                question: "线上账本表的行数级下，是否需要拆为 500 行带 sleep 与延迟水位的限速批处理？",
                checked: true,
                userNote: "已改用 500 行游标分批并在从库延迟 > 1s 时自动暂停。",
              },
            ],
          },
        },
        {
          id: "web-console",
          name: "console",
          label: "web/console",
          repoRoot: "/demo/web/console",
          sessions: 4,
          turns: 16,
          correctionTurns: 3,
          activeDays: 2,
          agents: ["Claude Code"],
          ruleFiles: ["CLAUDE.md"],
          primaryRuleTarget: "CLAUDE.md",
          turnsSinceRetro: 16,
          knowledgeNotes: [
            { file: "/demo/vault/缓存命中率与尾延迟优化.md", title: "缓存命中率与尾延迟优化", folder: "工程/性能", matched: true },
          ],
          retro: null,
          pendingRetro: {
            campaignTitle: "控制台筛选查询尾延迟治理（跨 2 天）",
            summary: "识别出全量列表 91% 缓存命中率掩盖了重筛选慢查询（耗时加权命中率仅 11%），改为针对筛选键与复合索引联合优化。",
            rulePatches: [
              {
                id: "patch-c1",
                targetFile: "CLAUDE.md",
                section: "性能优化前置度量契约",
                evidence: "「加个缓存」模糊指令导致前 3 轮都在优化本就不慢的无筛选首页。",
                content: "- 性能问题动手前必须先对齐基线延迟（P50/P99）、慢请求子集特征与目标阈值，输出方案与度量口径经确认后再改代码。",
                status: "open",
              },
            ],
            synthesis: {
              title: "请求次数命中率与耗时加权命中率的背离机理",
              topicHint: "缓存命中率与尾延迟优化",
              markdown: [
                "#### 1. 为什么 91% 命中率救不了数据库负载",
                "高频无筛选请求原本只需 8ms，而低频多条件筛选单次扫描耗时 3.2s。按次数统计的缓存命中率被廉价请求稀释，真正占数据库 CPU 85% 的重查询每次都是缓存穿透。",
                "",
                "#### 2. 排查判据",
                "评估缓存收益必须计算 **耗时加权命中率**（被拦截请求的基线耗时之和 / 总基线耗时），并核对底层慢查询索引选择性。",
              ].join("\n"),
            },
            delegationAudit: [
              {
                id: "audit-c1",
                decision: "Agent 为筛选缓存设置了 60 秒固定 TTL，未在权限变更时主动失效。",
                risk: "管理员撤回成员可见范围后，60 秒内筛选列表仍可能展示旧条目。",
                question: "控制台列表对权限变更的可见延迟容忍度是否允许 60 秒最终一致？",
                checked: false,
                userNote: "",
              },
            ],
          },
        },
      ],
    },

    en: {
      candidates: [
        {
          id: "demo-1",
          kind: "craft",
          task: 3,
          title: "“Add a cache” left the agent guessing; say what is slow and what counts as fixed",
          payoff: "the next time you hand over a performance problem",
          projects: ["web/console"],
          draft: [
            "**What happened**: At 15:50 you said “the console list is too slow, add a cache.” The agent put a 60-second cache on the whole list endpoint and reported a 91% hit rate. It took two more rounds of “no, the slow part is the filtered queries” to line up. Four rounds in all.",
            "",
            "**Next time, say**:",
            "",
            "> Filtered queries on the console list take over 3 seconds; the goal is under 500 ms. Don't change anything yet: tell me which requests you would cache and how you'd measure it, and I'll confirm.",
            "",
            "**Why it works**: The agent was missing which requests were slow and what counted as fixed. Without those it went for whatever was easiest to hit.",
            "",
            "**Make it stick**: Performance work needs these two lines every time. One line in `CLAUDE.md` covers it: `For performance work, give a baseline and a target first, then a plan, and wait for a yes.`",
          ].join("\n"),
        },
        {
          id: "demo-2",
          kind: "lesson",
          task: 0,
          title: "The caller has to make the idempotency key; one the server makes can't stop a retry",
          payoff: "designing a write endpoint that clients will retry",
          projects: ["billing/ledger", "gateway"],
          draft: [
            "**What happened**: The ledger gave every request a `request_id` to dedupe on, and the same charge still went through twice.",
            "",
            "**What's going on**: Retries happen when the caller never got a response. It can't tell whether the server handled the request, so the only stable thing it has is what it sent.",
            "",
            "Gateway times out at 3 s → re-sends `POST /charges` → the ledger gives the second request a new `request_id` → neither key finds the other in the dedupe table → both are booked.",
            "",
            "With a client-generated `Idempotency-Key` and a unique constraint on it, 2,000 retried requests in the load test produced exactly 2,000 charges.",
            "",
            "**Next time**: When someone says “we dedupe”, ask who generates the key and whether it changes on a retry.",
            "",
            "**Limits**: A key covers one intent. If the user changes the amount and clicks again, that is a new intent and needs a new key. Keys also need a retention period; a request with an expired key should fail, not run again.",
          ].join("\n"),
        },
        {
          id: "demo-3",
          kind: "strategy",
          task: 2,
          title: "“Passes locally, fails in CI” comes down to four checks",
          payoff: "the next time a test only fails in CI",
          projects: ["gateway"],
          draft: [
            "**When**: Same commit, tests pass locally, and CI fails every time or some of the time.",
            "",
            "**Steps**:",
            "1. Compare the environments: language version, time zone, locale, CPU count. Run once locally in the CI image.",
            "2. Run the tests in CI's order to rule out tests that depend on each other.",
            "3. Look for shared things: temp folders, ports, global singletons, database rows nobody cleaned up.",
            "4. For flaky failures, run 50 times and count, so you know whether a change really moved the failure rate.",
            "",
            "**Today's run**: Splitting environment drift from shared state was your call. The agent re-ran 50 times in the CI image, and it landed on step 3: two tests shared a temp folder.",
            "",
            "**When it fails**: If the failure involves an outside service (rate limits, a flaky network), none of the four finds it. Start from the logs on the CI side.",
          ].join("\n"),
        },
        {
          id: "demo-4",
          kind: "trap",
          task: 0,
          title: "Idempotency was load-tested on one instance; two instances getting the same key was never tried",
          payoff: "the next time you hear “the load test passed”",
          projects: ["billing/ledger"],
          draft: [
            "**What was missed**: Today's 2,000-retry load test ran against a single instance. What happens when two instances receive the same `Idempotency-Key` at once, which one writes and what the other returns, was never checked. The agent's closing message said “load test passed” and you did not ask how many instances it ran on. Not verified yet.",
            "",
            "**Why it's easy to miss**: The reproduction was a single-machine script, and once the fix was in, the same script became the acceptance test. The check inherited the reproduction's environment, one dimension short of production.",
            "",
            "**Ask this next time**:",
            "",
            "> What does the environment this was verified in lack, compared with production?",
            "",
            "**Also watch for**: Migrations only ever run on an empty database; scheduled jobs only tested in one time zone.",
          ].join("\n"),
        },
      ],
      settled: [
        { kind: "note", name: "Retries and backoff", title: "Add jitter to backoff, or the retries line up into a new spike", more: 1, where: "eng/reliability", agents: ["codex"], agentNames: ["Codex"], trigger: "global-rule", isNew: false },
        { kind: "note", name: "Ledger reconciliation", title: "Reconcile against the journal; a balance is just a cache of it", more: 0, where: "eng/payments", agents: ["antigravity"], agentNames: ["Antigravity"], trigger: "global-rule", isNew: true },
        { kind: "rule", name: "CLAUDE.md", title: "Run the tests for every module the change touches, not just the edited file", more: 0, where: "billing/ledger", agents: ["claude-code"], agentNames: ["Claude Code"], trigger: "agent-proactive", isNew: false },
        { kind: "memory", name: "Prefers short commit messages", title: "Commit messages say why, not what changed", more: 0, where: "ledger", agents: ["claude-code"], agentNames: ["Claude Code"], trigger: "auto-memory", isNew: true },
        { kind: "skill", name: "release-notes", title: "Draft release notes from the merge log", more: 2, where: "release-notes", agents: ["omp"], agentNames: ["omp"], trigger: "user", isNew: false },
      ],
      tasks: [
        { title: "Double charge", effort: 5, human: "Decided who makes the idempotency key", ai: "Reproduced the retry, wrote the load test", doubt: "The load test ran on one instance only", share: "high", from: "10:10", to: "12:20" },
        { title: "Ledger migration", effort: 4, human: "Chose nullable first, constraint later", ai: "Wrote the migration and the rollback", share: "mid", from: "13:40", to: "15:30" },
        { title: "Flaky CI", effort: 3, human: "Told environment drift from shared state", ai: "Re-ran 50 times in the CI image", doubt: "50 green runs isn't a fix", share: "mid", from: "09:15", to: "10:00" },
        { title: "Console cache", effort: 2, human: "Saw that hit rate isn't cost saved", ai: "Added the cache, measured query time", share: "high", from: "15:50", to: "16:55" },
        { title: "Release notes", effort: 1, human: "Picked what users need to hear", ai: "Drafted from the merge log", share: "low", from: "17:20", to: "17:40" },
      ],
      depositDir: "~/notes/inbox",
      keptEarlier: [
        { kind: "lesson", title: "Add random jitter to retry backoff", task: 0 },
        { kind: "craft", title: "Have the agent write the rollback before the migration", task: 1 },
        { kind: "strategy", title: "Release notes cover only what users notice", task: 4 },
      ],
      growth: {
        highlight: "On the ledger migration you held out for nullable first, constraint later, and the live replica did not error this time",
        next: "For performance work, give a baseline and a target up front",
        applied: [{ title: "Migrations never drop a column directly", how: "it stopped the agent's DROP COLUMN", file: "" }],
      },
      lexicon: [
        {
          id: "lx_demo_1",
          domain: "Caching & Performance",
          term: "Cost-Weighted Hit Rate",
          en: "Cost-Weighted Hit Rate",
          contrast: "Count-Based Hit Rate",
          bridge: "You asked why a 91% hit rate left database time flat: cheap unfiltered reads dominated request counts while 3s scans missed.",
          promptHandle: "Report both count-based hit rate and cost-weighted hit rate (cached baseline latency sum / total baseline latency) on the slow query subset.",
          projects: ["web/console"],
          status: "open",
        },
        {
          id: "lx_demo_2",
          domain: "Distributed Consistency",
          term: "Caller-Anchored Idempotency Key",
          en: "Caller-Anchored Idempotency Key",
          contrast: "Server Ingress Request ID",
          bridge: "Retries happen when the caller never saw a response; only a client-minted key backed by a unique constraint binds retries to one intent.",
          promptHandle: "Enforce a unique constraint on a caller-supplied Idempotency-Key and return 409 Conflict if the same key arrives with mutated parameters.",
          projects: ["billing/ledger", "gateway"],
          status: "kept",
        },
        {
          id: "lx_demo_3",
          domain: "Database Evolution",
          term: "Expand-and-Contract Migration",
          en: "Expand-and-Contract Migration",
          contrast: "In-Place Destructive DDL",
          bridge: "Holding out for nullable-first, backfill, then constraint tightening matches rolling-deploy schema compatibility across mixed binary versions.",
          promptHandle: "Stage this DDL as Expand-and-Contract (nullable add -> dual read/write -> throttled cursor backfill -> tighten constraint) with rollback SQL first.",
          projects: ["billing/ledger"],
          status: "open",
        },
      ],
      tasteRules: [
        { id: "tr_demo_1", text: "Skip basic CLI flags and syntax trivia; prioritize multi-instance concurrency and rolling-deploy invariants", source: "learned", pinned: false },
        { id: "tr_demo_2", text: "Performance takeaways must name a concrete metric definition, never generic 'add a cache' advice", source: "manual", pinned: true },
      ],
      recap: {
        from: "15:50",
        to: "16:40",
        minutes: 50,
        asks: 12,
        more: 0,
        running: 1,
        waiting: 1,
        done: 2,
        things: [
          { title: "Slow console queries", project: "console", agent: "Claude Code", asks: 5, from: "15:52", to: "16:31", ask: "The console list is too slow, add a cache", latest: "91% hit rate, so why is database time flat", reply: "Weighted by query time the hit rate is 11%. Should I cache only the filtered queries instead?", state: "waiting", marks: [0.04, 0.2, 0.38, 0.6, 0.82] },
          { title: "Ledger reconciliation script", project: "ledger", agent: "Codex", asks: 3, from: "16:05", to: "16:35", ask: "Reconcile last week's journal against balances and list what is off", latest: "Only from March 11 on", reply: "", state: "running", marks: [0.3, 0.52, 0.9] },
          { title: "Release notes", project: "console", agent: "Claude Code", asks: 3, from: "15:55", to: "16:13", ask: "Draft release notes from this week's merge log", latest: "Drop the internal refactors", reply: "Draft is in docs/release-0.9.md: six changes users will notice.", state: "done", marks: [0.1, 0.24, 0.46] },
          { title: "Flaky CI", project: "gateway", agent: "Cursor", asks: 1, from: "16:25", to: "16:28", ask: "Put the 50 re-runs into a table", latest: "", reply: "All 50 passed; the table is in the PR description.", state: "done", marks: [0.7] },
        ],
      },
      demoProjects: [
        {
          id: "billing-ledger",
          name: "ledger",
          label: "billing/ledger",
          repoRoot: "/demo/billing/ledger",
          sessions: 5,
          turns: 25,
          correctionTurns: 4,
          activeDays: 4,
          agents: ["Claude Code", "Codex"],
          ruleFiles: ["CLAUDE.md", "AGENTS.md"],
          primaryRuleTarget: "CLAUDE.md",
          turnsSinceRetro: 2,
          knowledgeNotes: [
            { file: "/demo/vault/Idempotency-and-Distributed-Payments.md", title: "Idempotency and Distributed Payments", folder: "eng/payments", matched: true },
            { file: "/demo/vault/Zero-Downtime-Schema-Migrations.md", title: "Zero-Downtime Schema Migrations", folder: "eng/storage", matched: false },
          ],
          retro: {
            campaignTitle: "Ledger idempotency overhaul & zero-downtime migration (4-day arc)",
            summary: "Replaced server-generated request IDs with client-supplied Idempotency-Key constraints and staged the schema change across nullable-add, backfill, and constraint lock-in.",
            rulePatches: [
              {
                id: "patch-1",
                targetFile: "CLAUDE.md",
                section: "Write endpoint idempotency & concurrency checks",
                evidence: "Three correction turns during double-charge debugging: dedupe keys started on the server and load tests only hit one instance.",
                content: "- For any write endpoint retried by clients, idempotency keys must be caller-generated and backed by a unique storage constraint.\n- Concurrency and idempotency acceptance tests must run against at least 2 instances in parallel, never just a single-node repro script.",
                status: "open",
              },
              {
                id: "patch-2",
                targetFile: "AGENTS.md",
                section: "Zero-downtime database migration rules",
                evidence: "In round 2 of the ledger migration you stopped an immediate NOT NULL + DROP COLUMN script.",
                content: "- Never add a defaultless NOT NULL column or DROP COLUMN on live tables in one step; stage as nullable add -> dual read/write -> throttled backfill -> constraint tightening, and write the rollback SQL first.",
                status: "open",
              },
            ],
            synthesis: {
              title: "Caller-Anchored Idempotency Boundaries and Rolling Schema Invariants",
              topicHint: "Idempotency and Distributed Payments",
              markdown: [
                "#### 1. Core mechanism: only the caller holds a stable intent anchor across timeouts",
                "Retries happen inside the uncertainty window where the caller never saw a response. Any `request_id` minted at server ingress identifies a single physical arrival, not the business intent. Only a client-generated `Idempotency-Key` enforced by a unique index binds concurrent retries to one charge.",
                "",
                "#### 2. Boundary cases and failure modes",
                "- **Intent mutation vs. transport retry**: changing the amount creates a new intent and requires a new key; reusing a key with mutated payload must return `409 Conflict`.",
                "- **Key TTL expiry**: retention must exceed the maximum gateway retry window; expired keys must fail closed.",
                "",
                "#### 3. Rolling schema invariant",
                "During rolling deploys old and new binaries share the table; any DDL breaking the old binary's write contract fails replicas before cutover completes.",
              ].join("\n"),
            },
            delegationAudit: [
              {
                id: "audit-1",
                decision: "The agent handled duplicate Idempotency-Key hits by reading the committed row directly without modelling an in-flight `processing` state.",
                risk: "When two instances receive the same key simultaneously before transaction 1 commits, instance 2 may miss the row or error out.",
                question: "While the first charge transaction is still in flight, should the second worker return 409 Retry-After or await completion?",
                checked: false,
                userNote: "",
              },
              {
                id: "audit-2",
                decision: "Historical column backfill used synchronous 5,000-row batches.",
                risk: "Large write transactions during peak traffic can spike replica lag and contend on hot row locks.",
                question: "At production row counts, should backfill throttle to 500-row cursor batches gated on replica lag?",
                checked: true,
                userNote: "Switched to 500-row batches with automatic pause whenever replica lag exceeds 1s.",
              },
            ],
          },
        },
        {
          id: "web-console",
          name: "console",
          label: "web/console",
          repoRoot: "/demo/web/console",
          sessions: 4,
          turns: 16,
          correctionTurns: 3,
          activeDays: 2,
          agents: ["Claude Code"],
          ruleFiles: ["CLAUDE.md"],
          primaryRuleTarget: "CLAUDE.md",
          turnsSinceRetro: 16,
          knowledgeNotes: [
            { file: "/demo/vault/Cache-Hit-Rates-and-Tail-Latency.md", title: "Cache Hit Rates and Tail Latency", folder: "eng/performance", matched: true },
          ],
          retro: null,
          pendingRetro: {
            campaignTitle: "Console filtered query tail-latency fix (2-day arc)",
            summary: "Uncovered that a 91% count-based hit rate hid uncached multi-filter scans (11% cost-weighted hit rate); shifted to filter-key caching plus a composite index.",
            rulePatches: [
              {
                id: "patch-c1",
                targetFile: "CLAUDE.md",
                section: "Performance work baseline & target contract",
                evidence: "Saying 'add a cache' spent three rounds caching fast unfiltered requests.",
                content: "- Before changing code for performance, state baseline latency (P50/P99), the slow query subset, and the target threshold, then wait for confirmation.",
                status: "open",
              },
            ],
            synthesis: {
              title: "Why Count-Based Cache Hit Rate Diverges from Cost-Weighted Savings",
              topicHint: "Cache Hit Rates and Tail Latency",
              markdown: [
                "#### 1. Mechanism",
                "Unfiltered list reads took 8 ms while multi-filter scans took 3.2 s. Count-based hit rate was dominated by cheap reads while 85% of database CPU remained uncached.",
                "",
                "#### 2. Diagnostic rule",
                "Measure **cost-weighted hit rate** (sum of baseline duration of cached hits / total baseline duration) alongside index selectivity.",
              ].join("\n"),
            },
            delegationAudit: [
              {
                id: "audit-c1",
                decision: "The agent set a fixed 60s TTL on filtered results without invalidating on ACL changes.",
                risk: "Revoked items can remain visible in filtered views for up to 60 seconds.",
                question: "Is 60-second eventual consistency acceptable after permission revocation on the console list?",
                checked: false,
                userNote: "",
              },
            ],
          },
        },
      ],
    },
  };

  // Before the day is gone through there is no split yet, only where the asking went.
  // Before the made-up day is gone through: its conversations, by name.
  const ROUGH = {
    zh: [
      { title: "支付重复扣款", project: "gateway", agent: "Claude Code", state: "done", asks: 14, from: "10:10", to: "12:20", lastAsk: "客户端生成 Idempotency-Key 后重跑 2000 次压测", lastReply: "2000 次超时重试全部幂等收敛，落库 2000 笔。" },
      { title: "账本加列迁移", project: "ledger", agent: "Codex", state: "running", asks: 11, from: "13:40", to: "15:30", lastAsk: "按 500 行游标回填并加从库延迟保护", lastReply: "" },
      { title: "控制台查询慢", project: "console", agent: "Claude Code", state: "waiting", asks: 7, from: "15:50", to: "16:55", lastAsk: "命中率 91%，库的耗时怎么没降", lastReply: "按耗时加权后命中率只有 11%。要不要改成只缓存带筛选的查询？" },
      { title: "CI 时好时坏", project: "gateway", agent: "Cursor", state: "done", asks: 6, from: "09:15", to: "10:00", lastAsk: "用 CI 镜像按相同顺序重跑 50 次", lastReply: "定位到两个测试共用了同一个临时目录。" },
      { title: "写这周的发布说明", project: "console", agent: "Claude Code", state: "done", asks: 3, from: "17:20", to: "17:40", lastAsk: "去掉内部重构那几条", lastReply: "已写入 docs/release-0.9.md。" },
    ],
    en: [
      { title: "Charged twice", project: "gateway", agent: "Claude Code", state: "done", asks: 14, from: "10:10", to: "12:20", lastAsk: "Re-run the 2,000-retry load test with client Idempotency-Key", lastReply: "All 2,000 retried requests converged to 2,000 bookings." },
      { title: "Add a column to the ledger", project: "ledger", agent: "Codex", state: "running", asks: 11, from: "13:40", to: "15:30", lastAsk: "Backfill in 500-row batches gated on replica lag", lastReply: "" },
      { title: "Slow console queries", project: "console", agent: "Claude Code", state: "waiting", asks: 7, from: "15:50", to: "16:55", lastAsk: "91% hit rate, so why is database time flat", lastReply: "Cost-weighted hit rate is 11%. Cache only filtered queries instead?" },
      { title: "CI passes, then fails", project: "gateway", agent: "Cursor", state: "done", asks: 6, from: "09:15", to: "10:00", lastAsk: "Re-run 50 times in the CI image in CI's order", lastReply: "Found two tests sharing the same temp directory." },
      { title: "This week's release notes", project: "console", agent: "Claude Code", state: "done", asks: 3, from: "17:20", to: "17:40", lastAsk: "Drop the internal refactors", lastReply: "Saved six user-facing notes to docs/release-0.9.md." },
    ],
  };
  const rough = (lang) =>
    ROUGH[lang].map((t) => ({ ...t, effort: Math.max(1, Math.round((t.asks / 14) * 5)), human: "", ai: "", share: "" }));

  // How many times something was asked in each half hour of the made-up day.
  const ACTIVITY = { from: "09:00", to: "18:00", bins: [2, 3, 1, 3, 5, 6, 4, 0, 1, 1, 4, 5, 3, 2, 3, 2, 3, 1] };

  const AGENTS = [
    { id: "claude-code", name: "Claude Code", sessions: 5 },
    { id: "codex", name: "Codex", sessions: 3 },
    { id: "cursor", name: "Cursor", sessions: 1 },
  ];

  function createBridge(host, initialLang) {
    const params = typeof location !== "undefined" ? new URLSearchParams(location.search) : new URLSearchParams();
    let storedLang = "";
    try {
      if (typeof window !== "undefined" && window.localStorage) storedLang = window.localStorage.getItem("dotjar.demo.lang") || "";
    } catch {
      // storage blocked
    }
    const wantLang = initialLang || params.get("lang") || storedLang || (typeof navigator !== "undefined" ? navigator.language : "zh");
    let lang = String(wantLang).toLowerCase().startsWith("en") ? "en" : "zh";
    const scene = params.get("state") || "";
    const itemsByLang = {
      zh: DATA.zh.candidates.map((c, n) => ({ ...c, status: scene === "decided" ? (n === 1 ? "skipped" : "kept") : "open" })),
      en: DATA.en.candidates.map((c, n) => ({ ...c, status: scene === "decided" ? (n === 1 ? "skipped" : "kept") : "open" })),
    };
    const lexiconByLang = {
      zh: JSON.parse(JSON.stringify(DATA.zh.lexicon)),
      en: JSON.parse(JSON.stringify(DATA.en.lexicon)),
    };
    const tasteRulesByLang = {
      zh: JSON.parse(JSON.stringify(DATA.zh.tasteRules)),
      en: JSON.parse(JSON.stringify(DATA.en.tasteRules)),
    };
    let demoFeedbackCount = 6;
    let distilledAt = scene === "fresh" ? null : new Date(2026, 2, 18, 17, 42).getTime();

    function tasteSummary() {
      const lex = lexiconByLang[lang];
      const rules = tasteRulesByLang[lang];
      return {
        rulesCount: rules.length,
        keptTerms: lex.filter((t) => t.status === "kept").length,
        knownTerms: lex.filter((t) => t.status === "known").length,
        feedbackCount: demoFeedbackCount,
      };
    }

    function view() {
      const data = DATA[lang];
      const items = itemsByLang[lang];
      const kept = items.filter((i) => i.status === "kept");
      return {
        day: DAY,
        todayKey: DAY,
        daysBack: 0,
        days: [
          { day: DAY, seen: true, things: 5, open: items.filter((i) => i.status === "open").length, distilled: Boolean(distilledAt) },
          { day: "2026-03-17", seen: true, things: 4, open: 0, distilled: true },
          { day: "2026-03-16", seen: true, things: 3, open: 1, distilled: true },
          { day: "2026-03-15", seen: false, things: 0, open: 0, distilled: false },
          { day: "2026-03-14", seen: true, things: 0, open: 0, distilled: false },
        ],
        stats: { sessions: 9, turns: 41, projects: 3, agents: AGENTS },
        distilledAt,
        model: "gemini-4-neon-high",
        latestRun: distilledAt
          ? {
              startedAt: distilledAt - 22400,
              endedAt: distilledAt,
              status: "succeeded",
              engine,
              model: neonModel,
              found: 4,
              usageComplete: true,
              usage: { input: 14200, output: 1850, cached: 6400, reasoning: 420, total: 16050, estimatedUsd: null },
            }
          : null,
        turnsSince: 0,
        candidates: distilledAt ? items.filter((i) => i.status === "open") : [],
        kept: kept.map((k) => ({ ...k, fileLabel: `${data.depositDir}/${k.title}.md` })),
        skipped: items.filter((i) => i.status === "skipped").length,
        settled: data.settled,
        tasks: distilledAt ? data.tasks : rough(lang),
        tasksAreRough: !distilledAt,
        activity: ACTIVITY,
        growth: distilledAt ? data.growth : null,
        lexicon: distilledAt ? lexiconByLang[lang] : [],
        taste: tasteSummary(),
        // A jar that already holds a few weeks of keepers.
        jar: { total: 38 + data.keptEarlier.length + kept.length, week: 6 + kept.length, days: 17 },
        // Each candidate says which task it came from.
        dots: distilledAt
          ? [
              ...items.map((c) => ({ id: c.id, kind: c.kind, title: c.title, status: c.status, file: "", task: c.task })),
              ...data.keptEarlier.map((k, n) => ({ ...k, id: `demo-kept-${n}`, status: "kept", file: "" })),
            ]
          : [],
        history: [],
        depositDir: data.depositDir,
        hotkey: "Alt+Shift+S",
      };
    }

    const set = (id, status, edits) => {
      demoFeedbackCount++;
      for (const l of ["zh", "en"]) {
        const item = itemsByLang[l].find((i) => i.id === id);
        if (item) {
          item.status = status;
          if (l === lang && edits && typeof edits === "object") {
            if (edits.title) item.title = edits.title;
            if (edits.payoff != null) item.payoff = edits.payoff;
            if (edits.draft) item.draft = edits.draft;
          }
        }
      }
      return Promise.resolve(view());
    };

    // A rest to try out: short, and what it looks back on is made up like the
    // rest of the day. `?state=resting` opens on one just begun, `?state=rest`
    // on one in its last minute, with the look back showing.
    const rest = { enabled: scene === "rest" || scene === "resting", everyMin: 50, forMin: 5, customFor: false, phase: "idle", startedAt: 0, endsAt: 0, count: 2 };
    const beginRest = (elapsed, left) => Object.assign(rest, { phase: "resting", startedAt: Date.now() - elapsed, endsAt: Date.now() + left });
    if (scene === "rest") beginRest(252000, 48000);
    if (scene === "rested") beginRest(300000, -1000);
    if (scene === "resting") beginRest(39000, 261000);
    const restStatus = () =>
      Promise.resolve({
        enabled: rest.enabled,
        everyMin: rest.everyMin,
        forMin: rest.forMin,
        choices: { every: [25, 50, 90], for: [0.5, 3, 5, 10] },
        phase: rest.phase,
        now: Date.now(),
        startedAt: rest.startedAt,
        endsAt: rest.endsAt,
        dueAt: rest.enabled && rest.phase === "idle" ? Date.now() + rest.everyMin * 60000 : 0,
        count: rest.count,
      });
    const endRest = (counted) => {
      if (rest.phase === "resting" && counted) rest.count++;
      rest.phase = "idle";
      return restStatus();
    };

    let engine = "neon-cli";
    let neonModel = "gemini-4-neon-high";
    let demoSettings = {
      engine: "auto",
      neonModel: "gemini-4-neon-high",
      model: "sonnet",
      codexModel: "",
      codexEffort: "low",
      api: { baseUrl: "", model: "", apiKeyEnv: "OPENAI_API_KEY", hasApiKey: false },
      depositDir: DATA[lang].depositDir,
      noteDirs: lang === "en" ? ["~/notes/vault"] : ["~/笔记/知识库"],
      dayStartHour: 4,
      language: lang,
      wording: params.get("words") || "提炼",
      wordings: ["提炼", "淘金", "落库", "攒", "带走", "存档", "落袋", "归仓"],
      theme: params.get("theme") || "dark",
      fontFamily: params.get("font") || "sans",
      fontScale: Number(params.get("scale")) || 100,
    };
    const engineInfo = () => ({
      engine,
      configuredEngine: demoSettings.engine,
      neonModel,
      engineModel: engine === "neon-cli" ? neonModel : "",
      engines: [
        { id: "neon-cli", available: true, model: neonModel },
        { id: "claude-cli", available: true, model: "sonnet" },
        { id: "codex-cli", available: true, model: "" },
        { id: "openai", available: false, model: "" },
      ],
    });

    const projectsByLang = {
      zh: JSON.parse(JSON.stringify(DATA.zh.demoProjects)),
      en: JSON.parse(JSON.stringify(DATA.en.demoProjects)),
    };
    const currentProjects = () => projectsByLang[lang];
    const projectSummary = (p) => ({
      id: p.id,
      name: p.name,
      label: p.label,
      repoRoot: p.repoRoot,
      sessions: p.sessions,
      turns: p.turns,
      correctionTurns: p.correctionTurns,
      activeDays: p.activeDays,
      agents: p.agents,
      ruleFiles: p.ruleFiles,
      primaryRuleTarget: p.primaryRuleTarget,
      turnsSinceRetro: p.retro ? p.turnsSinceRetro : p.turns,
      retro: p.retro
        ? {
            campaignTitle: p.retro.campaignTitle,
            openPatches: (p.retro.rulePatches || []).filter((r) => r.status === "open").length,
          }
        : null,
    });

    function demoOnly() {
      const err = new Error("demo");
      err.code = "DEMO_ONLY";
      return Promise.reject(err);
    }

    return {
      demo: true,
      meta: () =>
        Promise.resolve({ demo: true, ...engineInfo(), hotkey: "Alt+Shift+S", captureHotkey: "Alt+Shift+C", mac: true, wording: params.get("words") || "", language: lang }),
      today: () => Promise.resolve(view()),
      distilling: () => Promise.resolve(scene === "distilling"),
      calendar: (month) => {
        const [y, m] = month.split("-").map(Number);
        const asks = { 2: 14, 3: 22, 4: 9, 6: 3, 9: 31, 10: 18, 11: 26, 12: 7, 13: 12, 16: 24, 17: 19, 18: 41 };
        const done = { 9: 4, 11: 3, 16: 3, 17: 4, 18: 5 };
        const days = [];
        for (let d = 1; d <= new Date(y, m, 0).getDate(); d++) {
          const key = `${month}-${String(d).padStart(2, "0")}`;
          const here = month === DAY.slice(0, 7);
          days.push({ day: key, future: key > DAY, asks: here ? asks[d] || 0 : (d * 7) % 5 ? 0 : 6, seen: Boolean(here && done[d]), things: here ? done[d] || 0 : 0, open: here && d === 16 ? 1 : 0, distilled: Boolean(here && done[d]) });
        }
        return new Promise((resolve) => setTimeout(() => resolve({ month, todayKey: DAY, days }), 250));
      },
      rest: restStatus,
      restRecap: () => Promise.resolve(rest.phase === "resting" ? DATA[lang].recap : null),
      // Forty seconds by default so the whole break can be seen, or the user's slider choice when adjusted.
      restStart: () => (beginRest(0, rest.customFor ? Math.round((Number(rest.forMin) || 0.5) * 60000) : 40000), restStatus()),
      restSkip: () => endRest(false),
      restSnooze: () => endRest(false),
      restDone: () => endRest(true),
      setRest: (patch) => {
        if (patch && patch.forMin != null) rest.customFor = true;
        Object.assign(rest, patch || {});
        return restStatus();
      },
      setEngine: (id, model) => {
        engine = id === "auto" ? "neon-cli" : id === "neon" ? "neon-cli" : id;
        if (engine === "neon-cli" && model) {
          neonModel = model;
          demoSettings.neonModel = model;
        }
        return Promise.resolve(engineInfo());
      },
      settings: () => Promise.resolve({ ...demoSettings, language: lang, ...engineInfo() }),
      saveSettings: (patch = {}) => {
        if (patch.language) {
          const nextL = patch.language === "auto" ? (typeof navigator !== "undefined" && String(navigator.language).toLowerCase().startsWith("en") ? "en" : "zh") : patch.language;
          if (nextL === "zh" || nextL === "en") {
            lang = nextL;
            try {
              if (typeof window !== "undefined" && window.localStorage) window.localStorage.setItem("dotjar.demo.lang", lang);
            } catch {
              // ignore
            }
          }
        }
        if (patch.neonModel) neonModel = patch.neonModel;
        demoSettings = {
          ...demoSettings,
          ...patch,
          neonModel,
          depositDir: patch.depositDir || DATA[lang].depositDir,
          api: { ...demoSettings.api, ...(patch.api || {}), hasApiKey: Boolean(patch.api?.apiKey) || (demoSettings.api.hasApiKey && !patch.api?.clearApiKey) },
        };
        if (patch.engine) engine = patch.engine === "auto" ? "neon-cli" : patch.engine;
        const merged = { ...demoSettings, ...engineInfo() };
        return Promise.resolve({
          settings: merged,
          meta: {
            ...engineInfo(),
            wording: demoSettings.wording,
            theme: demoSettings.theme || "dark",
            fontFamily: demoSettings.fontFamily || "sans",
            fontScale: demoSettings.fontScale || 100,
            language: lang,
          },
        });
      },
      projects: () => Promise.resolve({ projects: currentProjects().map(projectSummary) }),
      projectDetail: (id) => {
        const list = currentProjects();
        const p = list.find((x) => x.id === id) || list[0];
        return Promise.resolve(p ? JSON.parse(JSON.stringify(p)) : null);
      },
      projectRetro: (id) =>
        new Promise((resolve) =>
          setTimeout(() => {
            const mockUsage = { input: 28400, output: 2150, cached: 9200, reasoning: 540, total: 30550, estimatedUsd: null };
            for (const l of ["zh", "en"]) {
              const p = projectsByLang[l].find((x) => x.id === id);
              if (p && !p.retro && p.pendingRetro) p.retro = JSON.parse(JSON.stringify(p.pendingRetro));
              if (p?.retro) {
                p.retro.durationMs = 18400;
                p.retro.usage = mockUsage;
              }
              if (p) p.turnsSinceRetro = 0;
            }
            const cur = currentProjects().find((x) => x.id === id);
            resolve({ detail: cur ? JSON.parse(JSON.stringify(cur)) : null, durationMs: 18400, usage: mockUsage });
          }, 1200)
        ),
      applyRulePatch: (projectId, patchId, edit = {}) => {
        for (const l of ["zh", "en"]) {
          const p = projectsByLang[l].find((x) => x.id === projectId);
          const patch = p?.retro?.rulePatches?.find((r) => r.id === patchId);
          if (patch) {
            patch.targetFile = edit.targetFile || patch.targetFile;
            if (l === lang && edit.content != null) patch.content = edit.content;
            patch.status = "applied";
            patch.backupId = "demo-backup";
            patch.targetPath = `${p.repoRoot}/${patch.targetFile}`;
          }
        }
        const cur = currentProjects().find((x) => x.id === projectId);
        const curPatch = cur?.retro?.rulePatches?.find((r) => r.id === patchId);
        return Promise.resolve({ targetLabel: `${cur?.label}/${curPatch?.targetFile || "CLAUDE.md"}`, detail: JSON.parse(JSON.stringify(cur)) });
      },
      undoRulePatch: (projectId, patchId) => {
        for (const l of ["zh", "en"]) {
          const p = projectsByLang[l].find((x) => x.id === projectId);
          const patch = p?.retro?.rulePatches?.find((r) => r.id === patchId);
          if (patch) {
            patch.status = "open";
            delete patch.backupId;
          }
        }
        const cur = currentProjects().find((x) => x.id === projectId);
        return Promise.resolve({ detail: JSON.parse(JSON.stringify(cur)) });
      },
      skipRulePatch: (projectId, patchId) => {
        for (const l of ["zh", "en"]) {
          const p = projectsByLang[l].find((x) => x.id === projectId);
          const patch = p?.retro?.rulePatches?.find((r) => r.id === patchId);
          if (patch) patch.status = patch.status === "skipped" ? "open" : "skipped";
        }
        const cur = currentProjects().find((x) => x.id === projectId);
        return Promise.resolve({ detail: JSON.parse(JSON.stringify(cur)) });
      },
      saveProjectRetro: (projectId, payload = {}) => {
        const p = currentProjects().find((x) => x.id === projectId);
        if (p?.retro) {
          if (payload.title) p.retro.synthesis.title = payload.title;
          if (payload.markdown) p.retro.synthesis.markdown = payload.markdown;
          if (Array.isArray(payload.delegationAudit)) {
            for (const item of payload.delegationAudit) {
              const hit = p.retro.delegationAudit.find((a) => a.id === item.id);
              if (hit) Object.assign(hit, { checked: Boolean(item.checked), userNote: item.userNote || "" });
            }
          }
          if (payload.archive) {
            const label = payload.mode === "append-note" && payload.targetNoteFile ? payload.targetNoteFile : `${DATA[lang].depositDir}/retro-${p.name}.md`;
            p.retro.savedFile = label;
            p.retro.savedFileLabel = label;
          }
        }
        return Promise.resolve({ savedFileLabel: p?.retro?.savedFileLabel || "", detail: JSON.parse(JSON.stringify(p)) });
      },
      cancelJob: () => Promise.resolve({ cancelled: true }),
      usage: () =>
        Promise.resolve({
          total: 1,
          unreadable: 0,
          records: [
            {
              startedAt: Date.now() - 3600000,
              endedAt: Date.now() - 3578000,
              status: "succeeded",
              engine: "neon-cli",
              model: neonModel,
              found: 4,
              usageComplete: true,
              usage: { input: 14200, output: 1850, cached: 6400, reasoning: 420, total: 16050, estimatedUsd: null },
            },
          ],
        }),
      distill: (days) =>
        new Promise((resolve) =>
          setTimeout(() => {
            distilledAt = Date.now();
            resolve({
              view: view(),
              found: itemsByLang[lang].filter((i) => i.status === "open").length,
              days: days ? days.length : 1,
              durationMs: 2600,
              usage: { input: 14200, output: 1850, total: 16050 },
              failed: [],
            });
          }, 2600)
        ),
      keep: (id, edits) => set(id, "kept", edits),
      rateItem: (id, rating) => {
        demoFeedbackCount++;
        const s = Math.round(Number(rating && rating.score) || 0);
        const tags = Array.isArray(rating && rating.tags) ? rating.tags : [];
        const norm = s > 0 || tags.length ? { score: s, tags, at: Date.now() } : null;
        for (const l of ["zh", "en"]) {
          const item = itemsByLang[l].find((i) => i.id === id);
          if (item) {
            if (norm) item.rating = norm;
            else delete item.rating;
          }
        }
        return Promise.resolve(view());
      },
      skip: (id) => set(id, "skipped"),
      reopen: (id) => set(id, "open"),
      decideTerm: (entryOrId, status = "kept") => {
        const id = typeof entryOrId === "string" ? entryOrId : entryOrId && entryOrId.id;
        demoFeedbackCount++;
        for (const l of ["zh", "en"]) {
          const hit = lexiconByLang[l].find((t) => t.id === id);
          if (hit) hit.status = status;
        }
        return Promise.resolve(view());
      },
      taste: () => {
        const ratedEvents = itemsByLang[lang]
          .filter((i) => i.rating && (i.rating.score || (i.rating.tags && i.rating.tags.length)))
          .map((i) => ({ kind: "rate", itemId: i.id, itemKind: i.kind, title: i.title, score: i.rating.score, tags: i.rating.tags }));
        return Promise.resolve({
          rules: JSON.parse(JSON.stringify(tasteRulesByLang[lang])),
          lexicon: lexiconByLang[lang].filter((t) => t.status === "kept" || t.status === "known"),
          events: ratedEvents,
          summary: { ...tasteSummary(), positiveCount: ratedEvents.filter((e) => e.score >= 4 || (e.tags && e.tags.length)).length },
        });
      },
      saveTaste: (patch = {}) => {
        let rules = tasteRulesByLang[lang];
        if (patch.resetLearned) rules = rules.filter((r) => r.source === "manual" || r.pinned);
        if (Array.isArray(patch.rules)) rules = patch.rules;
        if (patch.addRule && String(patch.addRule).trim()) {
          rules = [{ id: `tr_manual_${Date.now()}`, text: String(patch.addRule).trim(), source: "manual", pinned: true }, ...rules];
        }
        if (patch.deleteRuleId) rules = rules.filter((r) => r.id !== patch.deleteRuleId);
        tasteRulesByLang[lang] = rules;
        if (patch.flipTermId) {
          for (const l of ["zh", "en"]) {
            const t = lexiconByLang[l].find((x) => x.id === patch.flipTermId);
            if (t) t.status = t.status === "known" ? "kept" : "known";
          }
        }
        if (patch.removeTermId) {
          for (const l of ["zh", "en"]) {
            const t = lexiconByLang[l].find((x) => x.id === patch.removeTermId);
            if (t) t.status = "open";
          }
        }
        return Promise.resolve({
          profile: {
            rules: JSON.parse(JSON.stringify(tasteRulesByLang[lang])),
            lexicon: lexiconByLang[lang].filter((t) => t.status === "kept" || t.status === "known"),
            summary: tasteSummary(),
          },
          view: view(),
        });
      },
      copy: (text) => (navigator.clipboard ? navigator.clipboard.writeText(text).catch(() => {}) : Promise.resolve()),
      paste: () => Promise.resolve(view()),
      chooseDepositDir: () => Promise.resolve(view()),
      reveal: () => Promise.resolve(true),
      library: demoOnly,
      hide: () => (host && host.hide ? host.hide() : Promise.resolve(true)),
      onShown: (fn) => host && host.onShown && host.onShown(fn),
      onCaptured: () => {},
    };
  }

  root.DotjarDemo = { createBridge, DATA };
})(typeof window !== "undefined" ? window : globalThis);
