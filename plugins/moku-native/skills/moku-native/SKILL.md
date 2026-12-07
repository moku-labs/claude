---
name: moku-native
description: >
  Moku Native patterns: the node-only native packager framework (@moku-labs/native), a standalone
  @moku-labs/core framework that wraps Tauri 2. It generates a gitignored Tauri project, codegens the
  permission surface (capabilities JSON, Cargo crates and features, Rust plugin init, tauri.conf plugin
  fragments) from the composed system plugins, and runs `tauri build` for macos, windows, linux, ios and
  android. It is a packager, not a runtime. Triggers on: "moku native", "@moku-labs/native", "tauri build moku",
  "package moku app for desktop / ios / android", "moku installer / dmg / apk / ipa", "native:build",
  "native:dev", "moku doctor", "native doctor", "moku ios simulator build", "moku app signing",
  or packaging a Moku web app as a native app.
---

# Moku Native Patterns

> **Synced to `@moku-labs/native@0.3.15`** (npm `dist-tags.latest`; catalog from the `v0.3.15` tag source).
> Full surface — the 5 plugins, every API method, the global config, the 3 events, the build pipeline,
> the capability registry and the dependency graph — is in
> [`references/plugin-index.md`](references/plugin-index.md). Registered in the framework registry
> (`frameworks[native]`): load the `moku:moku-core` skill with the Skill tool and read
> `references/moku-frameworks.md` under the base directory it prints.

## Current Project State
!`test -f package.json && grep -E '"@moku-labs/native"' package.json 2>/dev/null || true`

## What it is

`@moku-labs/native` is a **standalone Moku framework on `@moku-labs/core`** — a sibling to `@moku-labs/web`,
`@moku-labs/worker` and `@moku-labs/room`, not built on them. It is the **native packager**: it turns an
existing web build into installers for five targets (`macos`, `windows`, `linux`, `ios`, `android`) by
driving Tauri 2 end to end. You `createApp` **from Native itself**. Nothing from this package runs inside
the shipped app. The generated Tauri project (`.moku/tauri/`) is disposable build output, never source.

The runtime side (calling store, notification, tray and so on from the web app) is a different package,
`@moku-labs/system`. Native only reads the **names** of the composed system plugins (`config.system`) and
codegens the packaging surface from them.

## Stack

| Layer | Technology |
|-------|-----------|
| Framework | `@moku-labs/native` — its own `@moku-labs/core` framework (you `createApp` from it). One entry point (`.`), ESM + CJS |
| Built on | `@moku-labs/core@^1.7.1` + `@moku-labs/common@^0.3.4` — **peer dependencies** since 0.3.2 (were exact-pinned regular deps). They supply the kernel + `ctx.log` / `ctx.env` + the branded CLI kit. Install them beside `@moku-labs/native` |
| Native shell | `@tauri-apps/cli@^2` (regular dependency, installed transitively). Generated `Cargo.toml` pins `tauri = "2.12"` |
| Runtime | **Node-only.** Scripts run under Bun, but `@tauri-apps/cli` cannot run under Bun: a real `node` binary on `PATH` is a hard prerequisite (`doctor` checks it) |
| Toolchains | Rust + per-target SDKs (Xcode, `xcodegen`, CocoaPods, Android SDK/NDK/JDK) only for the targets you build |
| Package manager | Bun (pinned deps — `bunfig.toml` `exact = true`) |
| Engines | node ≥24, bun ≥1.3.14 |

## Idiomatic shape — a second `createApp` beside the web app

A native-packaged project is a **Layer-3 app with two `createApp` instances side by side**: the web app it
already has, and the native app from this framework. For app shape, follow the `moku-idioms.md` rubric —
load the `moku:moku-core` skill with the Skill tool and read `references/moku-idioms.md` under the base
directory it prints. Multiple `createApp` instances across distinct runtimes are idiomatic, not an
anti-pattern. Plugins are bound to their own framework's chain, so the two apps meet only at the edges:

| File | Role |
|------|------|
| `src/system.ts` | The shared contract: `export const systemPlugins = [{ name: "store" }, …]`. Both apps import it. One list, no drift |
| `src/native.ts` | The native `createApp` (config only: `app`, `web`, `system`, `capabilities`, `targets`, `signing`) |
| `scripts/native-<verb>.ts` | One thin script per verb: `start()` → `native.cli.<verb>()` → `stop()` |
| `package.json` scripts | `native:dev`, `native:build`, `native:doctor`, `native:clean` — each `bun run scripts/native-<verb>.ts` |
| `.moku/tauri/` (`projectDir`) | Generated Tauri project. **Gitignored**, fully regenerable, never edited by hand |
| `dist-native/<target>/` (`outDir`) | Collected installers. **Gitignored** |

What NOT to do:

- ⚠️ Do not put native plugins into the web app's `plugins` array, and do not import `createApp` /
  `createPlugin` for this app from `@moku-labs/web` or `@moku-labs/core` (I1).
- ⚠️ Do not commit or hand-edit `.moku/tauri/` (`tauri.conf.json`, `Cargo.toml`, capabilities, `gen/`).
  Change `config` and rebuild; the write-if-changed generators reproduce the tree.
- ⚠️ Do not write an argv parser or call `tauri` / `bunx tauri` yourself. `cli` is a typed verb surface;
  only the `tauri` plugin spawns `@tauri-apps/cli`.
- ⚠️ Do not put secrets in config. `signing` carries identifiers and env-var **names** only.
- ⚠️ Do not replace `pluginConfigs.env.providers` without re-adding `workerSafeProcessEnv()` — `PATH`
  becomes `undefined` and every build fails with ``[native] Could not locate a `node` binary on PATH.``
- Mobile is opt-in. The default `targets` is the host's one desktop target. Name `ios` / `android`
  explicitly.

**A game on `@moku-labs/game` (0.10 and later) writes none of the files above.** Its `config.ts` names
`native: { name, identifier, icon?, targets? }` and `system`, and the engine bin runs this framework:
`moku-game native build ios --simulator`, `native dev <target>`, `native doctor`, `native clean`. The
engine maps `config.ts` to the native config (`web.build` is `moku-game build`, `projectDir` is
`.moku/tauri`, `outDir` is `dist-native`, a system row per name in `config.ts` `system`, plus `store` when
`save` is `store`, and `shell` on every Android build). The game adds
`@moku-labs/native` as a dev dependency and imports nothing of it. See the `moku-game:moku-game` skill,
`references/device.md`.

## On a machine several sessions share

A native build writes 15–40 GB and takes the CPU for minutes. Several sessions on one Mac filled its disk
to ENOSPC when they built at once.

- **One native or phone build at a time.** Every `native build`, `moku-game native build`, `tauri`,
  `cargo`, `gradle` or `xcodebuild` run goes through the machine's build queue when it has one (a command
  on `PATH` such as `moku-build-turn <who> -- <build command>`: it waits for the turn and refuses when the
  disk is low). A refusal for low disk (exit 75) means stop and tell the person; free nothing yourself.
  With no queue, check that no other build runs (`pgrep -fl 'cargo|gradle|xcodebuild'` prints nothing)
  before you start. Tests and lint are not builds.
- **Build in the project, never in a scratchpad.** No native build from a session scratchpad or `/tmp`,
  and no `CARGO_TARGET_DIR` of your own: native keeps one shared Rust cache per game in
  `~/Library/Caches/moku-native/<game>`, and a private target is a second copy of 7–17 GB. `moku:check`
  names scratchpads over 1 GiB and leftover `.moku/tauri*/…/target` folders.
- **No window on the person's screen.** A host that records or measures runs without one: activation
  policy `.prohibited` or `.accessory`, no `activate` or `makeKeyAndOrderFront`, no window or one off
  screen. A browser runs headless, Chrome with `--use-mock-keychain --password-store=basic` so no keychain
  dialog opens. The simulator boots headless (`xcrun simctl boot`) and is watched in Claude's simulator
  panel; never `open -a Simulator`. A visible window (a desktop build, `native dev macos`, a headed
  browser, Simulator.app) only on the person's word in this session.

## Framework API (@moku-labs/native v0.3.15)

All five plugins are **framework defaults** — already wired. An app passes `config` and nothing else in the
common case. `createApp` also accepts `plugins`, `pluginConfigs` and `onReady` / `onError` / `onStart` /
`onStop`. `config` is a **shallow merge**: a nested object (`app`, `web`, `signing`) is replaced whole.

```ts
// src/native.ts
import { createApp } from "@moku-labs/native";
import { systemPlugins } from "./system"; // [{ name: "store" }, { name: "deep-link" }]

export const native = createApp({
  config: {
    app: {
      name: "MyApp", identifier: "com.example.myapp", icon: "assets/icon.png",
      orientation: "portrait",   // build-time mobile lock: "portrait" | "landscape" | "any"
      backgroundColor: "#10161d", // window colour; Android status bar icons follow it
    },
    web: { build: "bun run build", devCommand: "bun run dev", devUrl: "http://localhost:5173", dist: "dist" },
    system: systemPlugins,
    capabilities: { "deep-link": { mode: "scheme", scheme: "myapp" } },
    targets: ["macos", "ios"],
    signing: { apple: { teamId: "ABCDE12345", exportMethod: "app-store-connect" } },
  },
});

// scripts/native-build.ts
await native.start();
await native.cli.build({ target: "macos" });                // installers → dist-native/macos/
await native.cli.build({ target: "ios", simulator: true }); // unsigned .app → dist-native/ios/
await native.cli.build({ target: "android", debug: true }); // debug profile → dist-native/android-debug/
await native.cli.build({ target: "android", aab: true, dev: true }); // store-signed test build → dist-native/android/
await native.stop();
```

- **`cliPlugin`** → `app.cli`: `build({ target?, all?, simulator?, aab?, debug?, dev? })`, `dev({ target? })`,
  `doctor({ target? })` → `Promise<boolean>` (caller sets `process.exitCode`), `clean({ target? })` (no
  target = confirm-gated full wipe). Typed verbs, **no argv parsing**. Hooks all three events for live output.
- **`buildPlugin`** → `app.build`: `prepare({ target, debug? })`, `run({ target, simulator?, aab?, debug?, dev? })`,
  `runAll({ targets?, simulator?, aab?, debug?, dev? })`. Pipeline `scaffold → codegen → icons → compile → bundle →
  collect` (`PHASE_ORDER`). `runAll` is **sequential** and stops at the first failing target. Emits the
  global events `native:phase` and `native:complete`.
- **`projectPlugin`** → `app.project`: `generate`, `getCompleteness`, `setAsideStaleTree`, `patchMobile`,
  `patchMobileIcons`, `detectPageAgent`, `checkShellLinked`, `getDebugKeystore`, `clean`,
  `clearMobileBuildOutput`, `ensureIconSource`, `getBundleLayout`, `resolveDerivedPath`, `resolve`,
  `isKnownCapability`, `getRegistryRows`, `getRequiredFiles`. Owns the generated tree **as files; never
  spawns**. `onInit` validates the global config at `createApp` time, including `app.backgroundColor`
  (`#rrggbb` / `#rrggbbaa`) and `app.orientation`. `patchMobile` is the idempotent post-init pass: Android
  gets the profile patches, release signing, the main-activity `android:screenOrientation`, the
  `MainActivity.kt` status-bar style, the window and splash colour and the `BuildTask.kt` runner rewrite.
  iOS gets the Xcode entitlements setting, the deployment target, the privacy manifest and the runner rewrite.
- **`tauriPlugin`** → `app.tauri`: `icon`, `build`, `mobileInit`, `dev`, `getVersion`, `getRunner`.
  ⚠️ **The only plugin that spawns `@tauri-apps/cli`** (explicit PATH-walked `node` + resolved `tauri.js`).
  Every output line is **secret-scrubbed** before it reaches a log, a callback or an error. One-shot verbs
  throw a classified **`TauriError`** (`kind`, `exitCode`, scrubbed `stderrTail`). No `onStop`: dev teardown
  is owned by the `DevHandle`.
- **`doctorPlugin`** → `app.doctor`: `run({ target? })` → `{ ok, checks }`. 15 checks run in parallel,
  never throws on a failed check, a timeout is a `warn`, and `warn` never flips `ok`. Declares and emits
  **`doctor:check`**. Signing checks read env-var **presence and counts, never values**.
- **Events (3):** global `native:phase`, `native:complete` (hookable without a `depends` edge) and the
  per-plugin `doctor:check` (needs `depends: [doctorPlugin]`). `native:complete` and `BuildResult` carry
  `profile` since 0.3.9.
- **Capability registry (8 rows):** `store`, `notification`, `clipboard-manager`, `tray`, `deep-link`,
  `back`, `haptics`, `shell`. An unknown `config.system` name throws at `createApp`. `deep-link` requires
  `capabilities["deep-link"] = { mode: "scheme", scheme }`. `tray` is a cargo feature and is desktop-only.
  `back` is Android-only core permission `core:app:allow-exit`. `haptics` is `tauri-plugin-haptics`, iOS and
  Android only. `shell` is a crate this framework generates, Android only.
- **Page bridge (`shell`, since 0.3.9):** `system: [{ name: "shell" }]` installs `globalThis.__MOKU_NATIVE__`
  on Android: `display`, `thermal`, `insets`, `device`, `ready`, and `share()` in a debug build. A browser, iOS
  or an app without the shell has none, so feature-detect it. Since 0.3.10 the system insets land as
  `--moku-device-safe-*` on the root, never as `--moku-safe-*`. Read
  `var(--moku-safe-top, var(--moku-device-safe-top, env(safe-area-inset-top)))`, so a page's own rule wins.
- **Build profiles:** `BuildProfile` is `"store"` (default), `"debug"` or `"dev"`. All three are release
  builds. `debug` (Android 0.3.9, iOS 0.3.13) installs beside the store app and lands in
  `<outDir>/<target>-debug/`. On Android native adds the `.debug` id, the `(debug)` name, the SDK debug keystore,
  cleartext and page console in logcat, and composes `shell` even when unnamed. On iOS the config names the app, and
  native adds the local-network keys and Web Inspector. `dev` (0.3.13) is the store build a tester
  installs: same signing and delivery, the editor agent is allowed. `debug` with `dev` throws. A `store`
  build whose page carries the editor agent is refused before collect. `MOKU_NATIVE_PROFILE` reaches the web build.
- **Store builds (0.3.12):** `app.buildNumber` is also the Android `versionCode`, a whole number from 1 to
  2100000000. `ios.infoPlist` merges any key (`app.orientation` wins a shared key), and `ios.privacyManifest` is an
  absolute path. Every `Cargo.toml` carries a size `[profile.release]`. A store build sets
  `build.removeUnusedCommands`. A kept `gen/apple` follows the config on every build.
- **Changed `app.identifier` (0.3.14 Android, 0.3.15 iOS):** a kept tree made for another id is renamed to
  `gen/<platform>.old-<old id>`, never deleted, and `init` writes a fresh one. One warn line says so. The fresh
  tree does not carry over a hand edit or keystore from the old one.
- **Mobile presentation (since 0.3.0):** `app.orientation` writes the iOS `Info.ios.plist` orientation keys
  and the Android `android:screenOrientation`. There is no runtime lock. On iOS the generated `lib.rs`
  sets the WKWebView scroll view's content-inset adjustment to `.never`, so the page gets the full screen
  (tauri-apps/tauri#8166). `app.backgroundColor` → `app.windows[0].backgroundColor`, and since 0.3.11 it also
  paints the Android window and icon splash, so no dark frame shows before the first paint.
  `app.adaptiveIconInset` (0.3.9, percent per side, `0 < n ≤ 30`, `19.44` keeps the 66 dp safe zone) insets the Android
  adaptive icon. `app.keepScreenOn` (0.3.12) turns the iOS idle timer off.
- **Other exports:** `createPlugin`, `hostTargets`, `TARGETS`, `PHASE_ORDER`, `TauriError`, the `Orientation`,
  `BuildProfile` and `PlistValue` types, and type-only
  namespaces `Project`, `Tauri`, `Build`, `Doctor`, `Cli` (for example `Build.BuildResult`, `Tauri.DevHandle`).

Full catalog (5 plugins, every API/config/event, pipeline phases, capability registry, targets, dependency
graph): **[`references/plugin-index.md`](references/plugin-index.md)**.
