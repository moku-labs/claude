# Test runs: when to run what

The one place this rule is written. Every station, agent and pack that runs tests follows it and points
here; none of them repeats it.

Why it exists: across 5,177 test runs in 43 moku sessions, 28% repeated a run on files nobody had
edited, nearly always to read another part of the same output, and 22% of the commits came right after
a full run that the commit hook then ran a second time.

## The rule

1. **One run per tree.** The tree is the files as they are now. The same command on the same files
   gives the same result, so it runs once. An edit makes a new tree, and then the run is needed.
2. **Run once, read many times.** Keep the output of a run in a file and read the file. Never start the
   tests again to see another part of what they printed.

   ```bash
   bunx vitest run src/plugins/streak/ --maxWorkers=2 > "$TMPDIR/moku-test.log" 2>&1; echo "exit $?"
   tail -30 "$TMPDIR/moku-test.log"        # then grep, head or sed on the same file
   ```

   `moku-rails check tests` keeps its whole output in `.planning/tests/last.log`.
3. **Scope to what changed.** While a plugin is built, run that plugin's tests. The whole script runs
   once per wave and once at the close.
4. **A red run is fixed, then run.** A red result is never reused, and it is not run again to be read:
   read the file from rule 2.
5. **The commit hook counts.** When the project's pre-commit hook runs the whole test script, a commit
   that goes through is the full run on the new HEAD. Do not run the script right before that commit or
   right after it.
6. **The close run is mandatory.** `moku-rails close` refuses without a green `tests` on the current
   tree. A green whole run that is already in the log for this tree is that run (see below); nothing
   else in this file removes it.
7. **A long run goes to the background, once.** A run that can take over two minutes (a whole suite, a
   visual leg, a build of the game) starts once with `run_in_background`, its output in a file as in
   rule 2, and the session is told when it ends. Meanwhile do other work or end the turn. Never poll the
   file, never `sleep` to wait, never start a second copy while the first runs. In a non-interactive session (`claude -p`, an eval), where
   a background end may never arrive, it runs in the foreground with a timeout long enough for it.

## Who runs what

| Moment | Run | Do not run |
|---|---|---|
| A builder works on one plugin | That plugin's tests: `bunx vitest run src/plugins/<name>/ --maxWorkers=2`. Up to five builders run at once, and unbounded workers from each time tests out | The whole script |
| A wave is reconciled (`build-verification.md` Step 4a0) | The whole script, once: `bun run test` | A second whole run before anything was edited |
| The regression check after the wave is wired (Step 4b2) | The earlier plugins' tests, in one command | That command when the whole script was green on this exact tree: it ran them |
| A gap-closure fix | The tests of what the fix touched | The whole script after every fix |
| The coverage step | `bun run test:coverage`. It runs every test | `bun run test` beside it on the same tree |
| A verify fix cycle | `bun run test` once, after the last fix of the cycle | One run per fix |
| A commit whose hook runs the whole script | Nothing. The hook runs it | The script before or after the commit |
| The close of a change | `moku-rails close` (it runs `check tests` itself), always | Another run when it answers `green on <sha>, not run again` or `reused the green run of …` |
| Before push, in a project with `closeTests: related` | `moku-rails check tests --full` once, or the push hook's whole run | A whole run per close |
| Before push, in a project with `fullTests: ci` | Nothing: CI runs the whole script after the merge. A red default branch shows in `moku-rails status` | A local whole run nobody asked for |

## What the commit hook proves

`moku-rails tests` prints what the hook runs. Three answers are possible.

| The hook | A commit that went through proves | `moku-rails check tests` afterwards |
|---|---|---|
| Runs the whole script on every commit. The scaffold's app hook runs `bun run test`; its package hook runs `test:unit` and `test:integration`, which are every project of `vitest.config.ts` | The whole script green on the new HEAD | Answers `green on <sha>, not run again` |
| Runs a part of the script, or only for staged files | Those commands only | Runs the script |
| Was skipped (`--no-verify`, `LEFTHOOK=0`), is not installed, steps aside without `node_modules`, or left no passed test job in the commit's output | Nothing | Runs the script |

So when changes close together: commit first, then `moku-rails check tests` for each. With a hook that
runs the whole script that is zero extra runs; without one it is one run for all of them.

## What confirms `tests` at the close

`moku-rails check tests` (and `close`, which runs it) answers in this order:

1. **The commit the ledger remembers.** The rails' own green run, or a commit through a hook that runs
   the whole script, on this HEAD with nothing uncommitted: `green on <sha>, not run again`.
2. **A green whole run in the log on this tree.** Whoever ran it: the rails, an agent's shell, the commit
   hook. Every fact must match: the same tree (tracked files and untracked ones that are not ignored,
   edits included), the same key (the project's whole `test` script, no extra flag: `--coverage`,
   `--maxWorkers=2` or a path is another command), the whole scope, outcome green with no failed test,
   and no red or unread run of that key on that tree after it. An agent's run counts only when the line
   was the test command alone (`bun run test`, `bun run test > file 2>&1`), started in the project's root,
   and judged by its own exit status: a pipe or filter (`| tail`, `| grep`, `; echo`), a `cd`, a `VAR=value`
   before the command (it may narrow or skip a part of the suite), or another
   command on the line (`git stash`, `git checkout`, a second script) makes it advice only, never proof.
   The answer names the run:
   ``reused the green run of `bun run test` by an agent at <time>, <n> tests, on tree <hash>, not run again``.
   Files that git ignores are not in the tree; a project whose tests read ignored files that change on
   their own sets `testReuse: off` (or `false`, `no`) in the frontmatter of `.claude/moku.local.md`. A
   mention of `testReuse` the rails cannot read there (no frontmatter, `testReuse : off`, indented) warns.
3. **`closeTests: related`**, when the project sets it in `.claude/moku.local.md`: the `typecheck` and
   `lint` scripts (each when it exists), then `vitest run --changed <startCommit>`: the tests Vitest relates
   to everything that changed since the change was opened, committed or not. Once the branch has merged a
   main that moved on since the open, the base is the merge-base with main instead (the default branch, as
   `origin/<branch>` or `<branch>`), so what main brought in is not counted; the line then names the ref,
   `since <hash> (merge-base with origin/main)` or `(merge-base with main)`. A merge-base that reaches one of
   the lane's own commits keeps the start commit. A rebase onto main, or a fast-forward merge of main at any
   point (even before the lane's first commit), puts main's commits on the lane's own line, so the start
   commit stays and the related run can again take in all that main gained. Bring main in with
   `git merge --no-ff origin/main`. If git cannot list the commits to check, the start commit stays too. A red step refuses. The run
   goes to the log as a part (`subset`), so it never stands for the whole script. It falls back to the
   whole script, and says why, when no test is related, when the output has no totals, when the test
   script is not one `vitest run`, or when the change has no start commit. The whole script then runs once
   before push: `moku-rails check tests --full`, or a push hook that runs it. A data file that tests read
   at run time is not in Vitest's module graph; that run before push is what covers it.
   With `fullTests: ci` in the same file, the project's CI is that whole run, and two things change: the
   line says `it runs in CI`, and when Vitest relates no test to the change (`No test files found`, exit 0)
   the check confirms on the `typecheck` and `lint` that ran green, saying `no test ran here`, instead of
   running the whole script. Without a `typecheck` or `lint` script, a failing exit or output it cannot
   read, it still falls back. Nothing it confirms stands for the whole script: the ledger keeps no green
   tree and the log keeps the run as a part.
4. **The whole script**, `node --run test`. `--full` skips step 3, never step 2.

## What is recorded

Every run goes to `.planning/tests/runs.jsonl`, one line each: when, the command, whether it was the
whole script, the tree, the duration, the outcome, and who ran it (an agent, the rails, the commit
hook). A git worktree keeps its own log. The Bash hook tells an agent when it starts a command that
already ran on the same tree. That is advice: the run is never refused, and it is counted.

```bash
moku-rails tests          # runs, repeated runs and the seconds they cost, the hook, the slow tests
moku-rails tests --json   # the same as numbers
```

## Slow tests

`moku-rails tests` lists the tests at or over the threshold, from the timings the runner prints
(Vitest, `bun test`, `node --test`; another runner gives no timings). The threshold is 1000 ms; a
project sets its own with `slowTestMs: <ms>` in the frontmatter of `.claude/moku.local.md`.

When a change closes with slow tests, `moku-rails close` prints a `Slow tests:` line. The conductor
then offers the person to speed them up as a change of its own, or keeps it with `moku-rails idea`.
No test is changed, skipped or deleted to make a run faster without the person's yes.
