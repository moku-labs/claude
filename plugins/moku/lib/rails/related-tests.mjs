/**
 * The scoped close: `closeTests: related` in `.claude/moku.local.md`.
 *
 * One concern: confirm `tests` for a change by typecheck, lint and the tests Vitest relates to the change's
 * diff (`vitest run --changed <startCommit>`), and say when that cannot be done, so the caller runs the
 * whole script instead. The whole script then runs once before push, not at every close; under
 * `fullTests: ci` it runs in the project's CI, and a change no test relates to rests on typecheck and lint.
 */

import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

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
 * the change was opened, committed or not. Anything the scoped way cannot answer is a fallback, never a pass:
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
 * relatedCheck(root, change); // { confirmed: "closeTests: related: typecheck, lint and 42 related tests since abc1234 green; …" }
 */
export function relatedCheck(root, change, options = {}) {
  const key = fullKey(root);
  if (!key || !ONE_VITEST_RUN.test(key) || key.includes(" && ")) return { fallback: `closeTests: related needs a test script that is one \`vitest run\`; this one starts \`${key ?? "nothing"}\`` };

  const base = commitOf(root, change.startCommit);
  if (!base) return { fallback: "closeTests: related needs the commit the change was opened on, and this change has none" };
  const since = base.slice(0, 7);

  const scripts = readScripts(root);
  const checks = STATIC_CHECKS.filter((name) => typeof scripts[name] === "string");
  for (const name of checks) {
    const run = runScript(root, name);
    if (run.status !== 0) return { refused: redLine(root, `The ${name} script`, run) };
  }

  const tree = treeKey(root);
  const run = runScript(root, "test", ["--changed", base]);
  const parsed = parseTestOutput(run.output);
  appendRun(root, { at: new Date(run.started).toISOString(), command: `node --run test -- --changed ${since}`, key: `${key} --changed ${base}`, scope: "subset", ...(tree && treeKey(root) === tree ? { tree } : {}), ms: Date.now() - run.started, outcome: outcomeOf(run, parsed), by: "rails", ...readings(parsed) });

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
