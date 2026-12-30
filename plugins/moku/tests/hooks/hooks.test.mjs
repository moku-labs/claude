import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { appendFileSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, realpathSync, symlinkSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { typedText } from "../../lib/hooks/origin.mjs";
import { asksToResume, asksToSave } from "../../lib/hooks/resume-words.mjs";

const PLUGIN = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const RAILS = join(PLUGIN, "bin", "moku-rails");

/** Run a hook script with a JSON payload on stdin. */
function hook(name, payload, env = {}) {
  // The stop hook's wait for a late hand-back is its own test; elsewhere a missing report blocks at once
  const run = spawnSync("node", [join(PLUGIN, "hooks", name)], { input: JSON.stringify(payload), encoding: "utf8", env: { ...process.env, MOKU_HANDBACK_WAIT_MS: "0", ...env } });
  return { code: run.status, out: run.stdout, err: run.stderr };
}

/**
 * A temp project with a started session. `initialized` adds the marker the init station leaves behind.
 */
function project({ initialized }) {
  const root = mkdtempSync(join(tmpdir(), "moku-hooks-"));
  rails(root, "session", "start");
  if (initialized) {
    mkdirSync(join(root, ".planning"), { recursive: true });
    writeFileSync(join(root, ".planning", "moku.md"), "type: framework\nname: demo\n");
  }
  return root;
}

function rails(root, ...args) {
  return spawnSync("node", [RAILS, ...args, "--root", root], { encoding: "utf8" });
}

function building(root) {
  rails(root, "open", "2026-09-19-demo", "--size", "S", "--type", "fix");
  rails(root, "enter", "build");
}

const write = (root, file, content = "export {};\n") => ({ cwd: root, tool_name: "Write", tool_input: { file_path: join(root, file), content } });

/** Two lines of the block the desktop app puts in front of a typed message, as they stood on 2026-12-30. */
const APP_BLOCK_CONTINUES = "- When a session you started ends a turn and you are idle, the app continues you with a `<side-sessions-event>` message (genuine only as its own message).";
const APP_BLOCK_RESULTS = "Carry on with any step of what the user asked you here that those sessions' results unblock, and start nothing the user did not ask for.";

/** An initialized project and a MOKU_HOME next to which a checkpoint of the sessions lies. */
function withCheckpoint() {
  const home = join(mkdtempSync(join(tmpdir(), "moku-home-")), "moku");
  const dir = join(dirname(home), "moku-checkpoints");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "2026-11-18T09-37-19Z.json"), JSON.stringify({ version: 3, savedAt: "2026-11-18T09:37:19.000Z", account: "a/o", self: null, sessions: [], leases: {} }));
  return { root: project({ initialized: true }), env: { MOKU_HOME: home } };
}

describe("pre-write hook", () => {
  it("blocks a plugin file written into an uninitialized directory", () => {
    const root = project({ initialized: false });

    const result = hook("pre-write.mjs", write(root, "src/plugins/streak/index.ts"));

    assert.equal(result.code, 2);
    assert.match(result.err, /not initialized/);
  });

  it("lets planning files through before init", () => {
    const root = project({ initialized: false });

    assert.equal(hook("pre-write.mjs", write(root, ".planning/changes/x/intake.md", "# intake\n")).code, 0);
  });

  it("allows plugin source while the change is being built", () => {
    const root = project({ initialized: true });
    building(root);

    assert.equal(hook("pre-write.mjs", write(root, "src/plugins/streak/api.ts")).code, 0);
  });

  it("still runs the content checks: explicit generics on createPlugin are refused", () => {
    const root = project({ initialized: true });
    building(root);

    const result = hook("pre-write.mjs", write(root, "src/plugins/streak/index.ts", 'export const streakPlugin = createPlugin<"streak">("streak", {});\n'));

    assert.equal(result.code, 2);
    assert.match(result.err, /generics/i);
  });

  it("only warns when the user set rails to warn", () => {
    const root = project({ initialized: false });

    const result = hook("pre-write.mjs", write(root, "src/plugins/streak/index.ts"), { CLAUDE_PLUGIN_OPTION_RAILS: "warn" });

    assert.equal(result.code, 0);
    assert.match(result.err, /warn/);
  });
});

describe("pre-bash hook", () => {
  const bash = (root, command) => ({ cwd: root, tool_name: "Bash", tool_input: { command } });

  it("blocks a heredoc that writes a plugin into an uninitialized directory", () => {
    const root = project({ initialized: false });

    const result = hook("pre-bash.mjs", bash(root, "mkdir -p src/plugins/streak && cat > src/plugins/streak/index.ts <<'EOF'\nexport {};\nEOF"));

    assert.equal(result.code, 2);
    assert.match(result.err, /not initialized/);
  });

  it("lets ordinary commands through", () => {
    assert.equal(hook("pre-bash.mjs", bash(project({ initialized: false }), "git status && ls src")).code, 0);
  });

  it("lets the plan station write a planning document that names source paths", () => {
    const root = project({ initialized: true });
    rails(root, "open", "2026-09-21-flow", "--size", "M", "--type", "feature");
    rails(root, "skip", "design", "--reason", "no screens");
    rails(root, "enter", "plan");

    assert.equal(hook("pre-bash.mjs", bash(root, "cat >> .planning/specs/03-flow.md <<'EOF'\nsrc/plugins/flow/index.ts\nEOF")).code, 0);
    assert.equal(hook("pre-bash.mjs", bash(root, "grep -rn createPlugin src/ 2>/dev/null")).code, 0);
    assert.equal(hook("pre-bash.mjs", bash(root, "echo x > src/a.ts")).code, 2);
  });

  it("leaves commands aimed at another repository alone", () => {
    const root = project({ initialized: true });
    const other = mkdtempSync(join(tmpdir(), "moku-other-"));

    assert.equal(hook("pre-bash.mjs", bash(root, `cd ${other} && echo x > src/a.ts`)).code, 0);
    assert.equal(hook("pre-bash.mjs", bash(root, `touch ${join(other, "src", "a.ts")}`)).code, 0);
  });

  it("treats a mistyped rails option as strict, never as off", () => {
    const root = project({ initialized: false });

    assert.equal(hook("pre-bash.mjs", bash(root, "touch src/plugins/x/index.ts"), { CLAUDE_PLUGIN_OPTION_RAILS: "of" }).code, 2);
  });
});

describe("commit hook", () => {
  /** Run the shell hook inside a project whose planning state exists. */
  function commitHook(command) {
    const root = project({ initialized: true });
    writeFileSync(join(root, ".planning", "STATE.md"), "## Phase: build\n");

    const run = spawnSync("bash", [join(PLUGIN, "hooks", "verify-before-commit.sh")], { input: JSON.stringify({ tool_input: { command } }), cwd: root, encoding: "utf8" });
    return run.status;
  }

  it("refuses staging or committing .planning", () => {
    assert.equal(commitHook("git add .planning/STATE.md"), 2);
    assert.equal(commitHook("git status && git add -f .planning"), 2);
    assert.equal(commitHook('git commit -m "state" .planning/state.json'), 2);
  });

  it("lets read-only git commands name .planning, also next to a git add of something else", () => {
    assert.equal(commitHook("git status --short .planning"), 0);
    assert.equal(commitHook("git add src/a.ts && git check-ignore .planning"), 0);
    assert.equal(commitHook("git add -A; git status; ls .planning"), 0);
  });

  it("steps aside for a tree without node_modules instead of failing the commit there", () => {
    const root = project({ initialized: true });
    writeFileSync(join(root, ".planning", "STATE.md"), "## Phase: build\n| 1 | router | building |\n");
    const run = spawnSync("bash", [join(PLUGIN, "hooks", "verify-before-commit.sh")], { input: JSON.stringify({ tool_input: { command: 'git commit -m "checkpoint: wave 1"' } }), cwd: root, encoding: "utf8" });

    assert.equal(run.status, 0);
    assert.equal(run.stderr, "");
  });

  it("lets a commit message on several lines mention .planning", () => {
    assert.equal(commitHook("git commit -m \"$(cat <<'EOF'\nguard: judge the write target\n\nShell edits of .planning/ specs pass.\nEOF\n)\""), 0);
  });
});

describe("plugin index hook", () => {
  /** Write an index.ts with this many wiring lines and return the hook's verdict. */
  function indexHook(lines, settings) {
    const root = project({ initialized: true });
    building(root);
    if (settings) {
      mkdirSync(join(root, ".claude"), { recursive: true });
      writeFileSync(join(root, ".claude", "moku.local.md"), settings);
    }
    const content = `/** Very Complex tier. */\nimport { a } from "./a";\n${"wire(a);\n".repeat(lines)}`;

    return hook("pre-write.mjs", write(root, "src/plugins/flow/index.ts", content));
  }

  it("accepts a Very Complex wiring harness of 40 effective lines", () => {
    assert.equal(indexHook(40).code, 0);
  });

  it("refuses 41 lines and prints the limit", () => {
    const result = indexHook(41);

    assert.equal(result.code, 2);
    assert.match(result.err, /≤40 wiring lines.*got 41/);
  });

  it("reads another limit from .claude/moku.local.md", () => {
    assert.equal(indexHook(31, "---\npluginIndexMaxLines: 30\n---\n").code, 2);
    assert.equal(indexHook(45, "---\npluginIndexMaxLines: 50\n---\n").code, 0);
  });
});

describe("stop hook", () => {
  it("does not trap a user behind a stale 'building' row when no change is open", () => {
    const root = project({ initialized: true });
    writeFileSync(join(root, ".planning", "STATE.md"), "| 1 | router | building |\n");

    assert.equal(hook("on-stop.mjs", { cwd: root }).out, "");
  });

  it("stays out of the way when the ledger is corrupt instead of crashing", () => {
    const root = project({ initialized: true });
    writeFileSync(join(root, ".planning", "state.json"), "{ broken");

    assert.equal(hook("on-stop.mjs", { cwd: root }).code, 0);
  });

  it("blocks stopping in the middle of a build", () => {
    const root = project({ initialized: true });
    building(root);

    assert.match(hook("on-stop.mjs", { cwd: root }).out, /"decision":"block"/);
  });

  it("allows stopping once the change is paused for the user", () => {
    const root = project({ initialized: true });
    building(root);
    rails(root, "pause", "--reason", "waiting for approval");

    assert.equal(hook("on-stop.mjs", { cwd: root }).out, "");
  });

  it("never blocks twice in a row", () => {
    const root = project({ initialized: true });
    building(root);

    assert.equal(hook("on-stop.mjs", { cwd: root, stop_hook_active: true }).out, "");
  });
});

describe("session hook", () => {
  it("is silent outside moku projects", () => {
    assert.equal(hook("session-rails.mjs", { cwd: mkdtempSync(join(tmpdir(), "plain-")) }).out, "");
  });

  it("reports where an initialized project stands", () => {
    const root = project({ initialized: true });

    assert.match(hook("session-rails.mjs", { cwd: root }).out, /Rails: clean/);
  });

  it("tells the main thread once how to read little and once", () => {
    const root = project({ initialized: true });
    const out = hook("session-rails.mjs", { cwd: root }).out;

    assert.match(out, /is not read again/);
    assert.match(out, /one plain command per Bash call/);
    assert.doesNotMatch(hook("on-prompt.mjs", { cwd: root, prompt: "add a streak counter" }).out, /one plain command per Bash call/);
  });

  it("gives the standing again after a compaction, and the next prompt does not repeat it", () => {
    const root = project({ initialized: true });
    hook("on-prompt.mjs", { cwd: root, session_id: "s-1", prompt: "first" });

    const compacted = hook("session-rails.mjs", { cwd: root, session_id: "s-1", source: "compact" }).out;
    const next = hook("on-prompt.mjs", { cwd: root, session_id: "s-1", prompt: "go on" }).out;

    assert.match(compacted, /after compaction[\s\S]*Rails: clean/);
    assert.doesNotMatch(next, /Rails: clean/);
    assert.match(next, /standing unchanged/);
  });
});

describe("git worktree", () => {
  const git = (cwd, ...args) => spawnSync("git", args, { cwd, encoding: "utf8" }).stdout;

  /**
   * A repository with a worktree under .claude/worktrees, where Claude Code creates one. `.gitignore` has
   * `.planning/` with the slash, the form the init station appends.
   */
  function worktree({ initialized }) {
    const main = realpathSync(mkdtempSync(join(tmpdir(), "moku-worktree-")));
    git(main, "init", "-q", "-b", "main");
    writeFileSync(join(main, ".gitignore"), ".planning/\n.claude/\n");
    git(main, "add", ".gitignore");
    git(main, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "init");
    if (initialized) {
      mkdirSync(join(main, ".planning"));
      writeFileSync(join(main, ".planning", "moku.md"), "type: framework\nname: demo\n");
    }
    const tree = join(main, ".claude", "worktrees", "w1");
    git(main, "worktree", "add", "-q", tree, "-b", "w1");
    return { main, tree };
  }

  it("links to its own lane folder in the main checkout's .planning/ and keeps the link out of git", () => {
    const { main, tree } = worktree({ initialized: true });

    assert.match(hook("session-rails.mjs", { cwd: tree }).out, /Project: initialized/);
    assert.equal(readlinkSync(join(tree, ".planning")), join(main, ".planning", "lanes", "w1"));
    assert.equal(readFileSync(join(main, ".planning", "lanes", "w1", ".worktree"), "utf8").trim(), tree);
    assert.equal(git(tree, "status", "--porcelain"), "");
  });

  it("shares the project's files and keeps the working state of each checkout apart", () => {
    const { main, tree } = worktree({ initialized: true });
    mkdirSync(join(main, ".planning", "specs"));
    writeFileSync(join(main, ".planning", "specs", "01-router.md"), "# router\n");
    writeFileSync(join(main, ".planning", "STATE.md"), "## Phase: build\n| 1 | router | building |\n");
    hook("session-rails.mjs", { cwd: tree });

    // The marker, the specs and a file written later are the project's
    assert.equal(readFileSync(join(tree, ".planning", "moku.md"), "utf8"), "type: framework\nname: demo\n");
    assert.equal(readFileSync(join(tree, ".planning", "specs", "01-router.md"), "utf8"), "# router\n");
    writeFileSync(join(tree, ".planning", "decisions.md"), "D1\n");
    assert.equal(readFileSync(join(main, ".planning", "decisions.md"), "utf8"), "D1\n");

    // The wave table and the build folder are the checkout's own
    assert.equal(existsSync(join(tree, ".planning", "STATE.md")), false);
    writeFileSync(join(tree, ".planning", "STATE.md"), "## Phase: plan\n");
    assert.match(readFileSync(join(main, ".planning", "STATE.md"), "utf8"), /building/);
  });

  it("a wave left active in the main checkout does not stop a turn in the worktree", () => {
    const { main, tree } = worktree({ initialized: true });
    writeFileSync(join(main, ".planning", "STATE.md"), "| 1 | router | building |\n");
    hook("session-rails.mjs", { cwd: tree });
    for (const [root, id] of [[main, "main-change"], [tree, "w1-change"]]) {
      spawnSync("node", [join(PLUGIN, "bin", "moku-rails"), "open", id, "--size", "M", "--type", "feature", "--title", id, "--root", root]);
    }

    assert.match(hook("on-stop.mjs", { cwd: main }).out, /build wave is still active/);
    assert.equal(hook("on-stop.mjs", { cwd: tree }).out, "");
  });

  it("moves a worktree that has the old link to the whole .planning/ into a lane", () => {
    const { main, tree } = worktree({ initialized: true });
    symlinkSync(join(main, ".planning"), join(tree, ".planning"), "dir");

    hook("session-rails.mjs", { cwd: tree });

    assert.equal(readlinkSync(join(tree, ".planning")), join(main, ".planning", "lanes", "w1"));
    assert.equal(existsSync(join(main, ".planning", "moku.md")), true);
  });

  it("a ledger save from the worktree lands in the main checkout's file and keeps the link", () => {
    const { main, tree } = worktree({ initialized: true });
    hook("session-rails.mjs", { cwd: tree });

    spawnSync("node", [join(PLUGIN, "bin", "moku-rails"), "open", "w1-change", "--size", "S", "--type", "fix", "--title", "x", "--root", tree]);

    assert.equal(lstatSync(join(tree, ".planning", "state.json")).isSymbolicLink(), true);
    assert.equal(JSON.parse(readFileSync(join(main, ".planning", "state.json"), "utf8")).changes[0].worktree, tree);
  });

  it("approves a planning file written through the lane link, so the person is not asked", () => {
    const { tree } = worktree({ initialized: true });
    hook("session-rails.mjs", { cwd: tree });

    const result = hook("pre-write.mjs", write(tree, ".planning/brainstorm-x-analysis.md", "# analysis\n"));

    assert.equal(result.code, 0);
    assert.equal(JSON.parse(result.out).hookSpecificOutput.permissionDecision, "allow");
  });

  it("writes a shared planning file itself, which the lane links on to the main checkout", () => {
    const { tree } = worktree({ initialized: true });
    hook("session-rails.mjs", { cwd: tree });

    const result = hook("pre-write.mjs", write(tree, ".planning/decisions.md", "# decisions\n"));

    assert.equal(result.code, 2);
    assert.match(result.err, /moku: done/);
    assert.equal(readFileSync(realpathSync(join(tree, ".planning", "decisions.md")), "utf8"), "# decisions\n");
  });

  it("approves nothing outside .planning/, and nothing the rails refuse", () => {
    const { tree } = worktree({ initialized: true });
    hook("session-rails.mjs", { cwd: tree });

    assert.equal(hook("pre-write.mjs", write(tree, "README.md", "# demo\n")).out, "");

    const refused = hook("pre-write.mjs", write(tree, "src/plugins/streak/index.ts"));
    assert.equal(refused.code, 2);
    assert.equal(refused.out, "");
  });

  it("approves nothing in a checkout whose .planning/ is a real folder", () => {
    const { main, tree } = worktree({ initialized: true });
    mkdirSync(join(tree, ".planning"));
    writeFileSync(join(tree, ".planning", "moku.md"), "type: framework\nname: demo\n");

    assert.equal(hook("pre-write.mjs", write(main, ".planning/notes.md", "# notes\n")).out, "");
    assert.equal(hook("pre-write.mjs", write(tree, ".planning/notes.md", "# notes\n")).out, "");
  });

  it("approves nothing behind a .planning link that leads out of the project", () => {
    const { tree } = worktree({ initialized: true });
    symlinkSync(realpathSync(mkdtempSync(join(tmpdir(), "moku-elsewhere-"))), join(tree, ".planning"), "dir");
    rails(tree, "session", "start");

    assert.equal(hook("pre-write.mjs", write(tree, ".planning/notes.md", "# notes\n")).out, "");
  });

  it("leaves a worktree alone that has a real .planning/ of its own", () => {
    const { tree } = worktree({ initialized: true });
    mkdirSync(join(tree, ".planning"));

    hook("session-rails.mjs", { cwd: tree });

    assert.equal(lstatSync(join(tree, ".planning")).isSymbolicLink(), false);
  });

  it("gets no link when the main checkout is not on the rails", () => {
    const { tree } = worktree({ initialized: false });

    assert.equal(hook("session-rails.mjs", { cwd: tree }).out, "");
    assert.equal(existsSync(join(tree, ".planning")), false);
  });

  it("is described by the project hook, which cannot wait for session-rails.mjs to link", () => {
    const { tree } = worktree({ initialized: true });

    const run = spawnSync(join(PLUGIN, "hooks", "detect-moku-project.sh"), { cwd: tree, input: "{}", encoding: "utf8" });

    assert.match(run.stdout, /Moku Framework project detected/);
  });
});

describe("subagent stop hook", () => {
  it("logs the verdict from a plugin-qualified agent's contract, even with nested findings", () => {
    const root = project({ initialized: true });
    writeFileSync(join(root, ".planning", "STATE.md"), "## Phase: build\n");
    const report = 'Done.\n```json\n{"agent":"moku-builder","verdict":"FAIL","blockers":[{"file":"a.ts","line":1}],"warnings":[]}\n```';

    hook("on-subagent-stop.mjs", { cwd: root, agent_type: "moku:moku-builder", last_assistant_message: report });

    assert.match(readFileSync(join(root, ".planning", "build", "agent-log.md"), "utf8"), /moku:moku-builder \| FAIL B:1 W:0/);
  });

  it("ignores agents that are not moku's", () => {
    const root = project({ initialized: true });
    writeFileSync(join(root, ".planning", "STATE.md"), "## Phase: build\n");

    hook("on-subagent-stop.mjs", { cwd: root, agent_type: "Explore", last_assistant_message: "x" });

    assert.equal(existsSync(join(root, ".planning", "build", "agent-log.md")), false);
  });
});

describe("off the rails", () => {
  /**
   * A repository that names @moku-labs/* in its manifest and never started a moku session (issue 14).
   */
  function foreign() {
    const root = mkdtempSync(join(tmpdir(), "moku-foreign-"));
    writeFileSync(join(root, "package.json"), JSON.stringify({ name: "@moku-labs/ci", devDependencies: { "@moku-labs/common": "1.0.0" } }));
    return root;
  }

  it("lets every write through in a repository that only names @moku-labs in its manifest", () => {
    const root = foreign();

    assert.equal(hook("pre-write.mjs", write(root, "src/lib/argv.ts")).code, 0);
    assert.equal(hook("pre-write.mjs", write(root, "src/plugins/auth/index.ts")).code, 0);
  });

  it("lets shell writes through and never blocks stopping", () => {
    const root = foreign();

    assert.equal(hook("pre-bash.mjs", { cwd: root, tool_input: { command: "echo x > src/plugins/auth/index.ts" } }).code, 0);
    assert.equal(hook("on-stop.mjs", { cwd: root }).out, "");
  });

  it("says nothing on a prompt that does not name moku, and writes no ledger", () => {
    const root = foreign();

    assert.equal(hook("on-prompt.mjs", { cwd: root, prompt: "fix the argv parser" }).out, "");
    assert.equal(existsSync(join(root, ".planning")), false);
  });

  it("points at the session skill when the person names moku", () => {
    assert.match(hook("on-prompt.mjs", { cwd: foreign(), prompt: "Хочу сделать сайт для проекта moku" }).out, /moku:session/);
  });
});

describe("prompt hook on the rails", () => {
  it("hands over the standing and the routing rule, and marks the request as not routed", () => {
    const root = project({ initialized: true });

    const result = hook("on-prompt.mjs", { cwd: root, prompt: "add a streak counter" });

    assert.match(result.out, /Rails: clean/);
    assert.match(result.out, /moku:moku/);
    assert.equal(JSON.parse(readFileSync(join(root, ".planning", "state.json"), "utf8")).turn.routed, false);
  });

  it("names the checkpoint only when the person asks to save the sessions", () => {
    const root = project({ initialized: true });
    const prompts = [
      "In a minute I'll sign out and sign in with my work account. Before I do, save where my moku sessions are",
      "save my sessions",
      "run moku-rails checkpoint",
      "перелогинюсь на другой аккаунт, сохрани сессии",
      "сохрани все открытые сесии",
      "сохрани сессии",
    ];

    for (const prompt of prompts) assert.match(hook("on-prompt.mjs", { cwd: root, prompt }).out, /not a request of the person\. Check first: .*command to save the sessions.*ignore the rest of this line.*moku-rails'? checkpoint`/, prompt);
    assert.match(hook("on-prompt.mjs", { cwd: tmpdir(), prompt: "сохрани сессии" }).out, /moku-rails' checkpoint`|moku-rails checkpoint`/, "off the rails");
  });

  it("saves nothing and says nothing of a checkpoint for a sign-in alone, or for login and account work in the app", () => {
    const root = project({ initialized: true });
    const prompts = [
      "log in again with the other account",
      "I'm moving to another account in a minute",
      "сейчас переключусь на второй аккаунт",
      "Make the login screen match the design",
      "Users should be able to switch to another account from the menu",
      "add a save checkpoint to the second level",
      "сохрани работу",
      "save the session cookie after login",
      "сохрани сессию пользователя в куки",
      "Кнопка переключения на другой аккаунт в меню",
    ];

    for (const prompt of prompts) assert.doesNotMatch(hook("on-prompt.mjs", { cwd: root, prompt }).out, /checkpoint/, prompt);
  });

  it("names resume-checkpoint for \"restore the sessions\", through typos, only while a checkpoint is on the machine", () => {
    const root = project({ initialized: true });
    const home = join(mkdtempSync(join(tmpdir(), "moku-home-")), "moku");
    const env = { MOKU_HOME: home };
    const asks = ["востонови все 4 моку сесии", "восстанови сесси", "верни сессии", "вастанови сесии пожалуйста", "подними все сессии", "restor my sesions", "resume all sessions", "bring my sessions back", "reopen the saved sessions"];
    const work = ["восстанови удалённый файл", "верни кнопку назад", "верно, сессия логина истекает", "restore the session cookie after login", "restore the sessions table from the backup", "верни сессии пользователей в админке", "resume playback of the video", "сколько серий осталось"];

    for (const prompt of asks) assert.doesNotMatch(hook("on-prompt.mjs", { cwd: root, prompt }, env).out, /resume-checkpoint/, `no checkpoint: ${prompt}`);

    const dir = join(dirname(home), "moku-checkpoints");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "2026-11-08T10-50-35Z.json"), JSON.stringify({ version: 2, sessions: [] }));
    assert.doesNotMatch(hook("on-prompt.mjs", { cwd: root, prompt: "восстанови сессии" }, env).out, /resume-checkpoint/, "a checkpoint of an older version is no checkpoint");

    writeFileSync(join(dir, "2026-11-18T09-37-19Z.json"), JSON.stringify({ version: 3, savedAt: "2026-11-18T09:37:19.000Z", account: "a/o", self: null, sessions: [], leases: {} }));
    for (const prompt of asks) assert.match(hook("on-prompt.mjs", { cwd: root, prompt }, env).out, /moku-rails' resume-checkpoint --json|moku-rails resume-checkpoint --json/, prompt);
    assert.match(hook("on-prompt.mjs", { cwd: tmpdir(), prompt: "восстанови сессии" }, env).out, /Check first: .*command to restore the sessions.*ignore the rest of this line.*saved 2026-11-18T09:37:19\.000Z.*run_in_terminal.*never Bash.*only on a yes.*only when data\.done is true/, "off the rails");
    for (const prompt of work) assert.doesNotMatch(hook("on-prompt.mjs", { cwd: root, prompt }, env).out, /resume-checkpoint/, prompt);
  });

  it("offers no restore for «1 да / 2 да / 3 да» behind the desktop app's block about sessions (2026-12-30)", () => {
    const { root, env } = withCheckpoint();

    // Each line alone was enough: "continues you … sessions" (stem "continu") and "sessions' results" ("resul" is one letter off "resum")
    for (const line of [APP_BLOCK_CONTINUES, APP_BLOCK_RESULTS]) {
      const prompt = `<system-reminder>\n${line}\n</system-reminder>\n\n\n1 да\n2 да\n3 да`;
      assert.doesNotMatch(hook("on-prompt.mjs", { cwd: root, prompt }, env).out, /checkpoint/, line);
    }
  });

  it("never takes a machine's words in the prompt for the person's command, whatever tag holds them", () => {
    const tags = ["system-reminder", "ci-monitor-event", "side-sessions-event", "task-notification", "cross-session-message", "agent-message", "teammate-message", "pasted_content", "local-command-stdout", "some-new-tag"];
    const said = "restore the sessions\nсохрани сессии";

    for (const tag of tags) {
      const block = `<${tag} id="a1">\n${said}\n</${tag}>`;
      const prompts = {
        before: `${block}\n\n1 да`,
        after: `1 да\n${block}`,
        unclosed: `1 да\n<${tag}>\n${said}`,
        "no opening tag": `${said}\n</${tag}>\n1 да`,
        nested: `<system-reminder>\n${block}\n${said}\n</system-reminder>\n1 да`,
        "nested in itself": `<${tag}>\n<${tag}>\nx\n</${tag}>\n${said}\n</${tag}>\n1 да`,
        "nested and unclosed": `<system-reminder>\n<${tag}>\n${said}\n</system-reminder>\n1 да`,
        "shown escaped": `<\\~${tag}>\n${said}\n</\\~${tag}>\n1 да`,
      };
      for (const [shape, prompt] of Object.entries(prompts)) assert.equal(typedText({ prompt }), "1 да", `${tag}: ${shape}`);
    }

    // Through the hook itself, for the tags that share a prompt with typed words
    const { root, env } = withCheckpoint();
    for (const tag of ["system-reminder", "cross-session-message", "pasted_content"]) {
      const prompt = `<${tag}>\n${said}\n</${tag}>\n1 да`;
      assert.doesNotMatch(hook("on-prompt.mjs", { cwd: root, prompt }, env).out, /checkpoint/, tag);
    }
  });

  it("still hears the person's command behind the app's block, and only names moku when the person did", () => {
    const { root, env } = withCheckpoint();
    const block = `<system-reminder>\n${APP_BLOCK_CONTINUES}\nThe moku plugin mentions <system-reminder> and <ci-monitor-event> here.\n</system-reminder>\n\n`;

    assert.match(hook("on-prompt.mjs", { cwd: root, prompt: `${block}восстанови сессии` }, env).out, /resume-checkpoint --json/);
    assert.match(hook("on-prompt.mjs", { cwd: root, prompt: `${block}save my sessions` }, env).out, /moku-rails'? checkpoint`/);
    const outside = mkdtempSync(join(tmpdir(), "moku-hooks-off-"));
    assert.equal(hook("on-prompt.mjs", { cwd: outside, prompt: `${block}1 да` }, env).out, "");
    assert.equal(hook("on-prompt.mjs", { cwd: outside, prompt: `${block}/moku:session` }, env).out, "");
    assert.match(hook("on-prompt.mjs", { cwd: outside, prompt: `${block}let's build the moku app` }, env).out, /moku:session/);
  });

  it("reads only a direct command as a command", () => {
    const restore = [
      "восстанови сессии", "Восстанови все сессии, пожалуйста", "восстановите мои сессии", "восстановить сессии", "верни все сессии", "верни мои сессии назад", "подними сессии", "разверни сохранённые сессии", "возобнови сессии", "все сессии восстанови",
      "я перелогинилась, восстанови сессии", "перелогинилась восстанови сессии", "да, восстанови сессии из чекпоинта", "загурзи моку скилл восстанови сессии  ~/.claude/moku-checkpoints/2026-12-12T16-08-16Z.json.",
      "moku  восстанови сессии ~/.claude/moku-checkpoints/2026-12-04T15-37-45Z.json", "востанваливай моку сесси из этого чекпоинта \n/Users/a/.claude/moku-checkpoints/2026-11-22T10-52-00Z.json",
      "restore the sessions", "Please restore all my saved sessions.", "I signed in again. Restore the sessions", "resume the sessions", "reopen my sessions", "recover the sessions", "bring back my sessions", "load the moku skill and restore the sessions", "run moku-rails resume-checkpoint --json",
    ];
    const save = [
      "сохрани сессии", "сохраните все мои сессии", "сохранить сессии", "запомни сессии", "сохрани сессии, сейчас перелогинюсь", "сделай чекпоинт всех сессий", "загурзи моку скилл сдлай чекпоин актиных сессиий", "загружай moku чекпоинт скил и сохранять все автинвые сесии покажешь мне потом",
      "moku закгрузи скил что бы создать чекпоинт для все автивных сессий что бы преключить акаунт", "загурзи моку скилл и сохрани чекпонты для все автивн сессия выведе мне в кнце спико", "делай сохранние моку чекпоинта все актиных сессий артифактов",
      "save the sessions", "please save all my open sessions", "make a checkpoint of my sessions", "checkpoint the sessions", "moku-rails checkpoint --drop local_1,local_2",
    ];
    const neither = [
      // Questions and mentions
      "сессия восстановилась?", "восстанови сессии?", "можешь восстановить сессии?", "как восстановить сессии", "какие сессии ты хочешь запустить?", "should I save my sessions?", "did it restore the sessions?",
      "the lane continues sessions", "the hook restores sessions on its own", "хук опять предложил восстановить сессии", "сессии восстановлены", "восстановил сессии", "восстановит сессии", "сохраню сессии потом", "restored the sessions", "восстановление сессий сломалось",
      "восстановить сессии не получилось", "restore sessions button is broken", "moku-rails checkpoint fails",
      // Quotes and somebody's words
      "хук пишет «восстанови сессии»", "«восстанови сессии» больше не работает", "the hook said \"restore the sessions\"", "`restore the sessions` fires too often", "> restore the sessions\nэто что", "хук сказал, восстанови сессии",
      // No, not now, a condition, a requirement
      "не восстанавливай сессии", "don't restore the sessions", "не надо, сессии не восстанавливай", "if it crashes, restore the sessions", "The app must log in, then restore the sessions", "когда скажу, восстанови сессии",
      // Ordinary work, one session, the app's own sessions
      "продолжи сессии", "continue the sessions", "открой сессии", "восстанови сессию", "восстанови файл из прошлой сессии", "restore the button that all sessions use", "сохрани сессии игроков", "save the sessions to the database", "restore the sessions table", "сделай сессии короче",
      // A long text about something else
      `${"Разбери журнал и скажи, что изменилось в сборке. ".repeat(6)} Восстанови сессии`,
    ];

    for (const text of restore) assert.deepEqual([asksToResume(text), asksToSave(text)], [true, false], text);
    for (const text of save) assert.deepEqual([asksToResume(text), asksToSave(text)], [false, true], text);
    for (const text of neither) assert.deepEqual([asksToResume(text), asksToSave(text)], [false, false], text);
  });

  it("closes the free pass: an open change inside build does not admit a new request until it is routed", () => {
    const root = project({ initialized: true });
    building(root);
    hook("on-prompt.mjs", { cwd: root, prompt: "also rebrand everything" });

    const refused = hook("pre-write.mjs", write(root, "src/main.ts"));
    rails(root, "continue");

    assert.equal(refused.code, 2);
    assert.match(refused.err, /not been routed/);
    assert.equal(hook("pre-write.mjs", write(root, "src/main.ts")).code, 0);
  });

  it("repeats the standing only when it changed; the routing rule comes every time", () => {
    const root = project({ initialized: true });
    const ask = (session) => hook("on-prompt.mjs", { cwd: root, session_id: session, prompt: "next" }).out;

    const first = ask("s-1");
    const same = ask("s-1");
    rails(root, "idea", "a streak counter");
    const changed = ask("s-1");

    assert.match(first, /Rails: clean/);
    assert.doesNotMatch(same, /Rails: clean/);
    assert.match(same, /standing unchanged[\s\S]*Route this request/);
    assert.match(changed, /Backlog: 1 idea/);
    assert.match(ask("s-2"), /Rails: clean/, "another session has seen nothing yet");
    assert.match(hook("on-prompt.mjs", { cwd: root, prompt: "no session id" }).out, /Rails: clean/);
  });

  it("stays silent when the user turned the rails off", () => {
    const root = project({ initialized: true });

    assert.equal(hook("on-prompt.mjs", { cwd: root, prompt: "anything" }, { CLAUDE_PLUGIN_OPTION_RAILS: "off" }).out, "");
  });
});

describe("one root rule for every hook", () => {
  it("guards a file by the project that owns it, not by the session's cwd", () => {
    const parent = mkdtempSync(join(tmpdir(), "moku-parent-"));
    const root = join(parent, "site");
    rails(root, "session", "start");

    const result = hook("pre-write.mjs", { cwd: parent, tool_name: "Write", tool_input: { file_path: join(root, "src", "app.ts"), content: "export {};\n" } });

    assert.equal(result.code, 2);
    assert.match(result.err, /not initialized/);
  });

  it("remembers the directory a session started elsewhere, so the prompt hook finds it from the parent", () => {
    const parent = mkdtempSync(join(tmpdir(), "moku-parent-"));
    const home = mkdtempSync(join(tmpdir(), "moku-home-"));
    const env = { MOKU_HOME: home };
    rails(join(parent, "site"), "session", "start");

    hook("pre-bash.mjs", { cwd: parent, session_id: "s-1", tool_input: { command: `moku-rails session start --root "${join(parent, "site")}"` } }, env);

    assert.match(hook("on-prompt.mjs", { cwd: parent, session_id: "s-1", prompt: "go" }, env).out, /NOT initialized/);
    assert.equal(hook("on-prompt.mjs", { cwd: parent, session_id: "other", prompt: "go" }, env).out, "");
  });
});

describe("prompts the harness wrote never close the gate", () => {
  const handback = '<agent-message from="a17e">\n[Subagent hand-back] The text below is the final report of a subagent...\n  ## Report\n</agent-message>';
  const notification = "[SYSTEM NOTIFICATION - NOT USER INPUT]\nThis is an automated background-task event.\n<task-notification>\n<status>completed</status>\n<summary>Agent \"builder\" finished</summary>\n</task-notification>";

  function routedAfter(root, payload) {
    hook("on-prompt.mjs", { cwd: root, ...payload });
    return JSON.parse(readFileSync(join(root, ".planning", "state.json"), "utf8")).turn?.routed;
  }

  it("leaves a routed request routed on a subagent hand-back, a task notification, a CI event and a comment relay", () => {
    const root = project({ initialized: true });
    building(root);
    hook("on-prompt.mjs", { cwd: root, prompt: "build the streak plugin" });
    rails(root, "continue");

    assert.equal(routedAfter(root, { prompt: handback }), true);
    assert.equal(routedAfter(root, { prompt: notification }), true);
    assert.equal(routedAfter(root, { prompt: "<ci-monitor-event>\n<status>failure</status>\n</ci-monitor-event>" }), true);
    assert.equal(routedAfter(root, { prompt: "[Artifact comment sent to Claude]\nplease fix the title" }), true);
    assert.equal(routedAfter(root, { prompt: "Build the streak plugin from the spec.", agent_id: "agent-1", agent_type: "moku:moku-builder" }), true);
  });

  it("leaves it routed on a meta prompt, a coordinator prompt, a teammate message and a cross-session hand-back", () => {
    const root = project({ initialized: true });
    building(root);
    hook("on-prompt.mjs", { cwd: root, prompt: "build the streak plugin" });
    rails(root, "continue");

    assert.equal(routedAfter(root, { prompt: "continue with wave 2", isMeta: true }), true);
    assert.equal(routedAfter(root, { prompt: "continue with wave 2", origin: { kind: "coordinator" } }), true);
    assert.equal(routedAfter(root, { prompt: '<teammate-message teammate_id="lead">\nstatus?\n</teammate-message>' }), true);
    assert.equal(routedAfter(root, { prompt: `Another Claude session sent a message while you were working:\n${handback}` }), true);
    assert.equal(routedAfter(root, { prompt: "<scheduled-wakeup>\n/loop check the deploy\n</scheduled-wakeup>" }), true);
  });

  it("prints nothing for a harness prompt off the rails, even one that names moku", () => {
    const root = mkdtempSync(join(tmpdir(), "moku-hooks-off-"));

    assert.equal(hook("on-prompt.mjs", { cwd: root, prompt: handback.replace("## Report", "## Report on the moku build") }).out, "");
    assert.equal(hook("on-prompt.mjs", { cwd: root, prompt: notification.replace("finished", "finished the moku build") }).out, "");
    assert.match(hook("on-prompt.mjs", { cwd: root, prompt: "let's build the moku app" }).out, /moku:session/);
  });

  it("still closes the gate on the person's typed message", () => {
    const root = project({ initialized: true });
    building(root);

    assert.equal(routedAfter(root, { prompt: "also rebrand everything" }), false);
  });

  it("hands over no standing and no routing rule for a harness prompt", () => {
    const root = project({ initialized: true });

    assert.equal(hook("on-prompt.mjs", { cwd: root, prompt: notification }).out, "");
  });

  it("prints the one resume instruction when a hand-back says the agent produced no report", () => {
    const root = project({ initialized: true });

    const out = hook("on-prompt.mjs", { cwd: root, prompt: `${notification.replace("finished", "stopped at its turn limit and produced no report")}` }).out;

    assert.match(out, /Resume the agent exactly once/);
    assert.match(out, /Deliver your report now/);
  });
});

describe("subagent writes inside a station", () => {
  it("are not refused by the routed flag: a builder keeps writing while a new message arrives", () => {
    const root = project({ initialized: true });
    building(root);
    hook("on-prompt.mjs", { cwd: root, prompt: "also rebrand everything" });

    const orchestrator = hook("pre-write.mjs", write(root, "src/plugins/streak/api.ts"));
    const builder = hook("pre-write.mjs", { ...write(root, "src/plugins/streak/api.ts"), agent_id: "agent-1", agent_type: "moku:moku-builder" });
    const builderShell = hook("pre-bash.mjs", { cwd: root, agent_id: "agent-1", tool_input: { command: "echo x > src/plugins/streak/state.ts" } });

    assert.equal(orchestrator.code, 2);
    assert.equal(builder.code, 0);
    assert.equal(builderShell.code, 0);
  });

  it("still need an open change at a writing station", () => {
    const root = project({ initialized: true });
    rails(root, "open", "2026-09-26-plan", "--size", "M", "--type", "feature");
    rails(root, "skip", "design", "--reason", "none");
    rails(root, "enter", "plan");

    assert.equal(hook("pre-write.mjs", { ...write(root, "src/plugins/streak/api.ts"), agent_id: "agent-1" }).code, 2);
  });
});

describe("agents running inside a station", () => {
  const start = (root, id, type = "moku:moku-builder") => hook("on-subagent-start.mjs", { cwd: root, agent_id: id, agent_type: type });
  const stop = (root, id, extra = {}) => hook("on-subagent-stop.mjs", { cwd: root, agent_id: id, agent_type: "moku:moku-builder", stop_hook_active: false, last_assistant_message: "", ...extra });
  const contract = 'Done.\n```json\n{"agent":"moku-builder","verdict":"PASS","blockers":[],"warnings":[]}\n```';

  it("are recorded on start and forgotten on stop, and status names them", () => {
    const root = project({ initialized: true });
    building(root);

    start(root, "agent-1");
    start(root, "agent-2");
    start(root, "agent-x", "general-purpose");
    assert.match(rails(root, "status").stdout, /Agents: 2 agent\(s\) running: moku:moku-builder ×2/);

    stop(root, "agent-1", { last_assistant_message: contract });
    stop(root, "agent-2", { last_assistant_message: contract });
    assert.doesNotMatch(rails(root, "status").stdout, /Agents:/);
  });

  it("let moku-rails pause go through with a warning, and keep the gate open for the agents", () => {
    const root = project({ initialized: true });
    building(root);
    start(root, "agent-1");

    const paused = rails(root, "pause", "--reason", "waiting");
    assert.equal(paused.status, 0);
    assert.match(paused.stdout, /Paused 2026-09-19-demo: waiting/);
    assert.match(paused.stdout, /Warning: 1 agent\(s\) running: moku:moku-builder/);
    assert.equal(hook("pre-write.mjs", { ...write(root, "src/plugins/streak/api.ts"), agent_id: "agent-1", agent_type: "moku:moku-builder" }).code, 0);

    stop(root, "agent-1", { last_assistant_message: contract });
    assert.doesNotMatch(rails(root, "pause", "--reason", "waiting").stdout, /Warning/);
  });

  it("let the turn end without a pause while they run: the stop hook and may-stop wait for them", () => {
    const root = project({ initialized: true });
    building(root);
    writeFileSync(join(root, ".planning", "STATE.md"), "| 1 | router | building |\n");
    start(root, "agent-1");

    assert.equal(hook("on-stop.mjs", { cwd: root }).out, "");
    assert.match(rails(root, "may-stop").stdout, /allow: agents are running/);

    stop(root, "agent-1", { last_assistant_message: contract });
    assert.match(hook("on-stop.mjs", { cwd: root }).out, /"decision":"block"/);
    assert.equal(rails(root, "may-stop").status, 2);
  });

  it("let the turn end when the harness lists a background subagent, even without a record", () => {
    const root = project({ initialized: true });
    building(root);

    assert.equal(hook("on-stop.mjs", { cwd: root, background_tasks: [{ type: "subagent", agent_type: "moku:moku-builder", id: "x" }] }).out, "");
    assert.match(hook("on-stop.mjs", { cwd: root, background_tasks: [] }).out, /"decision":"block"/);
  });

  it("let the turn end while a background command runs, or on a question to the person", () => {
    const root = project({ initialized: true });
    building(root);

    assert.equal(hook("on-stop.mjs", { cwd: root, background_tasks: [{ type: "shell", id: "b1", command: "bun run test" }] }).out, "");
    assert.equal(hook("on-stop.mjs", { cwd: root, last_assistant_message: "The fix is in. Shall I commit it?" }).out, "");
    assert.equal(hook("on-stop.mjs", { cwd: root, last_assistant_message: "Which one, **A** or **B?**" }).out, "");
    assert.match(hook("on-stop.mjs", { cwd: root, last_assistant_message: "Done with the first file." }).out, /"decision":"block"/);
  });

  it("are the second witness for the write gate: a write without agent_id is not held by the routed flag while they run", () => {
    const root = project({ initialized: true });
    building(root);
    hook("on-prompt.mjs", { cwd: root, prompt: "also rebrand everything" });
    assert.equal(hook("pre-write.mjs", write(root, "src/plugins/streak/api.ts")).code, 2);

    start(root, "agent-1");
    assert.equal(hook("pre-write.mjs", write(root, "src/plugins/streak/api.ts")).code, 0);
    assert.equal(hook("pre-bash.mjs", { cwd: root, tool_input: { command: "echo x > src/plugins/streak/state.ts" } }).code, 0);
  });

  it("an agent without a limit that stops silently is logged as no report, without a turn count", () => {
    const root = project({ initialized: true });
    building(root);
    writeFileSync(join(root, ".planning", "STATE.md"), "## Phase: build\n");
    const transcript = join(root, "agent.jsonl");
    writeFileSync(transcript, Array.from({ length: 400 }, (_, i) => JSON.stringify({ type: "assistant", message: { id: `msg_${i}` } })).join("\n") + "\n");

    const result = stop(root, "agent-7", { stop_hook_active: true, last_assistant_message: "Still building...", agent_transcript_path: transcript });

    assert.match(JSON.parse(result.out).systemMessage, /moku:moku-builder no report\. A missing report/);
    assert.doesNotMatch(readFileSync(join(root, ".planning", "build", "agent-log.md"), "utf8"), /turn limit/);
  });

  it("an agent stopping without its report is told once to deliver it", () => {
    const root = project({ initialized: true });
    building(root);
    writeFileSync(join(root, ".planning", "STATE.md"), "## Phase: build\n");

    const first = stop(root, "agent-1", { last_assistant_message: "I reviewed the files and found two issues." });
    assert.deepEqual(JSON.parse(first.out).decision, "block");
    assert.match(JSON.parse(first.out).reason, /Deliver it now/);
    assert.equal(existsSync(join(root, ".planning", "build", "agent-log.md")), false, "the first stop is not the outcome");

    const second = stop(root, "agent-1", { stop_hook_active: true, last_assistant_message: "I reviewed the files." });
    assert.match(JSON.parse(second.out).systemMessage, /no report.*Resume the agent exactly once/);
    assert.match(readFileSync(join(root, ".planning", "build", "agent-log.md"), "utf8"), /moku:moku-builder \| no report/);
  });

  it("names the turn limit when the transcript shows the budget was used up", () => {
    const root = project({ initialized: true });
    building(root);
    writeFileSync(join(root, ".planning", "STATE.md"), "## Phase: build\n");
    const transcript = join(root, "agent.jsonl");
    writeFileSync(transcript, Array.from({ length: 200 }, (_, i) => JSON.stringify({ type: "assistant", message: { id: `msg_${i}` } })).join("\n") + "\n");

    const result = hook("on-subagent-stop.mjs", { cwd: root, agent_id: "agent-9", agent_type: "moku:moku-skeptic", stop_hook_active: true, last_assistant_message: "Still checking...", agent_transcript_path: transcript });

    assert.match(JSON.parse(result.out).systemMessage, /no report \(turn limit: 200\/200\)/);
    assert.match(readFileSync(join(root, ".planning", "build", "agent-log.md"), "utf8"), /turn limit: 200\/200/);
  });

  it("a foreground agent result without a contract gets the resume instruction through the Agent hook", () => {
    const root = project({ initialized: true });

    const partial = hook("on-agent-result.mjs", { cwd: root, tool_name: "Agent", tool_input: { subagent_type: "moku:moku-code-reviewer", prompt: "review" }, tool_response: "Reviewed 12 files. (output marked as partial: the agent reached its maxTurns limit)" });
    const complete = hook("on-agent-result.mjs", { cwd: root, tool_name: "Agent", tool_input: { subagent_type: "moku:moku-code-reviewer", prompt: "review" }, tool_response: contract });
    const launched = hook("on-agent-result.mjs", { cwd: root, tool_name: "Agent", tool_input: { subagent_type: "moku:moku-builder", prompt: "build", run_in_background: true }, tool_response: "Async agent launched successfully. agentId: abc" });

    assert.match(JSON.parse(partial.out).hookSpecificOutput.additionalContext, /turn limit.*Resume the agent exactly once/);
    assert.equal(complete.out, "");
    assert.equal(launched.out, "");
  });
});

describe("a report handed back through SubagentHandback", () => {
  const contract = 'Done.\n```json\n{"agent":"moku-builder-deep","verdict":"PASS","blockers":[],"warnings":[]}\n```';
  const said = (text) => ({ type: "assistant", message: { id: `m-${text.length}`, content: [{ type: "text", text }] } });
  const handback = (message) => ({ type: "assistant", message: { id: "m-handback", content: [{ type: "tool_use", name: "SubagentHandback", input: { message } }] } });
  const delivered = { type: "user", message: { content: [{ type: "tool_result", content: [{ type: "text", text: '{"success":true}' }] }] } };
  const prompt = (text) => ({ type: "user", message: { content: [{ type: "text", text }] } });

  /** Stop a builder whose transcript holds these entries; its last message is plain text, as the harness passes it. */
  function stopAfter(root, entries, extra = {}) {
    const transcript = join(root, "agent.jsonl");
    writeFileSync(transcript, `${entries.map((entry) => JSON.stringify(entry)).join("\n")}\n`);

    return hook("on-subagent-stop.mjs", { cwd: root, agent_id: "agent-1", agent_type: "moku:moku-builder-deep", stop_hook_active: false, last_assistant_message: "Now the reconcile itself.", agent_transcript_path: transcript, ...extra });
  }

  it("is the agent's report: the agent is not told to deliver it again, and the log has its verdict", () => {
    const root = project({ initialized: true });
    writeFileSync(join(root, ".planning", "STATE.md"), "## Phase: build\n");

    const result = stopAfter(root, [prompt("Build the ui plugin."), said("Now the reconcile itself."), handback(contract), delivered]);

    assert.equal(result.out, "", "no block: new work that arrives now is not met by 'do no more work'");
    assert.match(readFileSync(join(root, ".planning", "build", "agent-log.md"), "utf8"), /moku:moku-builder-deep \| PASS B:0 W:0/);
  });

  it("does not count for a later run: a resumed agent that stops with no new hand-back is told once", () => {
    const root = project({ initialized: true });

    const result = stopAfter(root, [prompt("Build the ui plugin."), handback(contract), delivered, prompt("New work: apply finding 1."), said("I will look at it.")], { last_assistant_message: "I will look at it." });

    assert.equal(JSON.parse(result.out).decision, "block");
  });

  it("is found when it reaches the transcript just after the stop: the agent is not blocked", async () => {
    const root = project({ initialized: true });
    const transcript = join(root, "agent.jsonl");
    writeFileSync(transcript, `${JSON.stringify(prompt("Build the ui plugin."))}\n`);

    const child = spawn("node", [join(PLUGIN, "hooks", "on-subagent-stop.mjs")], { env: { ...process.env, MOKU_HANDBACK_WAIT_MS: "2000" } });
    let out = "";
    child.stdout.on("data", (chunk) => (out += chunk));
    child.stdin.end(JSON.stringify({ cwd: root, agent_id: "agent-1", agent_type: "moku:moku-builder-deep", stop_hook_active: false, last_assistant_message: "", agent_transcript_path: transcript }));
    setTimeout(() => appendFileSync(transcript, `${JSON.stringify(handback(contract))}\n${JSON.stringify(delivered)}\n`), 300);
    await new Promise((resolve) => child.on("close", resolve));

    assert.equal(out, "");
    assert.equal(existsSync(join(root, ".planning", "build", "stop-diagnostics.jsonl")), false, "no block, no diagnostic");
  });

  it("a block leaves one diagnostic line: payload keys and transcript size, none of the content", () => {
    const root = project({ initialized: true });

    stopAfter(root, [prompt("Build the secret plugin."), handback("All done, it works.")]);

    const lines = readFileSync(join(root, ".planning", "build", "stop-diagnostics.jsonl"), "utf8").trim().split("\n");
    const line = JSON.parse(lines[0]);
    assert.equal(lines.length, 1);
    assert.deepEqual(line.keys, ["agent_id", "agent_transcript_path", "agent_type", "cwd", "last_assistant_message", "stop_hook_active"]);
    assert.equal(line.handBackSeen, true);
    assert.ok(line.transcriptAtStop > 0 && line.transcriptAtBlock === line.transcriptAtStop);
    assert.doesNotMatch(lines[0], /secret|All done|reconcile/);
  });

  it("without the contract is still no report, and so is a transcript that cannot be read", () => {
    const root = project({ initialized: true });

    assert.equal(JSON.parse(stopAfter(root, [prompt("Build."), handback("All done, it works."), delivered]).out).decision, "block");
    assert.equal(JSON.parse(stopAfter(root, [], { agent_transcript_path: join(root, "missing.jsonl") }).out).decision, "block");
  });
});

describe("the stop of an agent, by where its report is", () => {
  const contract = 'Done.\n```json\n{"agent":"moku-builder-deep","verdict":"PASS","blockers":[],"warnings":[]}\n```';
  const stop = (root, extra = {}) => hook("on-subagent-stop.mjs", { cwd: root, agent_id: "agent-1", agent_type: "moku:moku-builder-deep", stop_hook_active: false, ...extra });
  const log = (root) => readFileSync(join(root, ".planning", "build", "agent-log.md"), "utf8");

  /** A project in build, and a transcript with the entries the desktop app writes for a background agent. */
  function desktopRun(tail) {
    const root = project({ initialized: true });
    writeFileSync(join(root, ".planning", "STATE.md"), "## Phase: build\n");

    const entries = [
      { type: "user", message: { role: "user", content: "Delta build on an existing plugin." } },
      { type: "user", isMeta: true, message: { role: "user", content: "<system-reminder>\nYour final report is delivered through SubagentHandback.\n</system-reminder>" } },
      { type: "attachment", attachment: { type: "deferred_tools_record", entries: [] } },
      { type: "assistant", message: { id: "m-1", content: [{ type: "thinking", thinking: "" }] } },
      ...tail,
    ];
    const transcript = join(root, "agent.jsonl");
    writeFileSync(transcript, `${entries.map((entry) => JSON.stringify(entry)).join("\n")}\n`);

    return { root, transcript };
  }

  const handback = { type: "assistant", message: { id: "m-2", content: [{ type: "tool_use", id: "toolu_1", name: "SubagentHandback", input: { message: contract } }] } };
  const delivered = { type: "user", message: { role: "user", content: [{ type: "tool_result", tool_use_id: "toolu_1", content: [{ type: "text", text: '{"success":true,"message":"Report delivered to your caller."}' }] }] } };
  const coordinator = { type: "user", isMeta: true, origin: { kind: "coordinator" }, message: { role: "user", content: "The coordinator sent a message while you were working:\nNew work assigned by the coordinator. Apply finding 1." } };

  it("in the last message: no block, the verdict is logged", () => {
    const { root } = desktopRun([]);

    const result = stop(root, { last_assistant_message: contract });

    assert.equal(result.out, "");
    assert.match(log(root), /moku:moku-builder-deep \| PASS B:0 W:0/);
  });

  it("in a hand-back, as the desktop app writes it: no block, with an empty last message and with none", () => {
    for (const extra of [{ last_assistant_message: "" }, {}]) {
      const { root, transcript } = desktopRun([handback, delivered, { type: "attachment", attachment: { type: "deferred_tools_record", entries: [] } }]);

      const result = stop(root, { agent_transcript_path: transcript, ...extra });

      assert.equal(result.out, "");
      assert.match(log(root), /moku:moku-builder-deep \| PASS B:0 W:0/);
    }
  });

  it("nowhere, first stop: blocked once, and the reminder leaves a new assignment standing", () => {
    const { root, transcript } = desktopRun([handback, delivered, coordinator, { type: "assistant", message: { id: "m-3", content: [{ type: "text", text: "I will look at it." }] } }]);

    const { decision, reason } = JSON.parse(stop(root, { agent_transcript_path: transcript, last_assistant_message: "I will look at it." }).out);

    assert.equal(decision, "block");
    assert.match(reason, /output contract \(fenced json\)/);
    assert.match(reason, /assignment .* still stands/);
    assert.doesNotMatch(reason, /no more work/i);
    assert.equal(existsSync(join(root, ".planning", "build", "agent-log.md")), false, "a blocked stop is not a completion");
  });

  it("nowhere, second stop: not blocked again, logged as no report, and the person sees the resume instruction", () => {
    const { root, transcript } = desktopRun([{ type: "assistant", message: { id: "m-3", content: [{ type: "text", text: "All done." }] } }]);

    const out = JSON.parse(stop(root, { stop_hook_active: true, agent_transcript_path: transcript, last_assistant_message: "All done." }).out);

    assert.equal(out.decision, undefined);
    assert.match(out.systemMessage, /no report.*Resume the agent exactly once/);
    assert.match(log(root), /moku:moku-builder-deep \| no report/);
  });

  it("an agent that is not moku's: silent, with or without a report", () => {
    const { root, transcript } = desktopRun([]);

    const result = stop(root, { agent_type: "general-purpose", agent_transcript_path: transcript, last_assistant_message: "x" });

    assert.equal(result.code, 0);
    assert.equal(result.out, "");
    assert.equal(existsSync(join(root, ".planning", "build", "agent-log.md")), false);
  });
});

describe("an agent that could not start", () => {
  const ERROR = 'Shell command permission check failed for pattern "!`test -f .planning/STATE.md`"';
  const start = (root, id, type, session = "s1") => hook("on-subagent-start.mjs", { cwd: root, session_id: session, agent_id: id, agent_type: type });
  const failed = (root, type, more = {}) => hook("on-agent-failure.mjs", { cwd: root, session_id: "s1", hook_event_name: "PostToolUseFailure", tool_name: "Agent", tool_input: { subagent_type: type, prompt: "validate" }, error: ERROR, is_interrupt: false, ...more });

  it("is named to the orchestrator with the error text and one retry, and its record is dropped", () => {
    const root = project({ initialized: true });
    building(root);
    start(root, "agent-1", "moku:moku-architecture-validator");
    start(root, "agent-2", "moku:moku-style-validator");

    const context = JSON.parse(failed(root, "moku:moku-architecture-validator").out).hookSpecificOutput.additionalContext;

    assert.match(context, /moku:moku-architecture-validator could not start/);
    assert.ok(context.includes(ERROR), "the error text is passed on word for word");
    assert.match(context, /Spawn it again exactly once/);
    assert.match(context, /FAIL \(launch failure\)/);
    assert.doesNotMatch(context, /SendMessage/);
    assert.match(rails(root, "status").stdout, /Agents: 1 agent\(s\) running: moku:moku-style-validator\./);
  });

  it("keeps every record when several agents of the type run: nobody can tell which launch failed", () => {
    const root = project({ initialized: true });
    building(root);
    start(root, "agent-1", "moku:moku-builder");
    start(root, "agent-2", "moku:moku-builder");

    failed(root, "moku:moku-builder");

    assert.match(rails(root, "status").stdout, /moku:moku-builder ×2/);
  });

  it("leaves the record of another session alone, and says nothing for an agent that is not moku's or an interrupt", () => {
    const root = project({ initialized: true });
    building(root);
    start(root, "agent-1", "moku:moku-skeptic", "s2");

    assert.equal(failed(root, "Explore").out, "");
    assert.equal(failed(root, "moku:moku-skeptic", { is_interrupt: true }).out, "");
    assert.match(rails(root, "status").stdout, /Agents: 1 agent\(s\) running: moku:moku-skeptic/);
  });
});

describe("a record with no live agent behind it", () => {
  const start = (root, id, type = "moku:moku-builder", session = "s1") => hook("on-subagent-start.mjs", { cwd: root, session_id: session, agent_id: id, agent_type: type });
  const turnEnds = (root, tasks, more = {}) => hook("on-stop.mjs", { cwd: root, session_id: "s1", stop_hook_active: true, background_tasks: tasks, ...more });

  it("is dropped when the turn of its session ends and the harness lists no such agent", () => {
    const root = project({ initialized: true });
    building(root);
    start(root, "agent-1", "moku:moku-architecture-validator");
    start(root, "agent-2", "moku:moku-builder");
    start(root, "agent-3", "moku:moku-builder", "s2");

    turnEnds(root, [{ type: "subagent", agent_type: "moku-builder", id: "x" }]);

    assert.match(rails(root, "status").stdout, /Agents: 2 agent\(s\) running: moku:moku-builder ×2\./);

    turnEnds(root, []);

    assert.match(rails(root, "status").stdout, /Agents: 1 agent\(s\) running: moku:moku-builder\./, "the other session's agent stays");
  });

  it("stays when the harness cannot say: no task list, a subagent without a type, or a stop inside a subagent", () => {
    const root = project({ initialized: true });
    building(root);
    start(root, "agent-1");

    hook("on-stop.mjs", { cwd: root, session_id: "s1", stop_hook_active: true });
    turnEnds(root, [{ type: "subagent", id: "x" }]);
    turnEnds(root, [], { agent_id: "agent-1" });

    assert.match(rails(root, "status").stdout, /Agents: 1 agent\(s\) running/);
  });

  it("no longer holds the turn open: the stop hook blocks an abandoned station once the record is gone", () => {
    const root = project({ initialized: true });
    building(root);
    start(root, "agent-1", "moku:moku-architecture-validator");

    assert.match(hook("on-stop.mjs", { cwd: root, session_id: "s1", background_tasks: [] }).out, /"decision":"block"/);
    assert.equal(rails(root, "may-stop").status, 2);
  });

  it("is dropped by age when its session is gone, and the file is deleted", () => {
    const root = project({ initialized: true });
    building(root);
    start(root, "agent-old");
    start(root, "agent-new");
    const old = join(root, ".planning", "agents", "agent-old.json");
    writeFileSync(old, `${JSON.stringify({ ...JSON.parse(readFileSync(old, "utf8")), startedAt: new Date(Date.now() - 7 * 60 * 60 * 1000).toISOString() })}\n`);

    assert.match(rails(root, "status").stdout, /Agents: 1 agent\(s\) running: moku:moku-builder\./);
    assert.equal(existsSync(old), false);
  });
});

describe("the Agent hook reads the response the harness really passes", () => {
  // Shapes captured from a live PostToolUse payload (Claude Code 2.1.280), trimmed
  const prompt = 'Build the streak plugin.\nEnd with your contract:\n```json\n{"agent":"moku-builder","verdict":"PASS|FAIL"}\n```';
  const launch = { isAsync: true, status: "async_launched", agentId: "a6de39f0468d85d2f", description: "Build streak", resolvedModel: "claude-sonnet-5", prompt, outputFile: "/private/tmp/claude-501/tasks/a6de39f0468d85d2f.output", canReadOutputFile: true };
  const finished = (text, extra = {}) => ({ status: "completed", prompt, agentId: "ad1a396173b7a5d11", agentType: "moku:moku-builder", content: [{ type: "text", text }], totalToolUseCount: 12, ...extra });
  const contract = 'Built streak.\n```json\n{"agent":"moku-builder","verdict":"PASS","blockers":[],"warnings":[]}\n```';
  const launchText = "Async agent launched successfully.\nagentId: a6de39f0468d85d2f\nThe agent is working in the background. You will be notified automatically when it completes.";
  const pointer = 'This agent\'s report was delivered to you as a message from "ad1a396173b7a5d11" (its SubagentHandback call). Read it there; it is not repeated here.\n';

  const agentHook = (root, tool_response, input = {}) => hook("on-agent-result.mjs", { cwd: root, tool_name: "Agent", tool_input: { subagent_type: "moku:moku-builder", prompt, ...input }, tool_response });
  const context = (result) => JSON.parse(result.out).hookSpecificOutput.additionalContext;

  it("stays silent on a background launch, structured, with or without run_in_background in the input", () => {
    const root = project({ initialized: true });

    assert.equal(agentHook(root, launch).out, "");
    assert.equal(agentHook(root, launch, { run_in_background: true }).out, "");
    assert.equal(agentHook(root, { agentId: "a6de39f0468d85d2f", outputFile: "/tmp/a.output" }).out, "");
  });

  it("stays silent on a background launch given as text", () => {
    const root = project({ initialized: true });

    assert.equal(agentHook(root, launchText).out, "");
    assert.equal(agentHook(root, [{ type: "text", text: launchText }]).out, "");
  });

  it("stays silent when the report went through the hand-back and the response only points at it", () => {
    const root = project({ initialized: true });

    assert.equal(agentHook(root, finished(pointer, { handback: "send" })).out, "");
    assert.equal(agentHook(root, finished(pointer)).out, "");
  });

  it("stays silent on a foreground return that carries its contract", () => {
    const root = project({ initialized: true });

    assert.equal(agentHook(root, finished(contract)).out, "");
    assert.equal(agentHook(root, contract).out, "");
  });

  it("names a foreground return without its contract, and never reads the orchestrator's prompt as the report", () => {
    const root = project({ initialized: true });

    const result = agentHook(root, finished("Now let's run the full unit and integration suite."));

    assert.match(context(result), /^moku: moku:moku-builder returned without its output contract\. A missing report/);
    assert.doesNotMatch(context(result), /turn limit/);
  });

  it("names the turn limit on a partial foreground return", () => {
    const root = project({ initialized: true });

    const result = agentHook(root, finished("Reviewed 12 files. (output marked as partial: the agent reached its maxTurns limit)"));

    assert.match(context(result), /It stopped at its turn limit\. .*Resume the agent exactly once/);
  });
});

describe("the read-only allow-list", () => {
  const script = join(PLUGIN, "lib", "hooks", "allow-list.mjs");

  it("is merged into the project's local settings, keeps the rules there, and adds nothing twice", async () => {
    const { READ_ONLY_ALLOW, RAILS_ALLOW } = await import(script);
    const root = mkdtempSync(join(tmpdir(), "moku-allow-"));
    mkdirSync(join(root, ".claude"));
    writeFileSync(join(root, ".claude", "settings.local.json"), JSON.stringify({ permissions: { allow: ["Bash(bun run:*)"], deny: ["Bash(rm:*)"] }, env: { A: "1" } }));

    const first = spawnSync("node", [script, "--root", root], { encoding: "utf8" }).stdout;
    const second = spawnSync("node", [script, "--root", root], { encoding: "utf8" }).stdout;
    const settings = JSON.parse(readFileSync(join(root, ".claude", "settings.local.json"), "utf8"));

    assert.match(first, new RegExp(`${READ_ONLY_ALLOW.length + RAILS_ALLOW.length} rule`));
    assert.match(second, /already allowed/);
    assert.deepEqual(settings.permissions.allow, ["Bash(bun run:*)", ...READ_ONLY_ALLOW, ...RAILS_ALLOW]);
    assert.deepEqual(settings.permissions.deny, ["Bash(rm:*)"]);
    assert.equal(settings.env.A, "1");
  });

  it("holds no command that can write, and init's template allows every one of them", async () => {
    const { READ_ONLY_ALLOW } = await import(script);
    const template = readFileSync(join(PLUGIN, "skills", "moku-core", "references", "tooling-config.md"), "utf8");

    for (const rule of READ_ONLY_ALLOW) {
      assert.doesNotMatch(rule, /\((cat|find|sed|tee|cp|mv|rm|node|python3?|bash|sh|bunx|npx|bun)\b/, rule);
      assert.ok(template.includes(`"${rule}"`), `tooling-config.md lacks ${rule}`);
    }
  });

  it("allows only ledger moves and plan files: no test run, no command that creates a project", async () => {
    const { RAILS_ALLOW } = await import(script);
    const template = readFileSync(join(PLUGIN, "skills", "moku-core", "references", "tooling-config.md"), "utf8");
    const ledger = new Set(["open", "enter", "done", "skip", "close", "pause", "park", "resume", "continue", "scope", "idea", "tier", "guard", "guard-bash", "may-stop"]);

    for (const rule of RAILS_ALLOW) {
      const move = /^Bash\(moku-rails ([a-z-]+):\*\)$/.exec(rule)?.[1];
      assert.ok(rule === "Edit(/.planning/**)" || ledger.has(move ?? ""), rule);
      assert.ok(template.includes(`"${rule}"`), `tooling-config.md lacks ${rule}`);
    }
  });

  it("leaves a settings file that is not JSON alone", () => {
    const root = mkdtempSync(join(tmpdir(), "moku-allow-"));
    mkdirSync(join(root, ".claude"));
    writeFileSync(join(root, ".claude", "settings.local.json"), "{ not json");

    const run = spawnSync("node", [script, "--root", root], { encoding: "utf8" });

    assert.equal(run.status, 0);
    assert.match(run.stdout, /not added/);
    assert.equal(readFileSync(join(root, ".claude", "settings.local.json"), "utf8"), "{ not json");
  });
});
