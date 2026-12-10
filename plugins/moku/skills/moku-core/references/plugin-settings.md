# Plugin settings — user level and project level

Two layers configure the moku plugins. The user level is Claude Code's own `userConfig`: the person
sets it once for every project. The project level is `.claude/moku.local.md`: per-repository
preferences that only the skills read.

## 1. User level — `userConfig`

Declared in each plugin's `.claude-plugin/plugin.json` and set by the user in Claude Code's plugin
settings. Claude Code exposes each value to hooks as `CLAUDE_PLUGIN_OPTION_<NAME>` in upper case.

### Core plugin (`moku`)

| Option | Type | Default | What it does |
|---|---|---|---|
| `rails` | `strict` · `warn` · `off` | `strict` | `strict` blocks a source write that skips a lifecycle station, `warn` only prints the reason, `off` disables the write guard. Read by `hooks/pre-write.mjs` as `CLAUDE_PLUGIN_OPTION_RAILS`. |
| `max_parallel_agents` | number 1–8 | `5` | How many builder or validator agents the orchestrating session may run at once. Each builder runs its tests with `--maxWorkers=2`, so five of them stay inside the 5 s test timeout on one machine. |

### Design pack (`moku-design`)

| Option | Type | Default | What it does |
|---|---|---|---|
| `astra` | boolean | `true` | Ask Astra through the Codex CLI for a second opinion on user experience and for image assets. When off, or when `moku-astra` exits 3, Fable reviews alone with the same findings schema. |
| `art_backend` | `codex` · `api` | `codex` | `codex` draws through the ChatGPT plan. `api` calls the OpenAI Images API, bills per image and needs `OPENAI_API_KEY`. The plugin never switches to `api` by itself. |

The other packs (`moku-web`, `moku-worker`, `moku-room`, `moku-native`, `moku-system`, `moku-common`, `moku-maintainer`) declare no options.

## 2. Project level — `.claude/moku.local.md`

A gitignored file at the project root. YAML frontmatter holds the settings, the body holds notes.

```yaml
---
maxParallelAgents: 3
gapClosureMaxRounds: 2
autoFormat: true
bundleSizeTarget:
  js: 8
  css: 10
---

# Project notes

Anything about this repository's moku setup worth keeping next to the settings.
```

| Setting | Default | Meaning |
|---|---|---|
| `maxParallelAgents` | 5 | Overrides `max_parallel_agents` for this project. |
| `gapClosureMaxRounds` | 2 | Fix attempts before a gap goes back to the user. |
| `autoFormat` | true | Run `bun run format` after edits. |
| `bundleSizeTarget.js` | 8 | JS bundle target in KB, gzipped. |
| `bundleSizeTarget.css` | 10 | CSS bundle target in KB, gzipped. |
| `pluginIndexMaxLines` | 40 | Effective wiring lines the write hook allows in `plugins/*/index.ts`. |
| `slowTestMs` | 1000 | A test at or over this many ms is slow in `moku-rails tests` and at the close. |
| `closeTests` | `full` | `related`: `moku-rails close` / `check tests` run `typecheck`, `lint` and `vitest run --changed <startCommit>` (the merge-base with main once the branch merged a newer main) instead of the whole test script, and fall back to the whole script (saying why) when no test is related or the set cannot be computed. The whole script then runs once before push (`moku-rails check tests --full`), or in CI under `fullTests: ci`. Needs a `test` script that is one `vitest run`. |
| `fullTests` | `local` | `ci`: the project's CI runs the whole test script (on the default branch, after the merge), so the rails never ask for a local whole run before push. With `closeTests: related`, a change Vitest relates no test to (`No test files found`, exit 0) is confirmed on the `typecheck` and `lint` scripts, and the line says no test ran here; without either script it still falls back to the whole script. `moku-rails status` reads the default branch's CI through `gh` (3 s, kept 5 min in `.planning/ci/main.json`) and prints a line when the latest finished run of a workflow is red (naming the run), when no run exists, or when `gh` cannot answer. Set it only where CI really runs the whole suite. |
| `testReuse` | `on` | `off` (or `false`, `no`; an unknown value warns and stays on): `check tests` never takes a green whole run from `.planning/tests/runs.jsonl` and always runs the script. Only for tests that read git-ignored files which change on their own. |

Model choice is not a project setting any more: every agent and skill pins `model` and `effort` in
its own frontmatter (`DECISIONS §4`). Notification and sound settings are gone with the hooks that
played them.

## Reading settings

In a skill body, as a plain instruction:

```markdown
Read `.claude/moku.local.md` with the Read tool. The file is optional.
```

Never as a dynamic shell line (`!` and backticks). Such a line runs when the skill loads and must pass
the permission check of the harness. When the check does not answer "allow", the load is aborted, and
for a skill an agent preloads through `skills:` the agent dies before its first turn.
`scripts/check-manifests.mjs` refuses such a line in every skill an agent preloads.

In a hook script:

```bash
MAX_AGENTS=$(grep 'maxParallelAgents:' .claude/moku.local.md 2>/dev/null | awk '{print $2}')
MAX_AGENTS=${MAX_AGENTS:-${CLAUDE_PLUGIN_OPTION_MAX_PARALLEL_AGENTS:-3}}
```

The project value wins over the user value, and the user value wins over the built-in default.
