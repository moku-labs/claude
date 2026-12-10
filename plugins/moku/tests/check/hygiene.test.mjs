import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { binariesInGit, diskLevel, editorMcpDisabled, formatBytes, formatHygiene, hygiene, onlyBaselinesInLfs, pointerCommand, realBaselinePictures, undoPointerCommand } from "../../lib/check/hygiene.mjs";

const GIB = 1024 ** 3;
const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "lib", "check", "hygiene.mjs");
const HAS_LFS = spawnSync("git", ["lfs", "version"]).status === 0;

/** A git repository in a fresh temp folder, with one commit of the given files. */
function repo(files = {}) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "moku-hygiene-")));
  const git = (...args) => execFileSync("git", ["-C", root, ...args], { encoding: "utf8" });
  git("init", "-q", "-b", "main");
  for (const [path, body] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), body);
  }
  return { root, git };
}

/** Bytes that do not compress, so `du` counts them whole. */
function noise(bytes) {
  const buffer = Buffer.alloc(bytes);
  for (let i = 0; i < bytes; i += 1) buffer[i] = (i * 2654435761) >>> 24;
  return buffer;
}

const byId = (findings, id) => findings.find((finding) => finding.id === id);

describe("hygiene: pure readings", () => {
  it("colours free disk: green from 30 GiB, yellow under 30, red under 15", () => {
    assert.equal(diskLevel(56 * GIB), "pass");
    assert.equal(diskLevel(30 * GIB), "pass");
    assert.equal(diskLevel(29.9 * GIB), "warn");
    assert.equal(diskLevel(15 * GIB), "warn");
    assert.equal(diskLevel(14.9 * GIB), "fail");
  });

  it("formats sizes the way a person reads them", () => {
    assert.equal(formatBytes(1536 * 1024 ** 2), "1.5 GiB");
    assert.equal(formatBytes(659 * 1024 ** 2), "659 MiB");
    assert.equal(formatBytes(200), "1 KiB");
  });

  it("lists binaries in plain git, biggest first, and leaves out LFS pointers and code", () => {
    const tree = [
      "100644 blob 1a2b 2097152\tart/sky.png",
      "100644 blob 3c4d 131\tart/sea.png",
      "100644 blob 5e6f 4096\tfonts/body.woff2",
      "100644 blob 7a8b 900000\tsrc/big.ts",
      "040000 tree 9c0d       -\tart",
    ].join("\n");
    assert.deepEqual(binariesInGit(tree), [
      { path: "art/sky.png", bytes: 2097152 },
      { path: "fonts/body.woff2", bytes: 4096 },
    ]);
  });

  it("names only baseline pictures that are real files, not pointers and not art", () => {
    const listed = [
      "2b95cf3e17 * tests/visual/baselines/home/rest/screen.webp",
      "b1d5a6514f - tests/visual/baselines/home/tapped/screen.webp",
      "22186f51c8 * tests/visual/baselines/home/rest/screen.webgl.webp",
      "3c4d5e6f70 * features/home/assets/sky.webp",
    ].join("\n");
    assert.deepEqual(realBaselinePictures(listed), ["tests/visual/baselines/home/rest/screen.webp", "tests/visual/baselines/home/rest/screen.webgl.webp"]);
  });

  it("reads the moku-editor server as switched off only from disabledMcpjsonServers", () => {
    assert.equal(editorMcpDisabled({ disabledMcpjsonServers: ["moku-editor"] }), true);
    assert.equal(editorMcpDisabled({ enabledMcpjsonServers: ["moku-editor"], disabledMcpjsonServers: [] }), false);
    assert.equal(editorMcpDisabled({}), false);
    assert.equal(editorMcpDisabled(undefined), false);
  });
});

describe("hygiene: a project on disk", () => {
  it("reports red disk, leftover native targets, big scratchpads, the editor switched off and a big binary", async () => {
    const { root, git } = repo({
      ".mcp.json": JSON.stringify({ mcpServers: { "moku-editor": { command: "bunx", args: ["moku-editor", "mcp"] } } }),
      ".claude/settings.local.json": JSON.stringify({ disabledMcpjsonServers: ["moku-editor"] }),
      "art/sky.png": noise(1100 * 1024),
      ".moku/tauri/src-tauri/target/debug/app": noise(64 * 1024),
      ".moku/tauri-dev/target/x": "x",
      ".moku/tauri/src-tauri/gen/android/target/x": "never reached: gen is skipped",
      ".moku/other/target/x": "not a tauri folder",
    });
    git("add", "art/sky.png", ".mcp.json");
    git("commit", "-qm", "init");

    const home = realpathSync(mkdtempSync(join(tmpdir(), "moku-hygiene-home-")));
    mkdirSync(join(home, "Library", "Caches", "moku-native", "my-game-1a2b"), { recursive: true });
    writeFileSync(join(home, "Library", "Caches", "moku-native", "my-game-1a2b", "Cargo.lock"), noise(8 * 1024));

    const temp = realpathSync(mkdtempSync(join(tmpdir(), "moku-hygiene-tmp-")));
    mkdirSync(join(temp, "claude-501", "-Users-a-game", "session-big"), { recursive: true });
    mkdirSync(join(temp, "claude-501", "-Users-a-game", "session-small"), { recursive: true });
    writeFileSync(join(temp, "claude-501", "-Users-a-game", "session-big", "blob"), noise(256 * 1024));
    writeFileSync(join(temp, "claude-501", "-Users-a-game", "session-small", "blob"), "x");
    mkdirSync(join(temp, "not-claude", "a", "b"), { recursive: true });
    writeFileSync(join(temp, "not-claude", "a", "b", "blob"), noise(256 * 1024));

    const findings = await hygiene({ root, home, tempRoots: [temp], freeBytes: 10 * GIB, scratchLimit: 128 * 1024 });

    assert.equal(byId(findings, "disk").level, "fail");
    assert.match(byId(findings, "disk").line, /10\.0 GiB free/);

    const cache = byId(findings, "native-cache");
    assert.equal(cache.level, "info");
    assert.match(cache.line, /~\/Library\/Caches\/moku-native/);
    assert.match(cache.detail[0], /^my-game-1a2b /);

    const targets = byId(findings, "native-targets");
    assert.equal(targets.level, "warn");
    assert.deepEqual(targets.detail.map((line) => line.split(" ")[0]).sort(), [join(root, ".moku", "tauri", "src-tauri", "target"), join(root, ".moku", "tauri-dev", "target")].sort());

    const scratch = byId(findings, "scratchpads");
    assert.equal(scratch.level, "warn");
    assert.equal(scratch.detail.length, 1);
    assert.match(scratch.detail[0], /session-big /);

    const editor = byId(findings, "editor-mcp");
    assert.equal(editor.level, "warn");
    assert.deepEqual(editor.detail, [join(root, ".claude", "settings.local.json")]);

    const binaries = byId(findings, "binaries");
    assert.equal(binaries.level, "info", "art in plain git is information, not a warning");
    assert.equal(binaries.hint, undefined);
    assert.match(binaries.detail[0], /^art\/sky\.png 1 MiB$/);

    // Read-only: the leftovers are all still there
    assert.deepEqual(readdirSync(join(root, ".moku")).sort(), ["other", "tauri", "tauri-dev"]);
    assert.deepEqual(readdirSync(join(temp, "claude-501", "-Users-a-game")).sort(), ["session-big", "session-small"]);
  });

  it("is quiet on a clean project: green disk, no cache line, no targets, no scratchpads, no editor line", async () => {
    const { root, git } = repo({ "index.ts": "export {};\n" });
    git("add", "-A");
    git("commit", "-qm", "init");
    const home = realpathSync(mkdtempSync(join(tmpdir(), "moku-hygiene-home-")));
    const temp = realpathSync(mkdtempSync(join(tmpdir(), "moku-hygiene-tmp-")));

    const findings = await hygiene({ root, home, tempRoots: [temp], freeBytes: 80 * GIB });

    assert.deepEqual(
      findings.map((finding) => [finding.id, finding.level]),
      [
        ["disk", "pass"],
        ["native-targets", "pass"],
        ["binaries", "pass"],
      ],
    );
    assert.equal(formatHygiene(findings)[0], "Machine hygiene (read-only: nothing was deleted)");
  });

  it("names a lane that holds real baseline pictures as information, with a pointer line that works; not main, not the night checkout", { skip: !HAS_LFS && "git-lfs is not installed" }, async () => {
    const { root, git } = repo({
      ".gitattributes": "tests/visual/baselines/**/screen*.webp filter=lfs diff=lfs merge=lfs -text\n",
      "tests/visual/baselines/home/rest/screen.webp": noise(4096),
      "art/sky.webp": noise(2048),
    });
    git("lfs", "install", "--local");
    git("add", "-A");
    git("commit", "-qm", "init");
    const lane = join(root, ".claude", "worktrees", "lane");
    git("worktree", "add", "-q", "--detach", lane);
    const night = realpathSync(mkdtempSync(join(tmpdir(), "moku-hygiene-n-"))) + "/game-night";
    git("worktree", "add", "-q", "--detach", night);

    const home = realpathSync(mkdtempSync(join(tmpdir(), "moku-hygiene-home-")));
    const findings = await hygiene({ root, home, tempRoots: [], freeBytes: 80 * GIB });

    const pictures = byId(findings, "lfs-worktrees");
    assert.equal(pictures.level, "info");
    assert.equal(pictures.detail[0], `${lane} 1 pictures, 4 KiB`);
    assert.equal(pictures.detail.length, 3, "the night checkout keeps its pictures and is not named");
    assert.equal(pictures.detail[2], `  undo:     ${undoPointerCommand(lane, true)}`);
    assert.equal(byId(findings, "binaries").level, "info", "the art in plain git is information only");

    // The pointer line, run as the person would, leaves the lane with a pointer, a clean status and real art
    const line = pictures.detail[1].replace(/^\s*pointers: /, "");
    execFileSync("sh", ["-c", line]);
    assert.match(execFileSync("git", ["-C", lane, "lfs", "ls-files"], { encoding: "utf8" }), /^[0-9a-f]+ - tests\/visual\/baselines\/home\/rest\/screen\.webp$/m);
    assert.equal(execFileSync("git", ["-C", lane, "status", "--short"], { encoding: "utf8" }), "");
    assert.equal(execFileSync("git", ["-C", root, "lfs", "ls-files"], { encoding: "utf8" }).includes(" * "), true, "main keeps its picture");
    const after = await hygiene({ root, home, tempRoots: [], freeBytes: 80 * GIB });
    assert.equal(byId(after, "lfs-worktrees").level, "pass");
  });

  it("the pointer line refuses on uncommitted baselines, leaves other work as it was, and the undo line brings the pictures back", { skip: !HAS_LFS && "git-lfs is not installed" }, () => {
    const { root, git } = repo({
      ".gitattributes": "tests/visual/baselines/**/screen*.webp filter=lfs diff=lfs merge=lfs -text\n",
      "tests/visual/baselines/home/rest/screen.webp": noise(4096),
      "tests/visual/baselines/home/rest/describe.json": "{}\n",
      "core/state.ts": "export {};\n",
    });
    git("lfs", "install", "--local");
    git("add", "-A");
    git("commit", "-qm", "init");
    const lane = join(root, ".claude", "worktrees", "lane");
    git("worktree", "add", "-q", "--detach", lane);
    const inLane = (...args) => execFileSync("git", ["-C", lane, ...args], { encoding: "utf8" });
    const sh = (line) => spawnSync("sh", ["-c", line], { encoding: "utf8" });

    // Uncommitted baselines: refused, nothing changed, no skip-smudge set
    writeFileSync(join(lane, "tests/visual/baselines/home/rest/describe.json"), "{\"x\":1}\n");
    writeFileSync(join(lane, "tests/visual/baselines/home/rest/new.json"), "{}\n");
    const refused = sh(pointerCommand(lane, true));
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /^refused: .* has unstaged or untracked changes under tests\/visual\/baselines/);
    assert.equal(inLane("status", "--short"), " M tests/visual/baselines/home/rest/describe.json\n?? tests/visual/baselines/home/rest/new.json\n");
    assert.match(inLane("lfs", "ls-files"), / \* tests\/visual\/baselines\/home\/rest\/screen\.webp/);
    assert.equal(spawnSync("git", ["-C", lane, "config", "--get", "filter.lfs.process"], { encoding: "utf8" }).stdout.trim(), "git-lfs filter-process");
    inLane("checkout", "-q", "--", "tests/visual/baselines");
    execFileSync("rm", [join(lane, "tests/visual/baselines/home/rest/new.json")]);

    // Clean baselines, other work in the lane: pointers written, the other work neither staged nor touched
    writeFileSync(join(lane, "core/state.ts"), "export const a = 1;\n");
    writeFileSync(join(lane, "core/new.ts"), "export {};\n");
    assert.equal(sh(pointerCommand(lane, true)).status, 0);
    assert.match(inLane("lfs", "ls-files"), / - tests\/visual\/baselines\/home\/rest\/screen\.webp/);
    assert.equal(inLane("status", "--short"), " M core/state.ts\n?? core/new.ts\n");
    assert.equal(inLane("diff", "--cached", "--name-only"), "");

    // Undo: the skip-smudge settings go, the picture is real again, the other work is still as it was
    assert.equal(sh(undoPointerCommand(lane, true)).status, 0);
    assert.match(inLane("lfs", "ls-files"), / \* tests\/visual\/baselines\/home\/rest\/screen\.webp/);
    assert.equal(inLane("status", "--short"), " M core/state.ts\n?? core/new.ts\n");
    assert.equal(spawnSync("git", ["-C", lane, "config", "--worktree", "--get", "filter.lfs.process"]).status, 1, "no worktree LFS setting is left");
  });

  it("the undo line downloads a baseline the lane pulled while the smudge was skipped", { skip: !HAS_LFS && "git-lfs is not installed" }, () => {
    const up = realpathSync(mkdtempSync(join(tmpdir(), "moku-hygiene-up-")));
    execFileSync("git", ["init", "-q", "--bare", "-b", "main", up]);
    const { root, git } = repo({
      ".gitattributes": "tests/visual/baselines/**/screen*.webp filter=lfs diff=lfs merge=lfs -text\n",
      "tests/visual/baselines/home/rest/screen.webp": noise(4096),
    });
    git("lfs", "install", "--local");
    git("add", "-A");
    git("commit", "-qm", "init");
    git("remote", "add", "origin", up);
    git("push", "-q", "origin", "main");
    const lane = join(root, ".claude", "worktrees", "lane");
    git("worktree", "add", "-q", "--detach", lane);
    assert.equal(spawnSync("sh", ["-c", pointerCommand(lane, true)]).status, 0);

    // Another clone re-records the baseline and pushes; the lane takes it with the smudge skipped
    const other = realpathSync(mkdtempSync(join(tmpdir(), "moku-hygiene-other-")));
    execFileSync("git", ["clone", "-q", up, other]);
    const inOther = (...args) => execFileSync("git", ["-C", other, ...args], { encoding: "utf8" });
    inOther("lfs", "install", "--local");
    writeFileSync(join(other, "tests/visual/baselines/home/rest/screen.webp"), Buffer.from(noise(4096)).reverse());
    inOther("commit", "-qam", "re-record");
    inOther("push", "-q", "origin", "main");
    const inLane = (...args) => execFileSync("git", ["-C", lane, ...args], { encoding: "utf8" });
    inLane("fetch", "-q", "origin");
    inLane("checkout", "-q", "--detach", "origin/main");
    assert.match(inLane("lfs", "ls-files"), / - tests\/visual\/baselines\/home\/rest\/screen\.webp/);

    assert.equal(spawnSync("sh", ["-c", undoPointerCommand(lane, true)]).status, 0);
    assert.match(inLane("lfs", "ls-files"), / \* tests\/visual\/baselines\/home\/rest\/screen\.webp/, "lfs pull fetched the new object");
    assert.equal(inLane("status", "--short"), "");
  });

  it("skips the LFS smudge only when nothing but the baselines is in LFS", () => {
    assert.equal(onlyBaselinesInLfs("tests/visual/baselines/**/screen*.webp filter=lfs diff=lfs merge=lfs -text\n"), true);
    assert.equal(onlyBaselinesInLfs("tests/visual/baselines/**/screen*.webp filter=lfs\n*.png filter=lfs diff=lfs merge=lfs -text\n"), false);
    assert.equal(onlyBaselinesInLfs("# *.png filter=lfs\n"), false);
    assert.equal(onlyBaselinesInLfs("tests/visual/baselines/**/screen*.webp filter=lfs\n", ["*.png filter=lfs diff=lfs merge=lfs -text\n"]), false, "a nested .gitattributes with LFS");
    assert.equal(onlyBaselinesInLfs("tests/visual/baselines/**/screen*.webp filter=lfs\n", ["*.json text\n"]), true);
    assert.equal(onlyBaselinesInLfs("[attr]pic filter=lfs diff=lfs merge=lfs -text\ntests/visual/baselines/**/screen*.webp pic filter=lfs\n"), false, "a macro fails safe");
    assert.match(pointerCommand("/g/lane", true), /config --worktree filter\.lfs\.process "git-lfs filter-process --skip"/);
    assert.doesNotMatch(pointerCommand("/g/lane", false), /--skip/);
  });

  it("says when .gitattributes uses LFS and the repository has no LFS filters", { skip: !HAS_LFS && "git-lfs is not installed" }, async () => {
    const { root } = repo({ ".gitattributes": "*.webp filter=lfs diff=lfs merge=lfs -text\n" });
    // A machine-wide `git lfs install` (a developer's ~/.gitconfig, the CI image's /etc/gitconfig) sets the filters for
    // every repository, so the repository has none of its own only when git reads no global or system config
    const saved = { global: process.env.GIT_CONFIG_GLOBAL, nosystem: process.env.GIT_CONFIG_NOSYSTEM };
    process.env.GIT_CONFIG_GLOBAL = join(root, "no-global-gitconfig");
    process.env.GIT_CONFIG_NOSYSTEM = "1";
    let findings;
    try {
      findings = await hygiene({ root, home: root, tempRoots: [], freeBytes: 80 * GIB });
    } finally {
      for (const [key, name] of [["global", "GIT_CONFIG_GLOBAL"], ["nosystem", "GIT_CONFIG_NOSYSTEM"]]) {
        if (saved[key] === undefined) delete process.env[name];
        else process.env[name] = saved[key];
      }
    }
    const lfs = byId(findings, "git-lfs");
    assert.equal(lfs.level, "warn");
    assert.equal(lfs.hint, "git lfs install --local");
  });

  it("runs as a script and prints the report, or JSON with --json", () => {
    const { root } = repo();
    const temp = realpathSync(mkdtempSync(join(tmpdir(), "moku-hygiene-tmp-")));
    const text = execFileSync("node", [SCRIPT, "--root", root, "--temp-root", temp], { encoding: "utf8" });
    assert.match(text, /^Machine hygiene \(read-only: nothing was deleted\)\n\[(PASS|WARN|FAIL)\] Disk: /);
    const json = JSON.parse(execFileSync("node", [SCRIPT, "--root", root, "--temp-root", temp, "--json"], { encoding: "utf8" }));
    assert.equal(json[0].id, "disk");
    assert.equal(json.some((finding) => finding.id === "scratchpads"), false, "an empty temp root has no claude-* folder");
  });
});
