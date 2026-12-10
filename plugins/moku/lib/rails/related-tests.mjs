/**
 * The scoped close: `closeTests: related` in `.claude/moku.local.md`.
 *
 * One concern: confirm `tests` for a change by typecheck, lint and the tests Vitest relates to the change's
 * diff (`vitest run --changed <base>`), and say when that cannot be done, so the caller runs the
 * whole script instead. The base is the change's start commit, or, once the branch has merged a newer main,
 * the merge-base with main: the diff from the start commit would then hold all main gained since the open. The whole script then runs once before push, not at every close; under
 * `fullTests: ci` it runs in the project's CI, and a change no test relates to rests on typecheck and lint.
 */

import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { defaultBranch } from "./ci-main.mjs";
import { parseTestOutput, readings, withoutColour } from "./test-output.mjs";
import { appendRun, fullKey, saveOutput, treeKey } from "./test-runs.mjs";

/** Longest a script may run before the check gives up. */
export const SCRIPT_TIMEOUT_MS = 15 * 60 * 1000;

/** Most output a script may print. Node's default of 1 MB killed a large suite, reported as a timeout. */
const SCRIPT_MAX_BUFFER = 64 * 1024 * 1024;

/** The checks that run before the related tests, each when `package.json` has the script. */
const STATIC_CHECKS = ["typecheck", "lint"];

/** A test script the scoped close can narrow: one `vitest run`, with no other command beside it. */
const ONE_VITEST_RUN = /^vitest run(?:\s|$)/;

const NO_TESTS = /No test files found/;

/**
 * @typedef {object} ScriptRun
 * @property {number | null} status the exit status; null on a timeout
 * @property {string} output stdout and stderr
 * @property {number} started epoch ms
 */

/**
 * @typedef {object} RelatedVerdict
 * @property {string} [confirmed] what the confirmation rests on, for the checklist line
 * @property {string} [refused] why `tests` stays unconfirmed: a check or a related test is red
 * @property {string} [fallback] why the whole script runs instead
 */

/**
 * @typedef {object} RelatedBase
 * @property {string} commit the full commit id `--changed` gets
 * @property {string} since what the verdict line says: the short id, and the main ref when it is a merge-base
 */

/**
 * @typedef {object} RelatedOptions
 * @property {boolean} [ci] `fullTests: ci`: the project's CI runs the whole script, so no related test is
 *   not a reason to run it here
 */

/**
 * Run one `package.json` script with `node --run`, which needs no package manager.
 *
 * @param {string} root project root
 * @param {string} name the script
 * @param {string[]} [args] passed to the script after `--`
 * @returns {ScriptRun}
 * @example
 * runScript(root, "test", ["--changed", "abc1234"]).status; // 0
 */
export function runScript(root, name, args = []) {
  const started = Date.now();
  const run = spawnSync(process.execPath, ["--run", name, ...(args.length > 0 ? ["--", ...args] : [])], { cwd: root, encoding: "utf8", timeout: SCRIPT_TIMEOUT_MS, maxBuffer: SCRIPT_MAX_BUFFER });

  return { status: run.status, output: `${run.stdout ?? ""}${run.stderr ?? ""}`, started };
}

/**
 * Check a change the scoped way: typecheck, lint, then the tests related to everything that changed since
 * the change was opened, committed or not, leaving out what a merge of main brought in (see `relatedBase`). Anything the scoped way cannot answer is a fallback, never a pass:
 * no start commit, a test script that is not one `vitest run`, no related test, or output with no totals.
 *
 * One exception, under `fullTests: ci`: Vitest itself answering that no test relates to the change, with
 * exit 0, after at least one of typecheck and lint ran green. That confirms on those checks, and the line
 * says that no test ran here and that the whole script is left to CI.
 *
 * @param {string} root project root
 * @param {import("./ledger.mjs").Change} change
 * @param {RelatedOptions} [options]
 * @returns {RelatedVerdict}
 * @example
 * relatedCheck(root, change); // { confirmed: " (closeTests: related: typecheck, lint, 42 related tests since abc1234 green, not the whole script; it runs once before push)" }
 */
export function relatedCheck(root, change, options = {}) {
  const key = fullKey(root);
  if (!key || !ONE_VITEST_RUN.test(key) || key.includes(" && ")) return { fallback: `closeTests: related needs a test script that is one \`vitest run\`; this one starts \`${key ?? "nothing"}\`` };

  const found = relatedBase(root, change.startCommit);
  if (!found) return { fallback: "closeTests: related needs the commit the change was opened on, and this change has none" };
  const { commit: base, since } = found;

  const scripts = readScripts(root);
  const checks = STATIC_CHECKS.filter((name) => typeof scripts[name] === "string");
  for (const name of checks) {
    const run = runScript(root, name);
    if (run.status !== 0) return { refused: redLine(root, `The ${name} script`, run) };
  }

  const tree = treeKey(root);
  const run = runScript(root, "test", ["--changed", base]);
  const parsed = parseTestOutput(run.output);
  appendRun(root, { at: new Date(run.started).toISOString(), command: `node --run test -- --changed ${base.slice(0, 7)}`, key: `${key} --changed ${base}`, scope: "subset", ...(tree && treeKey(root) === tree ? { tree } : {}), ms: Date.now() - run.started, outcome: outcomeOf(run, parsed), by: "rails", ...readings(parsed) });

  const noneRelated = !parsed && NO_TESTS.test(withoutColour(run.output));
  if (noneRelated && options.ci && run.status === 0 && checks.length > 0) return { confirmed: ` (closeTests: related: no test is related to the change since ${since}, so no test ran here; ${checks.join(" and ")} green; the whole script runs in CI, fullTests: ci)` };
  if (noneRelated) return { fallback: `closeTests: related found no test related to the change since ${since}${options.ci && checks.length === 0 ? ", and the project has no typecheck or lint script to rest on" : ""}` };
  if (run.status !== 0 || (parsed?.failed ?? 0) > 0) return { refused: redLine(root, `The run of the tests related to the change since ${since}`, run) };
  if (!parsed || parsed.passed === 0) return { fallback: "closeTests: related could not read which tests ran" };

  const ran = [...checks, `${parsed.passed} related test${parsed.passed === 1 ? "" : "s"}`];
  const whole = options.ci ? "it runs in CI, fullTests: ci" : "it runs once before push";
  return { confirmed: ` (closeTests: related: ${ran.join(", ")} since ${since} green, not the whole script; ${whole})` };
}

/**
 * The commit the related tests are counted from. Before closing, a lane merges the current main into its
 * branch; the diff from the start commit then holds everything main gained since the change was opened, and
 * Vitest relates nearly the whole suite to it. So when HEAD contains a main ref whose merge-base with HEAD is
 * newer than the start commit (the start commit is its ancestor and not itself), the base is that merge-base.
 * Otherwise it stays the start commit: with no main ref here, with main not merged since the open, when main
 * already holds one of the lane's own commits, or when git cannot list the commits to check that (fail closed).
 *
 * The lane's own commits are its first-parent line from the start commit to HEAD. A merge-base that reaches
 * any of them (the lane is main itself, a commit pushed to main from a detached HEAD, a mid-change PR merged
 * into main and merged back, a branch main fully contains) would drop that commit's files from `--changed`,
 * so it is refused. A rebase onto main, or a fast-forward merge of main, puts main's commits on that line, so
 * it is refused there too and the start commit stays: only a real merge (`git merge --no-ff origin/main`)
 * gets the narrower base.
 *
 * The main ref is the default branch `moku-rails status` reads CI on, as `origin/<branch>` and `<branch>`;
 * of two usable ones the newer counts.
 *
 * @param {string} root project root
 * @param {string | undefined} startCommit the commit the change was opened on
 * @returns {RelatedBase | undefined} undefined when the start commit names no commit here
 * @example
 * relatedBase(root, "abc1234"); // { commit: "abc1234…", since: "abc1234" } — main not merged since the open
 * relatedBase(root, "abc1234"); // { commit: "def5678…", since: "def5678 (merge-base with origin/main)" } — after a merge of main
 */
export function relatedBase(root, startCommit) {
  const start = commitOf(root, startCommit);
  if (!start) return undefined;
  const fromStart = { commit: start, since: start.slice(0, 7) };

  const branch = defaultBranch(root);
  const own = gitList(root, "rev-list", "--first-parent", `${start}..HEAD`);
  if (!own) return fromStart;

  /** @type {{ ref: string, base: string } | undefined} */
  let best;
  for (const ref of [`origin/${branch}`, branch]) {
    if (!commitOf(root, ref)) continue;
    const base = gitList(root, "merge-base", "HEAD", ref)?.[0];
    if (!base || base === start || !isAncestor(root, start, base) || reachesAny(root, start, base, own)) continue;
    if (!best || isAncestor(root, best.base, base)) best = { ref, base };
  }

  return best ? { commit: best.base, since: `${best.base.slice(0, 7)} (merge-base with ${best.ref})` } : fromStart;
}

/**
 * @param {string} root
 * @param {string} start
 * @param {string} base
 * @param {string[]} commits
 * @returns {boolean} whether `base` reaches one of `commits` (counting `base` itself); true when git cannot say
 */
function reachesAny(root, start, base, commits) {
  if (commits.length === 0) return false;
  const reached = gitList(root, "rev-list", `${start}..${base}`);
  if (!reached) return true;

  const set = new Set(reached);
  return commits.some((commit) => set.has(commit));
}

/**
 * @param {string} root
 * @param {string} older
 * @param {string} newer
 * @returns {boolean} whether `older` is an ancestor of `newer` (or the same commit)
 */
function isAncestor(root, older, newer) {
  return spawnSync("git", ["merge-base", "--is-ancestor", older, newer], { cwd: root, stdio: "ignore" }).status === 0;
}

/**
 * @param {string} root
 * @param {...string} args
 * @returns {string[] | undefined} the non-empty output lines of one git command, or undefined when it fails
 */
function gitList(root, ...args) {
  try {
    return execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: SCRIPT_MAX_BUFFER }).split("\n").map((line) => line.trim()).filter(Boolean);
  } catch {
    return undefined;
  }
}

/**
 * @param {ScriptRun} run
 * @param {import("./test-output.mjs").TestOutput | undefined} parsed
 * @returns {"green" | "red"}
 */
function outcomeOf(run, parsed) {
  return run.status === 0 && (parsed?.failed ?? 0) === 0 ? "green" : "red";
}

/**
 * The refusal of a red step, with its whole output kept in the file `check tests` keeps.
 *
 * @param {string} root
 * @param {string} what
 * @param {ScriptRun} run
 * @returns {string}
 */
function redLine(root, what, run) {
  const kept = saveOutput(root, run.output);
  const tail = run.output.trim().split("\n").slice(-15).join("\n");

  return `${what} is red (exit ${run.status ?? "timeout"}), so "tests" stays unconfirmed. Fix it, then run the check again. The whole output is in ${kept}.\n${tail}`;
}

/**
 * @param {string} root
 * @param {string | undefined} ref
 * @returns {string | undefined} the full commit id, or undefined when the ref names no commit here
 */
function commitOf(root, ref) {
  if (!ref) return undefined;

  try {
    return execFileSync("git", ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() || undefined;
  } catch {
    return undefined;
  }
}

/**
 * @param {string} root
 * @returns {Record<string, unknown>} the `scripts` of `package.json`, or none
 */
function readScripts(root) {
  try {
    return JSON.parse(readFileSync(join(root, "package.json"), "utf8")).scripts ?? {};
  } catch {
    return {};
  }
}
