import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { loadLedger } from "../../lib/rails/ledger.mjs";
import { relatedBase } from "../../lib/rails/related-tests.mjs";
import { appendRun, fullKey, readRuns, treeKey } from "../../lib/rails/test-runs.mjs";

const CLI = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "bin", "moku-rails");
const ID = "2026-12-04-related";

/** Run the CLI inside a project directory and capture code plus output. */
function rails(root, ...args) {
  const run = spawnSync("node", [CLI, ...args, "--root", root], { encoding: "utf8" });
  return { code: run.status, text: `${run.stdout}${run.stderr}` };
}

/** @param {string} cwd @param {string[]} args */
function git(cwd, ...args) {
  return execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.test", ...args], { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
}

/**
 * A project whose `test` script is `vitest run`, served by a fake `vitest` in `node_modules/.bin`, with
 * `typecheck` and `lint` scripts. Every call is written to a journal outside the project, and switches
 * outside the project turn a step red or change what the related run prints:
 * `related` = "some" (3 tests), "none" (Vitest's own "No test files found"), "silent" (nothing), "red".
 */
function project({ setting, testScript = "vitest run", git: inGit = true, checks = true } = {}) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "moku-related-")));
  const outside = realpathSync(mkdtempSync(join(tmpdir(), "moku-related-io-")));
  const journal = join(outside, "journal");
  const switches = (name) => join(outside, name);

  const fake = `#!/usr/bin/env node
const fs = require("node:fs");
const args = process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(journal)}, "vitest " + args.join(" ") + "\\n");
const at = (name) => { try { return fs.readFileSync(${JSON.stringify(outside)} + "/" + name, "utf8").trim(); } catch { return ""; } };
const totals = (passed, failed) => " Test Files  " + (failed ? failed + " failed | " : "") + "1 passed (" + (failed ? 2 : 1) + ")\\n      Tests  " + (failed ? failed + " failed | " : "") + passed + " passed (" + (passed + failed) + ")\\n";
if (args.includes("--changed")) {
  const mode = at("related") || "some";
  if (mode === "none") { console.log("No test files found, exiting with code 0"); process.exit(0); }
  if (mode === "none-exit-1") { console.log("No test files found, exiting with code 1"); process.exit(1); }
  if (mode === "silent") process.exit(0);
  if (mode === "red") { console.log(totals(2, 1)); process.exit(1); }
  console.log(totals(3, 0)); process.exit(0);
}
const red = at("full") === "red";
console.log(totals(red ? 9 : 10, red ? 1 : 0));
process.exit(red ? 1 : 0);
`;
  mkdirSync(join(root, "node_modules", ".bin"), { recursive: true });
  writeFileSync(join(root, "node_modules", ".bin", "vitest"), fake);
  chmodSync(join(root, "node_modules", ".bin", "vitest"), 0o755);

  const step = (name) => `const fs = require("node:fs"); fs.appendFileSync(${JSON.stringify(journal)}, "${name}\\n"); process.exit(fs.existsSync(${JSON.stringify(switches(name))}) ? 1 : 0);`;
  writeFileSync(join(root, "typecheck.cjs"), step("typecheck"));
  writeFileSync(join(root, "lint.cjs"), step("lint"));
  writeFileSync(join(root, "package.json"), JSON.stringify({ name: "game", scripts: { test: testScript, ...(checks ? { typecheck: "node typecheck.cjs", lint: "node lint.cjs" } : {}) } }));
  writeFileSync(join(root, ".gitignore"), "node_modules/\n.claude/moku.local.md\n");
  if (setting) {
    mkdirSync(join(root, ".claude"), { recursive: true });
    writeFileSync(join(root, ".claude", "moku.local.md"), `---\n${setting}\n---\n`);
  }

  rails(root, "session", "start");
  mkdirSync(join(root, ".planning"), { recursive: true });
  writeFileSync(join(root, ".planning", "moku.md"), "type: game\nname: game\n");
  if (inGit) {
    git(root, "init", "-q", "-b", "main");
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", "init");
  }

  // The change, opened on that commit, and one edit of its own
  assert.equal(rails(root, "open", ID, "--size", "S", "--type", "fix").code, 0);
  for (const station of ["build", "verify"]) {
    rails(root, "enter", station, "--change", ID);
    rails(root, "done", station, "--change", ID);
  }
  writeFileSync(join(root, "streak.ts"), "export const streak = 1;\n");

  return {
    root,
    calls: () => (existsSync(journal) ? readFileSync(journal, "utf8").trim().split("\n") : []),
    set: (name, value = "") => writeFileSync(switches(name), value),
  };
}

describe("closeTests: related", () => {
  it("is off by default: the whole script runs and nothing else", () => {
    const { root, calls } = project();

    assert.equal(rails(root, "check", "tests").code, 0);
    assert.deepEqual(calls(), ["vitest run"]);
  });

  it("runs typecheck, lint and the tests related to the change since its start commit, and says so", () => {
    const { root, calls } = project({ setting: "closeTests: related" });
    const start = git(root, "rev-parse", "HEAD");

    const check = rails(root, "check", "tests");

    assert.equal(check.code, 0, check.text);
    assert.deepEqual(calls(), ["typecheck", "lint", `vitest run --changed ${start}`]);
    assert.match(check.text, new RegExp(`closeTests: related: typecheck, lint, 3 related tests since ${start.slice(0, 7)} green, not the whole script; it runs once before push`));
    assert.equal(loadLedger(root).testsGreenAt, undefined, "a related run never stands for the whole script");

    const [entry] = readRuns(root);
    assert.deepEqual([entry.by, entry.scope, entry.outcome, entry.passed, entry.key], ["rails", "subset", "green", 3, `vitest run --changed ${start}`]);
  });

  it("closes the change with the related run", () => {
    const { root, calls } = project({ setting: "closeTests: related" });

    const closed = rails(root, "close");

    assert.equal(closed.code, 0, closed.text);
    assert.match(closed.text, /Confirmed at close: tests, verify, docs/);
    assert.equal(calls().filter((call) => call === "vitest run").length, 0, "the whole script never ran");
  });

  it("falls back to the whole script when no test is related, and says why", () => {
    const { root, calls, set } = project({ setting: "closeTests: related" });
    set("related", "none");

    const check = rails(root, "check", "tests");

    assert.equal(check.code, 0, check.text);
    assert.equal(calls().at(-1), "vitest run");
    assert.match(check.text, /closeTests: related found no test related to the change since [0-9a-f]{7}, so the whole script ran/);
  });

  it("falls back when the related run prints no totals", () => {
    const { root, calls, set } = project({ setting: "closeTests: related" });
    set("related", "silent");

    const check = rails(root, "check", "tests");

    assert.equal(check.code, 0);
    assert.equal(calls().at(-1), "vitest run");
    assert.match(check.text, /could not read which tests ran, so the whole script ran/);
  });

  it("falls back when the test script is not one `vitest run`", () => {
    const { root, calls } = project({ setting: "closeTests: related", testScript: "vitest run && node lint.cjs" });

    const check = rails(root, "check", "tests");

    assert.equal(check.code, 0);
    assert.ok(!calls().includes("typecheck"));
    assert.match(check.text, /needs a test script that is one `vitest run`/);
  });

  it("falls back when the change has no start commit", () => {
    const { root, calls } = project({ setting: "closeTests: related", git: false });

    const check = rails(root, "check", "tests");

    assert.equal(check.code, 0);
    assert.deepEqual(calls(), ["vitest run"]);
    assert.match(check.text, /needs the commit the change was opened on/);
  });

  it("a fallback to a red whole script is refused, and the refusal says it fell back", () => {
    const { root, set } = project({ setting: "closeTests: related" });
    set("related", "none");
    set("full", "red");

    const check = rails(root, "check", "tests");

    assert.equal(check.code, 2);
    assert.match(check.text, /test script is red/);
    assert.match(check.text, /Note: \(closeTests: related found no test related/);
  });

  it("refuses on a red related test, without running the whole script", () => {
    const { root, calls, set } = project({ setting: "closeTests: related" });
    set("related", "red");

    const check = rails(root, "check", "tests");

    assert.equal(check.code, 2);
    assert.match(check.text, /The run of the tests related to the change since [0-9a-f]{7} is red/);
    assert.ok(!calls().includes("vitest run"));
    assert.equal(readRuns(root).at(-1).outcome, "red");
  });

  it("refuses on a red lint, before any test runs", () => {
    const { root, calls, set } = project({ setting: "closeTests: related" });
    set("lint");

    const check = rails(root, "check", "tests");

    assert.equal(check.code, 2);
    assert.match(check.text, /The lint script is red/);
    assert.deepEqual(calls(), ["typecheck", "lint"]);
  });

  it("runs the whole script with --full", () => {
    const { root, calls } = project({ setting: "closeTests: related" });

    assert.equal(rails(root, "check", "tests", "--full").code, 0);
    assert.deepEqual(calls(), ["vitest run"]);
  });

  it("takes a green whole run on this tree first: nothing runs", () => {
    const { root, calls } = project({ setting: "closeTests: related" });
    appendRun(root, { at: "2026-12-04T12:00:00.000Z", command: "bun run test", key: fullKey(root), scope: "full", tree: treeKey(root), outcome: "green", by: "agent", passed: 10, reusable: true });

    const check = rails(root, "check", "tests");

    assert.equal(check.code, 0);
    assert.deepEqual(calls(), []);
    assert.match(check.text, /reused the green run of `bun run test` by an agent/);
  });
});

describe("closeTests: related with fullTests: ci", () => {
  const ci = "closeTests: related\nfullTests: ci";

  it("with no related test, confirms on typecheck and lint, says no test ran, and never runs the whole script", () => {
    const { root, calls, set } = project({ setting: ci });
    set("related", "none");

    const check = rails(root, "check", "tests");

    assert.equal(check.code, 0, check.text);
    assert.ok(!calls().includes("vitest run"), "the whole script is left to CI");
    assert.deepEqual(calls().slice(0, 2), ["typecheck", "lint"]);
    assert.match(check.text, /no test is related to the change since [0-9a-f]{7}, so no test ran here; typecheck and lint green; the whole script runs in CI, fullTests: ci/);
    assert.equal(loadLedger(root).testsGreenAt, undefined, "nothing stands for the whole script");
    assert.deepEqual([readRuns(root).at(-1).scope, readRuns(root).at(-1).passed], ["subset", undefined]);
  });

  it("closes the change with no test related to it", () => {
    const { root, calls, set } = project({ setting: ci });
    set("related", "none");

    const closed = rails(root, "close");

    assert.equal(closed.code, 0, closed.text);
    assert.match(closed.text, /Confirmed at close: tests, verify, docs/);
    assert.ok(!calls().includes("vitest run"));
  });

  it("says the whole script runs in CI, not before push, when related tests ran green", () => {
    const { root } = project({ setting: ci });

    const check = rails(root, "check", "tests");

    assert.equal(check.code, 0, check.text);
    assert.match(check.text, /3 related tests since [0-9a-f]{7} green, not the whole script; it runs in CI, fullTests: ci/);
    assert.doesNotMatch(check.text, /before push/);
  });

  it("a red lint still refuses when no test is related", () => {
    const { root, calls, set } = project({ setting: ci });
    set("related", "none");
    set("lint");

    const check = rails(root, "check", "tests");

    assert.equal(check.code, 2);
    assert.match(check.text, /The lint script is red/);
    assert.deepEqual(calls(), ["typecheck", "lint"]);
  });

  it("with no typecheck or lint script to rest on, falls back to the whole script", () => {
    const { root, calls, set } = project({ setting: ci, checks: false });
    set("related", "none");

    const check = rails(root, "check", "tests");

    assert.equal(check.code, 0, check.text);
    assert.equal(calls().at(-1), "vitest run");
    assert.match(check.text, /no typecheck or lint script to rest on, so the whole script ran/);
  });

  it("\"No test files found\" with a failing exit is no pass: the whole script runs", () => {
    const { root, calls, set } = project({ setting: ci });
    set("related", "none-exit-1");

    const check = rails(root, "check", "tests");

    assert.equal(calls().at(-1), "vitest run");
    assert.equal(check.code, 0, check.text);
    assert.doesNotMatch(check.text, /no test ran here/);
  });

  it("output with no totals still falls back to the whole script", () => {
    const { root, calls, set } = project({ setting: ci });
    set("related", "silent");

    const check = rails(root, "check", "tests");

    assert.equal(check.code, 0);
    assert.equal(calls().at(-1), "vitest run");
    assert.match(check.text, /could not read which tests ran, so the whole script ran/);
  });

  it("without closeTests: related, fullTests: ci changes nothing at the close: the whole script runs", () => {
    const { root, calls } = project({ setting: "fullTests: ci" });

    assert.equal(rails(root, "check", "tests").code, 0);
    assert.deepEqual(calls(), ["vitest run"]);
  });

  it("an unknown fullTests value warns and keeps the old fallback", () => {
    const { root, calls, set } = project({ setting: "closeTests: related\nfullTests: github" });
    set("related", "none");

    const check = rails(root, "check", "tests");

    assert.equal(check.code, 0);
    assert.equal(calls().at(-1), "vitest run");
    assert.match(check.text, /`fullTests: github` in .claude\/moku.local.md is not ci or local/);
  });
});

describe("closeTests: related after main is merged into the change's branch", () => {
  /** A repo on `main` (or `trunk`), a lane branch opened on its tip, one commit of the lane's own. */
  function lane({ mainName = "main" } = {}) {
    const root = realpathSync(mkdtempSync(join(tmpdir(), "moku-related-base-")));
    git(root, "init", "-q", "-b", mainName);
    writeFileSync(join(root, "a.ts"), "export const a = 1;\n");
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", "init");
    const start = git(root, "rev-parse", "HEAD");
    git(root, "checkout", "-q", "-b", "lane");
    writeFileSync(join(root, "lane.ts"), "export const lane = 1;\n");
    git(root, "add", "lane.ts");
    git(root, "commit", "-q", "-m", "lane");
    return { root, start };
  }

  /** Main gains a commit after the open, and the lane merges it. Returns main's tip. */
  function mergeMain(root, mainName = "main") {
    git(root, "checkout", "-q", mainName);
    writeFileSync(join(root, "main.ts"), "export const main = 1;\n");
    git(root, "add", "main.ts");
    git(root, "commit", "-q", "-m", "main moves on");
    const tip = git(root, "rev-parse", "HEAD");
    git(root, "checkout", "-q", "lane");
    git(root, "merge", "-q", "--no-edit", mainName);
    return tip;
  }

  it("keeps the start commit when main was not merged since the open", () => {
    const { root, start } = lane();

    assert.deepEqual(relatedBase(root, start), { commit: start, since: start.slice(0, 7) });
  });

  it("keeps the start commit when main moved on but the lane has not merged it", () => {
    const { root, start } = lane();
    git(root, "checkout", "-q", "main");
    writeFileSync(join(root, "main.ts"), "export const main = 1;\n");
    git(root, "add", "main.ts");
    git(root, "commit", "-q", "-m", "main moves on");
    git(root, "checkout", "-q", "lane");

    assert.equal(relatedBase(root, start)?.commit, start);
  });

  it("takes the merge-base with main once main was merged after the open", () => {
    const { root, start } = lane();
    const tip = mergeMain(root);

    assert.deepEqual(relatedBase(root, start), { commit: tip, since: `${tip.slice(0, 7)} (merge-base with main)` });
  });

  it("keeps the start commit when there is no main ref", () => {
    const { root, start } = lane({ mainName: "trunk" });
    mergeMain(root, "trunk");

    assert.equal(relatedBase(root, start)?.commit, start);
  });

  it("keeps the start commit on the main branch itself", () => {
    const { root, start } = lane();
    git(root, "checkout", "-q", "main");
    git(root, "merge", "-q", "--ff-only", "lane");

    assert.equal(relatedBase(root, start)?.commit, start);
  });

  it("keeps the start commit when a detached HEAD pushed its first commit to main, then made a second", () => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), "moku-related-base-")));
    git(root, "init", "-q", "-b", "main");
    writeFileSync(join(root, "a.ts"), "export const a = 1;\n");
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", "init");
    const start = git(root, "rev-parse", "HEAD");
    git(root, "checkout", "-q", "--detach");
    writeFileSync(join(root, "c1.ts"), "export const c1 = 1;\n");
    git(root, "add", "c1.ts");
    git(root, "commit", "-q", "-m", "c1");
    git(root, "update-ref", "refs/heads/main", "HEAD");
    writeFileSync(join(root, "c2.ts"), "export const c2 = 1;\n");
    git(root, "add", "c2.ts");
    git(root, "commit", "-q", "-m", "c2");

    assert.equal(relatedBase(root, start)?.commit, start);
  });

  it("keeps the start commit when a lane commit was merged into main --no-ff and the lane merged main back", () => {
    const { root, start } = lane();
    git(root, "checkout", "-q", "main");
    writeFileSync(join(root, "main.ts"), "export const main = 1;\n");
    git(root, "add", "main.ts");
    git(root, "commit", "-q", "-m", "main moves on");
    git(root, "merge", "-q", "--no-ff", "--no-edit", "lane");
    git(root, "checkout", "-q", "lane");
    git(root, "merge", "-q", "--no-edit", "main");

    assert.equal(relatedBase(root, start)?.commit, start);
  });

  it("takes origin/main when it is newer than a stale local main", () => {
    const { root, start } = lane();
    const local = mergeMain(root);
    git(root, "checkout", "-q", "--detach", "main");
    writeFileSync(join(root, "remote.ts"), "export const remote = 1;\n");
    git(root, "add", "remote.ts");
    git(root, "commit", "-q", "-m", "origin moves on");
    const remote = git(root, "rev-parse", "HEAD");
    git(root, "update-ref", "refs/remotes/origin/main", remote);
    git(root, "checkout", "-q", "lane");
    git(root, "merge", "-q", "--no-edit", "origin/main");

    assert.notEqual(local, remote);
    assert.deepEqual(relatedBase(root, start), { commit: remote, since: `${remote.slice(0, 7)} (merge-base with origin/main)` });
  });

  it("keeps the start commit when main fully contains the lane's branch", () => {
    const { root, start } = lane();
    git(root, "checkout", "-q", "main");
    writeFileSync(join(root, "main.ts"), "export const main = 1;\n");
    git(root, "add", "main.ts");
    git(root, "commit", "-q", "-m", "main moves on");
    git(root, "merge", "-q", "--no-ff", "--no-edit", "lane");
    git(root, "checkout", "-q", "lane");

    assert.equal(relatedBase(root, start)?.commit, start);
  });

  it("keeps the start commit after the lane was rebased onto a newer main", () => {
    const { root, start } = lane();
    git(root, "checkout", "-q", "main");
    writeFileSync(join(root, "main.ts"), "export const main = 1;\n");
    git(root, "add", "main.ts");
    git(root, "commit", "-q", "-m", "main moves on");
    git(root, "checkout", "-q", "lane");
    git(root, "rebase", "-q", "main");

    assert.equal(relatedBase(root, start)?.commit, start);
  });

  it("keeps the start commit after a fast-forward merge of main before the lane's first commit (the known limit)", () => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), "moku-related-base-")));
    git(root, "init", "-q", "-b", "main");
    writeFileSync(join(root, "a.ts"), "export const a = 1;\n");
    git(root, "add", "-A");
    git(root, "commit", "-q", "-m", "init");
    const start = git(root, "rev-parse", "HEAD");
    git(root, "branch", "lane");
    writeFileSync(join(root, "main.ts"), "export const main = 1;\n");
    git(root, "add", "main.ts");
    git(root, "commit", "-q", "-m", "main moves on");
    git(root, "checkout", "-q", "lane");
    git(root, "merge", "-q", "--ff-only", "main");
    writeFileSync(join(root, "lane.ts"), "export const lane = 1;\n");
    git(root, "add", "lane.ts");
    git(root, "commit", "-q", "-m", "lane");

    assert.equal(relatedBase(root, start)?.commit, start);
  });

  it("keeps the start commit when git cannot list the commits to check (fail closed)", () => {
    const { root, start } = lane();
    mergeMain(root);
    const realGit = execFileSync("which", ["git"], { encoding: "utf8" }).trim();
    const bin = realpathSync(mkdtempSync(join(tmpdir(), "moku-related-git-")));
    writeFileSync(join(bin, "git"), `#!/bin/sh\n[ "$1" = "rev-list" ] && exit 1\nexec ${JSON.stringify(realGit)} "$@"\n`);
    chmodSync(join(bin, "git"), 0o755);
    const path = process.env.PATH;
    process.env.PATH = `${bin}:${path}`;
    try {
      assert.equal(relatedBase(root, start)?.commit, start);
    } finally {
      process.env.PATH = path;
    }
  });

  it("has no base when the start commit names no commit", () => {
    const { root } = lane();

    assert.equal(relatedBase(root, undefined), undefined);
    assert.equal(relatedBase(root, "0000000000000000000000000000000000000000"), undefined);
  });

  it("check tests runs --changed from the merge-base and says which base it used", () => {
    const { root, calls } = project({ setting: "closeTests: related" });
    git(root, "checkout", "-q", "-b", "lane");
    git(root, "add", "streak.ts");
    git(root, "commit", "-q", "-m", "lane");
    const tip = mergeMain(root);

    const check = rails(root, "check", "tests");

    assert.equal(check.code, 0, check.text);
    assert.deepEqual(calls(), ["typecheck", "lint", `vitest run --changed ${tip}`]);
    assert.match(check.text, new RegExp(`3 related tests since ${tip.slice(0, 7)} \\(merge-base with main\\) green`));
  });
});
