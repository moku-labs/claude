/**
 * Command handlers for the `moku-rails` CLI.
 *
 * Each handler takes parsed arguments and returns a Result.
 * Handlers own the ledger edits; decisions are delegated to transitions.mjs and guard.mjs.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { describeAgents, runningAgents } from "../hooks/agents.mjs";
import { PROJECT_TYPES, adoptProject, detectProject, planningIgnored } from "./adopt.mjs";
import { mainCiLine } from "./ci-main.mjs";
import { commitHook } from "./commit-hook.mjs";
import { guardShell, guardWrite } from "./guard.mjs";
import { activate, adoptChange, findChange, isInitialized, isInitializing, isOnRails, loadLedger, markRouted, newChange, projectType, saveLedger, setInitializing } from "./ledger.mjs";
import { applyAccess, applyCommand, offerLines, offerOnce, planningAccess, userSettingsFile } from "./planning-access.mjs";
import { cleanHead, headCommit, reconcile } from "./reconcile.mjs";
import { LOOP_STATIONS, OPTIONAL_STATIONS, WRITING_STATIONS, routeFor, tweakTier } from "./routes.mjs";
import { STAGES_FILE, currentStage, readStages, splitOffer, splitSignal, stageLine, stagesText, weakDod } from "./stages.mjs";
import { parseTestOutput, readings } from "./test-output.mjs";
import { reportLines, slowOffer, statusLine } from "./test-report.mjs";
import { relatedCheck, runScript } from "./related-tests.mjs";
import { appendRun, closeTestsMode, earlierRun, fullKey, fullTests, greenFullRun, readRuns, reuseAllowed, saveOutput, slowThreshold, summarize, treeKey } from "./test-runs.mjs";
import { CLOSE_CHECKLIST, canClose, canEnter, canFinish } from "./transitions.mjs";
import { COMMAND_USAGE } from "./usage.mjs";
import { isDone, markWave, nextWave, readWaves } from "./waves.mjs";

/** @typedef {{ code: 0 | 1 | 2, lines: string[], data?: unknown }} Result */
/** @typedef {{ root: string, positional: string[], flags: Record<string, string | true> }} Args */

/** Exit code for "the rails refuse this move". Distinct from 1, a usage or runtime error. */
const REFUSED = 2;

/** This CLI, by absolute path: the line a person types after `!` must not depend on their PATH. */
const RAILS_BIN = fileURLToPath(new URL("../../bin/moku-rails", import.meta.url));

/** `status` speaks of the test runs of the last day; `tests` has the whole log. */
const RECENT_TESTS_MS = 24 * 60 * 60 * 1000;

/**
 * Where the project stands: initialized or not, open changes, debts.
 *
 * @param {Args} args
 * @returns {Result}
 * @example
 * status({ root: process.cwd(), positional: [], flags: {} });
 */
export function status({ root }) {
  // Moku code without a marker is a project made elsewhere: a fresh clone, or a second person's checkout
  const adoptable = isInitialized(root) || isInitializing(root) ? undefined : detectProject(root)?.type;

  // A directory nobody put on the rails: say so, and name the one step that changes it
  if (!isOnRails(root)) {
    const next = adoptable ? `This is a moku ${adoptable} project with no .planning/ here. Next step: the \`moku:session\` skill, then \`moku-rails adopt\` (not init: the project exists).` : "Next step: the `moku:session` skill (it runs `moku-rails session start`).";
    return { code: 0, lines: ["Rails: off. This directory is not on the moku rails, so no hook acts here.", next], data: { onRails: false, initialized: false, ...(adoptable ? { adoptable } : {}), debts: [], changes: [], ideas: [] } };
  }

  const ledger = loadLedger(root);
  const initialized = isInitialized(root);
  const debts = reconcile(root, ledger);

  const uninitialized = adoptable ? `Project: NOT initialized here, but the directory holds a moku ${adoptable} project. Next step: \`moku-rails adopt\`, which writes only .planning/ (not init: the project exists).` : "Project: NOT initialized. Only intake, brainstorm and design are possible.";
  const lines = [initialized ? "Project: initialized." : uninitialized];
  if (isInitializing(root)) lines.push("Debt [init]: the init station started and never finished. Finish it with the init skill.");
  if (debts.length === 0) lines.push("Rails: clean. Ready for new work.");
  for (const debt of debts) lines.push(debt.kind === "paused" ? `Paused: ${debt.detail}` : `Debt [${debt.kind}]: ${debt.detail}`);
  for (const change of ledger.changes.filter((entry) => entry.status === "open")) {
    const staged = stageLine(change);
    if (staged) lines.push(staged);
  }
  if (ledger.ideas.length > 0) lines.push(`Backlog: ${ledger.ideas.length} idea(s) parked for later.`);
  const agents = runningAgents(root);
  if (agents.length > 0) lines.push(`Agents: ${describeAgents(agents)}.`);

  // Test runs repeated in the last day, and slow tests: one line, so the next plan of test runs starts from it
  const lately = readRuns(root).filter((run) => Date.now() - Date.parse(run.at) < RECENT_TESTS_MS);
  const testing = statusLine(summarize(lately, slowThreshold(root)));
  if (testing) lines.push(testing);

  // The whole suite runs in CI only: a red default branch is the one place its failure shows
  const where = fullTests(root);
  if (where.warning) lines.push(where.warning);
  const ci = where.mode === "ci" ? mainCiLine(root) : undefined;
  if (ci) lines.push(ci);

  // A plan with waves: the next one is named here, so nobody has to work it out from the tables by eye
  const stateFile = resolve(root, ".planning", "STATE.md");
  if (existsSync(stateFile)) {
    const read = readWaves(readFileSync(stateFile, "utf8"));
    const next = nextWave(read.waves);
    const hasTable = read.waves.length > 0;

    if (hasTable && read.problems.length > 0) lines.push(`Waves: the plan's wave table cannot be built from. ${read.problems.join(" ")}`);
    else if (hasTable && next?.framework) lines.push(`Waves: next is wave ${next.wave}, framework work (${next.framework}), done by hand with no builder.`);
    else if (hasTable && next) lines.push(`Waves: next is wave ${next.wave} (${next.plugins.map((plugin) => plugin.name).join(", ")})${next.plugins.length > 1 ? `, ${next.plugins.length} plugins that may be built in parallel` : ""}. \`moku-rails waves\` lists every wave.`);
  }

  // Work in the other checkouts of this project is theirs: named, so nobody opens it twice, and never a debt here
  const elsewhere = (ledger.elsewhere ?? []).filter((change) => change.status === "open");
  for (const change of elsewhere) {
    const where = change.worktree ?? "the main checkout";
    const gone = change.worktree && !existsSync(change.worktree) ? " That worktree is gone: move the change here with `moku-rails adopt " + change.id + "`." : "";
    lines.push(`Elsewhere: ${change.id} is open in ${where}${change.station ? `, inside "${change.station}"` : ""}.${gone}`);
  }

  return { code: 0, lines, data: { onRails: true, initialized, ...(adoptable ? { adoptable } : {}), debts, changes: ledger.changes, ideas: ledger.ideas, agents, elsewhere, ...(ci ? { ci } : {}) } };
}

/**
 * Open a change. Refused while another change is stuck inside a station.
 *
 * @param {Args} args flags: --size Q|S|M|L, --type, --title
 * @returns {Result}
 * @example
 * open({ root, positional: ["2026-09-26-streak-midnight"], flags: { size: "S", type: "fix", title: "Streak breaks at midnight" } });
 */
export function open({ root, positional, flags }) {
  const [id] = positional;
  const size = String(flags.size ?? "");
  if (!id || !size) return usage("moku-rails open <id> --size Q|S|M|L --type <type> --title <title>");

  routeFor(/** @type {"S"} */ (size));
  if (!isOnRails(root)) return offRails();

  const ledger = loadLedger(root);
  if (ledger.changes.some((change) => change.id === id)) return fail(`Change "${id}" already exists.`);
  const taken = ledger.elsewhere?.find((change) => change.id === id);
  if (taken) return fail(`Change "${id}" already exists in ${taken.worktree ?? "the main checkout"}. Pick another id.`);

  // A change abandoned mid-station must be finished or parked first
  const stuck = ledger.changes.find((change) => change.status === "open" && change.station !== null && !change.paused && !LOOP_STATIONS.has(change.station));
  if (stuck) return refused(`Change "${stuck.id}" is still inside station "${stuck.station}". Finish it, or park it with a reason, before opening "${id}".`);

  const change = newChange({ id, size: /** @type {"S"} */ (size), type: String(flags.type ?? "feature"), title: String(flags.title ?? id) });
  change.startCommit = headCommit(root);
  ledger.changes.push(change);
  markRouted(ledger);
  saveLedger(root, ledger);

  return ok(`Opened ${id} (size ${size}). Route: ${routeFor(/** @type {"S"} */ (size)).join(" → ")}.`);
}

/**
 * Enter a station. The single gate every phase skill passes first.
 *
 * @param {Args} args positional: station; flags: --change
 * @returns {Result}
 * @example
 * enter({ root, positional: ["build"], flags: {} }); // code 2 when plan is missing
 */
export function enter({ root, positional, flags }) {
  const [station] = positional;
  if (!station) return usage("moku-rails enter <station> [--change <id>]");
  if (!isOnRails(root)) return offRails();

  const ledger = loadLedger(root);
  if (!ledger.changes.some((entry) => entry.status === "open")) {
    return { code: REFUSED, lines: ["Refused: no change is open, so there is nothing to move along the rails.", "Next step: open"], data: { ok: false, missing: "open" } };
  }

  const change = findChange(ledger, optional(flags.change));
  const verdict = canEnter({ initialized: isInitialized(root) }, change, station);
  if (!verdict.ok) return { code: REFUSED, lines: [`Refused: ${verdict.reason}`, `Next step: ${verdict.missing}`], data: verdict };

  change.station = station;
  change.paused = false;
  change.pauseReason = undefined;
  markRouted(ledger);
  saveLedger(root, ledger);

  return ok(`Entered "${station}" for ${change.id}.`);
}

/**
 * Mark the current station done. `--design <slug>` records the design the change follows; from then on
 * `build` and `e2e` are done only when the design check of that design passed, or the person waived it.
 *
 * @param {Args} args positional: station; flags: --change, --design, --no-design-check
 * @returns {Result}
 * @example
 * done({ root, positional: ["design"], flags: { design: "tic-tac-toe-board" } });
 * done({ root, positional: ["build"], flags: {} }); // code 2 while the design check says FAIL
 */
export function done({ root, positional, flags }) {
  const [station] = positional;
  if (!station) return usage('moku-rails done <station> [--change <id>] [--design <slug>] [--no-design-check "<the person\'s words>"]');

  const ledger = loadLedger(root);
  const change = findChange(ledger, optional(flags.change));
  if (change.station !== station) return refused(`Change ${change.id} is not inside "${station}" (it is ${change.station ? `inside "${change.station}"` : "between stations"}). Enter the station before finishing it.`);

  // The design this change follows, named by the station that captured it or grounded the plan in it
  if (flags.design !== undefined) {
    const slug = optional(flags.design);
    if (!slug || !DESIGN_SLUG.test(slug)) return usage("moku-rails done <station> --design <slug> (the folder name under .planning/design/)");
    if (!existsSync(resolve(root, ".planning", "design", slug, "design-context.md"))) return refused(`No design context at .planning/design/${slug}/design-context.md. Capture the design first, or name the right slug.`);
    change.design = slug;
  }

  // A change with a design leaves build and e2e only when the build matches the prototype
  if (flags["no-design-check"] === undefined) {
    const verdict = canFinish(change, station, designCheckVerdict(root, change.design));
    if (!verdict.ok) return { code: REFUSED, lines: [`Refused: ${verdict.reason}`, `Next step: ${verdict.missing}`], data: verdict };
  } else {
    const reason = optional(flags["no-design-check"]);
    if (!reason) return usage('moku-rails done <station> --no-design-check "<the person\'s words>"');
    change.note = `${change.note ? `${change.note} ` : ""}[${station} without design check: ${reason}]`;
  }

  change.station = null;
  if (!change.done.includes(station)) change.done.push(station);
  saveLedger(root, ledger);

  return ok(`Station "${station}" done for ${change.id}.`);
}

/**
 * Skip an optional station on purpose, with the reason recorded.
 *
 * @param {Args} args positional: station; flags: --reason
 * @returns {Result}
 * @example
 * skip({ root, positional: ["design"], flags: { reason: "no UI in this change" } });
 */
export function skip({ root, positional, flags }) {
  const [station] = positional;
  if (!station || !flags.reason) return usage("moku-rails skip <station> --reason <why>");

  const ledger = loadLedger(root);
  const change = findChange(ledger, optional(flags.change));
  if (!OPTIONAL_STATIONS.has(station)) return refused(`Station "${station}" is required and cannot be skipped.`);

  change.note = `${change.note ? `${change.note} ` : ""}[skipped ${station}: ${flags.reason}]`;
  change.skipped = [...new Set([...(change.skipped ?? []), station])];
  saveLedger(root, ledger);

  return ok(`Skipped optional station "${station}" for ${change.id}.`);
}

/**
 * Confirm one closing-checklist item. `tests` runs the project's test script and is refused while it is red;
 * `verify` and `docs` record the verdict of the verify station and of the orchestrating session.
 *
 * One green run confirms `tests` for every change closed on the same tree. The tree is named by its HEAD
 * commit while nothing is uncommitted; the ledger keeps the commit of the last green run, and a check on
 * that commit does not run the script again. A commit or an edit names another tree, so the script runs.
 * The Bash hook writes the same record after a commit whose pre-commit hook ran the whole test script
 * (commit-hook.mjs): that commit is the green run.
 *
 * A green run of the whole script in the test-run log is reused too, whoever ran it, when it ran on this
 * very tree with the same command and nothing on that tree ran red after it (`greenFullRun`). The answer
 * names the run it rests on. `testReuse: off` in `.claude/moku.local.md` turns that off.
 *
 * With `closeTests: related` in `.claude/moku.local.md`, the check runs typecheck, lint and the tests
 * related to the change's diff instead of the whole script (related-tests.mjs), and falls back to the
 * whole script, saying why, whenever the related set is empty or cannot be computed. Under `fullTests: ci`
 * an empty related set confirms on typecheck and lint and says no test ran here: the project's CI runs the
 * whole script. `--full` always runs the whole script.
 *
 * @param {Args} args positional: tests | verify | docs; flags: change, full
 * @returns {Result}
 * @example
 * check({ root, positional: ["tests"], flags: {} });
 */
export function check({ root, positional, flags }) {
  const [item] = positional;
  if (!CLOSE_CHECKLIST.includes(item)) return usage(`moku-rails check <${CLOSE_CHECKLIST.join("|")}>`);

  const ledger = loadLedger(root);
  const change = findChange(ledger, optional(flags.change));

  // "tests" is a fact, not a claim: the project's own test script decides
  if (item !== "tests") return confirm(root, ledger, change, item);

  // The script already passed on this very tree: one green run is enough for every change closed on it
  const tree = cleanHead(root);
  if (tree !== undefined && ledger.testsGreenAt === tree) return confirm(root, ledger, change, item, ` (green on ${tree.slice(0, 7)}, not run again)`);

  // A green whole run on these very files is in the log: it answers, whoever ran it
  const reuse = reuseAllowed(root);
  const where = fullTests(root);
  const warned = (/** @type {Result} */ result) => withWarning(withWarning(result, reuse.warning), where.warning);
  const reused = reuse.allowed ? greenFullRun(readRuns(root), fullKey(root), treeKey(root)) : undefined;
  if (reused) return warned(confirm(root, ledger, change, item, ` (${reusedLine(reused)}, not run again)`));

  // The project's scoped close: typecheck, lint and the related tests, or a stated fallback to the whole script
  const scoped = flags.full !== true && closeTestsMode(root) === "related" ? relatedCheck(root, change, { ci: where.mode === "ci" }) : undefined;
  if (scoped?.refused) return warned(refused(scoped.refused));
  if (scoped?.confirmed) return warned(confirm(root, ledger, change, item, scoped.confirmed));
  const fallback = scoped?.fallback ? ` (${scoped.fallback}, so the whole script ran)` : "";

  // A red run confirms nothing, and what an earlier run proved is no longer trusted
  const red = runTests(root);
  if (red) {
    ledger.testsGreenAt = undefined;
    saveLedger(root, ledger);
    return warned(refused(fallback ? `${red}\nNote:${fallback}.` : red));
  }

  // Remember the tree only when it is still the one the run started on
  ledger.testsGreenAt = cleanHead(root) === tree ? tree : undefined;

  return warned(confirm(root, ledger, change, item, fallback));
}

/**
 * @param {Result} result
 * @param {string | undefined} warning
 * @returns {Result} the result with the warning as its last line, when there is one
 */
function withWarning(result, warning) {
  return warning ? { ...result, lines: [...result.lines, warning] } : result;
}

/**
 * What a reused run was, for the checklist line.
 *
 * @param {import("./test-runs.mjs").TestRun} run
 * @returns {string}
 * @example
 * reusedLine(run); // "reused the green run of `bun run test` by an agent at 2026-12-04T12:30:10Z, 12083 tests, on tree 2589258"
 */
function reusedLine(run) {
  const who = run.by === "agent" ? "an agent" : run.by === "hook" ? "the commit hook" : "the rails";
  const count = run.passed === undefined ? "" : `, ${run.passed} tests`;

  return `reused the green run of \`${run.command}\` by ${who} at ${run.at}${count}, on tree ${run.tree?.slice(0, 7)}`;
}

/**
 * Record a confirmed checklist item.
 *
 * @param {string} root
 * @param {import("./ledger.mjs").Ledger} ledger
 * @param {import("./ledger.mjs").Change} change
 * @param {string} item
 * @param {string} [how] what the confirmation rests on, when it is not a fresh run
 * @returns {Result}
 */
function confirm(root, ledger, change, item, how = "") {
  change.checklist[item] = true;
  saveLedger(root, ledger);

  return ok(`Checklist "${item}" confirmed for ${change.id}${how}.`);
}

/** The last line of a close: the next task starts best in a new session, which reads the standing from `.planning/`. */
export const NEXT_SESSION = "Next task: in a new session, this one to the archive. It starts from `moku-rails status`; everything this change decided is in .planning/.";

/**
 * Close a change. Refused until every required station and checklist item is done.
 *
 * @param {Args} args
 * @returns {Result}
 * @example
 * close({ root, positional: [], flags: {} });
 */
export function close({ root, flags }) {
  let ledger = loadLedger(root);
  let change = findChange(ledger, optional(flags.change));

  // Only the checklist is missing: close proves it itself instead of refusing and waiting for the same checks
  const proved = proveChecklist(root, flags, change);
  if (proved.refused) return proved.refused;
  if (proved.items.length > 0) {
    ledger = loadLedger(root);
    change = findChange(ledger, change.id);
  }

  const verdict = canClose(change);
  if (!verdict.ok) return { code: REFUSED, lines: [`Refused: ${verdict.reason}`, `Next step: ${verdict.missing}`], data: verdict };

  change.status = "closed";
  change.station = null;
  if (!change.done.includes("close")) change.done.push("close");
  saveLedger(root, ledger);

  // Slow tests are offered to the person here, as a follow-up; the close itself never waits for them
  const offer = slowOffer(summarize(readRuns(root), slowThreshold(root)));

  const confirmedHere = proved.items.length > 0 ? [`Confirmed at close: ${proved.items.join(", ")}${proved.items.includes("docs") ? " (docs: say in the report what the change updated, or that it needed nothing)" : ""}.`] : [];
  return { code: 0, lines: [...confirmedHere, `Closed ${change.id}.`, ...(offer ? [offer] : []), NEXT_SESSION] };
}

/**
 * When every station of a change is done and only checklist items are open, confirm them the way `check`
 * would: `tests` by a green run of the project's test script (or the tree it already passed on), `verify` only
 * when the verify station is done, `docs` as close's own confirmation. In the week of 2026-11-08 ten closes were
 * refused for `tests` or `docs` and passed seconds later, after the same two checks.
 *
 * @param {string} root
 * @param {Record<string, unknown>} flags
 * @param {import("./ledger.mjs").Change} change
 * @returns {{ items: string[], refused?: Result }}
 */
function proveChecklist(root, flags, change) {
  const allChecked = Object.fromEntries(CLOSE_CHECKLIST.map((item) => [item, true]));
  if (!canClose({ ...change, checklist: allChecked }).ok) return { items: [] };

  const items = [];
  for (const item of CLOSE_CHECKLIST) {
    if (change.checklist[item] === true) continue;
    if (item === "verify" && !change.done.includes("verify")) return { items };

    const result = check({ root, positional: [item], flags: { ...flags, change: change.id } });
    if (result.code !== 0) return { items, refused: result };
    items.push(item);
  }
  return { items };
}

/**
 * The test runs of this checkout as numbers: how many ran and who ran them, how many repeated a run on
 * an unchanged tree and what that cost, what the commit hook proves, and the slow tests. Read-only.
 *
 * @param {Args} args
 * @returns {Result} one fact per line; `data` holds the same as numbers, with the hook under `hook`
 * @example
 * tests({ root, positional: [], flags: {} }); // lines: ["Test runs: 14 since 2026-10-09 (…), 312 s in tests.", "Redundant: none.", …]
 */
export function tests({ root }) {
  if (!isOnRails(root)) return offRails();

  const report = summarize(readRuns(root), slowThreshold(root));
  const hook = commitHook(root);

  return { code: 0, lines: reportLines(report, hook), data: { ...report, hook: hook ?? null } };
}

/**
 * Pause the active station while waiting for the user, so stopping is legitimate. Agents spawned from the
 * station keep running and keep their gate: a pause never closes it for them, and the pause only warns that
 * they are still out, so their hand-backs are expected. `--force` is accepted and changes nothing.
 *
 * @param {Args} args flags: --reason
 * @returns {Result}
 * @example
 * pause({ root, positional: [], flags: { reason: "waiting for the plan approval" } });
 */
export function pause({ root, flags }) {
  const ledger = loadLedger(root);

  // Nothing open means nothing to pause; stopping is already legitimate
  if (!ledger.changes.some((entry) => entry.status === "open")) return ok("Nothing is open, so nothing needs pausing.");

  const change = findChange(ledger, optional(flags.change));
  change.paused = true;
  change.pauseReason = typeof flags.reason === "string" ? flags.reason : undefined;
  saveLedger(root, ledger);

  // Agents still running inside the station are not stopped by the pause; their reports are still to come
  const agents = runningAgents(root);
  const lines = [`Paused ${change.id}${flags.reason ? `: ${flags.reason}` : ""}.`];
  if (agents.length > 0) lines.push(`Warning: ${describeAgents(agents)} inside the station (started ${agents[0].startedAt}). The pause does not stop them and does not close their gate; take their reports when they arrive. A record left by an agent that crashed is dropped when this session's turn ends.`);

  return { code: 0, lines };
}

/**
 * Park a change: an explicit, recorded decision to leave it unfinished.
 *
 * @param {Args} args positional: id; flags: --reason
 * @returns {Result}
 * @example
 * park({ root, positional: ["2026-09-20-friends"], flags: { reason: "after the first release" } });
 */
export function park({ root, positional, flags }) {
  const [id] = positional;
  if (!id || !flags.reason) return usage("moku-rails park <id> --reason <why>");

  const ledger = loadLedger(root);
  const change = findChange(ledger, id);
  change.status = "parked";
  change.station = null;
  change.note = String(flags.reason);
  saveLedger(root, ledger);

  return ok(`Parked ${id}.`);
}

/**
 * Reopen a parked change.
 *
 * @param {Args} args positional: id
 * @returns {Result}
 * @example
 * resume({ root, positional: ["2026-09-20-friends"], flags: {} });
 */
export function resume({ root, positional }) {
  const [id] = positional;
  if (!id) return usage("moku-rails resume <id>");

  const ledger = loadLedger(root);
  const change = findChange(ledger, id);
  if (change.status !== "parked") return refused(`Change ${id} is ${change.status}, not parked.`);

  change.status = "open";
  markRouted(ledger);
  saveLedger(root, ledger);

  return ok(`Resumed ${id}. Done so far: ${change.done.join(", ") || "nothing"}.`);
}

/**
 * Adopt. Without an id: put an existing moku project on the rails in this checkout, writing the local
 * `.planning/` from what the repository shows, and nothing outside it. With an id: move a change from
 * another worktree into this checkout, because that worktree was removed or the work is handed over.
 *
 * @param {Args} args positional: [id]; flags: --type framework|consumer|tools|game, when the signs mislead
 * @returns {Result}
 * @example
 * adopt({ root, positional: [], flags: {} }); // a fresh clone of a game: "Adopted a-memory-missing (game) …"
 * adopt({ root, positional: ["2026-09-26-streak-midnight"], flags: {} });
 */
export function adopt({ root, positional, flags }) {
  const [id] = positional;
  if (!id) return adoptExisting(root, optional(flags.type));
  if (!isOnRails(root)) return offRails();

  const change = adoptChange(root, id);
  if (!change) return refused(`No other checkout holds a change "${id}". \`moku-rails status\` lists them under "Elsewhere".`);

  return ok(`Adopted ${id} into this checkout${change.station ? `, inside "${change.station}"` : ""}. Done so far: ${change.done.join(", ") || "nothing"}.`);
}

/**
 * Adopt the project in `root`. Refused where there is no moku code, which is the init station's ground,
 * and while init is scaffolding, which only init itself finishes.
 *
 * @param {string} root
 * @param {string | undefined} type the type a person set, over the one the signs show
 * @returns {Result}
 */
function adoptExisting(root, type) {
  if (type && !PROJECT_TYPES.has(type)) return usage("moku-rails adopt [--type framework|consumer|tools|game]");
  if (isInitializing(root)) return refused("the init station started here and never finished. Finish it with the init skill; adopt is for a project that init already built.");

  const seen = detectProject(root);
  if (!seen && !isInitialized(root) && !type) return { code: REFUSED, lines: ["Refused: no moku code here: no package.json that names a @moku-labs package. There is nothing to adopt.", "Next step: init (the `moku:init` skill scaffolds a new project)."], data: { ok: false, missing: "init" } };

  const actual = seen ?? { type: "tools", name: root.split("/").at(-1) ?? "project", coreVersion: "", created: new Date().toISOString().slice(0, 10), packages: {}, plugins: [] };
  const { created, kept } = adoptProject(root, { ...actual, type: /** @type {import("./adopt.mjs").ProjectType} */ (type ?? actual.type) });

  const shown = projectType(root);
  const lines = [created.length > 0 ? `Adopted ${actual.name} (${shown}): wrote .planning/${created.join(", .planning/")}${kept.length > 0 ? `, kept .planning/${kept.join(", .planning/")}` : ""}. No file outside .planning/ was touched.` : `Already adopted: .planning/${kept.join(" and .planning/")} exist, nothing changed.`];
  if (type && kept.includes("moku.md") && type !== shown) lines.push(`The marker already says type: ${shown}; it was kept. Edit .planning/moku.md to change it.`);
  if (!planningIgnored(root)) lines.push("Warning: git does not ignore .planning/ here. It is local state: add `.planning` to .gitignore so it is never committed.");
  lines.push("Next step: open the first change (the conductor does it).");
  const offer = offerOnce(root, RAILS_BIN, userSettingsFile());
  lines.push(...offer.lines);

  return { code: 0, lines, data: { ok: true, created, kept, type: shown, seen: seen ?? null, planningAccess: offer.data } };
}

/**
 * The build waves of this checkout's plan, read from `.planning/STATE.md`, and the wave to build next.
 * The plugins of one wave live in their own folders and wait for nothing still open, so they are built at
 * the same time.
 *
 * @param {Args} args flags: --done <n> marks wave n and its plugins `verified` first
 * @returns {Result} one line per wave, then the next one; `data.next` holds its plugins with tier and spec
 * @example
 * waves({ root, positional: [], flags: {} }); // lines: ["Wave 0: log, env (verified)", "Wave 1: router, site (not started)", "Next: wave 1, 2 plugins in parallel."]
 */
export function waves({ root, flags }) {
  if (!isOnRails(root)) return offRails();

  const file = resolve(root, ".planning", "STATE.md");
  if (!existsSync(file)) return refused("No .planning/STATE.md here: this checkout has no plan yet. The plan station writes it.");

  // `--done <n>`: the wave passed its checks, so the next call names the wave after it
  const finished = optional(flags.done);
  if (finished !== undefined) {
    if (!/^\d+$/.test(finished)) return usage("moku-rails waves [--done <wave number>]");
    writeFileSync(file, markWave(readFileSync(file, "utf8"), Number(finished), "verified"));
  }

  const read = readWaves(readFileSync(file, "utf8"));
  if (read.problems.length > 0) return refused(read.problems.join(" "));

  const lines = read.waves.map((wave) => `Wave ${wave.wave}: ${wave.framework ? `framework work (${wave.framework})` : wave.plugins.map((plugin) => plugin.name).join(", ")} (${isDone(wave) ? "done" : wave.status || "not started"})`);
  const next = nextWave(read.waves);

  if (!next) lines.push("Every wave is done.");
  else if (next.framework) lines.push(`Next: wave ${next.wave} is framework work with no plugin folder. The orchestrator does it by hand, no builder runs.`);
  else lines.push(`Next: wave ${next.wave}, ${next.plugins.length} plugin(s)${next.plugins.length > 1 ? " in parallel" : ""}.`);

  return { code: 0, lines, data: { waves: read.waves, next: next ?? null } };
}

/**
 * Say who makes a quick edit: the fast agent or the builder. Counted from the files the edit touches.
 * In a game the root wiring, the doors and the state sit outside `src/`, so the project type is one of the facts.
 *
 * @param {Args} args positional: project-relative files; flags: --misses <n>
 * @returns {Result} one line: `fast`, or `deep: <reasons>`
 * @example
 * tier({ root, positional: ["src/plugins/hud/view.ts"], flags: {} }); // lines: ["fast"]
 * tier({ root: gameRoot, positional: ["game.ts"], flags: {} }); // lines: ["deep: game.ts: it is the game's root wiring"]
 */
export function tier({ root, positional, flags }) {
  const misses = Number(optional(flags.misses) ?? 0);
  const game = projectType(root) === "game";

  // A game's sensitive paths are anchored at the project root: "./game.ts" must read as "game.ts"
  const paths = game ? positional.map((path) => relative(root, resolve(root, path))) : positional;
  const verdict = tweakTier(paths, { exists: (path) => existsSync(resolve(root, path)), misses: Number.isFinite(misses) ? misses : 0, game });

  return { code: 0, lines: [verdict.tier === "fast" ? "fast" : `deep: ${verdict.reasons.join("; ")}`], data: verdict };
}

/**
 * Keep an idea for later so it is not lost and does not derail the current change.
 *
 * @param {Args} args positional: the idea text
 * @returns {Result}
 * @example
 * idea({ root, positional: ["compete with friends"], flags: {} });
 */
export function idea({ root, positional }) {
  const text = positional.join(" ").trim();
  if (!text) return usage("moku-rails idea <text>");

  const ledger = loadLedger(root);
  ledger.ideas.push(text);
  saveLedger(root, ledger);

  return ok(`Idea kept (${ledger.ideas.length} in the backlog).`);
}

/**
 * The write guard, for the PreToolUse hook.
 *
 * @param {Args} args positional: file path
 * @returns {Result}
 * @example
 * guard({ root, positional: ["src/plugins/streak/index.ts"], flags: {} }); // code 2 before init
 */
export function guard({ root, positional }) {
  const [filePath] = positional;
  if (!filePath) return usage("moku-rails guard <file-path>");

  const verdict = guardWrite(relative(root, resolve(root, filePath)), facts(root));

  return verdict.allow ? ok("allow") : refused(verdict.reason);
}

/**
 * The facts both guards decide on.
 *
 * @param {string} root
 * @returns {import("./guard.mjs").GuardFacts}
 * @example
 * facts(process.cwd()).initialized;
 */
export function facts(root) {
  if (!isOnRails(root)) return { onRails: false, initialized: false, changes: [] };

  const ledger = loadLedger(root);

  return { onRails: true, initialized: isInitialized(root), initializing: isInitializing(root), game: projectType(root) === "game", routed: ledger.turn?.routed, agentsRunning: runningAgents(root).length > 0, changes: ledger.changes };
}

/**
 * The shell guard, for the PreToolUse hook on Bash.
 *
 * @param {Args} args positional: the command line
 * @returns {Result}
 * @example
 * guardBash({ root, positional: ["echo x > src/main.ts"], flags: {} });
 */
export function guardBash({ root, positional }) {
  const verdict = guardShell(positional.join(" "), facts(root));

  return verdict.allow ? ok("allow") : refused(verdict.reason);
}

/**
 * Start a moku session in a directory: put it on the rails so the hooks act there. Creates the directory when it is new.
 * Safe to repeat. Nothing is scaffolded; that is the init station's work.
 *
 * @param {Args} args positional: start
 * @returns {Result}
 * @example
 * session({ root: "/work/site", positional: ["start"], flags: {} });
 */
export function session({ root, positional }) {
  if (positional[0] !== "start") return usage("moku-rails session start [--root <dir>]");

  mkdirSync(root, { recursive: true });
  const created = activate(root);
  const report = status({ root, positional: [], flags: {} });

  const offer = offerOnce(root, RAILS_BIN, userSettingsFile());

  return { code: 0, lines: [`${created ? "Session started" : "Session already active"} in ${root}. The rails and their hooks act here from now on.`, ...report.lines, ...offer.lines], data: { ...report.data, planningAccess: offer.data } };
}

export { checkpoint, resumeCheckpoint } from "./sessions.mjs";

/**
 * Place the person's request on the route as a continuation of the open change: finishing the current station,
 * applying its findings, or resuming after a pause. Anything the plan does not cover goes through `scope` instead.
 *
 * @param {Args} args flags: --change, --note
 * @returns {Result}
 * @example
 * proceed({ root, positional: [], flags: { note: "apply verify findings 1-3" } });
 */
export function proceed({ root, flags }) {
  const ledger = loadLedger(root);
  if (!ledger.changes.some((entry) => entry.status === "open")) return { code: REFUSED, lines: ["Refused: no change is open, so there is nothing to continue.", "Next step: open"], data: { ok: false, missing: "open" } };

  const change = findChange(ledger, optional(flags.change));
  change.paused = false;
  change.pauseReason = undefined;
  markRouted(ledger);
  saveLedger(root, ledger);

  return ok(`Continuing ${change.id}${change.station ? ` inside "${change.station}"` : " between stations"}.`);
}

/**
 * Record that the person asked for something the open change did not cover. A size M or L change goes back in front
 * of the plan station, so new work gets a spec before builders touch it. A size S change only records the note.
 *
 * @param {Args} args positional: what is new
 * @returns {Result}
 * @example
 * scope({ root, positional: ["rebrand to the deck palette"], flags: {} });
 */
export function scope({ root, positional, flags }) {
  const text = positional.join(" ").trim();
  if (!text) return usage("moku-rails scope <what is new> [--change <id>]");

  const ledger = loadLedger(root);
  const change = findChange(ledger, optional(flags.change));
  change.scope = [...(change.scope ?? []), text];
  markRouted(ledger);

  // Small changes have no plan station to return to
  const replans = routeFor(change.size).includes("plan");
  if (replans) {
    change.done = change.done.filter((name) => name !== "plan" && !WRITING_STATIONS.has(name));
    change.station = null;
    change.checklist = { tests: false, verify: false, docs: false };
  }

  // The second entry is growth, not iteration: the moment to offer stages, once
  const signal = splitSignal(change);
  if (signal === "scope") change.splitOffered = new Date().toISOString();

  saveLedger(root, ledger);

  const said = replans ? `Scope of ${change.id} grew. It is back in front of the plan station: write a delta spec for the new part, then build.` : `Scope note kept for ${change.id}.`;

  return { code: 0, lines: [said, ...(signal === "scope" ? [splitOffer(change, signal)] : [])], data: { ok: true, offer: signal === "scope" } };
}

/**
 * The stages of the open change. With no argument it says where they stand. `set` takes the stages the plan
 * wrote in `.planning/changes/<id>/stages.md` and refuses a DoD that only says the gates pass. `done` closes
 * the current stage on a committed tree, with the evidence that its DoD check showed the item done.
 *
 * @param {Args} args positional: [set | done]; flags: --milestone (set), --evidence (done), --change
 * @returns {Result}
 * @example
 * stages({ root, positional: ["set"], flags: { milestone: "friends v1" } });
 * stages({ root, positional: ["done"], flags: { evidence: "test \"sinceStart allocates nothing\" passes; no .slice( in rules.ts" } });
 */
export function stages({ root, positional, flags }) {
  const [action] = positional;
  if (action !== undefined && action !== "set" && action !== "done") return usage("moku-rails stages [set --milestone <name> | done --evidence <what the DoD check showed>]");

  const ledger = loadLedger(root);
  const change = findChange(ledger, optional(flags.change));

  if (action === undefined) return { code: 0, lines: [stageLine(change) ?? `${change.id} is done in one go, with no stages.`], data: { stages: change.stages ?? null, milestone: change.milestone ?? null } };
  if (action === "set") return setStages(root, ledger, change, optional(flags.milestone));

  return finishStage(root, ledger, change, optional(flags.evidence));
}

/**
 * Put the open change into the stages its plan wrote, and name the milestone they lead to.
 *
 * @param {string} root
 * @param {import("./ledger.mjs").Ledger} ledger
 * @param {import("./ledger.mjs").Change} change
 * @param {string | undefined} milestone
 * @returns {Result}
 */
function setStages(root, ledger, change, milestone) {
  if (!milestone) return usage("moku-rails stages set --milestone <where the stages lead>");
  if (change.stages?.some((stage) => stage.done)) return refused(`${change.id} already finished stage 1 of its stages. Its stages are not set again; a new part goes through \`moku-rails scope\`.`);

  const text = stagesText(root, change.id);
  if (text === undefined) return refused(`No .planning/changes/${change.id}/${STAGES_FILE}. Write the stages there first: a \`| Stage | What works after it | DoD |\` table.`);

  const read = readStages(text);
  if (read.problems.length > 0) return { code: REFUSED, lines: ["Refused: the stages cannot be taken as written.", ...read.problems], data: { ok: false, problems: read.problems } };

  change.stages = read.stages;
  change.milestone = milestone;
  ledger.milestone = milestone;
  saveLedger(root, ledger);

  return { code: 0, lines: [`${change.id} goes in ${read.stages.length} stages toward "${milestone}".`, /** @type {string} */ (stageLine(change)), "Hand the builder this stage only. It is done when its DoD check shows the item done, not only when the tests are green."], data: { ok: true, stages: change.stages } };
}

/**
 * Close the current stage. The tree must be committed, so a cut-off run of the next stage loses nothing,
 * and the evidence must say what the DoD check showed, not only that the gates passed.
 *
 * @param {string} root
 * @param {import("./ledger.mjs").Ledger} ledger
 * @param {import("./ledger.mjs").Change} change
 * @param {string | undefined} evidence
 * @returns {Result}
 */
function finishStage(root, ledger, change, evidence) {
  const current = currentStage(change);
  if (!change.stages) return refused(`${change.id} has no stages. Set them with \`moku-rails stages set\`.`);
  if (!current) return refused(`All stages of ${change.id} are done already.`);
  if (!evidence) return usage("moku-rails stages done --evidence <what the DoD check showed>");
  if (weakDod(evidence)) return refused(`The evidence "${evidence}" only says the gates pass. Stage ${current.number}'s DoD is: ${current.stage.dod}. Run that check and say what it showed.`);

  const commit = cleanHead(root);
  if (!commit) return refused(`Stage ${current.number} has uncommitted work. Commit it first: a committed stage survives a cut-off run of the next one.`);

  current.stage.done = new Date().toISOString();
  current.stage.commit = commit;
  current.stage.evidence = evidence;

  // The last stage reaches the milestone
  const next = currentStage(change);
  if (!next && ledger.milestone === change.milestone) ledger.milestone = null;
  saveLedger(root, ledger);

  return { code: 0, lines: [`Stage ${current.number} of ${change.id} is done on ${commit.slice(0, 7)}.`, /** @type {string} */ (stageLine(change))], data: { ok: true, stage: current.number, next: next?.number ?? null } };
}

/**
 * Begin or finish the init station. While it runs, source writes are allowed in a project that is not initialized yet.
 * `done` requires the marker the init skill writes as its last step, so a half-finished init never counts.
 *
 * @param {Args} args positional: begin | done
 * @returns {Result}
 * @example
 * init({ root, positional: ["begin"], flags: {} });
 */
export function init({ root, positional }) {
  const [phase] = positional;
  if (phase !== "begin" && phase !== "done") return usage("moku-rails init <begin|done>");

  if (phase === "begin") {
    activate(root);
    setInitializing(root, true);
    return ok("Init station started. Source writes are allowed until `moku-rails init done`.");
  }

  if (!isInitialized(root)) return refused("The project marker .planning/moku.md is missing. Write it as the last step of init, then run `moku-rails init done`.");

  setInitializing(root, false);
  const offer = offerOnce(root, RAILS_BIN, userSettingsFile());

  return { code: 0, lines: ["Init station done. The project is initialized.", ...offer.lines], data: { planningAccess: offer.data } };
}

/**
 * The project's `.planning/` in the person's user settings, so worktree sessions write into it without a
 * prompt each time. Without `--apply` it says where things stand and prints the line; `--apply` writes the
 * one folder into `permissions.additionalDirectories` and keeps the rest. Only the person runs `--apply`,
 * with `!` in the prompt: the Bash hook refuses it from the agent.
 *
 * @param {Args} args flags: --apply
 * @returns {Result}
 * @example
 * allowPlanning({ root, positional: [], flags: {} }); // "Not yet allowed: … ! /…/moku-rails allow-planning --apply --root /work/site"
 */
export function allowPlanning({ root, flags }) {
  const file = userSettingsFile();
  if (flags.apply) {
    const result = applyAccess(root, file);
    if (result.error) return fail(result.error);
    return ok(result.changed ? `Added ${result.dir} to permissions.additionalDirectories in ${result.file}. Worktree sessions write into it without asking from now on.` : `Already allowed: ${result.file} covers ${result.dir}. Nothing changed.`);
  }

  const access = planningAccess(root, file);
  const apply = applyCommand(RAILS_BIN, root);
  if (access.allowed) return { code: 0, lines: [`Allowed: ${access.file} covers ${access.dir}.`], data: access };

  return { code: 0, lines: [`Not yet allowed: ${access.dir} is not in permissions.additionalDirectories of ${access.file}.`, ...offerLines(access, apply).slice(1)], data: { ...access, command: apply } };
}

/**
 * May the session stop now. Refused while a change sits inside a writing station and is not paused, unless
 * agents spawned from the station are still running: then the turn ends to wait for them.
 *
 * @param {Args} args
 * @returns {Result}
 * @example
 * mayStop({ root, positional: [], flags: {} });
 */
export function mayStop({ root }) {
  const ledger = loadLedger(root);
  const active = ledger.changes.find((change) => change.status === "open" && change.station !== null && !change.paused && !LOOP_STATIONS.has(change.station));
  if (!active) return ok("allow");
  if (runningAgents(root).length > 0) return ok("allow: agents are running inside the station, the turn ends to wait for them");

  return refused(`Change ${active.id} is inside station "${active.station}". Finish the station, or run \`moku-rails pause --reason <why>\` if you are waiting for the user.`);
}

/** The rails' test run, as the test-run log names it. */
const TEST_COMMAND = "node --run test";

/**
 * Run the project's `test` script. `node --run` needs no package manager, so the rails stay runtime-neutral.
 * The run goes to the test-run log with its duration, and its whole output is kept in a file, so a red
 * run is read there and not run a second time.
 *
 * @param {string} root
 * @returns {string | undefined} the refusal reason when the tests are red, otherwise undefined
 */
function runTests(root) {
  const tree = treeKey(root);
  const { status, output, started } = runScript(root, "test");

  const kept = saveOutput(root, output);
  logRun(root, { tree, started, green: status === 0, output });
  if (status === 0) return undefined;

  const tail = output.trim().split("\n").slice(-15).join("\n");

  return `The test script is red (exit ${status ?? "timeout"}), so "tests" stays unconfirmed. Fix the tests, then run the check again. The whole output is in ${kept}.\n${tail}`;
}

/**
 * Write the rails' own test run to the log. The tree is kept only when it is still the one the run
 * started on, and a run on a tree that already had its answer is marked as a repeat.
 *
 * @param {string} root
 * @param {{ tree: string | undefined, started: number, green: boolean, output: string }} facts
 */
function logRun(root, { tree, started, green, output }) {
  const key = fullKey(root) ?? TEST_COMMAND;
  const earlier = earlierRun(readRuns(root), { command: TEST_COMMAND, key, scope: "full", exitKnown: true }, tree);
  const same = tree !== undefined && treeKey(root) === tree;

  appendRun(root, { at: new Date(started).toISOString(), command: TEST_COMMAND, key, scope: "full", ...(same ? { tree } : {}), ms: Date.now() - started, outcome: green ? "green" : "red", by: "rails", ...(earlier ? { repeats: earlier.outcome } : {}), ...readings(parseTestOutput(output)) });
}

/** @param {string | true | undefined} value */
function optional(value) {
  return typeof value === "string" ? value : undefined;
}

/** A design slug is a folder name, never a path. */
const DESIGN_SLUG = /^[a-z0-9][a-z0-9-]*$/;

/**
 * The verdict line of a design's check report, written by the design check of the `moku-design` pack.
 *
 * @param {string} root
 * @param {string | undefined} slug
 * @returns {"PASS" | "FAIL" | undefined} undefined when the change has no design, or the report has no verdict
 */
function designCheckVerdict(root, slug) {
  if (!slug) return undefined;

  const report = resolve(root, ".planning", "design", slug, "check", "design-check.md");
  if (!existsSync(report)) return undefined;

  const verdict = /^Verdict:\s*(PASS|FAIL)\b/m.exec(readFileSync(report, "utf8"));
  return verdict ? /** @type {"PASS" | "FAIL"} */ (verdict[1]) : undefined;
}

/** @param {string} line @returns {Result} */
function ok(line) {
  return { code: 0, lines: [line] };
}

/** @param {string} line @returns {Result} */
function refused(line) {
  return { code: REFUSED, lines: [`Refused: ${line}`] };
}

/**
 * A change cannot start where no session was started: opening one silently would put a directory on the rails
 * that nobody chose.
 *
 * @returns {Result}
 */
function offRails() {
  return { code: REFUSED, lines: ["Refused: this directory is not on the moku rails.", "Next step: session (the `moku:session` skill settles the directory and runs `moku-rails session start`)."], data: { ok: false, missing: "session" } };
}

/** @param {string} line @returns {Result} */
function fail(line) {
  return { code: 1, lines: [line] };
}

/** @param {string} line @returns {Result} */
function usage(line) {
  return { code: 1, lines: [`Usage: ${line}`] };
}
