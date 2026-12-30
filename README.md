<div align="center">

# moku — Claude Code plugins

*The development toolkit for [Moku Core](https://github.com/moku-labs/core).*

You describe an idea. It leads you by the hand, and refuses to let you skip the important parts.

</div>

<div align="center">

[![version](https://img.shields.io/badge/version-0.92.0-1864ab)](./CHANGELOG.md)
[![claude code](https://img.shields.io/badge/Claude%20Code-plugins-d97757)](https://code.claude.com/docs/en/plugins)
[![for](https://img.shields.io/badge/for-%40moku--labs%2Fcore-0b7285)](https://github.com/moku-labs/core)
[![tests](https://img.shields.io/badge/rails-node%3Atest-2b8a3e)](./plugins/moku/tests)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue)](./LICENSE)

[Install](#install) · [How it works](#how-it-works) · [Plugins](#plugins) · [The rails](#the-rails) · [Models](#models) · [Astra](#astra) · [Releases](#releases) · [Develop](#develop)

</div>

---

## What this is

A core plugin and one pack per Moku framework. Together they take a project from "I have an idea" to a
released package or a deployed app, and keep leading after that: every later feature, fix and tweak
travels the same lifecycle.

You never need to know a command. You talk; the **conductor** works out where the project stands,
proposes the next step and runs it. Underneath, the **rails** make the critical steps impossible to
skip: no code before the project is initialized, no plugin without a plan, no "done" with red tests.

## Install

```bash
/plugin marketplace add moku-labs/claude
/plugin install moku@moku
```

Then add the packs for the frameworks you use:

```bash
/plugin install moku-web@moku
/plugin install moku-design@moku
```

**Requirements:** [Bun](https://bun.sh/) ≥ 1.3.14 · Node ≥ 24 · Claude Code ≥ 2.1.277. The optional
Astra integration needs the [Codex CLI](https://github.com/openai/codex), logged in.

## How it works

```mermaid
flowchart TB
  U["You, in plain words<br/>idea · feature · bug · 'what now?'"]
  subgraph L1["Conversation · flexible"]
    C["conductor<br/>reconcile → classify → propose → wait for yes"]
  end
  subgraph L2["Rails · strict, no LLM"]
    R["moku-rails<br/>is this move allowed?"]
    H["write gate + stop gate"]
  end
  subgraph L3["Work"]
    S["init · brainstorm · design · plan · build · verify · e2e · release"]
    A["agents: Fable thinks, Opus builds, Sonnet checks under supervision"]
  end
  U --> C
  C -->|enter station| R
  R -->|allowed| S
  R -->|refused: do X first| C
  S --> A
  A -->|writes files| H
  S -->|result| C
  C --> U
  classDef u fill:#0b7285,stroke:#08525f,color:#fff;
  classDef m fill:#1864ab,stroke:#0d3d6e,color:#fff;
  class U u
  class C,R,H,S,A m
```

After a project exists, everything you bring becomes a **change** with a size, and the size picks the route:

| Size | Sign | Route |
|---|---|---|
| S | one plugin, public API unchanged | intake → build → verify → close |
| M | new plugin, or an API changes | intake → plan (delta spec) → build → verify → e2e → release → close |
| L | several plugins, a new framework, an architecture shift | intake → brainstorm → design → plan → build → verify → e2e → release → close |

Brainstorm, design, e2e and release are optional. Plan, build, verify and the closing checklist
(tests green, verify passed, docs current) are not.

## Plugins

| Plugin | Holds |
|---|---|
| [`moku`](./plugins/moku) | The conductor, the lifecycle skills, the vendored Moku Core spec, core agents, the rails and hooks, the release skill |
| [`moku-web`](./plugins/moku-web) | `@moku-labs/web` knowledge, the web validator, real-browser e2e with exploratory QA and a UX gate |
| [`moku-design`](./plugins/moku-design) | The design station in three modes (UI, API, architecture) and GPT-6 Astra as artist and second opinion on UX |
| [`moku-worker`](./plugins/moku-worker) | `@moku-labs/worker`: the Cloudflare Workers backend framework |
| [`moku-room`](./plugins/moku-room) | `@moku-labs/room`: couch multiplayer |
| [`moku-game`](./plugins/moku-game) | `@moku-labs/game` and `@moku-labs/editor`: 2D games on PixiJS, a hello world that opens in the editor, the playtest station, device builds |
| [`moku-ai`](./plugins/moku-ai) | `@moku-labs/ai`: AI asset builds (images, sprites, video, music, sfx, voice) with keys, providers and cost estimates |
| [`moku-native`](./plugins/moku-native) | `@moku-labs/native`: packages a Moku app as a Tauri 2 desktop or mobile app |
| [`moku-system`](./plugins/moku-system) | `@moku-labs/system`: store, notify, clipboard, tray and deep-link in the browser and in a Tauri shell |
| [`moku-common`](./plugins/moku-common) | `@moku-labs/common`: `logPlugin`, `envPlugin`, env providers per runtime and the branded CLI kit |
| [`moku-deck`](./plugins/moku-deck) | A reply bar and a side pane inside Claude Code for a moku session: one-press answers, the route of the open change, parked ideas, the test log. Early-access API, disabled by default |
| [`moku-maintainer`](./plugins/moku-maintainer) | Re-vendors the spec and syncs framework knowledge. For this repository only, disabled by default |

A new framework gets a pack from [`docs/pack-template`](./docs/pack-template) without touching the
core. Packs depend on the core; the core never names a pack.

Every skill is still reachable directly for people who like commands: `/moku:build`,
`/moku:verify`, `/moku-design:design`, `/moku-web:e2e` and so on. They travel the same rails.

## The rails

`moku-rails` is a small tested CLI ([`plugins/moku/lib/rails`](./plugins/moku/lib/rails)). Exit code 2
means "refused", and the refusal names the missing step, so the conductor can offer it.

The rails act in one kind of directory only: one where a moku session was started. The `moku:session`
skill settles the directory (this one, or a new folder) and runs `moku-rails session start`, which writes the
ledger. Every other project is left alone, whatever its `package.json` names: no gate, no hint, no hook output.

`.planning/` is local and never committed, so a fresh clone or a second person's checkout of an existing moku
project has none. `moku-rails adopt` puts such a project on the rails: it writes the ledger and the `moku.md` marker
from what the repository shows (type, name, moku packages, plugins) and touches no file outside `.planning/`.
Running it again changes nothing. `init` stays for a project that does not exist yet.

Signing in again (an API key from the Console, a Team account, another sign-in) keeps the sessions of the desktop
app. Nothing saves on its own: the person says "save the sessions" («сохрани сессии»), and `moku-rails checkpoint`
writes `~/.claude/moku-checkpoints/<time>.json` with exactly the sessions the sidebar shows: the current account's
sessions that are not archived, each with its parent in the tree, title, folder, worktree, branch, permission mode
and which session leases each worktree (`--drop <ids>` leaves sessions out on request). After the new sign-in the
person says "restore the sessions" («восстанови сессии», read through typos), and the session does all of it with
its own tools. Only a direct command the person typed counts, for both: not a question, a mention, a quote or text
the app put into the prompt. `moku-rails resume-checkpoint --json` compares the newest checkpoint with the current account's
records and the app's worktree registry and plans three phases, each from what the app has once the one before is
done: (1) `unarchive_session` for a session the account keeps archived, and one `run_in_terminal` of `--open`, which
opens each missing session with `claude --desktop --resume` (never with `--permission-mode`, which `--desktop`
refuses), parents first, adds a removed worktree again from its branch and counts a session as opened only when the
app has written its record; (2) when the app's files must change (the nesting, the folder of a worktree session, the
worktree leases, the permission modes, the sessions not in the checkpoint), one question to the person and, on the
yes, `--offline-in-terminal`: Terminal.app quits Claude, writes those files after a backup beside the checkpoint,
archives the extra sessions by their flag (so no shared worktree is removed) and opens Claude again; (3) the
titles, and a message to each session whose id or side sessions' ids changed (`--sent` records them). Run again,
`--json` checks every session against the app's records and says "Restored" only when the sidebar is as saved and
nothing is extra; otherwise it names each session that is not and why. `--help` or `-h` on any `moku-rails` command
prints its usage and runs nothing.
No credential is read or written.

| Invariant | Enforced by | What you see |
|---|---|---|
| Hooks act only where a session was started | every hook resolves its project from `.planning/state.json` or `.planning/moku.md`, found from the file being written | nothing, in your other projects |
| Every request is routed before code follows it | prompt hook (`UserPromptSubmit`) marks a typed message unrouted; the write gate waits for `open`, `enter`, `continue` or `scope`. A prompt the harness wrote (a subagent hand-back, a task notification, a CI event) routes nothing, and a subagent spawned from the station is not held by the flag | the conductor answers first, also in the middle of a build, and the builders keep working |
| Every agent ends with a report | `SubagentStop` tells an agent that stops without its output contract to deliver it, once; the long-running agents have no turn limit, so nothing truncates them | a partial report with an honest verdict instead of "produced no report" |
| New scope goes back to plan | `moku-rails scope` | "That is new. Let me add it to the plan first" |
| Stages only on a signal, each proving its item | `moku-rails scope` (second entry) and `SubagentStop` (a builder cut off) print the offer once; `moku-rails stages set|done` refuse a DoD or evidence that only says the tests pass, and a stage on an uncommitted tree | "It has grown twice. Shall we finish it in stages? Slower and dearer, but nothing is lost if a run is cut off" |
| Optional stations are skipped on your word only | `moku-rails enter plan|build|close` refuses while design, e2e or another optional station is neither done nor skipped | "Shall I draw it first, or skip the design?" |
| No source files before init | write gate (`PreToolUse`) | "Let me create the project first, it takes a minute" |
| No plugin code without a plan or an open change | write gate + `moku-rails enter build` | "I'll write down what we're building first" |
| Stations only in a legal order | `moku-rails enter <station>` at the top of every lifecycle skill | the conductor proposes the missing step |
| No walking away mid-build | stop gate (`Stop`), unless paused for you or waiting for agents that run in the background | an honest "here is what is left" |
| The ledger matches reality | `moku-rails status` at session start: open changes, stray uncommitted work | "We left the streak fix unfinished. Finish it first?" |

The ledger is `.planning/state.json`. `.planning/` is local state and is never committed.
Set the `rails` option of the plugin to `warn` or `off` if you need to step outside.

## Models

| Role | Model | Effort |
|---|---|---|
| Conductor, gates, judging, synthesis; plan, brainstorm and design at `high` | Fable | medium |
| Plan checker, challenger, architecture validator | Fable | high |
| Builder, fixer, code reviewer, e2e tester, QA explorer, design generator | Opus | high (`xhigh` for Complex plugins and after a failed attempt) |
| Skeptic: supervises the findings of smaller models | Opus | medium |
| Structure, style, quality and web validators, researcher, UX executor | Sonnet | medium |
| "Does it exist, is it real, is it wired" | a script | none |

A smaller model never closes a gate: its findings pass the skeptic, and the final call is Fable's.

## Astra

With `moku-design` and the Codex CLI, GPT-6 Astra joins as the artist for image assets and as a second,
independent opinion on user experience, at two gates: after a design round and after functional e2e
is green. She advises; Fable triages every finding and writes down each rejection with its reason.
She never reviews code. When she is unavailable for any reason, Fable reviews alone and the gate
still runs.

## Releases

Every moku package releases the same way: `bun run release:setup` once, `bun run release:doctor` any
time, `bun run release patch` for every release. Two thin workflow files call the shared workflows in
[`moku-labs/ci`](https://github.com/moku-labs/ci). No tokens; the only manual steps are `npm login`
and `gh auth login`. See the [`moku-release`](./plugins/moku/skills/moku-release/SKILL.md) skill.

## Develop

```bash
npm test          # node:test suites for the rails, the hooks, the verifier script, the Astra wrapper
npm run validate  # claude plugin validate for the marketplace and every plugin
npm run evals     # behavior evals of the core plugin (costs model usage)
```

[`docs/revival/DECISIONS.md`](./docs/revival/DECISIONS.md) records what changed in 0.70 and why.
Eval cases live in each plugin's `evals/`; the 0.62.4 baseline is in
[`plugins/moku/evals/baselines`](./plugins/moku/evals/baselines).

## License

[MIT](./LICENSE) © [moku-labs](https://github.com/moku-labs) — built by [Oleksandr Kucherenko](https://github.com/AlexTiTanium).
