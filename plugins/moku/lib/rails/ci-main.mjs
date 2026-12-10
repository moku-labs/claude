/**
 * The CI of the default branch, for `moku-rails status` in a project with `fullTests: ci`.
 *
 * One concern: read the latest finished run of every workflow on the default branch through `gh`, and say
 * in one line when one of them is red, naming the run. The project's whole test suite runs there and
 * nowhere else, so a red main is the one signal that it failed. GitHub cannot write to a session; the
 * session reads this line at its start and on every prompt.
 *
 * Only `push` runs count: `--branch main` alone also matches pull requests from forks whose head branch is
 * named `main`, and their green run would cover a red one of the real main.
 *
 * Status runs inside hooks with a 5 s budget, so `gh` gets 3 s and its answer is kept for 5 minutes in
 * `.planning/ci/main.json`. Anything `gh` cannot answer is said as "not read", never as green.
 */

import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

/** How long one answer of `gh` stands before it is asked again. */
export const CI_CACHE_MS = 5 * 60 * 1000;

/** The longest `gh` may take: status runs inside hooks with a 5 s budget. */
const GH_TIMEOUT_MS = 3000;

const CACHE_FILE = join(".planning", "ci", "main.json");

/** How many recent runs of the branch are read: enough to hold the latest of each workflow. */
const RUN_LIMIT = 40;

/** The conclusions that make a workflow red. */
const RED = new Set(["failure", "timed_out", "startup_failure"]);

/** The one conclusion that makes it green. Any other (`cancelled`, `skipped`, `neutral` …) says nothing about the code. */
const GREEN = "success";

/**
 * @typedef {object} WorkflowRun
 * @property {number} databaseId
 * @property {string} workflowName
 * @property {string} status `completed`, `in_progress`, `queued` …
 * @property {string} conclusion empty while the run is not completed
 * @property {string} headSha
 * @property {string} url
 * @property {string} createdAt
 */

/**
 * The status line about CI on the default branch, or nothing while it is green.
 *
 * @param {string} root project root
 * @param {{ now?: number }} [options] `now` for tests
 * @returns {string | undefined}
 * @example
 * mainCiLine(root); // 'CI on main is red: "test" failed on 1a2b3c4, run 123 https://github.com/o/r/actions/runs/123. …'
 */
export function mainCiLine(root, options = {}) {
  const now = options.now ?? Date.now();
  const cached = readCache(root);
  if (cached && now - cached.at >= 0 && now - cached.at < CI_CACHE_MS) return cached.line ?? undefined;

  const line = freshLine(root);
  writeCache(root, { at: now, line: line ?? null });

  return line;
}

/**
 * Ask `gh` and turn its answer into the line.
 *
 * @param {string} root
 * @returns {string | undefined}
 */
function freshLine(root) {
  const branch = defaultBranch(root);
  const read = listRuns(root, branch);
  if ("problem" in read) return `CI on ${branch}: not read (${read.problem}). fullTests: ci leaves the whole test suite to CI, so its state is unknown here.`;
  if (read.runs.length === 0) return `CI on ${branch}: no workflow run on ${branch} yet. fullTests: ci leaves the whole test suite to CI, and none has run.`;

  const red = redRuns(read.runs);
  if (red.length === 0) return undefined;

  const named = red.map(({ run, newer }) => `"${run.workflowName}" failed on ${run.headSha.slice(0, 7)}, run ${run.databaseId} ${run.url}${newer ? " (a newer run is in progress)" : ""}`);
  return `CI on ${branch} is red: ${named.join("; ")}. Fix it or revert the commit that broke it; release only from a green ${branch}.`;
}

/**
 * The latest run of each workflow that ended green or red, when it ended red, newest first. A run still
 * going, cancelled, skipped or neutral is passed over: it says nothing, so an earlier red run still stands.
 *
 * @param {WorkflowRun[]} runs newest first, as `gh run list` prints them
 * @returns {{ run: WorkflowRun, newer: boolean }[]}
 * @example
 * redRuns([{ workflowName: "ci", status: "completed", conclusion: "failure", … }]).length; // 1
 */
export function redRuns(runs) {
  const sorted = [...runs].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const seen = new Set();
  const pending = new Set();
  const red = [];

  for (const run of sorted) {
    if (seen.has(run.workflowName)) continue;
    if (run.status !== "completed") {
      pending.add(run.workflowName);
      continue;
    }
    if (run.conclusion !== GREEN && !RED.has(run.conclusion)) continue;
    seen.add(run.workflowName);
    if (RED.has(run.conclusion)) red.push({ run, newer: pending.has(run.workflowName) });
  }
  return red;
}

/**
 * @param {string} root
 * @param {string} branch
 * @returns {{ runs: WorkflowRun[] } | { problem: string }}
 */
function listRuns(root, branch) {
  try {
    const out = execFileSync("gh", ["run", "list", "--branch", branch, "--event", "push", "--limit", String(RUN_LIMIT), "--json", "databaseId,workflowName,status,conclusion,headSha,url,createdAt"], { cwd: root, encoding: "utf8", timeout: GH_TIMEOUT_MS, stdio: ["ignore", "pipe", "pipe"] });
    const runs = JSON.parse(out);
    return Array.isArray(runs) ? { runs } : { problem: "gh printed no list of runs" };
  } catch (error) {
    return { problem: ghProblem(/** @type {NodeJS.ErrnoException & { stderr?: string, signal?: string }} */ (error)) };
  }
}

/**
 * @param {NodeJS.ErrnoException & { stderr?: string, signal?: string }} error
 * @returns {string}
 */
function ghProblem(error) {
  if (error.code === "ENOENT") return "gh is not installed";
  if (error.code === "ETIMEDOUT" || error.signal === "SIGTERM") return `gh took longer than ${GH_TIMEOUT_MS / 1000} s`;
  if (error instanceof SyntaxError) return "gh printed something that is not JSON";

  const said = String(error.stderr ?? "").trim().split("\n")[0];
  return said ? `gh: ${said.slice(0, 160)}` : `gh failed (${error.message.split("\n")[0].slice(0, 160)})`;
}

/**
 * The project's default branch, read from the local refs only. Status uses it to read CI; the scoped close
 * uses it to find where a merge of main into the change's branch begins.
 *
 * @param {string} root
 * @returns {string} the branch `origin/HEAD` points at; without it `main`, or `master` when only that one
 *   exists on origin. No network: status runs inside hooks.
 * @example
 * defaultBranch(root); // "main" (origin/HEAD -> origin/main, or no origin at all)
 */
export function defaultBranch(root) {
  const git = (/** @type {string[]} */ ...args) => {
    try {
      return execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    } catch {
      return "";
    }
  };
  const head = git("symbolic-ref", "--quiet", "--short", "refs/remotes/origin/HEAD").replace(/^origin\//, "");
  if (head) return head;

  const hasMaster = git("rev-parse", "--verify", "--quiet", "refs/remotes/origin/master") !== "";
  const hasMain = git("rev-parse", "--verify", "--quiet", "refs/remotes/origin/main") !== "";
  return hasMaster && !hasMain ? "master" : "main";
}

/**
 * @param {string} root
 * @returns {{ at: number, line: string | null } | undefined}
 */
function readCache(root) {
  try {
    const cached = JSON.parse(readFileSync(join(root, CACHE_FILE), "utf8"));
    return typeof cached?.at === "number" ? cached : undefined;
  } catch {
    return undefined;
  }
}

/**
 * @param {string} root
 * @param {{ at: number, line: string | null }} entry
 */
function writeCache(root, entry) {
  try {
    mkdirSync(dirname(join(root, CACHE_FILE)), { recursive: true });
    writeFileSync(join(root, CACHE_FILE), `${JSON.stringify(entry)}\n`);
  } catch {
    // A cache that cannot be written only means gh is asked again next time
  }
}
