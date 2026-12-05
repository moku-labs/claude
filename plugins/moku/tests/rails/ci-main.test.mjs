import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { CI_CACHE_MS, redRuns } from "../../lib/rails/ci-main.mjs";

const CLI = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "bin", "moku-rails");

/**
 * A project on the rails, and a fake `gh` first on the PATH. The fake prints `runs.json` from a folder
 * outside the project, or fails with `fail` as its stderr, and writes every call to a journal.
 */
function project(setting = "fullTests: ci") {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "moku-ci-")));
  const outside = realpathSync(mkdtempSync(join(tmpdir(), "moku-ci-io-")));
  const bin = join(outside, "bin");
  mkdirSync(bin);
  writeFileSync(
    join(bin, "gh"),
    `#!/usr/bin/env node
const fs = require("node:fs");
fs.appendFileSync(${JSON.stringify(join(outside, "journal"))}, process.argv.slice(2).join(" ") + "\\n");
const at = (name) => { try { return fs.readFileSync(${JSON.stringify(outside)} + "/" + name, "utf8"); } catch { return undefined; } };
const fail = at("fail");
if (fail !== undefined) { process.stderr.write(fail); process.exit(1); }
process.stdout.write(at("runs.json") ?? "[]");
`,
  );
  chmodSync(join(bin, "gh"), 0o755);

  if (setting) {
    mkdirSync(join(root, ".claude"), { recursive: true });
    writeFileSync(join(root, ".claude", "moku.local.md"), `---\n${setting}\n---\n`);
  }
  const env = { ...process.env, PATH: `${bin}:${process.env.PATH}` };
  const rails = (...args) => {
    const run = spawnSync("node", [CLI, ...args, "--root", root], { encoding: "utf8", env });
    return { code: run.status, text: `${run.stdout}${run.stderr}` };
  };
  rails("session", "start");
  mkdirSync(join(root, ".planning"), { recursive: true });
  writeFileSync(join(root, ".planning", "moku.md"), "type: game\nname: game\n");
  // `session start` prints the standing, which asked gh already: every test starts with no answer kept
  rmSync(join(root, ".planning", "ci"), { recursive: true, force: true });
  rmSync(join(outside, "journal"), { force: true });

  return {
    root,
    rails,
    runs: (list) => writeFileSync(join(outside, "runs.json"), JSON.stringify(list)),
    fail: (text) => writeFileSync(join(outside, "fail"), text),
    calls: () => (existsSync(join(outside, "journal")) ? readFileSync(join(outside, "journal"), "utf8").trim().split("\n") : []),
  };
}

/** One run as `gh run list --json` prints it. */
function run(workflowName, conclusion, createdAt, id = 1, status = "completed") {
  return { databaseId: id, workflowName, status, conclusion, headSha: "1a2b3c4d5e6f", url: `https://github.com/o/r/actions/runs/${id}`, createdAt };
}

describe("status: CI on the default branch, with fullTests: ci", () => {
  it("names the failing run when the latest finished run of a workflow is red", () => {
    const { rails, runs, calls } = project();
    runs([run("test", "failure", "2026-12-05T10:00:00Z", 77), run("lint", "success", "2026-12-05T09:00:00Z", 76)]);

    const status = rails("status");

    assert.equal(status.code, 0);
    assert.match(status.text, /CI on main is red: "test" failed on 1a2b3c4, run 77 https:\/\/github.com\/o\/r\/actions\/runs\/77\. Fix it or revert/);
    assert.match(calls()[0], /^run list --branch main --event push --limit \d+ --json /, "a fork's pull request from its own `main` is no run of main");
  });

  it("prints nothing about CI while every workflow is green", () => {
    const { rails, runs } = project();
    runs([run("test", "success", "2026-12-05T10:00:00Z", 2), run("test", "failure", "2026-12-05T09:00:00Z", 1)]);

    assert.doesNotMatch(rails("status").text, /CI on main/);
  });

  it("says CI is unread when gh fails, never green", () => {
    const { rails, fail } = project();
    fail("gh: To get started with GitHub CLI, please run:  gh auth login\n");

    assert.match(rails("status").text, /CI on main: not read \(gh: gh: To get started with GitHub CLI/);
  });

  it("says no run exists yet when the branch has none", () => {
    const { rails } = project();

    assert.match(rails("status").text, /CI on main: no workflow run on main yet/);
  });

  it("asks gh once per 5 minutes: the answer is kept in .planning/ci/main.json", () => {
    const { root, rails, runs, calls } = project();
    runs([run("test", "failure", "2026-12-05T10:00:00Z", 9)]);

    rails("status");
    const second = rails("status");

    assert.equal(calls().length, 1);
    assert.match(second.text, /CI on main is red/);

    const cached = JSON.parse(readFileSync(join(root, ".planning", "ci", "main.json"), "utf8"));
    writeFileSync(join(root, ".planning", "ci", "main.json"), JSON.stringify({ ...cached, at: cached.at - CI_CACHE_MS - 1 }));
    runs([run("test", "success", "2026-12-05T11:00:00Z", 10)]);

    assert.doesNotMatch(rails("status").text, /CI on main/);
    assert.equal(calls().length, 2);
  });

  it("reads master when origin has master and no main, and no origin/HEAD says otherwise", () => {
    const { root, rails, calls } = project();
    const git = (...args) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.test", ...args], { cwd: root, stdio: "ignore" });
    git("init", "-q", "-b", "master");
    git("commit", "-q", "--allow-empty", "-m", "init");
    git("update-ref", "refs/remotes/origin/master", "HEAD");

    assert.match(rails("status").text, /CI on master: no workflow run on master yet/);
    assert.match(calls()[0], /^run list --branch master --event push /);
  });

  it("never calls gh without fullTests: ci", () => {
    const { rails, calls } = project("closeTests: related");

    assert.doesNotMatch(rails("status").text, /CI on main/);
    assert.deepEqual(calls(), []);
  });

  it("warns about a fullTests value it cannot read, and calls no gh", () => {
    const { rails, calls } = project("fullTests: github");

    assert.match(rails("status").text, /`fullTests: github` in .claude\/moku.local.md is not ci or local/);
    assert.deepEqual(calls(), []);
  });
});

describe("redRuns", () => {
  it("takes the latest finished run of each workflow, whatever order gh prints", () => {
    const red = redRuns([run("test", "failure", "2026-12-05T08:00:00Z", 1), run("test", "success", "2026-12-05T09:00:00Z", 2)]);

    assert.deepEqual(red, []);
  });

  it("keeps a red run while a newer one is still running, and says so", () => {
    const red = redRuns([run("test", "", "2026-12-05T11:00:00Z", 3, "in_progress"), run("test", "timed_out", "2026-12-05T10:00:00Z", 2)]);

    assert.deepEqual(
      red.map(({ run: entry, newer }) => [entry.databaseId, newer]),
      [[2, true]],
    );
  });

  it("a cancelled run says nothing about the code", () => {
    assert.deepEqual(redRuns([run("test", "cancelled", "2026-12-05T10:00:00Z")]), []);
  });

  it("a cancelled, skipped or neutral run newer than a red one does not hide it", () => {
    const red = redRuns([run("test", "cancelled", "2026-12-05T12:00:00Z", 5), run("test", "skipped", "2026-12-05T11:00:00Z", 4), run("test", "neutral", "2026-12-05T10:30:00Z", 3), run("test", "failure", "2026-12-05T10:00:00Z", 2), run("test", "success", "2026-12-05T09:00:00Z", 1)]);

    assert.deepEqual(
      red.map(({ run: entry, newer }) => [entry.databaseId, newer]),
      [[2, false]],
    );
  });

  it("a green run after the red one ends it, also past a cancelled one", () => {
    assert.deepEqual(redRuns([run("test", "cancelled", "2026-12-05T12:00:00Z", 3), run("test", "success", "2026-12-05T11:00:00Z", 2), run("test", "failure", "2026-12-05T10:00:00Z", 1)]), []);
  });
});
