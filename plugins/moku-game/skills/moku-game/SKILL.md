---
name: moku-game
description: >
  Moku Game patterns: the 2D puzzle game engine (@moku-labs/game) on PixiJS v8, a standalone
  @moku-labs/core framework. The game is a graph of small nodes and edge tables; state commits only
  on edges; the screen is a JSX projection of committed state; time is `now` and randomness is a saved
  `rng` stream. Plus @moku-labs/editor, the dev tools that read and drive a running game. Triggers on:
  "moku game", "@moku-labs/game", "@moku-labs/editor", "moku-editor", "defineGame", "defineNode",
  "defineFlow", "defineFeature", "createHeadless", "flow.gate.answer", "moku puzzle game", "moku pixi",
  "game doors inspect control", "__MOKU_GAME_DEV__", "defineGameApp", "moku-game dev", "moku-game build",
  "moku-game keys", "moku-game visual", "moku-game-index", "config.ts GameConfig", "moku editor tools page",
  "game folder structure", "where does this file go in a game",
  "playtest a moku game", or building a game in a Moku project whose `.planning/moku.md` says `type: game`.
---

# Moku Game Patterns

> **Synced to `@moku-labs/game@0.15.92`** and **`@moku-labs/editor@0.10.20`**: the game shell (`defineGameApp`,
> `config.ts`, the bin `moku-game` with `visual`), the eleven lint rules, `moku-editor --root .` and
> `moku-editor e2e`, and the plugin catalog here and in `plugin-index.md`. Both need Bun ≥1.4.2. The editor
> peers on game `>=0.15.0`. Both take `@moku-labs/core ^1.7.1` +
> `@moku-labs/common ^0.3.4` as peers. The 18 game
> plugins, every API, event and config field are in [`references/plugin-index.md`](references/plugin-index.md).
> The minimal screen game is [`references/hello-world.md`](references/hello-world.md). How Claude drives
> the editor is [`references/editor.md`](references/editor.md). The simulator and device loop is
> [`references/device.md`](references/device.md). Both packages change fast: when an API here looks
> stale, read `node_modules/@moku-labs/game/llms.txt` of the project: the game package ships it since
> 0.4.0 and it matches the installed version. The editor ships `llms.txt` and `llms-full.txt` since 0.1.0. Registered in the framework registry (`frameworks[game]`): load the `moku:moku-core`
> skill with the Skill tool and read `references/moku-frameworks.md` under the base directory it prints.

## Current Project State

Nothing is read for you at load time. Read `package.json` and see whether `@moku-labs/game` and
`@moku-labs/editor` are dependencies of the project.

## What it is

`@moku-labs/game` is a **standalone Moku framework on `@moku-labs/core`**, a sibling of `@moku-labs/web`,
`@moku-labs/worker` and `@moku-labs/room`, not built on them. It is a **2D puzzle engine**: the game is a
graph of small nodes and edge tables, one node is active at a time, state commits only on an edge, and
the screen is a projection of committed state. The same game plays to the end in plain Bun with no
screen. It ships no genre rules: a game brings its own pure rule functions.

`@moku-labs/editor` is the **dev tools** package for it: an agent on the game page, a Bun server, and a
tools page with six workspaces (Flow, Game, Render, State, Files, Console; Render is Mission control, which
also reads a phone). It reaches the game only
through the two doors `@moku-labs/game/inspect` and `@moku-labs/game/control`. It is a dev dependency,
nothing of it ships in a production build. A debug build (`moku-game build --debug`) carries the agent on
purpose, and is never shipped.

You `createApp` **from the game**: `createApp`, `createPlugin` and every helper come from `@moku-labs/game`.

## Stack

| Layer | Technology |
|-------|-----------|
| Framework | `@moku-labs/game` 0.15.92. Entries: `.` (engine), `./app` (`defineGameApp`, `startMoment`, the types of `index.ts` and `config.ts`), `./app/page` (`startPage`, the page `moku-game` writes), `./app/system` (`systemShellOf`, `fromSystem`, `storeSave`, `createSystemApp`), `./cli` (`runCli`, `preparePage`, `watchKeys`, `watchEngine`), `./lint` (the oxlint JS plugin `moku-game`), `./testing` (headless tests, Node and Bun), `./visual` (visual tests), `./assets` (key scanner, string compiler, packer), `./inspect` (read a running game, safe in production), `./control` (drive a dev build), `./hot` (the dev hot-swap plugin), `./project` (the project index), `./fonts/*` (the MSDF body font and its licence), `./jsx-runtime` + `./jsx-dev-runtime` (never imported by hand). Bins `moku-game` (dev, build, native, keys, pack, visual), `moku-game-index` (the project index) and `moku-game-assets` (a game without `config.ts`). Ships `llms.txt` |
| Built on | `@moku-labs/core ^1.7.1` + `@moku-labs/common ^0.3.4` (peer deps since 0.4.3, Bun installs them: kernel, `ctx.log`, `ctx.env`) |
| Rendering | `pixi.js ^8.22.0` **peer dependency** (since 0.14.13), loaded lazily with `import()`. WebGPU first, Pixi's WebGL fallback. No DOM, no React: screens are JSX laid out by `yoga-layout` (bundled, lazy) |
| Dev tools | `@moku-labs/editor` 0.10.20 (dev dep, peer game `>=0.15.0`). `moku-editor --root .` asks the engine for the dev page with the agent `@moku-labs/editor/agent/page` on it and runs the engine's keys watch; tools page prebuilt; `moku-editor mcp` for Claude Code; `moku-editor e2e` for a game's editor Playwright specs; `moku-editor perf` for logs from a phone |
| Optional peers | `sharp` (asset pack: `moku-game build` and `pack`), `playwright-core` (pixel leg of visual tests), `typescript` (the project index; 6.x, the JS API), `@moku-labs/system` (the system shell, the store save), `@moku-labs/native` (`moku-game native`) |
| Native | `config.ts` names `native` and `system`; `moku-game native build ios` runs `@moku-labs/native` (Tauri 2) over it, and the page wires `@moku-labs/system`. The game imports neither. See `references/device.md` |
| Package manager | Bun only. ESM only, `"sideEffects"` lists the root entry only (since 0.13.2), no CJS |
| Engines | node ≥24, bun ≥1.4.2 (game since 0.14.0, editor since 0.10.0). TypeScript strict with `exactOptionalPropertyTypes` and `noUncheckedIndexedAccess` |

`tsconfig.json` of a game sets `"jsx": "react-jsx"` and `"jsxImportSource": "@moku-labs/game"`.

## A game that moves to 0.15

The minor came with 0.14.13 and 0.15.4. 0.15.0 itself only moved the number. A game on 0.14 acts on these:

| Change | Since | What to do |
|---|---|---|
| Peer `pixi.js ^8.22.0` | 0.14.13 | Bump it. The editor needs game `>=0.15.0` |
| `systemsRun`, `ecs.hold`, `ecs.isActive` are gone | 0.15.4 | Delete `systemsRun`. A system with a `query` does not run while a term has no entity: move work done outside its rows (a cleanup, a budget, a press that ends) to a system with `query: []`, or reset on `ctx.resumed` |
| A guide locks input outside its window | 0.15.52 | Give every `guide` a `target` that shows, or `blocked: { intent }` that the node accepts. No target locks every press and a step can wait forever. Draw `hand`, `text`, `highlight` yourself in an `<anchor>`: the engine never drew them |
| A guide owns Back | 0.15.56 | On a guided step Back does not exit. Allow `back` in the guide if it should |
| The scene veil | 0.15.40, 0.15.46 | Every live switch dims the scene it leaves and fades in over 50 ms. Keep the look, or set `leave: false` on a scene or `pluginConfigs.scenes.leave` |
| A live switch builds aside | 0.15.29 | `scenes.current()` answers the old scene and `ui.find` finds nothing of the new one until the swap. `scenes:changed` comes at the swap. A fast walk and a headless app mount as before |
| `NodeFx` is generic | 0.14.13 | A hand-made `vi.fn` spy no longer fits: use `fakeFx` |
| Input and draw order | 0.14.13 | A finger with no gesture gives way to the next finger. The `ui` layer sorts by `Order`: follow it if a game reads `Order` or sorts ui roots |
| Reserved names | 0.14.13 | The plugin `debug`, the component `OverlayLevel`, the resource `Now` |
| Exact tests | 0.14.13 | A `toEqual` on `stats()` or `snapshot().resources` adds the new fields (`textureMbSplit`, `Pointer.id`, `Now`). `ecs.snapshot()` returns copies |

## Idiomatic layout of a game

A game is a folder at the project root, the way the engine's fixture `tests/fixtures/mini-game/` and the
reference game `merge-game` (moku-labs/demos) are. No `src/`, no `web/`, no `bunfig.toml`: the bin
`moku-game` writes the page into `.moku/`, and every command takes `--root .`.

```
index.ts                  export default defineGameApp({ ... }): the game as one data object
config.ts                 export default { page, native?, system?, save?, assets? } satisfies GameConfig
game.ts                   the root flow only, its nodes taken from the @features barrel
core/
  state.ts                Player and Session types, startingPlayer, startingSession
  kit.ts                  the one defineGame<…>() call; exports defineNode, defineFlow, projection, tr, …
  tables.ts               balance data as plain objects
shared/                   the shared layer: index.ts (the feature "shared"), assets/, strings/, views/, rules/
features/index.ts         the barrel: only index.ts and game.ts import it
features/<f>/<sub>/       a sub-feature, since 0.14.13: its own door, and assets/, assets.ts or strings/
features/<f>/
  index.ts                the door: defineFeature("<f>", { scenes, projections, … }) and the public nodes
  flow/                   one file per node, sub-flows
  rules/                  pure functions (state, input, tables) => result
  views/                  projections and components (JSX), the scene
  styles/  motion/  world/  assets/  strings/<locale>.json
plugins/                  the game's own plugins, listed in `plugins` of index.ts
generated/                written by `bun run keys`, and again by `dev` and the editor on save: assets.ts,
                          strings.ts, strings.<locale>.ts, manifest.json (dev serves it on /manifest.json)
tests/
  scenarios/<name>.ts     the prepared saves of ?player=<name>; a test starts from them too
  integration/*.test.ts   whole-game headless tests
  visual/index.ts         what `moku-game visual` reads; *.visual.ts beside it; baselines/ holds the results
  e2e/*.e2e.ts  editor/*.editor.ts  helpers/
.moku/                    what moku-game and moku-editor write; git-ignored
dist/assets/  dist/web/  dist-native/     the pack, the web build, the native apps; git-ignored
```

What goes where:

| You add | It goes in | Then |
|---|---|---|
| A field of the save or of the session | `core/state.ts` (`Player`, `Session`, the starting values) | A save that is already out needs `pluginConfigs.model.schemaVersion` and `migrations` in `index.ts` |
| A balance number, a table | `core/tables.ts`, plain objects | |
| A helper every feature needs | `core/kit.ts` only for the `defineGame` call; pure helpers in `shared/rules/` | |
| A step of the game | One node per file in `features/<f>/flow/`, exported from the feature's `index.ts`, wired in `game.ts` (or in a sub-flow in the same `flow/` folder) | |
| A rule (can this merge, what does a roll give) | `features/<f>/rules/`, or `shared/rules/` when two features need it. Pure: no engine import, no clock, no random | |
| A screen, a popup, a component | `features/<f>/views/*.tsx`; the scene in `views/scene.ts`; listed in `defineFeature` | |
| A style, a text style, tokens | `features/<f>/styles/` (`defineStyle`, `defineTextStyles`), or `shared/styles/` | |
| An animation, a motion | `features/<f>/motion/` | |
| ECS components, systems, board projections, board layout | `features/<f>/world/{components,systems,projections,layout}/` | |
| A picture, a font, a sound | `features/<f>/assets/`, or `shared/assets/` for the whole game. By kind in folders once past about 8 files | `bun run keys`, unless `dev` or the editor runs |
| A string | `features/<f>/strings/<locale>.json`, or `shared/strings/` | `bun run keys`, unless `dev` or the editor runs |
| A game plugin (exit, analytics, a save bridge) | `plugins/<p>/`, exported from `plugins/index.ts`, listed in `plugins` of `index.ts` | |
| A cheat, a dev source or command | `<name>.dev.ts` next to what it drives | The editor's page imports it; `moku-game build` does not |
| The page title, colours, icons, native app, system plugins, where the save lives | `config.ts` | |
| A plugin config (fonts, audio buses, renderer background) | `pluginConfigs` of `index.ts` | |
| A prepared save | `tests/scenarios/<name>.ts` | `?player=<name>` on the dev page |

A game never writes: `web/`, an HTML page, a dev server, `bunfig.toml`, `native.ts`,
`platform-bridge.ts`, a `createApp` call, anything under `.moku/` or `generated/`.

Rules of the layout: core ← shared ← features ← `game.ts`, and plugins import core and shared
(`moku-game/layer-imports`). Another feature is imported through its door, `@features/<f>`
(`moku-game/feature-door`). The tsconfig `paths` are `@core/*`, `@shared`, `@shared/rules`, `@features`,
`@features/*`, `@plugins`, `@generated/*`, `@tests/*`. `rules/` import only their siblings (L4). Nodes
import the kit, never `pixi.js`. Asset keys are typed from `generated/assets.ts` (`AssetKey`,
`BundleKey`, `FontKey`, `AudioKey`, `nineSlice`), never spelled as plain strings elsewhere. A game on the
older flat layout (`kit.ts`, `nodes/`, `flows/` at the root) still lints: the layout rules skip files
outside the layers.

## defineGameApp shape

```ts
// index.ts
import { startingPlayer, startingSession } from "@core/state";
import { boardFeature, homeFeature, hudFeature } from "@features";
import { defineGameApp } from "@moku-labs/game/app";
import { exitPlugin } from "@plugins";
import { sharedFeature } from "@shared";
import { mainFlow } from "./game";

export default defineGameApp({
  flow: mainFlow,
  safeNode: "home",
  player: startingPlayer,
  session: startingSession,
  referenceLong: 1920,
  shared: sharedFeature,
  features: [homeFeature, boardFeature, hudFeature],
  plugins: [exitPlugin],
  headless: { features: [boardFeature] },
  pluginConfigs: { text: { fonts: { body: "ui.font-body", digits: "ui.font-display" } } }
});
```

- `defineGameApp` creates no app. It returns `{ headless(seams?), screen(seams?) }`; each call gives a
  fresh app, not started, and `{ app, clock, provider }`. Every type comes from the object.
- `game.screen()` composes the five logic plugins (`time`, `lifecycle`, `model`, `clock`, `flow`), the
  nine of `screen` (`world`, `renderer`, `input`, `assets`, `scenes`, `anim`, `i18n`, `text`, `ui`),
  `audio`, `effects`, `platform`, then `shared`, the features with their sub-features and the game's plugins.
  The plugin `debug` is always there, and its name is reserved.
  `game.headless()` composes the logic plugins, `logicOnly` of `headless.features`, then
  `headless.plugins`. Since 0.14.10 `headless.features` left out takes `features`; `headless: { features:
  [] }` composes none. `shared` and `plugins` are never taken by default.
- Seams of both: `seed`, `clock`, `provider`, `player`, `session`. Screen only: `manifest`, `io`,
  `platform`, `keepAwake`, `audio`, `renderer`. Defaults: `fakeClock(startMoment)` (`1_000_000`), a fresh
  `memory()` save, seed 42. Without a `renderer.mount` the renderer is inert, so `game.screen()` runs in
  plain Bun too.
- The shell owns some plugin configs, so they are not in the type of `pluginConfigs`: `model`
  `playerProvider`, `initialPlayer`, `initialSession`, `seed`; all of `clock` and `platform`; `flow`
  `mainFlow`, `safeNode`; `renderer.mount`; `assets` `manifest`, `io`; `audio.context`. Such a key is a
  compile error.
- The game never calls `flow.run()`. The page runs the graph after `app.start()`; a test hands the app to
  `createHeadless`. The screen answers with `app.flow.gate.answer({ intent, payload })`.
- An exit plugin answers a node's `fx({ kind: "exit" })` with `ctx.require(platformPlugin).exit()`. On the
  web page without a provider it does nothing.
- `log` and `env` from `@moku-labs/common` are on every context (`ctx.log`, `ctx.env`).

```ts
// config.ts: plain data, no call
import type { GameConfig } from "@moku-labs/game/app";

export default {
  page: { title: "Timber Town", lang: "en", background: "#10161d", orientation: "portrait" },
  native: { name: "Timber Town", identifier: "com.example.timber", icon: "assets/icon.png" },
  system: ["lifecycle", "back", "haptics", "keepAwake"],
  save: "local",
  assets: { layers: { shared: "ui" } }
} satisfies GameConfig;
```

| Command | What |
|---|---|
| `moku-game dev [--port 3000] [--packed]` | Writes `.moku/{index.html,dev.ts,main.ts,bunfig.toml,assets-stamp.ts}` and serves the page with hot reload on `127.0.0.1`. `--port 0` takes a free port. Since 0.13.1 it runs the scan of `keys` at start and on a save of an asset or a strings file, and prints `› keys: <path>`. `--packed` watches nothing |
| `moku-game build [--out dist/web]` | Packs the assets, bundles the page minified with `__MOKU_GAME_DEV__` defined `false`. No scenario, no agent, no `.dev` module, no `/control`. A page that carries the editor's agent fails the build |
| `moku-game build --debug[=read] [--editor host:port]` | A debug page for a phone, never shipped: the release page plus the editor's agent and the `.dev` modules. Needs `@moku-labs/editor` in the game. `=read` runs read and cosmetic commands only |
| `moku-game keys [--check]` | `generated/assets.ts`, the compiled strings, `generated/manifest.json`. For a run without the dev server; `--check` for CI |
| `moku-game pack [--no-cache]` | The production pack in `dist/assets` (needs `sharp`) |
| `moku-game native build <target> [--simulator] [--debug]`, `native dev`, `native doctor`, `native clean` | One verb of `@moku-labs/native` over `config.ts`; the Tauri project in `.moku/tauri`, the apps in `dist-native`. `--debug` builds an app beside the store app, on Android and on iOS (0.15.87) |
| `moku-game native build <ios\|android> --store --build-number <n> [--dev]` | A store build (0.15.85): an `.aab` or an `.ipa`. Needs `native.signing` in `config.ts`. Every problem is reported before anything compiles. `--dev` builds the store-signed test app of `native.dev` |
| `moku-game visual [--update] [--only <name>] [--no-pixels \| --pixels] [--webgl] [--dir <path>] [--tests <file>] [--url <url>]` | Since 0.12. Runs the visual tests of `tests/visual/index.ts` against `tests/visual/baselines/`. Headless everywhere, pixels on a Mac. Exit 1 when a checkpoint differs |
| `moku-game help` | The usage text |

Every command takes `--root <dir>`, `--preload <path>` and `--serve-plugin <path>`. The page
`startPage(game, config, options)` sets `globalThis.game`, `globalThis.system` and `globalThis.doors`,
and `?player=<name>` starts from `tests/scenarios/<name>.ts` on a fresh memory save. `?renderer=webgl`
asks Pixi for WebGL. The exit code is 0 on success, else 1 with a `[game] …` line. Every flag and its
default is in `plugin-index.md` "Game shell". The whole shell is `docs/shell.md` of the engine.

## From zero to a running game

`moku:init` does this for `type: game`; `references/hello-world.md` has every file. The order matters:

1. Write `package.json` with the scripts (`dev`, `editor`, `keys`, `pack`, `build`, `native`, `lint`,
   `typecheck`, `test`, `test:coverage`, `test:visual`). No `bunfig.toml`.
2. Install with exact pins: `bun add --exact @moku-labs/game@0.15.92 pixi.js@8.22.0 @moku-labs/core@1.7.6
   @moku-labs/common@0.3.11`, then `bun add --exact -d @moku-labs/editor@0.10.20 sharp@0.34.5` and the
   tooling set. TypeScript `6.0.3`.
3. Write the tooling files a game changes: `tsconfig.json` (`jsx`, `jsxImportSource`, the layer `paths`),
   `vitest.config.ts` (the same aliases), `biome.json`, `.oxlintrc.json` (the eleven `moku-game/*` rules),
   `lefthook.yml` (light: format and lint on commit, typecheck and keys on push), `.gitignore` with `.moku`,
   `dist-native` and the pixel run's `screen*.actual*.webp` / `screen*.diff*.webp`, and `.gitattributes`
   that puts the baseline pictures `tests/visual/baselines/**/screen*.webp` in Git LFS (`git lfs install --local`,
   never global); art, sound and fonts stay in plain git.
4. Copy the body font into `shared/assets/` and its licence beside the folder.
5. Write `config.ts`, `core/`, `shared/`, `features/`, `game.ts`, `index.ts`, `tests/`.
6. `bun run keys`. It writes `generated/`, the dev manifest `generated/manifest.json` included; nothing typechecks before it.
7. `bun run typecheck`, `bun run lint`, `bun run test`, `bun run build`, and `bun run test:visual` twice:
   the first run writes `tests/visual/baselines/`, the second says `same`. Commit the baselines.
8. `bun run editor` and look at the game. A game is not ready until someone has seen it draw.

The daily loop: `bun run editor` (or `bun run dev` for the page alone), save a view file and watch it
swap, `bun run test` before a commit. While the editor or `dev` runs, a saved asset or string is scanned
by itself. With no server up, run `bun run keys` after a new asset or string: the typecheck and `build`
read `generated/`.

## defineGame and the authoring helpers

`defineNode` and `defineFlow` are **not root exports**. They come from one `defineGame<Types>()` call in
`core/kit.ts`, typed by the game's `player`, `session`, `assets`, `bundles`, `scenes`, `strings`, `textStyles`
and `emitters`. A texture key, a bundle, a message key or a style the game does not have does not compile.

```ts
// core/kit.ts
import type { AssetKey, BundleKey } from "@generated/assets";
import type { Strings } from "@generated/strings";
import { defineGame } from "@moku-labs/game";
import type { Player, Session } from "./state";

export const { defineNode, defineFlow, defineFeature, projection, sprite, Sprite, NineSlice, defineBundles,
  load, defineScene, defineAnimation, tr, label, defineTextStyles, defineComponent, defineStyle, defineTokens,
  popup, music, Frames, defineEmitter, Emitter } = defineGame<{
  player: Player; session: Session; assets: AssetKey; bundles: BundleKey;
  scenes: "home" | "board"; strings: Strings; textStyles: "body" | "digits" | "ui.title";
}>();
```

| Term | Shape |
|---|---|
| Node | `defineNode({ input?, outcomes, rest?, over?, checkpoint?, barrier?, inbox?, scene?, recover?, guide?, run })`. `run` gets `{ input, player, session, rng, fx, out, signal, now }` and returns `out.<outcome>(payload)` |
| Rest node | `rest: true`, the graph waits. A gate answer whose `intent` is an outcome name, or an inbox event, ends it. `checkpoint: true` compacts the journal; `safeNode` points at one. `recover: ({ player, session, rng, fx, signal, now }) => { … }` (since 0.14.2) runs only when the runner gave up on a transition and enters this node as `safeNode`: it writes the drafts so the safe node can draw itself, and that commits as one edge with `outcome: "recover"`. So the safe node stays a pure wait. On a node that is not `safeNode` it is a warning, on a transit node an error |
| Guide | `guide: ({ player, session }) => GuideOptions \| undefined` on a node (0.15.52): the tutorial step derived from committed state, again after a commit and after a restore, lifted on leaving. `GuideOptions`: `allow`, `target` (a `{ projection, key }` or a list), `pad`, `veil` (`{ color, alpha }` or `false`), `blocked`. Input is locked outside the window and a press the narrow refuses answers `blocked`. `await fx(guide(...))` still works with the same options |
| Flow | `defineFlow(id, { nodes, start, edges, input?, outcomes? })`. One edge per outcome of every node; the compiler checks the table. A flow with `outcomes` is a node of another flow; `exit("name")` leaves it; `to("node", map)` adapts a payload; `slot("name")` is an extension point; `slot("name", { shop: type<{ tab: string }>() })` (0.15.41) declares outcomes, each with its own edge, and a contribution that exits one leaves the slot at once. Build it with `contribution(slot, { flow, order, when? })` |
| Feature | `defineFeature(name, { nodes?, flows?, contribute?, projections?, scenes?, assets?, animations?, ui?, strings?, textStyles?, textFormats?, emitters?, filters?, features? })`. An ordinary plugin. `feature.logicOnly` for headless tests. A feature name is never a flow id or an engine plugin name. `features` lists sub-features in folders of their own (0.14.13); `index.ts` lists the parent only |
| System | `system({ ..., query, scenes? })`. A system with a `query` does not run while a term has no entity (0.15.4); `query: []` always runs. `scenes: ["board"]` limits it to mounted or leaving scenes. `ctx.resumed` is true on the first run after a skip. `res(Now).now` is the frame's moment |
| Effect | `await fx(descriptor)` for awaited effects (`schedule`, `guide`, `popup`, `play`, `sfx`, `music`, `load`, `ready`), typed by the descriptor; `defineEffect` declares a game's own; `fx.start(descriptor)` (since 0.14.10) starts one now and does not wait: write it in place of `void fx(...)`. It refuses a descriptor with `answers` and a `guide`, and a failure is the log entry `flow:fx-start-failed`, never a failed node. `fx.emit(hint(kind, payload))` for cosmetic ones, released after the commit. A `cosmetic` descriptor (`sfx`, `play`, `haptic`, `music`) that fails resolves `undefined` and since 0.14.12 writes the warn entry `flow:fx-cosmetic-failed`. In fast mode effects answer at once |
| Projection | `projection({ name, layer, from: player => item(s), view: item => JSX, warm?, initialOnly? })`. `ui` reconciles the JSX into entities and lays them out with Yoga. `warm: (player, session) => item` (0.15.47) keeps a window built and hidden, so it opens in the frame after the tap. `initialOnly: [[Shape, ["sweep"]]]` (0.15.37) leaves those fields to another writer |
| Tags | `screen`, `layer`, `row`, `column`, `stack`, `spacer`, `panel`, `image`, `icon`, `text`, `button`, `scroll`, `input`, `anchor`. Every tag takes a `key` and `components` |
| Anchor | `<anchor key="window" to={{ projection: "board.strip", key: "seat0" }} pad={4}>` (0.15.48) sits on another element's drawn rect and follows it; with no target shown it is at alpha 0 and takes no tap. `app.ui.rectOf(target)` answers that rect, `undefined` when none is shown |
| Draw a sprite | Put `apple.png` in `features/fruit/assets/`, run `bun run keys`, then `<image key="apple" texture="fruit.apple" fit="contain" style={{ width: 160, height: 160 }} />`. `texture` is a typed `AssetKey`; an unknown key does not compile. `fit` is `"contain"` (default), `"cover"` or `"fill"`. A `name{nine=l,t,r,b}.png` file draws as a nine-slice panel |
| Bound text | `<text bind={bind(Counter, "value")} components={[Counter({ value })]} />` shows a numeric field of a component on the same entity; formats `int`, `mm:ss`, `h:mm:ss`, `duration`, or a game's own from `defineTextFormats` (0.15.88), named under the feature's `textFormats` (`bind(C, "f", { format })`). `Countdown({ until })` with `bind(Countdown, "left", { format: "mm:ss" })` counts down to a `clock` moment. `motion={{ change: { Counter: roll } }}` rolls the number. A literal `{ component, field }` bind is gone since 0.4.0 |
| Long list | `<scroll rows={n} rowHeight={80} overscan={5} row={i => node} />`: only the rows in view plus `overscan` exist, on `y` only. Row state belongs in the model |
| Scroll | `<scroll axis="x" snap={[0, 300]} offset={0}>` (0.15.8): `axis` is fixed at spawn, a release flings or glides to the nearest `snap`. The component `ScrollState { offset, max, moving }` is on its entity; `app.ui.scroll(key, to)` and `game.scroll` set it at once |
| Stack drag, trace | `Draggable({ payload, carry: ["c8", "c9"] })` drags a stack. `Traceable` cells and the `Traced` mark answer one `{ intent, payload: { path } }` for a word-game trace; `input.trace(path)` and `game.trace` drive it |
| Scene | `defineScene(id, { bundle, bundles?, layers, projections, music?, leave?, enter? })`. A node names its scene (`scene: "home"`); every scene gets a `ui` layer on top. `bundles: ({ session }) => [session.episode]` names bundles from state, and every way in waits for them. A live switch builds the next scene aside and swaps it in one frame (0.15.29). Its look is `leave: { cover, loader }`, `false` for off: `loader` is `{ afterMs, texture?, projection?, holdMs? }`, and `holdMs` is a floor on the swap (0.15.82). `enter: { cover: { color, alpha } }` is set by the scene being entered (0.15.57) |
| Boot picture | `page: { boot: { image, width?, fadeMs? } }` in `config.ts` (0.15.58): a picture from the first paint until the first scene drew, then faded |
| Overlay, HUD | `Overlay({ dim, dimColor, cover, hud, fade, hold })` on an overlay's root keeps what is under it as one picture; `hold: true` (0.15.11) holds its endless loops. A layer `{ above: "overlays" }` is the HUD layer, `HudPart({ key })` tags its views |
| Named sound | `sfx(key, { id, fadeMs? })` (0.15.27): the next sound with that `id` fades the old one out. `fx.start(stopSfx(id, { fadeMs? }))` or `app.audio.stop(id)` ends it |

Determinism rules a node obeys: no `Date.now`, `performance.now`, `new Date`, `Math.random`,
`setTimeout`, `setInterval`. Time is `now` from the context; randomness is `rng.stream("id")` (`int`,
`range`, `pick`, `weighted`, `chance`); a timer is a moment stored in `player` plus `await fx(schedule(moment))`
and a rest node with `inbox: ["elapsed"]`. State is plain JSON, changed only through the `player` and
`session` drafts. A node never touches `app.model`, `app.clock` or `app.time`.

## Doors: inspect and control

| Subpath | Exports | Production |
|---|---|---|
| `@moku-labs/game/inspect` | `read(app, source, input?)`, `watch(app, source, input, fn)`, `defineSource`, `sources` | Safe, read only |
| `@moku-labs/game/control` | `run(app, command, input?)`, `defineCommand`, `controlRefused`, `controlReadOnly`, `commands` | Dev and debug builds. `run` throws without `__MOKU_GAME_DEV__`, `__MOKU_GAME_CONTROL__` (`--debug`) or `__MOKU_GAME_AGENT__` (`--debug=read`: read and cosmetic commands only) |

Base sources (`sources.*`): `graph`, `position`, `history`, `tainted`, `cheats`, `model`, `entities`,
`projections`, `ui`, `locate`, `render`, `effects`, `filters`, `sounds`, `audioMuted`, `assets`, `log`, `explain`, `diff`, `schema`,
`at`. `game.rect` is gone since 0.4.0: `locate` takes `{ key }` or `{ target: { projection, key } }`.
Base commands (`commands.*`): `answer`, `tap`, `drag`, `key`, `fill`, `scroll`, `walk`, `bookmark`, `restore`, `saveExport`, `saveImport`, `step`,
`pause`, `resume`, `capture`, `debug`, `reducedMotion`, `timeScale`, `frameRate`, `mute`, `trace`, `filter`. `capture` takes
`{ legend?, layers?, sheet?, diff? }` and answers `{ png, legend? }`, not a bare string. The catalogue is
plain data shaped for MCP tools (id, title, input schema), and `moku-editor mcp` serves it to Claude Code as tools ("The editor is the working mode" below). Effects: `read`, `route`, `cosmetic`, `cheat`, `raw`; a `cheat` or `raw` taints the
session and is journaled.

`__MOKU_GAME_DEV__` is a global the engine declares and reads, never sets. A game never re-declares it.
Dev page: `moku-game dev` defines it `true` in `.moku/bunfig.toml` and sets it in `.moku/dev.ts`.
Production: `moku-game build` defines it `false` and strips every command body. Tests:
`vi.stubGlobal("__MOKU_GAME_DEV__", true)`.

The page the engine writes exposes the handles the editor, the visual tests and Claude use:
`globalThis.game` (the app), `globalThis.doors` (`read`, `watch`, `sources`; in dev also `run` and
`commands`) and `globalThis.system` (the system app, or `undefined`). A game's own sources and commands
live in `.dev.ts` modules (`dice.dev.ts`). The editor's page imports every `**/*.dev.ts` and hands them to
the agent; `moku-game build` imports none. Every command body starts with the inline guard
`if (typeof __MOKU_GAME_DEV__ === "undefined" || !__MOKU_GAME_DEV__) throw controlRefused();`. That body runs in
dev and is refused on a debug page; `llms.txt` has the agent and control forms for a command meant for one. `overlay:
"toggle"` or `overlay: "button"` on `defineCommand` lists the command in the editor's overlay on the phone.

## Assets pipeline

- Files live in `features/<f>/assets/` or a layer's `assets/`. The key is `<feature>.<folders>.<stem>`:
  `shared/assets/icons/gear.webp` is `"ui.icons.gear"`. A sub-feature keeps its own name:
  `features/episodes/ep01/assets/ward/room.png` is `"ep01.ward.room"`, in the bundle `ep01`.
- Folders by kind: a folder of more than about 8 files groups them into `fonts/`, `buttons/`, `panels/`,
  `icons/`, `fx/<animation>/`, `decor/`, `sounds/`, `music/`, and drops the kind prefix from the name.
  Rule and example tree: moku-ai `references/game-assets.md` §Folder layout. The template has three
  files in `shared/assets/`, so it stays flat.
- Formats: `.png`, `.webp` (one texture each), `.fnt` with its `.png` pages (one MSDF bitmap font; the
  pages are never keys), `.mp3` (one sound). `.ogg`, `.wav`, `.ttf` are left out with a note.
- Nine-slice borders go in the file name and the key drops the tag: `panel{nine=48}.png` →
  `"ui.panel"`; `bar{nine=24,12}.png`; `sign{nine=30,10,40,20}.webp` (left, top, right, bottom).
- Bundles: a feature without `assets.ts` is one bundle named as the feature, tier `"feature"`.
  `defineBundles({ board: { tier: "scene" }, "board.chains": { tier: "lazy", files: ["chains/*.png"] } })`
  splits it. Tiers: `boot` (awaited in `onStart`, never unloaded), `core` (started in `onStart`),
  `scene` (with the scene a node names), `feature` (with any node of the feature's flow), `lazy` (on
  request with `await fx(load("name"))`). Texture budget `textureBudgetMb: 192`, LRU unload. A bundle also takes
  `release: "leave"` (unloaded at a rest once its feature left) and `mipmaps` (`true` or globs).
- Warm before a switch: a live switch warms the bundles the scene names (0.15.26). `app.assets.warm(bundle)` does
  it by hand for a bundle the scene does not name, `renderer.uploads` a drawn frame. `await fx(ready(bundles))`
  (0.15.22) lets a node rest on it and stay answerable: `false` now, `{ type: "ready" }` in the inbox when done.
- Formats since 0.4.0: audio is `.mp3` or `.m4a`; `assets.audio(key)` answers `{ bytes, mime }`.
- Atlas groups of the pack: a texture in an `fx/` folder (since 0.12), or whose stem starts with `fx-`,
  goes to the `fx` page of its bundle whatever its size, so a particle emitter binds one page. Every
  other texture with no side above 512 px goes to `main`.
- `bun run keys` (`moku-game keys`) runs the `./assets` door with the layers of `config.ts`: it writes `generated/manifest.json` (v1, loose files),
  `generated/assets.ts` (the key unions and `nineSlice`), `generated/strings.ts` (the `Strings` type)
  and one `generated/strings.<locale>.ts` per locale from `features/*/strings/<locale>.json`.
  `--check` fails when any output is stale. `moku-game pack` writes the production pack to `dist/assets`:
  WebP atlas pages, content-hashed names, a v2 manifest (needs `sharp`); `moku-game build` packs first.
  The asset CLI also takes `--pseudo` (the pseudo-locale `en-XA`) and `--export <dir>` / `--import <dir>`
  to exchange strings with translators (`--source <locale>`, default `en`).
- `assets.layers` of `config.ts` scans a layer like a feature: `{ shared: "ui" }` keys `shared/assets/*`
  as `ui.*`. A game without `config.ts` runs the older bin `moku-game-assets --root .` itself.
- Strings: ICU adds `{x, duration, short}`; a value may be `{ "text": "…", "note": "for the translator" }`.
- An asset file saved with new bytes swaps in the running game under `dev` and the editor (since 0.13.2);
  a new, removed or renamed one reloads the page. A game plugin that built something from an asset key
  hooks the dev event `assets:replaced` `{ bundle, keys }`.
- The page fetches `manifest.json` next to itself: `moku-game dev` serves `generated/manifest.json` on
  `/manifest.json`, `build` writes the packed one to `dist/assets/manifest.json`. Paths in it are relative to that URL. Text needs an MSDF font:
  the built-in styles `body` and `digits` read `text.fonts` (default `ui.font-body`, `ui.font-digits`).
  The package ships the body font: `cp node_modules/@moku-labs/game/fonts/font-body.* shared/assets/`
  and its `LICENSE.txt` beside `assets/`. No digits font ships. Other faces: `msdf-bmfont-xml` (BMFont
  XML, one 512×512 page).

## Testing

What earns a test in a game. The rule is `references/test-value.md` of the `moku:moku-testing` skill: name
the bug a test catches, guard every behaviour the spec promises, nothing else. Each thing is tested at one
level:

| What | The one place it is tested | Not |
|---|---|---|
| Pure rules, the bot, a reducer | unit, `features/<f>/__tests__/unit/` | again in a walk |
| A flow, a gate, a save, a recovery | one headless walk in `tests/integration/` | the same route asserted in unit and isolated tests too |
| One feature alone | `isolated`, only for what a whole-game walk cannot reach | a copy of the integration walk |
| Layout, sizes, colours, fonts, style tables | visual baselines and the design check | a unit test that repeats the numbers |
| A motion | where it starts, where it ends, what it commits | each millisecond of the timeline |
| Tokens, `timing.ts`, strings, asset keys | nothing: the types and `keys --check` | a loop that asserts the shape of the data |

A test file that imports the design's numbers to compare them with the game's numbers is the design
check done badly: delete the idea, keep the design check.

- **Headless**: `createHeadless(app)` from `@moku-labs/game/testing` sets fast mode, starts the app and
  resolves at the first rest node. `game.walk([{ at: "home", intent: "roll" }])` plays a route;
  `game.answer`, `game.state()`, `game.history()`, `game.stop()`. Seams: `fakeClock(start)` with
  `advance(ms)`, `memory()` save provider with `calls`, `saveOf(player, seed)`, `runRepro`, `stepFrames`.
  The app comes from `game.headless(seams?)` of the root `index.ts`: seed 42, `fakeClock(startMoment)`,
  a fresh `memory()` save. `isolate(feature, { flow, player, stubs })` plays one feature alone.
  `fakeFx(options?)` (since 0.14.12) is the `fx` of a node context for a unit test that calls
  `node.run?.({ ...context, fx: fake.fx })` itself: it returns `{ fx, awaited, started, emitted }`, and
  `options.answer(descriptor)` gives what an awaited effect resolves with. Since 0.14.13 `NodeFx` is generic, so a
  hand-written fx spy no longer fits.
- **Visual**: `defineVisualTest(name, { start: { player, checkpoint }, steps, webgl? })`. A step is a
  `/control` command by short name (`{ tap: { key: "play" } }`, `{ answer: {...} }`, `{ walk: {...} }`,
  `{ step: {...} }`) or `{ checkpoint: "name", finish?: boolean }`: a checkpoint lands every motion, `finish: false` (0.15.32) keeps them running. Since 0.12 the bin runs them: `moku-game visual` reads
  `tests/visual/index.ts`, whose default export is `{ app: { app: () => game.screen().app }, tests: [...] }`,
  and keeps the baselines in `tests/visual/baselines/<test>/<checkpoint>/`. The headless leg plays in Bun
  and compares `state.json` and `describe.json` exactly. The pixel leg plays in Chrome on a Mac and
  compares `screen.webp` (tolerance 24 per channel and 0.1 % of pixels); the command writes its own page
  into `.moku/visual/` and serves it on a free port, so it runs while `dev` or the editor is up.
  `--update` rewrites baselines, only for intended changes. `--no-pixels`, `--pixels`, `--only <name>`,
  `--webgl`, `--url <page>`. Exit 1 when a checkpoint differs. The pixel leg needs `bun add -d
  playwright-core`. The template's script is `"test:visual": "moku-game visual --no-pixels"`, green on
  any machine; `bun run test:visual --pixels` adds the pixel leg. `runVisualTests` of
  `@moku-labs/game/visual` is the same runner for a script of the game's own.
- **Doors in tests**: `vi.stubGlobal("__MOKU_GAME_DEV__", true)`, then `read(app, sources.position)`,
  `await run(app, commands.walk, { route })`. A headless `watch` reads on frames a test steps:
  `app.time.step(16)`.
- **Scenarios**: `tests/scenarios/<name>.ts` default-exports a `Scenario<Player>`, `(now) => ({ player,
  session? })`. The dev page opens it with `?player=<name>`; a test starts from it with
  `game.headless({ player: ready(startMoment).player })`.
- Layout: `tests/integration/` for whole-game tests, `features/<f>/__tests__/` for feature tests,
  `tests/visual/*.visual.ts`, `tests/e2e/*.e2e.ts`, `tests/editor/*.editor.ts`. `moku-game/test-suffix`
  checks the suffixes; the folder's `index.ts` passes (since 0.12), helpers go to `tests/helpers/`.
- **Editor specs**: `moku-editor e2e -c <playwright config>` (editor 0.9) runs a game's Playwright specs
  against the editor, one Playwright process and one fresh editor bin per project and spec file (since
  0.9.2; per project in 0.9.0), each on its own `PORT` (`PORT`, else 4417, plus the run's index). A run
  holds `.moku/e2e.lock`, so two runs never overlap.

## Lint rules L1–L13 (the engine's lint config; a game follows the same rules)

| Rule | Says |
|---|---|
| L1 | A module imports a sibling only as `import type` from its `types.ts`; the plugin `index.ts` injects APIs |
| L2 | No static import of `pixi.js` or `yoga-layout`; lazy `import()` only |
| L3 | Determinism: no `Date.now`, `performance.now`, `new Date`, `Math.random`, `setTimeout`, `setInterval` in logic (nodes, rules, model, flow, clock) |
| L4 | Rule functions import only their siblings in `rules/` |
| L5 | No module-scope state: no top-level `let`, `Map`, `Set`, `WeakMap`, `WeakSet` |
| L6 | Every function declaration and exported type has JSDoc with description, params and returns |
| L7 | Public `…Api` members in `types.ts` carry the docs and a true scenario `@example`; implementations have none |
| L8 | No signature echo: an `@example` that is one call with bare identifiers is an error |
| L9 | The JSX runtime is reached only through `jsx-runtime.ts` and `jsx-dev-runtime.ts` |
| L13 | No import of `@moku-labs/system`, `@moku-labs/native` or `@tauri-apps/*` in a game: `config.ts` names the capability, the engine page wires it |

A game enforces L2, L3, L4, L5, L13 and the layout with oxlint. The engine ships the rules as the oxlint
JS plugin `@moku-labs/game/lint` (plugin name `moku-game`). The game's `.oxlintrc.json` lists it in
`jsPlugins` and turns the eleven rules on (`references/hello-world.md`):

| Rule id | Engine rule | Reports |
|---|---|---|
| `moku-game/lazy-imports` | L2 | A static value import of `pixi.js` or `yoga-layout`. `import type` and `import()` pass; `import { type A }` is reported |
| `moku-game/native-imports` | L13 | `@moku-labs/system`, `@moku-labs/native`, `@tauri-apps/*` in the logic, the root `index.ts` and `config.ts`, `kit.ts`, `plugins/` |
| `moku-game/dev-imports` | dev only | `@moku-labs/editor` and `@moku-labs/game/control` outside `*.dev.ts(x)` and tests |
| `moku-game/no-module-state` | L5 | A module-scope `let` or `var`, a module-scope `new Map/Set/WeakMap/WeakSet` |
| `moku-game/determinism` | L3 | `Math.random`, `Date.now`, `performance.now`, `new Date()`, `setTimeout`, `setInterval` in the logic. `new Date(now)` passes |
| `moku-game/rules-siblings` | L4 | An import in `rules/` other than a sibling, `@core/types` or `@shared/rules` |
| `moku-game/static-keys` | keys | A JSX `key` the project index cannot follow (`a ?? b`, `item.name`, a table lookup). Pass it in as `props.id` or `props.<name>Key` |
| `moku-game/layer-imports` | layers | An import that reaches a layer above its own. Order: core ← shared ← features ← `game.ts`; plugins import core and shared |
| `moku-game/feature-door` | doors | A deep import of another feature, `@features` / `@plugins` below `game.ts`, a feature importing its own door, a relative import that leaves a feature |
| `moku-game/sub-features` | doors | Since 0.14.13. A parent's door must import and list every sub-feature folder and nothing else; a sub-feature's door registers a feature named like its folder. A flat game reports nothing |
| `moku-game/test-suffix` | tests | A file in `tests/e2e/`, `tests/visual/`, `tests/editor/` or `__tests__/` without `.e2e.ts`, `.visual.ts`, `.editor.ts`, `.test.ts` (`__tests__/isolated/` takes `.isolated.ts`). The folder's `index.ts` passes since 0.12 |

The logic is the root `index.ts`, `**/state.ts`, `**/tables.ts`, `**/game.ts`,
`**/{core,nodes,flows,rules,features,shared}/**`. Tests are skipped by every rule but `test-suffix`.
Each rule takes `["error", { "files": [...], "ignores": [...] }]`; a key given replaces its default,
and the defaults match the template layout. The layout rules also take `root` and `tsconfig` and read the
tsconfig `paths`. A legacy game keeps its `eslint.config.ts` G-blocks until
the opt-in `moku-lint-oxlint` upgrade. `moku-game-validator` checks what lint cannot see.

JSDoc in a game is always the multi-line form (`/**` on its own line), never `/** one line */`.

## The editor is the working mode

A game session and the editor are one thing. From the first file of a game to its release, the editor
runs, the person sees the game in the browser pane, and you read the game through the editor's MCP tools.
You do not work on a game blind and you do not wait for the playtest station to look at it.

| You need | Use | Not |
|---|---|---|
| Is the editor up, which game is connected | `mcp__moku-editor__moku_status`, first call of a session | guessing from the port |
| Where the graph is, what a gate waits for | `moku_read` `game.position` | reading the node source and assuming |
| A parameter, the committed state | `moku_read` `game.model`, `game.entities`, `game.diff` | a `console.log` |
| What is on the screen, where, how large | `moku_read` `game.ui`, `game.locate`, `game.render` | measuring a screenshot by eye |
| A picture of the game or of one element | `moku_screenshot` (`key` crops to an element), `moku_series` for a motion | a pane screenshot of the whole tools page |
| Tap, answer, walk, pause, step | the door tools (`game_tap`, `game_answer`, `game_walk`…) or `moku_run` | clicking pixels in the pane |
| Wait for the game to arrive somewhere | `moku_wait` | a sleep |
| What the person points at, and the style values they changed | `moku_selection` after their pick (its `edits` are the pending style edits of the Element tab, to write into the source); `moku_select { key }` to show them an element, `moku_select { node }` to show them a node in Flow | asking them to describe it |
| Where an id lives in the code | `moku_files_find { key }` (`node:main/home`, `jsx:tap`), `moku_project` for the keys of a prefix or of a file | a grep for the name |
| Another device, another workspace | `moku_device { preset?, orientation?, folded? }`, `moku_show { workspace }` | resizing the pane, clicking the rail |
| After an edit | `moku_reload`, or the hot swap, then read the state again | assuming the edit landed |

How the ways rank. Take the first that is available and say which one you used:

1. **The MCP tools** (`mcp__moku-editor__*`). Typed, no script to write, they work while the pane shows
   something else. If they are deferred, load them through ToolSearch with `moku-editor`.
2. **The doors by script** in the browser pane (`references/editor.md` §4). The same catalogue, by
   `javascript_tool`. Use it when the MCP server is not connected in this session.
3. **Headless** (`createHeadless`, `bun run test`). The proof of logic. It is never the only look at a
   change that a player sees.

The pane and the MCP tools go together: the pane is what the person watches and points in, the tools are
how you read and drive. Open the pane at `/__editor/` at the start of the session and keep it open;
pictures need the game page visible. After every change a player can see, show it: one `moku_screenshot`
or the live pane, with the state you read beside it.

**Set-up check, at the start of every game session.** A game has `.mcp.json` with the `moku-editor`
server and `.claude/launch.json` with `game-editor` (`references/hello-world.md` → "Claude Code files").

- Both files there and the tools listed: call `moku_status` and go on.
- `.mcp.json` missing or without `moku-editor`: write it (`bunx moku-editor mcp-config` prints it,
  with no port; merge, never overwrite another server), write `launch.json` if missing, and tell the
  person in one line that the tools appear after they approve the server and restart the session. Until then
  work by way 2.
- The file is there and the tools are not: the server waits for the person's approval, or the session
  started before the file existed. Say so once, work by way 2.

Cheat and raw doors (`cheat_*`, `raw_*`) taint the session. Use them to reach a state fast, never inside a
proof, and say when you did.

## The editor

```sh
bunx moku-editor --root .          # the game's "editor" script
```

- A game wires nothing. The bin asks the engine for the dev page (`preparePage` of
  `@moku-labs/game/cli`) with the editor's page agent `@moku-labs/editor/agent/page` on it, starts the
  engine's keys watch (`watchKeys`, editor 0.9.5), then serves it
  under the page's `.moku/bunfig.toml`. The agent starts with `bridgePlugin` and `capturePlugin` after the
  game and sets `globalThis.editor`. `moku-game build` keeps 0 B of editor code.
- It prints `Game http://127.0.0.1:3000/`, `Tools http://127.0.0.1:3000/__editor/` and the root. Flags:
  `--root`, `--port` (`0` for a free port), `--no-hmr`, `--packed`, `--preload`, `--serve-plugin`. Bun only.
  `--packed` (0.10.18) serves `dist/assets` with no keys watch, far faster on a heavy game. Run `moku-game pack`
  first: new art shows only after a pack.
- The project index needs TypeScript with its JS API (6.x). On TypeScript 7 the bin logs
  `files:project-off` and a pick has no `file:line`.
- `moku-editor mcp` is the stdio MCP server for Claude Code. The game's `.mcp.json` registers it
  (`bunx moku-editor mcp`, no port). It uses this checkout's running bin on any port or starts one on a
  free port; in a game folder it needs no html. 22 generic `moku_*` tools since 0.10.3, and the door
  tools stay over a restart of the bin.
- A game with its own HTML page still runs `moku-editor <game-html> --root .` and wires the agent itself;
  a shell game never does.
- The tools page: six workspaces, ⌘1–⌘6 (Game, Flow, Render, State, Files, Console; Game is the default),
  `⌘K` palette, `P` pause / resume, `.` step one frame while paused, `O` overlay in game, `G` preview,
  `H` the Hot reload switch, ⌘⇧C or `I` the element picker, `Esc` closes one thing. Captures
  go to `.moku/captures/<yyyy-mm-dd>/`. Reference mode and its key `R` left in editor 0.10.9: the picker
  is the one way to pick, and a drag of the picker picks an area.
- A pick bookmarks the game and writes a card `.moku/captures/<yyyy-mm-dd>/<key>-f<frame>.md` with the
  element's path, `file:line`, layout, bounds in px and reference units, flow position, the JSX and style
  snippets, and two JPEGs. It also copies one `@moku …` line naming the card. All of this only while the
  Copy Ref switch of the Game toolbar is on (the default, editor 0.10.9); off, a pick only selects.
- The Styles rows of the Element tab are fields (editor 0.10.9). A changed value is a pending edit: the
  editor writes no file. `moku_selection` answers them as `edits`, `{ path, from, to }`; write the `to`
  values into the source. The Styles tab of the Flow Inspector is gone.
- The server binds `127.0.0.1` only and gates every socket with Host, Origin and a per-start token.
- A save of a view file swaps in place (hot swap, no reload). A save of a logic file (Files, or an agent
  writing the file) reloads the page through Bun and restores the game where it was, in about a second.
  The session reads as tainted afterwards. A pause comes back only when the developer made it
  (`game.pause`); the read command `editor.clock` tells the two apart (editor 0.10.4). A popup that was
  open comes back open (game 0.13.3).
- `moku-editor e2e -c <playwright config> [playwright args…]` (0.9) runs a game's editor Playwright specs
  with one Playwright process per project and spec file (since 0.9.2).
- Render is Mission control (0.10.12): one source at a time, the local preview or a phone by wire or on the
  network, a 2-minute frame timeline, cards, Record. `editor_record` starts and marks a log. See
  `references/device.md`.
- Editor 0.10.12 and later peer on game ≥0.15.0. A source the game does not have shows as "not installed", not as an
  error. The Sound switch runs `game.mute`.
  Recipes are in `references/editor.md`.

## Hot swap and the project index

- **Hot swap** (dev only, nothing to set up). A save of a view file swaps the module in the running page:
  same state, same node, no reload. View files: `.tsx`, `styles.ts`, `view.ts`, `animations.ts`,
  `effects.ts`, `generated/strings.<locale>.ts`, and any `.ts` directly in `styles/`, `motion/`, `effects/`,
  `views/`, `world/projections/`, `world/layout/`. A logic file reloads the page: `rules/`, `flow/` nodes,
  `state.ts`, `tables.ts`, `kit.ts`, a feature `index.ts`, `world/components/`, `world/systems/`. A view
  file that exports a scene, a system, a node or a new projection is refused and the page reloads. A
  strings JSON edit swaps by itself under `dev` and the editor: the keys watch writes the generated file.
  Only a game with a server of its own runs `bun run keys` for it.
- **Project index** (`@moku-labs/game/project`, bin `moku-game-index`). It maps every engine id to its
  place in the code: `bunx moku-game-index --root . where node:main/home` prints `<path>:<line>`;
  `--check` exits 1 on a broken file or a key in conflict. Keys: `flow:`, `node:<flow>/<node>`,
  `feature:`, `scene:`, `projection:`, `system:`, `emitter:`, `textStyle:`, `style:`, `component:`, `jsx:`. The
  editor reads every `file:line` from it. It needs TypeScript with the JS API (6.x).
- A system plays an animation through the resource `AnimPlayer`: `res(AnimPlayer).play(animation, slots)`,
  because a system cannot `require` a plugin. A system keeps its own state in `resource(name, () =>
  value)`.

## Native packaging and the system shell

A game imports no native package (L13) and writes no bridge. It names what it needs in `config.ts`:

- `system: ["lifecycle", "back", "haptics", "keepAwake", "store"]` (any subset). The page `moku-game`
  writes imports `systemShellOf` from `@moku-labs/game/app/system` with one `import()` per named plugin,
  builds the `@moku-labs/system` app, and passes its provider to `platform`: pause and resume become the
  `"background"` reason, Back runs the Back chain, `haptic` reaches the haptics plugin, keep-awake holds
  the wake lock. A web-only game with `system: []` bundles no system code. Install
  `@moku-labs/system@0.3.7` when the list is not empty or `save` is `"store"`, together with the Tauri
  peer of each name: without it `moku-game build` stops with `Could not resolve: "@tauri-apps/…"`. The
  install lines are in [`references/device.md`](references/device.md).
- `native: { name, identifier, icon?, targets?, signing?, ios?, dev? }`. `moku-game native build ios --simulator` (or `android`,
  `macos`; `native dev`, `native doctor`, `native clean`) runs `@moku-labs/native@0.3.15` (a dev
  dependency) over it: the web build is `moku-game build`, the system rows come from `system`, the Tauri
  project lands in `.moku/tauri` and the apps in `dist-native`. See
  [`references/device.md`](references/device.md) and the `moku-native:moku-native` skill.
- An exit button: a node asks with `fx({ kind: "exit" })`, the game's exit plugin answers with
  `ctx.require(platformPlugin).exit()`. It leaves the app where the shell can, and does nothing on the web.

Known platform facts: the iOS simulator exposes `navigator.gpu` but `requestAdapter()` is `null`, so
Pixi draws with WebGL there (spike P13); `tauri://` answers a missing file with `200 text/html`, which the
assets loader treats as missing; `audio` resumes a `suspended` or `interrupted` context when a pause ends.
Since 0.4.0 `audio.session` (`"ambient"` default, `"playback"`, `"auto"`) sets `navigator.audioSession`
on iOS and `audio.music: "stream"` plays music from an `<audio>` element (about 12 MB instead of 58 MB
per 150 s track, a short gap at every loop).

## Pointers

- Full catalog, events and config: [`references/plugin-index.md`](references/plugin-index.md).
- Scaffold of the minimal screen game: [`references/hello-world.md`](references/hello-world.md).
- The editor from the browser pane: [`references/editor.md`](references/editor.md).
- Simulator and device: [`references/device.md`](references/device.md).
- Moving an existing game's picture history into Git LFS: [`references/lfs-history.md`](references/lfs-history.md).
- App shape rubric: load `moku:moku-core` and read `references/moku-idioms.md` under its base directory.
- The whole shell: `docs/shell.md` of the engine, or the "The game shell" section of `llms.txt`.
- Testing protocol: the `moku:moku-testing` skill. Native: `moku-native:moku-native`. System: `moku-system:moku-system`.
