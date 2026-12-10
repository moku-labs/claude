# Hello world — the minimal screen game

The exact files `moku:init` scaffolds for `type: game`. One rest node, one transit node, one feature with a
screen that shows "Hello, world" and a tappable button that counts taps, one headless test and one
visual test. It runs headless in Bun, on the engine's dev page, in the editor, and is the smallest game
the playtest station can drive.

The game is a folder on the **game shell** of `@moku-labs/game` (since 0.12): `index.ts` is the game as one data
object (`defineGameApp`), `config.ts` is the page as plain data, and the engine bin `moku-game` writes
the page, serves it, builds it and packs the art. A game writes no page, no server, no `web/`, no
`native.ts`, no `platform-bridge.ts` and no `bunfig.toml`. The layout is the engine's layered one:
`core/`, `shared/`, `features/`, and `game.ts` for the root flow.

Derived from the engine's fixture `tests/fixtures/mini-game/`, its `docs/shell.md` and `llms.txt`, and
the reference game `merge-game` in moku-labs/demos. Verified on a fresh scaffold of these files (install,
`keys`, tests, typecheck, lint with the eleven engine rules, tests with coverage, `keys --check`, `build`,
`moku-game-index --check`, `bun run test:visual` twice (written, then same), `moku-editor --help`)
against `@moku-labs/game@0.15.92`, `@moku-labs/editor@0.10.20`, `@moku-labs/core@1.7.6`,
`@moku-labs/common@0.3.11`, `pixi.js@8.22.0`, Bun 1.4.3 and the init tooling stack (`oxlint@1.86.0`,
`vitest@4.0.18`, `typescript@6.0.3`). No file of the game had to change for the move from 0.14. `moku-game dev --port 0` and
`moku-editor --root . --port 0` were each started and stopped: the page, the tools page and
`/manifest.json` answered 200, and the editor logged `files:project-on`. On the page under the editor, in a
browser pane, the screen drew on WebGPU and on `?renderer=webgl` (seen through `game.capture`; a screenshot of the pane
itself shows no canvas), `game.tap` moved `taps` from 0 to 1, and it survived a reload. The tools page opened on Render with no
console error. With `@moku-labs/system@0.3.7`, `@moku-labs/native@0.3.15`, `@tauri-apps/api@2.12.2` and
`@tauri-apps/plugin-haptics@2.4.1` on a copy, with `native` and `system` in `config.ts`: typecheck and `build` passed, and
`native doctor ios` ran and stopped only on the Rust targets that Mac lacks. Not run on these pins: a native build, a
simulator, Android, a real iPhone, a store build, the store save, a debug build, the lefthook hook, the MCP tools, a save under the keys watch, a hot swap in the
page and the pixel leg of `moku-game visual` (it needs `playwright-core` and a browser). The last native run that drew was on game 0.14.9 and native 0.3.8: on the iPhone 17 Pro simulator (iOS 26.3) the page drew and two taps read "2 taps". When something here does not compile, read
`node_modules/@moku-labs/game/llms.txt` first: it is the engine in one page and always matches the
installed version. The editor ships `llms.txt` and `llms-full.txt` (`node_modules/@moku-labs/editor/`).

## Install

Pin exact versions. A game has no `bunfig.toml`, so pass `--exact`.

```sh
bun add --exact @moku-labs/game@0.15.92 pixi.js@8.22.0 @moku-labs/core@1.7.6 @moku-labs/common@0.3.11
bun add --exact -d @moku-labs/editor@0.10.20 sharp@0.34.5
```

`@moku-labs/core` and `@moku-labs/common` are peers of both packages; pin them so the game and the
editor share one copy. `pixi.js` (`^8.22.0`) is a peer of the engine. `sharp` is an optional peer: `moku-game
build` and `pack` need it for the asset pack. `@moku-labs/editor@0.10.20` peers on `@moku-labs/game
>=0.15.0` and `typescript >=5.5`. Both packages need Bun ≥1.4.2.

Every other dev dependency is init's tooling set of the current lint stack, at the versions
`tooling-config.md` pins: `@types/bun`, Vitest, `@vitest/coverage-istanbul`, Biome, oxlint,
`eslint-plugin-jsdoc`, `eslint-plugin-unicorn`, lefthook, and `@moku-labs/ci` from init Step 4. Two
changes for a game:

- **TypeScript `6.0.3`, not 7.** The editor's project index reads the code through the TypeScript JS
  API, and TypeScript 7 has none. On 7.0.2 the editor starts but logs `files:project-off`, and a pick
  loses its `file:line`.
- Leave out the package-only `@arethetypeswrong/*`, `publint` and `tsdown`: `moku-game build` builds the
  game.

Never add `vitest@latest`: the coverage plugin must be the same version as Vitest. The engine's lint
rules need no package of their own: they ship in `@moku-labs/game` as `@moku-labs/game/lint`.

A game in a native shell adds the optional peers later: `bun add --exact @moku-labs/system@0.3.7` when
`config.ts` names a `system` plugin or `save: "store"`, and `bun add --exact -d @moku-labs/native@0.3.15`
for `moku-game native`. `@moku-labs/system` alone does not build: each name in `system` needs its Tauri
peer (`@tauri-apps/api`, `@tauri-apps/plugin-haptics`, `@tauri-apps/plugin-store`). The install lines
and the peer of each name are in `device.md`. The hello world installs none of them.

## Font

Text is drawn from an **MSDF bitmap font**. Without one the `text` tag draws nothing. The game package
ships one: Pangolin Regular, SIL OFL 1.1, one 512×512 page, under the subpath `fonts/`. Copy it into the
shared layer; a path in `node_modules` is never an asset key.

```sh
mkdir -p shared/assets
cp node_modules/@moku-labs/game/fonts/font-body.* shared/assets/
cp node_modules/@moku-labs/game/fonts/LICENSE.txt shared/LICENSE-fonts.txt
```

`config.ts` scans `shared/` as the layer `ui` (`assets.layers: { shared: "ui" }`), so the font's key is
`ui.font-body`, the default of `text` config `fonts.body`. The built-in style `body` needs no config.
`ui` is a plugin name, so no feature is called `ui`. The licence sits beside `assets/`, not inside it.
The `.fnt` names its page `font-body.png`, so keep both file names. Three files stay flat. When
`shared/assets/` grows past about 8 files, group it by kind: moku-ai `references/game-assets.md`
§Folder layout. No `digits` font ships: a game that
uses the style `digits` brings `ui.font-digits` itself. For another face, build the pair from an OFL
`.ttf` with `msdf-bmfont-xml`: BMFont XML, one 512×512 page.

## Layout

```
package.json  tsconfig.json  vitest.config.ts  biome.json  .oxlintrc.json  lefthook.yml  .gitignore
.gitattributes  .mcp.json  .claude/launch.json
.github/workflows/ci.yml
index.ts  config.ts  game.ts
core/{state.ts, kit.ts}
shared/{index.ts, assets.ts, LICENSE-fonts.txt, assets/font-body.fnt, assets/font-body.png}
features/index.ts
features/hello/{index.ts, flow/home.ts, flow/tap.ts, views/scene.ts, views/hello-screen.tsx, strings/en.json}
generated/{assets.ts, strings.ts, strings.en.ts, strings.en-XA.ts, manifest.json}*
tests/scenarios/ready.ts
tests/integration/hello.test.ts
tests/visual/{index.ts, home.visual.ts}
tests/visual/baselines/home/{rest,tapped}/{state.json, describe.json}**
```

`**` written by the first `bun run test:visual`. Commit them: they are what the next run compares with.
A pixel run adds `screen.webp` beside them, which goes to Git LFS (`.gitattributes` below).

`*` written by `bun run keys`. Commit them; `build` runs `moku-game keys --check` first, so CI keeps them
honest. `.moku/` (the dev page, the page of `moku-game visual`, the editor's captures, the Tauri project)
and `dist/` are git-ignored.

Folders a game grows into, none of them in the hello world:

| Path | Holds |
|---|---|
| `core/tables.ts` | Balance data as plain objects |
| `shared/{rules,views,styles,strings}/` | What two features need: pure rules, shared components, styles, strings |
| `features/<f>/{rules,styles,motion,world,assets}/` | Pure rules; `defineStyle` and text styles; animations and motions; ECS components, systems, projections and layout; the feature's art |
| `plugins/<p>/` with `plugins/index.ts` | The game's own plugins, listed in `plugins` of `index.ts` |
| `tests/visual/*.visual.ts` | One more file per screen worth a picture, listed in `tests/visual/index.ts` |
| `tests/e2e/`, `tests/editor/`, `tests/helpers/` | `*.e2e.ts`, `*.editor.ts`, and helpers of any name |
| `features/<f>/__tests__/` | Tests of one feature: `*.test.ts`, `isolated/*.isolated.ts` |
| `<name>.dev.ts` | The game's own doors, next to what they drive |

| Path | Layer | Imports |
|---|---|---|
| `core/` | core | core, generated |
| `shared/` | shared | core, shared, generated |
| `features/<f>/` | features | core, shared, generated, another feature through `@features/<f>` only |
| `game.ts` | the root flow | every layer; the only file below `index.ts` that imports `@features` |
| `index.ts`, `config.ts` | the game, the page | anything |

The lint rules check this order. A feature imports the kit as `@core/kit`, never `../../core/kit`.

## Tooling a game changes

Init writes the tooling files of `tooling-config.md`, current lint stack: Biome + oxlint. A game has no
`src/` and no npm package, so these change:

| File | For a game |
|---|---|
| `package.json`, `tsconfig.json` | The two below. |
| `vitest.config.ts`, `lefthook.yml` | The two below. |
| `biome.json`, `.oxlintrc.json` | The tooling file with the edits below. |
| `.gitignore` | The tooling file plus `.moku`, `dist-native` and the two leftovers of a failed pixel run (below). `moku-game dev` warns until `.moku/` is in it. |
| `.gitattributes` | New: the baseline pictures of the visual tests go to Git LFS (below). |
| `bunfig.toml` | Not written. A game has none; the engine writes its own under `.moku/`. Pin with `bun add --exact`. |
| `tsconfig.build.json`, `tsdown.config.ts` | Not written. `moku-game build` builds the game. |
| `CLAUDE.md` | The game variant below, in "CLAUDE.md". |

The rest is unchanged: `.bun-version`, `.editorconfig`, `cspell.json`. No `eslint.config.ts`
and no `declarations.d.ts`. The CI is `examples/app/ci.yml` of `@moku-labs/ci`, without its
`build_worker_script` and `migrate_script` lines (init Step 4).

`biome.json`: `files.includes` names the game folders instead of `src/**`, the `src/**/__tests__/**`
override goes, and one override comes. A JSX `<button>` here is a game tag, not an HTML button, so
`useButtonType` is off for `.tsx`, as in the engine's own repo. `generated/` and `.moku/`
stay out: their writers own the format.

```json
"files": { "includes": ["*.ts", "{core,shared,features,plugins,tests}/**", "!!**/.planning"] },
```

```json
{ "includes": ["**/*.tsx"], "linter": { "rules": { "a11y": { "useButtonType": "off" } } } }
```

`.oxlintrc.json`: the tooling body with four edits.

1. `jsPlugins`: the engine's plugin `moku-game` after the two tooling entries.

   ```json
   "jsPlugins": [
     { "name": "jsdoc-js", "specifier": "eslint-plugin-jsdoc" },
     { "name": "unicorn-js", "specifier": "eslint-plugin-unicorn" },
     "@moku-labs/game/lint"
   ],
   ```

2. `ignorePatterns`:

   ```json
   "ignorePatterns": ["dist/**", "dist-native/**", "coverage/**", "generated/**", ".moku/**", ".claude/**", ".planning/**"],
   ```

3. `rules`: the eleven engine rules added after the tooling rules.

   ```json
   "moku-game/lazy-imports": "error",
   "moku-game/native-imports": "error",
   "moku-game/dev-imports": "error",
   "moku-game/no-module-state": "error",
   "moku-game/determinism": "error",
   "moku-game/rules-siblings": "error",
   "moku-game/static-keys": "error",
   "moku-game/layer-imports": "error",
   "moku-game/feature-door": "error",
   "moku-game/sub-features": "error",
   "moku-game/test-suffix": "error"
   ```

4. `overrides`: the first entry gets the game's files, the `src/**/types.ts` entry goes (a game has no
   plugin `Api` types), the test entry gets the game's files. The `*.config.ts` entry stays last.

   ```json
   "files": ["*.ts", "{core,shared,features,plugins}/**/*.{ts,tsx}"]
   ```

   ```json
   "files": ["tests/**/*.{ts,tsx}", "**/__tests__/**/*.{ts,tsx}"]
   ```

The rules come from `@moku-labs/game/lint`. Their defaults match this layout, so they take no options
here. The full table is in `docs/lint.md` of the engine and in `plugin-index.md`.

| Rule | Reports |
|---|---|
| `moku-game/lazy-imports` (L2) | A static value import of `pixi.js` or `yoga-layout`. `import type` and `import()` pass. `import { type A }` is reported: write `import type`. |
| `moku-game/native-imports` (L13) | `@moku-labs/system`, `@moku-labs/native`, `@tauri-apps/*` in the logic, the root `index.ts` and `config.ts`, `kit.ts`, `plugins/`. Name the capability in `config.ts` `system`; the engine page wires it. |
| `moku-game/dev-imports` | `@moku-labs/editor`, `@moku-labs/game/control` outside `*.dev.ts(x)` and tests. |
| `moku-game/no-module-state` (L5) | A module-scope `let` or `var`, a module-scope `new Map/Set/WeakMap/WeakSet`. |
| `moku-game/determinism` (L3) | `Math.random`, `Date.now`, `performance.now`, `new Date()`, `setTimeout`, `setInterval` in the logic. `new Date(now)` passes. |
| `moku-game/rules-siblings` (L4) | An import in `rules/` that is not a sibling, `@core/types` or `@shared/rules`. |
| `moku-game/static-keys` | A JSX `key` the project index cannot follow: `a ?? b`, `item.name`, a table lookup. Pass the key in as `props.id` or `props.<name>Key`. |
| `moku-game/layer-imports` | An import that reaches a layer above its own: `@features/home` from `shared/`. |
| `moku-game/feature-door` | A deep import of another feature, `@features` below `game.ts`, a relative import that leaves a feature. |
| `moku-game/sub-features` | A parent's door that does not import and list every sub-feature folder. It reports nothing on a flat game like this one. |
| `moku-game/test-suffix` | A file in `tests/e2e/`, `tests/visual/`, `tests/editor/` or `__tests__/` without the folder's suffix (`.e2e.ts`, `.visual.ts`, `.editor.ts`, `.test.ts`). The folder's `index.ts` passes since 0.12. `tests/integration/`, `tests/scenarios/` and `tests/helpers/` are not checked. |

The logic is the root `index.ts`, `**/state.ts`, `**/tables.ts`, `**/game.ts` and
`**/{core,nodes,flows,rules,features,shared}/**`. Every rule but `test-suffix` skips the tests. Every
rule takes `["error", { "files": [...], "ignores": [...] }]`; a key given replaces its default. A disable
comment names the rule: `// eslint-disable-next-line moku-game/determinism -- <why>`. Door guards, asset
keys and the kit stay with `moku-game-validator`.

```ts
// vitest.config.ts
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// The layer aliases of tsconfig.json `paths`, which vitest does not read: the same table, here.
const at = (folder: string) => fileURLToPath(new URL(folder, import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      { find: /^@core\/(.*)$/, replacement: `${at("./core/")}$1` },
      { find: /^@shared$/, replacement: at("./shared/index.ts") },
      { find: /^@shared\/rules$/, replacement: at("./shared/rules/index.ts") },
      { find: /^@features$/, replacement: at("./features/index.ts") },
      { find: /^@features\/([^/]+)$/, replacement: `${at("./features/")}$1/index.ts` },
      { find: /^@plugins$/, replacement: at("./plugins/index.ts") },
      { find: /^@generated\/(.*)$/, replacement: `${at("./generated/")}$1` },
      { find: /^@tests\/(.*)$/, replacement: `${at("./tests/")}$1` }
    ]
  },
  test: {
    include: ["tests/**/*.test.ts", "**/__tests__/**/*.test.ts"],
    coverage: {
      provider: "istanbul",
      include: ["index.ts", "game.ts", "{core,shared,features,plugins}/**/*.ts"],
      exclude: ["**/__tests__/**", "**/*.tsx"],
      reporter: ["text", "lcov"],
      thresholds: { lines: 90, functions: 90, branches: 90, statements: 90 }
    }
  }
});
```

Coverage counts the logic a headless test reaches: the game, the root flow, core, shared, features,
plugins. It leaves out the `.tsx` views: their `from` and `view` run on the page, which `moku-game dev`
and the e2e station drive. The family's 90% stays, as a goal reached by tests of behaviour. A file of
plain data (`styles/`, tokens, layout tables, `timing.ts`) is covered by being imported: it gets no test
of its own. Never edit `include`, `exclude` or `thresholds` and never add an ignore comment to reach the
number; when honest tests leave the logic under 90%, list the uncovered lines and ask the person
(`moku:moku-testing` → `references/test-value.md`).

```yaml
# lefthook.yml
# Light hooks: a commit formats and lints the staged files, a push typechecks and checks the keys.
# Everything slow (the whole test suite, the visual tests, the build) runs in CI and in the optional
# night run, never in a hook. The hooks are never skipped: no --no-verify, no LEFTHOOK=0.
pre-commit:
  skip:
    - run: test ! -d node_modules
  jobs:
    - name: biome-format
      glob: "*.{ts,tsx,js,mjs,cjs,json,jsonc}"
      run: bunx biome check --write --no-errors-on-unmatched --files-ignore-unknown=true --colors=off {staged_files}
      stage_fixed: true
    - name: oxlint-check
      glob: "*.{ts,tsx,js,mjs,cjs}"
      run: bunx oxlint --no-error-on-unmatched-pattern {staged_files}

# lefthook also runs the Git LFS pre-push from here (skip_lfs stays false), which uploads the pictures.
pre-push:
  parallel: true
  skip:
    - run: test ! -d node_modules
  jobs:
    - name: typecheck
      run: bun run typecheck
    - name: keys
      run: bunx moku-game keys --check
```

Nothing a commit or a push waits for may take more than a few seconds, so this is lighter than the app
variant of the tooling hook. The whole `test:coverage` and `build` run in CI on every pull request; the
whole `test`, `test:visual` and `build` run in the night run, when the game keeps one ("A night run"
below); the playtest station runs the tests and visual tests of what a change touched.
`--no-error-on-unmatched-pattern` keeps the hook quiet when every staged file is ignored, for example
`generated/`. Keep a `pre-push` block whatever its jobs: lefthook runs `git lfs pre-push` from it, and
without it a push leaves the LFS files behind.

## .gitattributes and Git LFS

The baseline pictures of the visual tests live in Git LFS from the first commit. A WebP does not delta,
so every re-recorded `screen.webp` adds its whole size to the history: one game reached a 4.49 GiB `.git`,
3.16 GB of it the history of `screen.webp` (4 653 versions). With LFS the history keeps a 130-byte pointer
per version, and only the files of a checkout are downloaded.

```gitattributes
# The baseline pictures of the visual tests in Git LFS: WebP does not delta, so each re-record would add
# the whole picture to the history. One pattern for every baseline variant the engine writes there
# (screen.webp, screen.webgl.webp); the actual/diff leftovers, the .packed ones included, are git-ignored
# and never committed.
# state.json, describe.json, the art, sound and fonts stay in plain git.
tests/visual/baselines/**/screen*.webp filter=lfs diff=lfs merge=lfs -text
```

- Every machine that clones the game needs `git-lfs`. Init checks it (`git lfs version`) and runs
  `git lfs install --local` in the game: the filters go into the game's `.git/config`, never into the
  global `~/.gitconfig`. Without `git-lfs` init stops and says how to install it: `brew install git-lfs`
  on macOS, `sudo apt install git-lfs` on Debian or Ubuntu, otherwise https://git-lfs.com. A fresh clone
  runs `git lfs install --local` once, then `git lfs pull`.
- A checkout without the LFS objects holds pointer files in place of the baselines: `moku-game visual`
  refuses with a clear message (engine 0.15.255). CI reads no baseline picture (it runs no pixel leg), so
  its checkout without LFS still builds.
- **Art, sound and fonts stay in plain git for now.** The CI workflow of `@moku-labs/ci` (`app-deploy.yml`,
  v1.5.12) checks out without LFS objects, and `build` packs the art. Moving art to LFS waits for an
  LFS-fetch option in moku-labs/ci; it is a later step. A lane that `moku:check` switched to pointers runs its `undo` line
  first, or its art would become pointers too.
- GitHub gives 10 GiB of LFS storage and 10 GiB of download a month for free. A re-recorded baseline is a
  new object, so re-record only for an intended change.
- An existing game with pictures already in its history moves them with `references/lfs-history.md`.

`.gitignore` also gets the two files a failed pixel run leaves beside a baseline (`screen.actual.webp`,
`screen.diff.webp`, and their `.packed` and `.webgl` forms). A night checkout with them untracked once
could not switch to `main`, and two of them were committed by mistake.

```gitignore
# What a failed pixel run leaves beside a baseline: never committed
screen*.actual*.webp
screen*.diff*.webp
```

## A night run (optional)

Init writes no night run. When the person wants the slow checks run every night on their machine, add
`tools/night.sh` and the script `"night": "sh tools/night.sh"`:

```sh
#!/bin/sh
# The slow checks of the game, once a night or by hand (bun run night). Every step runs even when an
# earlier one is red; the exit code is 1 when any step was red. The log: .planning/night/<date>.log
set -u
cd "$(dirname "$0")/.." || exit 1
log=".planning/night/$(date +%F).log"
mkdir -p .planning/night
red=0
for step in typecheck lint test:coverage test:visual build; do
  echo "== $step" >>"$log"
  if bun run "$step" >>"$log" 2>&1; then echo "ok  $step" >>"$log"; else echo "RED $step" >>"$log"; red=1; fi
done
exit "$red"
```

- Run it in a checkout of its own on `main` (`git worktree add --detach ../<game>-night main`), never in
  a checkout someone works in. Schedule it with `crontab -e`:
  `30 2 * * * cd /abs/path/<game>-night && git fetch -q && git checkout -q --detach origin/main && sh tools/night.sh`.
- A game with the pixel leg adds `bun run test:visual --pixels` as a step: Mac only, with
  `playwright-core`. The browser runs headless with a mock keychain, so no window and no keychain prompt.
- On a machine several sessions share, the night is one more heavy run: start it when nothing else
  builds.

## Claude Code files

Two files make the editor the working mode from the first session. Both are committed.

`.mcp.json` registers the editor's MCP server. `bunx moku-editor mcp-config` prints it,
followed by a `claude mcp add` line: write the JSON object only, never redirect the output into the file.
Pin no port: each checkout, a git worktree too, finds its own editor whatever port it runs on.

```json
{
  "mcpServers": {
    "moku-editor": {
      "type": "stdio",
      "command": "bunx",
      "args": ["moku-editor", "mcp"]
    }
  }
}
```

`.claude/launch.json` starts the editor and opens the pane in one step (`preview_start` with
`game-editor`):

```json
{
  "version": "0.0.1",
  "configurations": [
    {
      "name": "game-editor",
      "runtimeExecutable": "bun",
      "runtimeArgs": ["run", "editor"],
      "port": 3000,
      "url": "http://127.0.0.1:3000"
    }
  ]
}
```

Claude Code asks the person once to approve a project MCP server, and reads `.mcp.json` when a session
starts. A session that wrote the file does not have the tools yet: say so, and the next session has them.

## CLAUDE.md

The template of `tooling-config.md` describes a package: "Build with tsdown", `test:unit`, TypeScript 7,
`src/config.ts`, `src/plugins/`. None of that is true in a game. A game takes that template with the
title and the four sections below in place of its own. The sections `Package Manager` and
`Moku Development Toolkit` stay as they are. The `Specification` section points at
`node_modules/@moku-labs/game/llms.txt` instead of the core specification.

```markdown
# [Game Name]

[One-line description]. A 2D game on @moku-labs/game.

## Scripts

- `bun run dev` — The game page with hot reload on http://127.0.0.1:3000/
- `bun run editor` — The same page with the editor's tools on http://127.0.0.1:3000/__editor/
- `bun run keys` — Write `generated/`: asset keys, compiled strings, the dev manifest
- `bun run pack` — The production asset pack in `dist/assets`
- `bun run build` — `keys --check`, then the pack and the production page in `dist/web`
- `bun run native` — One verb of `@moku-labs/native`. Needs `native` in `config.ts`
- `bun run lint` — Biome check + oxlint
- `bun run lint:fix` — Auto-fix lint issues
- `bun run format` — Format with Biome
- `bun run typecheck` — `tsc --noEmit`
- `bun run test` — Headless tests (vitest)
- `bun run test:coverage` — Tests with coverage
- `bun run test:visual` — The headless leg of the visual tests
- `bun run deploy` — A placeholder until the release station picks a target

There is no `bunfig.toml`. Add a package with `bun add --exact`.

## Code Style

- **Formatter:** Biome (2-space indent, double quotes, semicolons, no trailing commas)
- **Linter:** Biome + oxlint (`.oxlintrc.json`: unicorn, jsdoc and abbreviation rules, plus the eleven `moku-game/*` engine rules)
- **TypeScript:** 6, strict mode with `exactOptionalPropertyTypes` and `noUncheckedIndexedAccess`. Not 7: the editor's project index needs the TypeScript JS API
- **Imports:** Use `import type`, enforced by Biome `useImportType`
- **JSDoc:** Required on all source exports with descriptions, params, returns, and examples

## Architecture

A game is a folder at the project root. It has no `src/` and calls no `createApp`.

- `index.ts` — the game as one data object (`defineGameApp`)
- `config.ts` — the page, the native app and the save, as plain data
- `game.ts` — the root flow
- `core/` — the state and the kit
- `shared/` — what two features need
- `features/<name>/` — one feature: `flow/`, `views/`, `strings/`, and later `rules/`, `styles/`, `assets/`
- `plugins/<name>/` — the game's own plugins
- `generated/` — written by `bun run keys`. Never edit it

A layer imports only from the layers below it: core, then shared, then features. A feature reaches
another feature through `@features/<name>` only. Only `index.ts` and `game.ts` import `@features`.
With no `dev` or `editor` running, run `bun run keys` after adding an asset or a message, before the typecheck.

## Working mode

The editor runs for the whole session: `bun run editor`, tools on http://127.0.0.1:3000/__editor/ in the
browser pane. Read and drive the game through the `moku-editor` MCP tools (`.mcp.json`): `moku_status`
first, `moku_read` for position, state and screen, `moku_screenshot` for a picture, the door tools to
play. After a change a player can see, look at it in the editor and show it, before any report.

## Testing

- Headless tests in `tests/integration/` and `features/<name>/__tests__/`: `*.test.ts`
- Visual tests in `tests/visual/*.visual.ts`, listed in `tests/visual/index.ts`. The baselines in `tests/visual/baselines/` are committed; the pictures (`screen.webp`) go to Git LFS through `.gitattributes`
- Hooks stay light: a commit formats and lints, a push typechecks and checks the keys. The whole suite, the visual tests and the build run in CI (and the night run, when there is one)
- Git LFS holds the baseline pictures (`tests/visual/baselines/**/screen*.webp`); art, sound and fonts stay in plain git. A clone needs `git-lfs`: `git lfs install --local`, then `git lfs pull`
- Prepared saves in `tests/scenarios/<name>.ts`, opened with `?player=<name>`
- 90% coverage threshold on the logic. The `.tsx` views are not counted
```

## package.json

```json
{
  "name": "hello-game",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "moku-game dev",
    "editor": "moku-editor --root .",
    "keys": "moku-game keys",
    "pack": "moku-game pack",
    "build": "moku-game keys --check && moku-game build",
    "native": "moku-game native",
    "lint": "biome check . && oxlint",
    "lint:fix": "biome check --write . && oxlint --fix",
    "format": "biome format --write .",
    "typecheck": "tsc --noEmit",
    "test": "vitest run",
    "test:coverage": "vitest run --coverage",
    "test:visual": "moku-game visual --no-pixels",
    "deploy": "echo 'No deploy target yet: the release station picks one.'"
  },
  "engines": { "node": ">=24.0.0", "bun": ">=1.4.3" },
  "dependencies": {
    "@moku-labs/common": "0.3.11",
    "@moku-labs/core": "1.7.6",
    "@moku-labs/game": "0.15.92",
    "pixi.js": "8.22.0"
  },
  "devDependencies": {
    "@biomejs/biome": "2.4.16",
    "@moku-labs/editor": "0.10.20",
    "@types/bun": "1.4.2",
    "@vitest/coverage-istanbul": "4.0.18",
    "eslint-plugin-jsdoc": "65.1.0",
    "eslint-plugin-unicorn": "63.0.0",
    "lefthook": "2.1.1",
    "oxlint": "1.86.0",
    "sharp": "0.34.5",
    "typescript": "6.0.3",
    "vitest": "4.0.18"
  }
}
```

Init Step 4 adds `@moku-labs/ci` to `devDependencies`.

| Script | Runs |
|---|---|
| `dev` | `moku-game dev`: the game page with hot reload on `http://127.0.0.1:3000/`, no tools. It runs the scan of `keys` at start and on a save of an asset or a strings file |
| `editor` | `moku-editor --root .`: the same page with the editor's agent, plus the tools page on `/__editor/`. It runs the same keys watch |
| `keys` | `generated/assets.ts`, the compiled strings and `generated/manifest.json`, with the layers of `config.ts`. For a run with no server up: before the first typecheck, and in CI through `build` |
| `pack` | The production pack in `dist/assets` (WebP atlas pages, content-hashed names; needs `sharp`) |
| `build` | `keys --check`, then the pack and the production page in `dist/web`, `__MOKU_GAME_DEV__` defined `false` |
| `native` | One verb of `@moku-labs/native` over `config.ts`: `bun run native build ios --simulator`. Needs `native` in `config.ts` |
| `test:visual` | The headless leg of the visual tests: `tests/visual/index.ts` against `tests/visual/baselines/`. `bun run test:visual --pixels` adds the pixel leg (the last of `--pixels` and `--no-pixels` wins) |

The CI runs `lint`, `typecheck`, `test:coverage` and `build` on every push and pull request, and
`deploy` on every push to `main`. `deploy` is a placeholder until the release station picks a target.
Every `moku-game` command takes `--root <dir>` (default `.`), `--preload <path>` and `--serve-plugin
<path>`; `dev` takes `--port <n>` (`0` for a free port) and `--packed`. One more command has no script
in the template: `bunx moku-game-index --root . where <key>` prints the `file:line` of a flow, node,
scene, projection or JSX key.

## tsconfig.json

```json
{
  "compilerOptions": {
    "lib": ["ESNext", "DOM", "DOM.Iterable"],
    "target": "ESNext",
    "module": "Preserve",
    "moduleDetection": "force",
    "moduleResolution": "bundler",
    "verbatimModuleSyntax": true,
    "noEmit": true,
    "strict": true,
    "exactOptionalPropertyTypes": true,
    "noUncheckedIndexedAccess": true,
    "noImplicitOverride": true,
    "skipLibCheck": true,
    "types": ["bun"],
    "jsx": "react-jsx",
    "jsxImportSource": "@moku-labs/game",
    "paths": {
      "@core/*": ["./core/*"],
      "@shared": ["./shared/index.ts"],
      "@shared/rules": ["./shared/rules/index.ts"],
      "@features": ["./features/index.ts"],
      "@features/*": ["./features/*/index.ts"],
      "@plugins": ["./plugins/index.ts"],
      "@generated/*": ["./generated/*"],
      "@tests/*": ["./tests/*"]
    }
  },
  "include": ["**/*.ts", "**/*.tsx"],
  "exclude": ["node_modules", "dist", "dist-native", ".moku"]
}
```

The `paths` are the engine's layer aliases. Bun and the lint rules read them from here; vitest gets the
same table in its own config.

## config.ts

```ts
/**
 * @file The page of the game, as plain data: the title and the colour behind the canvas. `moku-game`
 * and the page read it; the game logic never does.
 */
import type { GameConfig } from "@moku-labs/game/app";

export default {
  page: { title: "hello-game", background: "#10161d" },
  save: "local",
  // The shared layer is scanned like a feature named `ui`: `shared/assets/font-body.fnt` is `ui.font-body`.
  assets: { layers: { shared: "ui" } }
} satisfies GameConfig;
```

| Key | Default | What |
|---|---|---|
| `page.title` | required | The page title. Never empty |
| `page.lang`, `page.background`, `page.orientation` | `"en"`, `"#000000"`, `"portrait"` | The page; the native build takes the background and the orientation too |
| `page.icons`, `page.head` | none | `{ favicon?, appleTouch? }` relative to the game; raw `<head>` tags |
| `native` | none | `{ name, identifier, icon?, targets? }`. Left out, the game has no native build |
| `system` | `[]` | `lifecycle`, `back`, `haptics`, `keepAwake`, `store`: the system plugins the page wires |
| `save` | `"memory"` | `"memory"`, `"local"` (`localStorage` under `moku-game:save`, or `<native.identifier>:save`) or `"store"` (needs `@moku-labs/system`) |
| `assets.layers` | `{}` | Asset layers by folder: `{ shared: "ui" }` becomes `--layer shared=ui` |

Plain data, no call. A value TypeScript would refuse, in a file that skips `satisfies`, stops
`moku-game` and the page with a `[game] config.…` line.

## core/state.ts and core/kit.ts

```ts
// core/state.ts
/**
 * @file The state of the game: what a save holds, what one session holds, and the new player.
 */

/**
 * The saved player.
 */
export type Player = { taps: number };

/**
 * The session: never saved.
 */
export type Session = { opened: number };

/**
 * The state of a new player.
 */
export const startingPlayer: Player = { taps: 0 };

/**
 * The session at every start.
 */
export const startingSession: Session = { opened: 0 };
```

```ts
// core/kit.ts
/**
 * @file The authoring helpers bound to the types of this game, once. Asset and bundle keys come from
 * `generated/assets.ts` and message keys from `generated/strings.ts`, so a key the game does not have
 * does not compile.
 */
import type { AssetKey, BundleKey } from "@generated/assets";
import type { Strings } from "@generated/strings";
import { defineGame } from "@moku-labs/game";
import type { Player, Session } from "./state";

export const { defineNode, defineFlow, defineFeature, projection, defineBundles, defineScene, tr } =
  defineGame<{
    player: Player;
    session: Session;
    assets: AssetKey;
    bundles: BundleKey;
    scenes: "hello";
    strings: Strings;
  }>();
```

## shared/

```ts
// shared/assets.ts
/**
 * @file The bundle of the interface, tier "boot": awaited in onStart, never unloaded. It holds the
 * body font. `config.ts` scans this layer as `ui`, the name the `text` config reads by default.
 */
import { defineBundles } from "@core/kit";

/**
 * The bundles of the shared layer. `ui` is loaded at boot and stays loaded.
 */
export const uiAssets = defineBundles({ ui: { tier: "boot" } });
```

```ts
// shared/index.ts
/**
 * @file The shared layer: one level above the features. It registers as the feature `shared`: the
 * boot bundle `ui` with the body font, and the compiled messages of the whole game. The compiler
 * writes one module per locale, so one feature registers them.
 */
import { defineFeature } from "@core/kit";
import enStrings from "@generated/strings.en";
import { uiAssets } from "./assets";

/**
 * The shared layer as a feature: the boot bundle and the messages of the whole game.
 */
export const sharedFeature = defineFeature("shared", {
  assets: uiAssets,
  strings: { en: enStrings }
});
```

## features/hello/

```ts
// features/hello/flow/home.ts
/**
 * @file Rest node `home`: the checkpoint the screen is shown on. It waits for the one button.
 */
import { defineNode } from "@core/kit";
import { type } from "@moku-labs/game";

/**
 * The rest node the Hello screen is shown on. It waits for the intent `tap`.
 */
export const home = defineNode({
  scene: "hello",
  outcomes: { tap: type() },
  rest: true,
  checkpoint: true
});
```

```ts
// features/hello/flow/tap.ts
/**
 * @file Transit node `tap`: counts one tap into the save and one into the session.
 */
import { defineNode } from "@core/kit";
import { type } from "@moku-labs/game";

/**
 * The transit node that counts one tap into the save and one into the session.
 */
export const tap = defineNode({
  outcomes: { done: type() },
  run: ({ player, session, out }) => {
    player.taps += 1;
    session.opened += 1;
    return out.done();
  }
});
```

```ts
// features/hello/views/scene.ts
/**
 * @file The Hello scene: the bundle and the screen. Every scene gets a `ui` layer on top.
 */
import { defineScene } from "@core/kit";
import { helloScreen } from "./hello-screen";

/**
 * The Hello scene: the `ui` bundle and the Hello screen.
 */
export const helloScene = defineScene("hello", {
  bundle: "ui",
  layers: {},
  projections: [helloScreen]
});
```

```tsx
// features/hello/views/hello-screen.tsx
/**
 * @file The Hello screen: a greeting, the tap counter and one button that answers the `home` gate
 * with the intent `tap`.
 */
import { projection, tr } from "@core/kit";
import type { Player } from "@core/state";

/**
 * What the screen reads of the player.
 */
export type HelloView = { taps: number };

/**
 * The Hello screen: the greeting, the tap counter and the button that answers the `home` gate.
 */
export const helloScreen = projection({
  name: "hello.screen",
  layer: "ui",
  from: (player: Player): HelloView => ({ taps: player.taps }),
  view: item => (
    <screen
      key="helloScreen"
      style={{ direction: "column", align: "center", justify: "center", gap: 48 }}
    >
      <text key="greeting" style="body" content={tr("hello.greeting")} />
      <text key="taps" style="body" content={tr("hello.taps", { n: item.taps })} />
      <button
        key="tap"
        intent="tap"
        style={{
          width: 480,
          height: 120,
          fill: 0x2f_5a_3b,
          radius: 24,
          align: "center",
          justify: "center"
        }}
      >
        <text key="tapLabel" style="body" content={tr("hello.tap")} />
      </button>
    </screen>
  )
});
```

```json
// features/hello/strings/en.json
{
  "hello.greeting": "Hello, world",
  "hello.taps": "{n, plural, one {# tap} other {# taps}}",
  "hello.tap": "Tap me"
}
```

```ts
// features/hello/index.ts
/**
 * @file Hello as a feature: its scene and its screen. Its two nodes are steps of the root flow in
 * `game.ts`.
 */
import { defineFeature } from "@core/kit";
import { helloScreen } from "./views/hello-screen";
import { helloScene } from "./views/scene";

export { home } from "./flow/home";
export { tap } from "./flow/tap";

/**
 * Hello as a feature: its scene and its screen.
 */
export const helloFeature = defineFeature("hello", {
  scenes: [helloScene],
  projections: [helloScreen]
});
```

```ts
// features/index.ts
/**
 * @file The feature barrel: what the root takes from the features. Only `index.ts` and `game.ts`
 * import it; a feature imports another feature through that feature's own door, `@features/<name>`.
 */
export { helloFeature, home, tap } from "./hello";
```

Run `bun run keys` now. It writes `generated/manifest.json` (bundle `ui`, key `ui.font-body`),
`generated/assets.ts` (`AssetKey = "ui.font-body"`, `FontKey`, `BundleKey = "ui"`, `nineSlice`),
`generated/strings.ts` (`Strings = { "hello.greeting": Record<string, never>; "hello.tap":
Record<string, never>; "hello.taps": { n: number } }`), `generated/strings.en.ts` and the pseudo-locale
`generated/strings.en-XA.ts`. Never edit them.

## game.ts and index.ts

```ts
// game.ts
/**
 * @file The root flow: home waits, tap counts, back to home. Each step is a node of a feature,
 * taken from the `@features` barrel; `index.ts` composes the game from it.
 */
import { defineFlow } from "@core/kit";
import { home, tap } from "@features";

/**
 * The root flow of the game: `home` waits, `tap` counts, then back to `home`.
 */
export const mainFlow = defineFlow("main", {
  nodes: { home, tap },
  start: "home",
  edges: {
    home: { tap: "tap" },
    tap: { done: "home" }
  }
});
```

```ts
// index.ts
/**
 * @file The game as one data object: the root flow, where a new player and a session start, the
 * shared layer and the features. `game.screen()` composes the engine's screen set and all of it;
 * `game.headless()` the logic only. The seams (clock, save, manifest) come from the caller: a test,
 * or the page `moku-game` writes.
 */
import { startingPlayer, startingSession } from "@core/state";
import { helloFeature } from "@features";
import { defineGameApp } from "@moku-labs/game/app";
import { sharedFeature } from "@shared";
import { mainFlow } from "./game";

export default defineGameApp({
  flow: mainFlow,
  safeNode: "home",
  player: startingPlayer,
  session: startingSession,
  shared: sharedFeature,
  features: [helloFeature]
});
```

`defineGameApp` creates no app. It returns `{ headless(seams?), screen(seams?) }`; each call gives a
fresh app, not started, with a `fakeClock(startMoment)` and a fresh `memory()` save unless a seam passes
one. The game never calls `flow.run()`: the page runs the graph after `app.start()`, and a test hands the
app to `createHeadless`. `pluginConfigs` takes every plugin config but the keys the shell owns
(`model.initialPlayer`, `flow.mainFlow`, `renderer.mount`, `assets.manifest`, all of `clock` and
`platform`, and the rest in `plugin-index.md`): such a key is a compile error. Other keys of the
definition: `referenceLong` (1920), `seed` (42), `plugins` (the game's own, after the features),
`headless: { features?, plugins? }`. Since 0.14.10 `game.headless()` composes the logic of `features`
when `headless.features` is left out, as here; `headless: { features: [] }` composes none.

## tests/

```ts
// tests/scenarios/ready.ts
/**
 * @file The prepared save `?player=ready`: three taps already counted. An e2e script, a visual test
 * or the editor starts here instead of tapping its way.
 */
import type { Player } from "@core/state";
import type { Scenario } from "@moku-labs/game/app";

/**
 * The counter reads 3.
 */
const ready: Scenario<Player> = () => ({ player: { taps: 3 } });

export default ready;
```

The dev page lists `tests/scenarios/*.ts` by file stem: `http://127.0.0.1:3000/?player=ready` opens on
a fresh memory save with the counter at 3. A scenario gets the device time (`now`), so a timer can be due
already. A production build carries no scenario.

```ts
// tests/integration/hello.test.ts
/**
 * @file The game plays without a screen: three taps count three taps, and the scenario `ready`
 * starts at three.
 */
import type { Flow } from "@moku-labs/game";
import { startMoment } from "@moku-labs/game/app";
import { createHeadless } from "@moku-labs/game/testing";
import { expect, it } from "vitest";
import game from "../../index";
import ready from "../scenarios/ready";

const tapOnce: Flow.RouteStep = { at: "home", intent: "tap" };

it("counts taps headless", async () => {
  const { app } = game.headless();
  const run = await createHeadless(app);

  const state = await run.walk([tapOnce, tapOnce, tapOnce]);

  expect(state.path).toBe("home");
  expect(app.model.store.snapshot().player).toEqual({ taps: 3 });
  expect(app.model.store.snapshot().session).toEqual({ opened: 3 });

  await run.stop();
});

it("starts from the scenario ready", async () => {
  const { app } = game.headless({ player: ready(startMoment).player });
  const run = await createHeadless(app);

  await run.walk([tapOnce]);

  expect(app.model.store.snapshot().player).toEqual({ taps: 4 });

  await run.stop();
});
```

`game.screen()` runs in plain Bun too: without a `renderer.mount` the renderer is inert. A test passes
`{ manifest, io }` when it needs the assets.

## tests/visual/

Since game 0.12 the bin runs the visual tests, so a game writes no runner.

```ts
// tests/visual/home.visual.ts
/**
 * @file Visual test: Home at rest with the counter at 3, then one tap.
 */

import { startingSession } from "@core/state";
import { startMoment } from "@moku-labs/game/app";
import { defineVisualTest } from "@moku-labs/game/visual";
import ready from "../scenarios/ready";

export const home = defineVisualTest("home", {
  start: { player: ready(startMoment).player, session: startingSession, checkpoint: "home" },
  steps: [{ checkpoint: "rest" }, { tap: { key: "tap" } }, { checkpoint: "tapped" }]
});
```

```ts
// tests/visual/index.ts
/**
 * @file The visual tests as `moku-game visual` reads them: the app of the headless leg and the tests.
 */
import game from "../../index";
import { home } from "./home.visual";

export default { app: { app: () => game.screen().app }, tests: [home] };
```

```sh
bun run test:visual                      # the headless leg: state.json and describe.json per checkpoint
bun run test:visual --pixels             # also the pixel leg: screen.webp, in Chrome
bun run test:visual --update --only home # rewrite the baselines of one test, for an intended change
```

- The first run writes `tests/visual/baselines/home/{rest,tapped}/state.json` and `describe.json`, and
  prints `✓ home/rest: state written · describe written · pixels skipped`. The next run compares:
  `state same · describe same`. Exit 1 when a checkpoint differs. Init runs it twice and commits the
  baselines.
- `start` takes the `session` too. Without it the tap node adds to `undefined`.
- The default export is `{ app: { app }, tests }`. A bare app factory is refused.
- `index.ts` passes `moku-game/test-suffix`; a helper of another name goes to `tests/helpers/`.
- The script passes `--no-pixels`, so it is green on any machine. Plain `moku-game visual` on a Mac runs
  the pixel leg too and stops without the optional peer: `[game] The pixel leg needs playwright-core.`
  For pixels: `bun add --exact -d playwright-core`, a browser (`bunx playwright-core install chromium`,
  or the system Chrome), then `bun run test:visual --pixels`. The command writes its own page into
  `.moku/visual/` and serves it on a free port, so it runs while `bun run editor` is up. No CI job runs
  pixels.
- `game.screen()` with no seam measures text at 0.6 em and warns `text: the font is not loaded`, so
  `describe.json` is stable but not the page's layout. A game that needs the real numbers passes the
  parsed `generated/manifest.json` and a file seam: `game.screen({ manifest, io })`. The engine's own fixture
  builds that seam in `tests/integration/mini-helpers.ts`; it is not in the npm package.

## Run it

```sh
bun run keys             # generated/*, the dev manifest included
bun run test             # headless, plain Bun
bun run typecheck
bun run lint             # biome + oxlint, the eleven engine rules included
bun run test:visual      # twice at init: "written", then "same"; commit tests/visual/baselines/
bun run build            # keys --check, the pack and dist/web
bun run dev              # the game alone: http://127.0.0.1:3000/
bun run editor           # Game http://127.0.0.1:3000/  Tools http://127.0.0.1:3000/__editor/
bunx moku-game-index --root . --check    # 14 files, 12 keys: 0 broken, 0 in conflict, 0 unresolved
```

`moku-game dev` writes the dev page into `.moku/` (`index.html`, `script.ts`, `dev.ts`, `main.ts`, `bunfig.toml`,
`assets-stamp.ts`), scans the keys, runs Bun again under that bunfig, prints `› engine <id>` and the bound URL on its own line.
While it or the editor runs, a save of an asset or of a `strings/<locale>.json` is scanned again and the
log prints `› keys: <path>`: a changed string swaps in the page, an asset saved with new bytes swaps, a new
or removed asset reloads the page. `/` is the page,
`/manifest.json` the dev manifest `generated/manifest.json`, any other path a file of the game; dot folders and `node_modules` answer
404. The page sets `globalThis.game`, `globalThis.doors` and, under the editor, `globalThis.editor`.

On the page, tap the button: the counter text changes on the next commit, and with `save: "local"` it
survives a reload. In the tools page, State shows `player.taps`, Flow shows `home → tap → home`,
Console shows the log. Save a view file (for example the button `fill` in `hello-screen.tsx`): the
engine's hot plugin swaps it in the running page, same state, same node. A save of a node, of
`core/state.ts` or of a feature `index.ts` reloads the page instead, and the editor restores the state.
`bun run build` keeps no editor, scenario, `.dev` module or `/control` code in `dist/web`. The editor
prints `files:project-on {"files":14,"keys":12,…}` at the start; `files:project-off` means TypeScript 7.
See `editor.md`.

## Next steps a real game adds

- `core/tables.ts` and `rules/` in a feature or in `shared/rules/` (pure functions, L4); one file per node
  under `features/<f>/flow/`, sub-flows there too. The root flow in `game.ts` takes them from `@features`.
- `features/<f>/styles/` with `defineStyle` and `defineTextStyles`; the kit gets
  `textStyles: "body" | "digits" | "ui.title"`.
- A HUD number without a message: `component("Counter", { value: 0 })` and
  `<text bind={bind(Counter, "value")} components={[Counter({ value: hud.coins })]} />`; a timer is
  `bind(Countdown, "left", { format: "mm:ss" })` with `components={[Countdown({ until: player.opensAt })]}`.
- The game's own plugins in `plugins/<p>/`, listed in `plugins` of `index.ts`. An exit plugin answers a
  node's `fx({ kind: "exit" })` with `ctx.require(platformPlugin).exit()`.
- Native and the phone: `native` and `system` in `config.ts`, then `bun run native build ios --simulator`
  (see `device.md`). No `platform-bridge.ts`, no `native.ts`: the engine page builds the shell.
- One `tests/visual/<screen>.visual.ts` per screen or popup worth a picture, listed in `tests/visual/index.ts`.
- Particle textures in `shared/assets/fx/` or `features/<f>/assets/fx/`: the packer puts everything under
  an `fx` folder on one atlas page (game 0.12). A system that plays an animation uses
  `res(AnimPlayer).play(animation, slots)`.
- A `recover` on the safe node (`home` here) once the game has more than one screen: it writes the
  session back to what `home` draws when the runner gave up on a transition (game 0.14.2).
- `pluginConfigs: { flow: { holdMs: <ms> } }` when a tap during a transit animation should count: above
  the longest such animation (game 0.14.2).
- A `guide` on a rest node for a tutorial step, with a `target` that shows: a guide locks input outside its window (game 0.15.52).
- `leave` on a scene, or `pluginConfigs.scenes.leave`, when the default veil of a live switch is not the game's look (game 0.15.40).
- `warm` on a projection for a sheet that must open in the frame after the tap (game 0.15.47).
- `page.boot` in `config.ts` for a picture before the first scene (game 0.15.58).
- `moku-game build --debug` and the editor's Mission control to measure on a phone (`device.md`).
- A `.dev.ts` module with `defineSource` / `defineCommand` for the game's own cheats. The editor's page
  imports every `**/*.dev.ts` on its own; `moku-game build` imports none.
