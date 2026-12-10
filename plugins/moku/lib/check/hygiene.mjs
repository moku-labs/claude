#!/usr/bin/env node
/**
 * Machine hygiene for `moku:check`: what fills the disk and what slows a session, read-only.
 *
 * One concern: measure and name. Free disk, the shared native cache, per-checkout native targets left
 * from before the shared cache, session scratchpads over 1 GiB, linked worktrees that hold real LFS
 * baseline pictures, the `moku-editor` MCP server switched off, and binaries in plain git (information). Nothing
 * here deletes, moves or writes a file: every finding names what the person may remove by hand.
 *
 * Fast by construction: no walk of the whole disk. It reads the worktrees of this repository, a depth-3
 * walk under each `.moku/tauri*`, the `claude-*` folders of the system temp roots, and the native cache;
 * every `du` runs in parallel with a time limit.
 *
 * Run: `node lib/check/hygiene.mjs [--root <dir>] [--temp-root <dir>]... [--json]`. `--temp-root` replaces the
 * system temp roots searched for `claude-*` folders (tests). Exit 0 always: it is a report, not a gate.
 */

import { spawn, spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, realpathSync, statfsSync, statSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const GIB = 1024 ** 3;
const MIB = 1024 ** 2;

/** Free disk under this is yellow. */
export const DISK_WARN_GIB = 30;

/** Free disk under this is red: a native build no longer fits. */
export const DISK_RED_GIB = 15;

/** A session scratchpad folder over this is named. */
export const SCRATCH_LIMIT_BYTES = GIB;

/** A binary file in plain git at or over this is counted apart. */
export const BIG_BINARY_BYTES = MIB;

/** The longest one `du` may take before its size is said as not measured. */
const DU_TIMEOUT_MS = 15_000;

/** An LFS pointer is about 130 bytes; a blob under this is a pointer or too small to matter. */
const POINTER_MAX_BYTES = 1024;

/** File endings that are binary and do not delta in git. */
const BINARY = /\.(png|webp|jpe?g|gif|avif|mp3|ogg|wav|m4a|aac|flac|mp4|webm|mov|ttf|otf|woff2?|zip|gz|tgz|7z|apk|aab|ipa|psd|blend)$/i;

/** A baseline picture of a visual test, which a lane that runs no pixel leg does not need. */
const BASELINE_PICTURE = /^screen.*\.webp$/;

/** The baseline pictures as the scaffold's `.gitattributes` names them. */
const BASELINE_PATTERN = "tests/visual/baselines/**/screen*.webp";

/** A worktree that runs the pixel leg and keeps its pictures: the night checkout (`<game>-night`). */
const KEEPS_PICTURES = /-night$/;

/** Folders the native target walk never enters. */
const WALK_SKIP = new Set(["node_modules", "gen", ".git", "dist", "target"]);

/**
 * @typedef {"pass" | "info" | "warn" | "fail"} Level
 *
 * @typedef {object} Finding
 * @property {string} id stable key: `disk`, `native-cache`, `native-targets`, `scratchpads`, `lfs-worktrees`, `editor-mcp`, `binaries`, `git-lfs`
 * @property {Level} level
 * @property {string} line one line for the person
 * @property {string[]} [detail] one line per path, biggest first
 * @property {string} [hint] what the person may do; never done here
 *
 * @typedef {object} Options
 * @property {string} [root] the project folder (default: cwd)
 * @property {string} [home] the home folder (default: `os.homedir()`)
 * @property {string[]} [tempRoots] folders whose `claude-*` children hold session scratchpads
 * @property {number} [freeBytes] free disk, for tests; read with `statfs` otherwise
 * @property {number} [scratchLimit] the scratchpad size that is named (default 1 GiB)
 */

/**
 * The level of a free-disk figure: yellow under 30 GiB, red under 15.
 *
 * @param {number} freeBytes
 * @returns {Level}
 * @example
 * diskLevel(20 * 1024 ** 3); // "warn"
 */
export function diskLevel(freeBytes) {
  if (freeBytes < DISK_RED_GIB * GIB) return "fail";
  if (freeBytes < DISK_WARN_GIB * GIB) return "warn";
  return "pass";
}

/**
 * A byte count the way a person reads it.
 *
 * @param {number} bytes
 * @returns {string}
 * @example
 * formatBytes(1536 * 1024 ** 2); // "1.5 GiB"
 */
export function formatBytes(bytes) {
  if (bytes >= GIB) return `${(bytes / GIB).toFixed(1)} GiB`;
  if (bytes >= MIB) return `${Math.round(bytes / MIB)} MiB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KiB`;
}

/**
 * The binary files in plain git, from `git ls-tree -r -l HEAD`, biggest first. LFS pointers and files
 * under 1 KiB are left out.
 *
 * @param {string} lsTree the output of `git ls-tree -r -l HEAD`
 * @returns {{ path: string, bytes: number }[]}
 * @example
 * binariesInGit("100644 blob 1a2b 2097152\tart/sky.png\n100644 blob 3c4d 131\tart/sea.png\n"); // [{ path: "art/sky.png", bytes: 2097152 }]
 */
export function binariesInGit(lsTree) {
  const files = [];
  for (const line of lsTree.split("\n")) {
    const match = /^\d+ blob [0-9a-f]+\s+(\d+)\t(.+)$/.exec(line);
    if (!match) continue;
    const bytes = Number(match[1]);
    if (bytes >= POINTER_MAX_BYTES && BINARY.test(match[2])) files.push({ path: match[2], bytes });
  }
  return files.sort((a, b) => b.bytes - a.bytes);
}

/**
 * The baseline pictures a checkout holds as real files, from `git lfs ls-files`: `*` marks a real file,
 * `-` a pointer.
 *
 * @param {string} lfsFiles the output of `git lfs ls-files`
 * @returns {string[]} paths relative to the checkout
 * @example
 * realBaselinePictures("2b95cf3e17 * tests/visual/baselines/home/rest/screen.webp\nb1d5a6514f - art/sky.png\n"); // ["tests/visual/baselines/home/rest/screen.webp"]
 */
export function realBaselinePictures(lfsFiles) {
  const paths = [];
  for (const line of lfsFiles.split("\n")) {
    const match = /^[0-9a-f]+ \* (.+)$/.exec(line);
    if (match && BASELINE_PICTURE.test(basename(match[1]))) paths.push(match[1]);
  }
  return paths;
}

/**
 * Whether every LFS line of the repository's attributes is under the visual-test baselines, so skipping
 * the LFS smudge in a worktree turns only baseline pictures into pointers. Fails safe: an `[attr]` macro
 * anywhere, or `filter=lfs` in a nested `.gitattributes`, counts as more than the baselines.
 *
 * @param {string} attributes the text of the root `.gitattributes`
 * @param {string[]} [nested] the texts of the other tracked `.gitattributes` files
 * @returns {boolean}
 * @example
 * onlyBaselinesInLfs("tests/visual/baselines/**\/screen*.webp filter=lfs diff=lfs merge=lfs -text\n"); // true
 */
export function onlyBaselinesInLfs(attributes, nested = []) {
  const live = (text) => text.split("\n").filter((line) => line.trim() !== "" && !line.trimStart().startsWith("#"));
  if ([attributes, ...nested].some((text) => live(text).some((line) => line.trimStart().startsWith("[attr]")))) return false;
  if (nested.some((text) => /\bfilter=lfs\b/.test(live(text).join("\n")))) return false;
  const lfs = live(attributes).filter((line) => /\bfilter=lfs\b/.test(line));
  return lfs.length > 0 && lfs.every((line) => line.trimStart().startsWith("tests/visual/baselines/"));
}

/**
 * The shell line that turns the baseline pictures of one worktree into LFS pointers, for the person to
 * run. It refuses, changing nothing, when the baselines folder has unstaged or untracked changes (a
 * re-record not yet committed would be lost). It rewrites only the baseline pictures and stages only
 * those exact paths, whose content stays the same. With only the baselines in LFS it also sets the LFS
 * smudge to skip in that worktree alone, so a later checkout writes pointers too; with art in LFS it does
 * not, since the skip would empty the art.
 *
 * @param {string} worktree absolute path of the linked worktree
 * @param {boolean} baselinesOnly from {@link onlyBaselinesInLfs}
 * @returns {string}
 * @example
 * pointerCommand("/g/lane", false).startsWith("(cd '/g/lane' && if [ -n \"$(git diff --name-only -- tests/visual/baselines)"); // true
 */
export function pointerCommand(worktree, baselinesOnly) {
  const at = quote(worktree);
  const refuse = `if [ -n "$(git diff --name-only -- tests/visual/baselines)$(git ls-files --others --exclude-standard -- tests/visual/baselines)" ]; then echo ${quote(`refused: ${worktree} has unstaged or untracked changes under tests/visual/baselines; commit or drop them first`)} >&2; exit 1; fi`;
  const skip = 'git config extensions.worktreeConfig true && git config --worktree filter.lfs.smudge "git-lfs smudge --skip -- %f" && git config --worktree filter.lfs.process "git-lfs filter-process --skip" && ';
  const pointers = `git ls-files -z -- '${BASELINE_PATTERN}' | xargs -0 -n1 sh -c 'git cat-file blob ":$0" > "$0" && git add -- "$0"'`;
  return `(cd ${at} && ${refuse} && ${baselinesOnly ? skip : ""}${pointers})`;
}

/**
 * The shell line that gives a worktree its real baseline pictures back: drops its skip-smudge settings
 * (when it had them), then `git lfs pull`: downloads the objects of baselines the worktree pulled while
 * the smudge was skipped, and writes the pictures.
 *
 * @param {string} worktree absolute path of the linked worktree
 * @param {boolean} baselinesOnly from {@link onlyBaselinesInLfs}: whether the pointer line set skip-smudge
 * @returns {string}
 * @example
 * undoPointerCommand("/g/lane", true); // "git -C '/g/lane' config --worktree --unset filter.lfs.smudge; git -C '/g/lane' config --worktree --unset filter.lfs.process; git -C '/g/lane' lfs pull"
 */
export function undoPointerCommand(worktree, baselinesOnly) {
  const at = quote(worktree);
  const unset = baselinesOnly ? `git -C ${at} config --worktree --unset filter.lfs.smudge; git -C ${at} config --worktree --unset filter.lfs.process; ` : "";
  return `${unset}git -C ${at} lfs pull`;
}

/**
 * A path or text as one single-quoted shell word.
 *
 * @param {string} text
 * @returns {string}
 */
function quote(text) {
  return `'${text.replaceAll("'", "'\\''")}'`;
}

/**
 * Whether Claude Code settings switch the `moku-editor` MCP server off.
 *
 * @param {unknown} settings the parsed `.claude/settings.local.json`
 * @returns {boolean}
 * @example
 * editorMcpDisabled({ disabledMcpjsonServers: ["moku-editor"] }); // true
 */
export function editorMcpDisabled(settings) {
  const list = /** @type {{ disabledMcpjsonServers?: unknown }} */ (settings ?? {}).disabledMcpjsonServers;
  return Array.isArray(list) && list.includes("moku-editor");
}

/**
 * Every hygiene finding for a project and the machine it is on.
 *
 * @param {Options} [options]
 * @returns {Promise<Finding[]>}
 */
export async function hygiene(options = {}) {
  const root = resolve(options.root ?? process.cwd());
  const home = options.home ?? homedir();
  const tempRoots = options.tempRoots ?? defaultTempRoots();
  const checkouts = worktrees(root);

  const [cache, targets, scratch, pictures] = await Promise.all([
    nativeCache(home),
    nativeTargets(checkouts),
    scratchpads(tempRoots, options.scratchLimit ?? SCRATCH_LIMIT_BYTES),
    lfsWorktrees(root, checkouts),
  ]);

  return [disk(root, options.freeBytes), cache, targets, scratch, ...pictures, editorMcp(checkouts), binaries(root)].filter(
    (finding) => finding !== undefined,
  );
}

/**
 * The report as lines for the person.
 *
 * @param {Finding[]} findings
 * @returns {string[]}
 * @example
 * formatHygiene([{ id: "disk", level: "warn", line: "Disk: 22.0 GiB free" }]); // ["Machine hygiene (read-only: nothing was deleted)", "[WARN] Disk: 22.0 GiB free"]
 */
export function formatHygiene(findings) {
  const lines = ["Machine hygiene (read-only: nothing was deleted)"];
  for (const finding of findings) {
    lines.push(`[${finding.level.toUpperCase()}] ${finding.line}`);
    for (const detail of finding.detail ?? []) lines.push(`       ${detail}`);
    if (finding.hint) lines.push(`       → ${finding.hint}`);
  }
  return lines;
}

/**
 * Free disk on the volume of the project.
 *
 * @param {string} root
 * @param {number | undefined} freeBytes
 * @returns {Finding}
 */
function disk(root, freeBytes) {
  let free = freeBytes;
  if (free === undefined) {
    const stats = statfsSync(root);
    free = stats.bavail * stats.bsize;
  }

  const level = diskLevel(free);
  const line = `Disk: ${formatBytes(free)} free (yellow under ${DISK_WARN_GIB} GiB, red under ${DISK_RED_GIB} GiB)`;
  if (level === "pass") return { id: "disk", level, line };

  return {
    id: "disk",
    level,
    line,
    hint: level === "fail" ? "no native build until there is room; the lines below name what is big" : "the lines below name what is big",
  };
}

/**
 * The shared native cache, `~/Library/Caches/moku-native`, one line per game key.
 *
 * @param {string} home
 * @returns {Promise<Finding | undefined>}
 */
async function nativeCache(home) {
  const dir = join(home, "Library", "Caches", "moku-native");
  if (!existsSync(dir)) return undefined;

  const sizes = await du(["-k", "-d", "1", dir]);
  if (!sizes) return { id: "native-cache", level: "info", line: `Native cache: ${tilde(dir, home)}, size not measured within ${DU_TIMEOUT_MS / 1000} s` };

  const total = sizes.get(dir) ?? 0;
  const games = [...sizes].filter(([path]) => path !== dir).sort((a, b) => b[1] - a[1]);
  return {
    id: "native-cache",
    level: "info",
    line: `Native cache: ${tilde(dir, home)} ${formatBytes(total)}, shared by every checkout of a game`,
    detail: games.map(([path, bytes]) => `${basename(path)} ${formatBytes(bytes)}`),
  };
}

/**
 * Per-checkout native targets: `target` folders under `.moku/tauri*` of any worktree. The shared native
 * cache replaced them, so each one is a leftover.
 *
 * @param {string[]} checkouts
 * @returns {Promise<Finding>}
 */
async function nativeTargets(checkouts) {
  const found = checkouts.flatMap((checkout) => targetFolders(checkout));
  if (found.length === 0) return { id: "native-targets", level: "pass", line: "Native targets: no per-checkout .moku/tauri*/…/target" };

  const sizes = await du(["-sk", ...found]);
  const rows = found.map((path) => ({ path, bytes: sizes?.get(path) }));
  rows.sort((a, b) => (b.bytes ?? 0) - (a.bytes ?? 0));
  const total = rows.reduce((sum, row) => sum + (row.bytes ?? 0), 0);

  return {
    id: "native-targets",
    level: "warn",
    line: `Native targets: ${found.length} per-checkout target folder${found.length === 1 ? "" : "s"}${sizes ? `, ${formatBytes(total)}` : ""}, left from before the shared native cache`,
    detail: rows.map((row) => `${row.path} ${row.bytes === undefined ? "(size not measured)" : formatBytes(row.bytes)}`),
    hint: "the person may delete these by hand when no build runs in that checkout; a build makes what it needs in the shared cache",
  };
}

/**
 * The `target` folders under `.moku/tauri*` of one checkout, at most three levels down.
 *
 * @param {string} checkout
 * @returns {string[]}
 */
function targetFolders(checkout) {
  const moku = join(checkout, ".moku");
  const found = [];
  for (const entry of entries(moku)) {
    if (entry.isDirectory() && entry.name.startsWith("tauri")) walkForTarget(join(moku, entry.name), 3, found);
  }
  return found;
}

/**
 * Collect `target` folders below `dir`, `depth` levels down, entering none of them.
 *
 * @param {string} dir
 * @param {number} depth
 * @param {string[]} found
 */
function walkForTarget(dir, depth, found) {
  for (const entry of entries(dir)) {
    if (!entry.isDirectory()) continue;
    if (entry.name === "target") found.push(join(dir, entry.name));
    else if (depth > 1 && !WALK_SKIP.has(entry.name)) walkForTarget(join(dir, entry.name), depth - 1, found);
  }
}

/**
 * Session scratchpads over the limit: the second level under each `claude-*` folder of the temp roots
 * (`claude-501/<project>/<session>`).
 *
 * @param {string[]} tempRoots
 * @param {number} limit
 * @returns {Promise<Finding | undefined>}
 */
async function scratchpads(tempRoots, limit) {
  const claudeDirs = [...new Set(tempRoots.flatMap((dir) => entries(dir).filter((e) => e.isDirectory() && e.name.startsWith("claude-")).map((e) => realOrSame(join(dir, e.name)))))];
  if (claudeDirs.length === 0) return undefined;

  const measured = await Promise.all(claudeDirs.map((dir) => du(["-k", "-d", "2", dir]).then((sizes) => ({ dir, sizes }))));
  const unmeasured = measured.filter((m) => !m.sizes).map((m) => m.dir);
  const big = measured
    .flatMap(({ dir, sizes }) => [...(sizes ?? [])].filter(([path, bytes]) => depthBelow(dir, path) === 2 && bytes > limit))
    .sort((a, b) => b[1] - a[1]);

  if (big.length === 0 && unmeasured.length === 0) return { id: "scratchpads", level: "pass", line: `Scratchpads: no session folder over ${formatBytes(limit)}` };

  const total = big.reduce((sum, [, bytes]) => sum + bytes, 0);
  return {
    id: "scratchpads",
    level: big.length > 0 ? "warn" : "info",
    line:
      big.length > 0
        ? `Scratchpads: ${big.length} session folder${big.length === 1 ? "" : "s"} over ${formatBytes(limit)}, ${formatBytes(total)} in all`
        : "Scratchpads: size not measured",
    detail: [...big.map(([path, bytes]) => `${path} ${formatBytes(bytes)}`), ...unmeasured.map((dir) => `${dir} (not measured within ${DU_TIMEOUT_MS / 1000} s)`)],
    hint: big.length > 0 ? "a native build in a scratchpad or with its own CARGO_TARGET_DIR is the usual cause; the person may delete a finished session's folder" : undefined,
  };
}

/**
 * Linked worktrees that hold real LFS baseline pictures, as information: a lane runs no pixel leg, so
 * pointers do. The main checkout and a night checkout (`*-night`) keep the pictures and are not named.
 * Also says when `.gitattributes` uses LFS and `git-lfs` is
 * missing or not set up.
 *
 * @param {string} root
 * @param {string[]} checkouts
 * @returns {Promise<Finding[]>}
 */
async function lfsWorktrees(root, checkouts) {
  const attributes = readText(join(root, ".gitattributes")) ?? "";
  if (!/filter=lfs/.test(attributes)) return [];

  if (!run("git", ["lfs", "version"], root)) {
    return [{ id: "git-lfs", level: "fail", line: "Git LFS: .gitattributes uses LFS, but git-lfs is not installed", hint: "brew install git-lfs (macOS), sudo apt install git-lfs, or https://git-lfs.com; then git lfs install --local" }];
  }
  if (!run("git", ["config", "--get", "filter.lfs.process"], root)) {
    return [{ id: "git-lfs", level: "warn", line: "Git LFS: installed, but its filters are not set up in this repository", hint: "git lfs install --local" }];
  }

  const lanes = checkouts.slice(1).filter((checkout) => !KEEPS_PICTURES.test(checkout));
  const nested = (run("git", ["ls-files", "--", "*.gitattributes"], root) ?? "")
    .split("\n")
    .filter((path) => path !== "" && path !== ".gitattributes")
    .map((path) => readText(join(root, path)) ?? "");
  const baselinesOnly = onlyBaselinesInLfs(attributes, nested);
  const rows = [];
  for (const lane of lanes) {
    const pictures = realBaselinePictures(run("git", ["lfs", "ls-files"], lane) ?? "");
    if (pictures.length === 0) continue;
    const bytes = pictures.reduce((sum, path) => sum + fileSize(join(lane, path)), 0);
    rows.push({ lane, count: pictures.length, bytes });
  }
  if (rows.length === 0) return [{ id: "lfs-worktrees", level: "pass", line: `LFS pictures: ${lanes.length === 0 ? "no linked worktree" : "no linked worktree holds real baseline pictures"}` }];

  rows.sort((a, b) => b.bytes - a.bytes);
  const total = rows.reduce((sum, row) => sum + row.bytes, 0);
  return [
    {
      id: "lfs-worktrees",
      level: "info",
      line: `LFS pictures: ${rows.length === 1 ? "1 linked worktree holds" : `${rows.length} linked worktrees hold`} real baseline pictures, ${formatBytes(total)} in all`,
      detail: rows.flatMap((row) => [
        `${row.lane} ${row.count} pictures, ${formatBytes(row.bytes)}`,
        `  pointers: ${pointerCommand(row.lane, baselinesOnly)}`,
        `  undo:     ${undoPointerCommand(row.lane, baselinesOnly)}`,
      ]),
      hint: baselinesOnly
        ? "a lane runs no pixel leg and needs only pointers; `pointers` makes it keep pointers from now on (only the baselines are in LFS, so the art stays real) and refuses while the baselines folder has uncommitted changes; `undo` gives the pictures back. Before art ever moves to LFS, run `undo` in every such lane"
        : "a lane runs no pixel leg and needs only pointers; `pointers` writes them (a later checkout that changes a baseline writes that picture again: art is in LFS too, so no skip-smudge) and refuses while the baselines folder has uncommitted changes; `undo` gives the pictures back",
    },
  ];
}

/**
 * The `moku-editor` MCP server switched off in `.claude/settings.local.json` of a checkout that has it
 * in `.mcp.json`.
 *
 * @param {string[]} checkouts
 * @returns {Finding | undefined}
 */
function editorMcp(checkouts) {
  const withEditor = checkouts.filter((checkout) => /"moku-editor"/.test(readText(join(checkout, ".mcp.json")) ?? ""));
  if (withEditor.length === 0) return undefined;

  const off = withEditor.filter((checkout) => editorMcpDisabled(readJson(join(checkout, ".claude", "settings.local.json"))));
  if (off.length === 0) return { id: "editor-mcp", level: "pass", line: "Editor MCP: moku-editor is not switched off in any checkout" };

  return {
    id: "editor-mcp",
    level: "warn",
    line: `Editor MCP: moku-editor is switched off in ${off.length} checkout${off.length === 1 ? "" : "s"}, so a session there has no editor tools`,
    detail: off.map((checkout) => join(checkout, ".claude", "settings.local.json")),
    hint: "remove \"moku-editor\" from disabledMcpjsonServers there, then restart the session",
  };
}

/**
 * Binary files tracked in plain git at `HEAD`.
 *
 * @param {string} root
 * @returns {Finding | undefined}
 */
function binaries(root) {
  const tree = run("git", ["ls-tree", "-r", "-l", "HEAD"], root);
  if (tree === undefined) return undefined;

  const files = binariesInGit(tree);
  if (files.length === 0) return { id: "binaries", level: "pass", line: "Binaries: none in plain git" };

  const total = files.reduce((sum, file) => sum + file.bytes, 0);
  const big = files.filter((file) => file.bytes >= BIG_BINARY_BYTES);
  return {
    id: "binaries",
    level: "info",
    line: `Binaries: ${files.length} binary file${files.length === 1 ? "" : "s"} in plain git, ${formatBytes(total)}${big.length > 0 ? `; ${big.length} of ${formatBytes(BIG_BINARY_BYTES)} or more` : ""}`,
    detail: files.slice(0, 5).map((file) => `${file.path} ${formatBytes(file.bytes)}`),
  };
}

/**
 * Every checkout of the repository, the main one first; only the project itself outside git.
 *
 * @param {string} root
 * @returns {string[]}
 */
function worktrees(root) {
  const list = run("git", ["worktree", "list", "--porcelain"], root);
  if (!list) return [root];

  const paths = [];
  for (const block of list.split("\n\n")) {
    const path = /^worktree (.+)$/m.exec(block)?.[1];
    if (path && !/^bare$/m.test(block) && existsSync(path)) paths.push(path);
  }
  return paths.length > 0 ? paths : [root];
}

/**
 * The system temp roots that hold `claude-*` folders: `/private/tmp` (macOS `/tmp`), `/tmp` and `os.tmpdir()`.
 *
 * @returns {string[]}
 */
function defaultTempRoots() {
  return [...new Set(["/private/tmp", "/tmp", tmpdir()].filter((dir) => existsSync(dir)).map(realOrSame))];
}

/**
 * Run `du` with a time limit and read `<kilobytes>\t<path>` lines into bytes by path. Undefined when it
 * did not finish in time. A folder it may not read still leaves the others' lines.
 *
 * @param {string[]} args
 * @returns {Promise<Map<string, number> | undefined>}
 */
function du(args) {
  return new Promise((done) => {
    const child = spawn("du", args, { stdio: ["ignore", "pipe", "ignore"] });
    let out = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      done(undefined);
    }, DU_TIMEOUT_MS);
    child.stdout.on("data", (chunk) => {
      out += chunk;
    });
    child.on("error", () => {
      clearTimeout(timer);
      done(undefined);
    });
    child.on("close", (code, signal) => {
      clearTimeout(timer);
      if (signal) return;
      const sizes = new Map();
      for (const line of out.split("\n")) {
        const match = /^(\d+)\t(.+)$/.exec(line);
        if (match) sizes.set(match[2], Number(match[1]) * 1024);
      }
      done(sizes);
    });
  });
}

/**
 * Run a command in a folder and return its output, or undefined when it failed.
 *
 * @param {string} command
 * @param {string[]} args
 * @param {string} cwd
 * @returns {string | undefined}
 */
function run(command, args, cwd) {
  const result = spawnSync(command, args, { cwd, encoding: "utf8", timeout: DU_TIMEOUT_MS, maxBuffer: 64 * MIB });
  return result.status === 0 ? result.stdout : undefined;
}

/**
 * How many folder levels `path` lies below `dir`.
 *
 * @param {string} dir
 * @param {string} path
 * @returns {number}
 */
function depthBelow(dir, path) {
  const rel = relative(dir, path);
  return rel === "" ? 0 : rel.split(sep).length;
}

/**
 * The entries of a folder, or none when it cannot be read.
 *
 * @param {string} dir
 * @returns {import("node:fs").Dirent[]}
 */
function entries(dir) {
  try {
    return readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

/**
 * @param {string} path
 * @returns {string | undefined}
 */
function readText(path) {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return undefined;
  }
}

/**
 * @param {string} path
 * @returns {unknown}
 */
function readJson(path) {
  const text = readText(path);
  if (text === undefined) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/**
 * @param {string} path
 * @returns {number}
 */
function fileSize(path) {
  try {
    return statSync(path).size;
  } catch {
    return 0;
  }
}

/**
 * @param {string} path
 * @returns {string}
 */
function realOrSame(path) {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
}

/**
 * @param {string} path
 * @param {string} home
 * @returns {string}
 */
function tilde(path, home) {
  return path.startsWith(`${home}${sep}`) ? `~${path.slice(home.length)}` : path;
}

// Run directly: print the report
if (process.argv[1] && realOrSame(process.argv[1]) === realOrSame(fileURLToPath(import.meta.url))) {
  const argv = process.argv.slice(2);
  const at = argv.indexOf("--root");
  const root = at >= 0 ? argv[at + 1] : undefined;
  const tempRoots = argv.flatMap((arg, i) => (arg === "--temp-root" && argv[i + 1] ? [argv[i + 1]] : []));
  const findings = await hygiene({ ...(root ? { root } : {}), ...(tempRoots.length > 0 ? { tempRoots } : {}) });
  console.log(argv.includes("--json") ? JSON.stringify(findings, null, 2) : formatHygiene(findings).join("\n"));
}
