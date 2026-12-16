# dotjar

[中文](README.md) | English

> 维天有汉，鉴亦有光。 “The sky has its river of stars; look into it, and it too gives light.” — *Book of Songs*

When you run multiple AI agents in parallel across repositories and worktrees, dotjar pairs a **zero-cost daily awareness loop** with a **cross-day project retrospective loop** so your architectural judgement compounds and your repositories evolve their own rules:

- **Daily loop (zero-cost live awareness + optional daily catch)**: lays the day out as a river of stars, tracks which agent threads are waiting on you, still running, or wrapped up during breaks, and catches cross-project craft, strategies, lessons and blind spots into plain Markdown notes.
- **Project loop (multi-day campaign retro + in-repo rule patching)**: folds git worktrees back into their canonical repository, aggregates multi-day **correction / rework turns**, real **Git commit history & bugfix diffs**, and existing `AGENTS.md` / `CLAUDE.md` files to produce: **① direct rule patches written back to your repo** (with atomic backups and one-click undo), **② an editable first-principles project synthesis** (saved standalone or appended into an existing knowledge-base topic note), and **③ an anti-offloading delegation audit**.

![dotjar](docs/en/veil.png)

## Run it

```bash
npx github:yx0716/dotjar
```

Needs Node 20 or newer, zero runtime npm dependencies, and no account. Opens in your browser and listens on `127.0.0.1` only. To explore the full interface—including the Project Retrospective workbench—with demo data and zero local reads:

```bash
npx github:yx0716/dotjar demo
```

Or run a multi-day project retrospective straight from your terminal (or simply `dotjar projects` / `dotjar retro` after a managed install):

```bash
npx github:yx0716/dotjar projects
npx github:yx0716/dotjar retro
npx github:yx0716/dotjar retro dotjar --days 14 --save --apply-rules
```

## Dual-loop capabilities

### 1. Project retrospective workbench (multi-day arcs & self-evolving repo rules)

Press `2` for **Projects** (or click **Review by project** on Today) and pick a 3 / 7 / 14 / 30-day window:

- **In-repo rule patches**: pinpoints repeated instructions and rework rounds, diffs against existing repository rules, and lets you edit and write minimal patches straight into `<repo>/AGENTS.md`, `CLAUDE.md` or `GEMINI.md` (with automatic backup and undo) so the next agent session obeys them immediately.
- **First-principles project synthesis**: distills multi-day debugging arcs and Git commits into core mechanisms, trade-offs and boundary invariants—editable in place, archivable as a standalone project document, or **appended directly into a matching topic note in your existing knowledge base** (Obsidian / `noteDirs`).
- **Delegation audit (anti-cognitive-offloading checks)**: surfaces implicit trade-offs and unverified assumptions the agent made on your behalf, with checkboxes and verification notes archived alongside your synthesis.

![Project retrospective workbench](docs/en/projects.png)

### 2. Today's timeline & daily takeaways

- **Craft**: quotes the prompt that left an agent guessing and gives ready-to-use wording for next time.
- **What the work taught**: strategies, lessons and blind spots that carry across projects, reviewed one card at a time and kept as plain Markdown.
- **How you are getting on**: one specific thing done well and actions matching earlier keepers.

Even before running a model pass, clicking any conversation on Today's timeline shows its agent, live thread status, and latest prompt/reply; after a pass, it shows your call, the agent's work, uncertainties and linked takeaways.

![A card](docs/en/card.png)

## Breaks

Ask dotjar to nudge you away from the screen every so often (continuous sliders from 30 seconds to 60 minutes plus quick-pick presets; off by default). Near the end of a break, a zero-model-cost three-column board rises up—**Waiting on you**, **Agent still running**, **Wrapped up**—so you return knowing exactly where every parallel thread stands.

![A break](docs/en/rest.png)

## What it reads, who reads it, and secret redaction

Reads local conversation transcripts from **Claude Code, Codex, omp (oh-my-pi), Antigravity, Cursor, Gemini CLI, Qwen Code, opencode, OpenClaw, CodeBuddy** and others, plus read-only `git log --stat` and compact bugfix diffs during project retrospectives.

Daily catches also surface a **Domain Lexicon** (mapping colloquial questions to canonical discipline concepts, contrasts, and copyable prompt handles—grouped by discipline in the Jar) and a **white-box RSI Taste loop** (`<dataDir>/taste.json`, calibrated from inline draft edits before keeping, skip reason tags, and `Known` vs `Collected` term decisions without extra model calls, while keeping blind spots exempt from suppression).

Before any digest reaches a model, `src/core/redact.js` automatically scrubs PEM private keys, `sk-*` / `ghp_*` / `AKIA*` tokens, Bearer headers, JWTs, URL credentials and `.env` secret assignments. Analysis **defaults to local Neon (Antigravity CLI `agy`, `gemini-4-neon-high`)** when installed, and the top bar provides a one-click engine popover (**Neon** with `High` / `XHigh` / `Medium` / `Low` reasoning tiers, **Claude CLI**, **Codex CLI**, or **OpenAI-compatible API**) alongside a one-click **`ZH` / `EN` language toggle**. Open **Settings** to configure endpoints and parameters visually (API keys are stored locally with `0600` permissions and never echoed back to the browser), and **Cancel** any running job at any time.

## Background streaming & usage ledger

- **Background streaming**: daily catches and project retrospectives run in the background with live stage indicators, survive page reloads without resubmitting, and can be cancelled mid-flight. See [progressive catches](docs/progressive-catches.md) (Chinese).
- **Run usage**: click the footer usage summary to inspect per-run duration, model and Neon / Codex / API token breakdowns or estimated Claude cost. See [usage accounting](docs/usage.md) (Chinese).

## Installation & updates

- **Latest features on `main` (Project Retrospective workbench, Neon default engine, bilingual toggle & visual overhaul)**: run `npx github:yx0716/dotjar` (or `npx github:yx0716/dotjar demo`) directly.
- **macOS signed managed installation** (signed updates, graceful restarts and automatic rollback; currently tracks the latest tagged release `v0.4.3`, with `main` features shipping in the next tagged release):

```bash
# Use dotjar service uninstall for a login service, otherwise dotjar stop
npx --yes github:yx0716/dotjar#v0.4.3 install-managed
```

Add `~/.local/bin` to `PATH` and run `dotjar service install` if you want login startup. Check and install updates from **Updates** in the top bar or via `dotjar update check` / `dotjar update install`. Run `dotjar uninstall` to remove program files while keeping records and notes (`--purge` moves data to Trash too). See [installation & updates](docs/updates.md) and [macOS test installer](docs/macos-installer.md) (Chinese).

## With a desktop pet

The crab in [clawd-insights](https://github.com/yx0716/clawd-insights) fishes for stars with you.

## More & development

- Shortcuts, settings, CLI commands and known limits: [Guide](docs/guide.en.md)
- Source development & isolated verification: `npm run dev` (demo fixtures by default, isolated per git worktree) and `npm test`. See [development checks](docs/development.md) (Chinese).

## License

MIT
