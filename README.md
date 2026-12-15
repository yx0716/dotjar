# dotjar

中文 | [English](README.en.md)

> 维天有汉，鉴亦有光。——《诗经·小雅·大东》

和多个 AI agent 并行干活时，dotjar 用**零成本日循环 + 跨天项目循环**帮你守住架构判断、沉淀工程资产，并让项目仓库的规则自我进化：

- **日循环（零模型成本实时感知 + 按需单日提炼）**：把一天的多 Agent 会话按时间轴铺开，在「歇一歇」时分三栏展示哪件事在等你回话、哪件还在跑、哪件已收尾；需要时一键提炼，把跨项目通用的用法、策略、经验和盲点收进星罐。
- **项目循环（跨天战役复盘 + 仓库规则写回）**：按 Git 主仓库自动折叠各分支与子工作树，聚合跨天对话里的**纠偏/返工回合**、真实 **Git 提交演进** 与仓库现有 `AGENTS.md` / `CLAUDE.md`，一站产出：**① 直接写回仓库的规则补丁**（带原子备份与一键撤销）、**② 可在线编辑或融合进既有知识库专题笔记的第一性原理深度复盘**、**③ 反认知卸载委托盲区核验清单**。

![dotjar](docs/veil.png)

## 用起来

```bash
npx github:yx0716/dotjar
```

只要有 Node 20 或更新版本，零运行时第三方依赖，不用注册。页面会在浏览器里打开，服务只监听本机 `127.0.0.1`。想先体验完整功能（含演示项目复盘工作台）、不读本机任何数据：

```bash
npx github:yx0716/dotjar demo
```

也可以直接在终端对任意活跃项目跑跨天复盘（托管安装后可直接简写为 `dotjar projects` / `dotjar retro`）：

```bash
npx github:yx0716/dotjar projects
npx github:yx0716/dotjar retro
npx github:yx0716/dotjar retro dotjar --days 14 --save --apply-rules
```

## 双循环核心能力

### 1. 项目复盘工作台（跨天战役 & 仓库规则自演化）

按 `2` 切到「项目复盘」（或从首页点击「按项目复盘」），选择近 3 / 7 / 14 / 30 天窗口：

- **项目规则自演化补丁**：定位你反复纠偏或 Agent 踩坑的真实回合，对比仓库现有规则生成最小增量条目，支持在线微调后一键写回 `<repo>/AGENTS.md`、`CLAUDE.md` 或 `GEMINI.md`（自动备份原文件，随时一键撤销），让下一次启动的 Agent 原地生效。
- **第一性原理项目深度复盘**：拒绝流水账摘要，结合 Git 提交与排障转折提炼根因机理、取舍依据与适用边界；支持在线编辑排版，既可存为独立复盘长文，也可直接**追加合并进既有知识库（Obsidian / `noteDirs`）的对应专题笔记**。
- **反认知卸载自检（委托盲区追问）**：主动掀开黑盒，列出 Agent 替你暗中拍板的设计取舍与尚未实测的假设，供你勾选核验并记录实测批注（批注随复盘文档一并归档）。

![项目复盘工作台](docs/projects.png)

### 2. 今日概览与单日提炼

- **用法**：指出今天哪句交代让 agent 猜了范围、来回了几轮，给出下次可直接复用的说法。
- **认知**：换个项目还用得上的判断——策略、经验、盲点。一次一张卡片，收下或略过，落盘为纯 Markdown。
- **成长**：今天做得好的一件具体事实，以及与过往星罐经验相印证的动作。

首页时间轴即使在未调用模型时，点开任一事项也能查看所属 Agent、实时运行状态与最近一轮问答；提炼后则展示你与 AI 的分工判断、存疑点及关联收获。

![一张卡片](docs/card.png)

## 歇一歇

每隔一段时间请你离开屏幕歇一会儿（支持 30 秒至 60 分钟自由滑块与快捷预设，默认关闭）。进入收尾时段时自动升起零模型成本的三栏回顾看板：**等你回话**、**agent 还在跑**、**已收尾**，帮你从并行多 Agent 线程中瞬间找回上下文主线。

![歇一歇](docs/rest.png)

## 读什么，交给谁（含自动密钥脱敏）

在本机读取 **Claude Code、Codex、Antigravity、Cursor、Gemini CLI、Qwen Code、opencode、OpenClaw、CodeBuddy** 等的本地对话记录，并在项目复盘时只读采集对应仓库的 `git log --stat` 与关键修复 diff。

在任何材料发往模型之前，内置脱敏层（`src/core/redact.js`）会自动剥离 PEM 私钥、`sk-*` / `ghp_*` / `AKIA*` 令牌、Bearer 头、JWT、数据库连接串密码与 `.env` 密钥赋值。分析引擎**默认优先使用本机 Neon（Antigravity CLI `agy`，默认档位 `gemini-4-neon-high`）**，顶部栏可一键弹出切换 **Neon（含 `High` / `XHigh` / `Medium` / `Low` 四档推理强度）、Claude CLI、Codex CLI 或任意 OpenAI 兼容接口**，并支持顶部栏**一键中英（`EN` / `ZH`）热切换**。也可以在右上角**「设置」**面板可视化配置接口与参数（密钥以 `0600` 权限仅存本机，永不回传前端明文），运行中的打捞或项目复盘随时可一键**取消**。

## 一边打捞，一边看 & 捕捞消耗

- **后台流式进行**：打捞与项目复盘均在后台运行并实时展示阶段进度，刷新页面自动接回同一任务，也可随时取消。详见[后台捕捞](docs/progressive-catches.md)。
- **逐次消耗台账**：页面底部展示最近一次模型消耗（Neon / Codex / 接口 token 明细或 Claude 参考费用），点击可查看当日完整运行记录。详见[统计口径与边界](docs/usage.md)。

## 安装与版本更新

- **体验最新 `main` 功能（含项目复盘工作台、Neon 引擎与新版界面）**：直接运行 `npx github:yx0716/dotjar`（或 `npx github:yx0716/dotjar demo`）。
- **macOS 签名托管安装**（支持签名校验、平滑重启与异常自动回滚；当前最新稳定发布标签为 `v0.4.3`，新功能将在下一个正式 release 标签中同步）：

```bash
# 登录自启的旧版先运行 dotjar service uninstall；普通后台服务用 dotjar stop
npx --yes github:yx0716/dotjar#v0.4.3 install-managed
```

把 `~/.local/bin` 加入 `PATH`，需要登录自启时运行 `dotjar service install`。之后可在页面右上角「更新」或通过 `dotjar update check` / `dotjar update install` 升级；不用时运行 `dotjar uninstall`（默认保留记录与笔记，`--purge` 一并移入废纸篓）。详见 [安装与更新](docs/updates.md) 与 [macOS 测试安装包说明](docs/macos-installer.md)。

## 配个桌宠

[clawd-insights](https://github.com/yx0716/clawd-insights) 里的小螃蟹会陪你一起捞星星。

## 更多与开发

- 快捷键、配置项、命令行详解、已知边界：[使用说明](docs/guide.md)
- 本地开发与隔离验收：`npm run dev`（默认演示数据，各工作树状态隔离）、`npm test`。详见[开发与安装验收](docs/development.md)。

## 许可证

MIT
