# Changelog

Older entries (0.1 – 0.62.4) live in [`docs/changelog/0.1-0.62.md`](./docs/changelog/0.1-0.62.md).

## 0.101.1 (2026-12-30)

### Fixed
- **The prompt hook offered a restore of the app's sessions nobody asked for.** The person typed «1 да / 2 да /
  3 да»; the desktop app had put its own `<system-reminder>` in front, in the same prompt, and the typo-tolerant
  word search (`asksToResume`) read that too. Two phrases matched, each enough alone: "the app continues you
  with a `<side-sessions-event>` message" (stem `continu`, next to "sessions") and "those sessions' results unblock"
  (`resul` is one letter off `resum`). Now:
  - *Only typed words count.* `typedText` (`lib/hooks/origin.mjs`) drops every block in a machine's tag (any tag
    name with a hyphen or an underscore), also nested, unclosed or without its opening tag. The "names moku" hint
    off the rails read the same uncleaned text and uses it too.
  - *Only a direct command counts.* The clause starts with the verb in its command form and goes on to the
    sessions: «восстанови / верни / подними / разверни / возобнови сессии», "restore / resume / reopen / recover
    the sessions", "bring my sessions back", «сохрани / запомни сессии», «сделай чекпоинт всех сессий», "save /
    checkpoint my sessions", "make a checkpoint of my sessions", with typos and after "load the moku skill and".
    A question, a mention, a quote, a condition, a negation, a single session and a message over 40 words do not.
    "continue the sessions", «продолжи сессии» and «открой сессии» no longer count: they are said of ordinary work.
  - *The hint no longer says the person asked.* It says it comes from a word match and has the model check the
    person's own last message for the command first, and ignore the line otherwise.

## 0.101.0 (2026-12-07)

Project hygiene, slice 1 of the toolchain plan (rows Г1, Г2, Г6, В3, В4, К1, К3, К6, К7, Р1, П1). Takes
0.101.0 because #127 took 0.100.2 and #125 takes 0.100.3.

### Added
- **`moku:check` Check 8, machine hygiene** (`lib/check/hygiene.mjs`, read-only, a few seconds, no walk of the
  whole disk): free disk (yellow under 30 GiB, red under 15), the size of `~/Library/Caches/moku-native` per
  game, per-checkout `.moku/tauri*/…/target` leftovers in every worktree, session scratchpads over 1 GiB under
  the `claude-*` temp folders, linked worktrees holding real LFS baseline pictures instead of pointers (information, with a `pointers` line that
  refuses on uncommitted baselines and an `undo` line; the main and `*-night` checkouts are left out),
  `git-lfs` missing or not set up while `.gitattributes` uses LFS, `moku-editor` in `disabledMcpjsonServers`,
  and binary files in plain git at `HEAD` (information only). It names; it never deletes.
- **`lfs-history.md`** in the `moku-game` skill: moving an existing game's picture history into Git LFS with
  `git lfs migrate import`, with the trap found in the rehearsal: `--everything` leaves `refs/remotes`, which
  kept 2.8 GB alive until removed. Measured in a rehearsal with the art moved too: 4.51 GiB → 347 MiB, 145 s
  migrate + 478 s gc. For the baselines alone, about 1.5 GB is an estimate, not measured.

### Changed
- **New game scaffold.** `.gitattributes` puts the visual-test baseline pictures
  (`tests/visual/baselines/**/screen*.webp`) in Git LFS, on by default; art, sound and fonts stay in plain git. Init checks `git lfs version`, says how to install `git-lfs` when it is missing, and runs
  `git lfs install --local`, never the global form. `.gitignore` gets `screen*.actual*.webp` and
  `screen*.diff*.webp`. The game's `lefthook.yml` is light: format and lint on commit, typecheck and
  `keys --check` on push; build, the whole suite and the visual tests move to CI and an optional night run
  (`tools/night.sh` example). The verification checklist checks all of it.
- **Skill rules.** `moku-native` and `playtest`: one native or phone build at a time through the machine's
  build queue, never in a scratchpad or with a private `CARGO_TARGET_DIR`; no visible or focus-stealing
  windows (headless hosts and browsers, mock keychain, headless simulator) without the person's word.
  `moku-release`: a performance or render PR merges only after every check finished, `perf` included;
  `gh pr merge --auto` waits only for the required ones.

### Known gap
- Art in LFS needs an LFS-fetch option in `@moku-labs/ci` `app-deploy.yml` (v1.5.12 checks out without LFS
  objects, and `build` packs the art), so it is a later step. CI reads no baseline picture, so it builds.

## 0.100.4 (2026-12-10)

### Fixed
- **moku-design fidelity check (R3, E22)**, from Behind the Pact and Memory Missing:
  - *A window over the room is caught (E22).* In a game the cover rule now works across ui roots by the
    engine's `draw` number on every root node of `game.ui` (higher draws on top), and a world view (`locate`)
    is covered by a root drawn above it, by the `draw` the engine answers for the view. Two roots with the same
    number never cover each other. Needs `@moku-labs/game` with E22 (0.15.260 or later); on an older engine,
    with no `draw`, the rule stays inside one root and no view is covered, as before.
  - *`compare` no longer runs for minutes after the measure (R3a).* No handle was left open: the pixel-diff
    list decoded both shots of every size × state, also where the unit has no element to look at, and the
    decoder made an array per pixel. Behind the Pact's stage-2 unit (20 675 rows, 110 states with shots):
    about 3.5 min (229 s CPU, 183 s of it in `decodePng`) → 7.4 s, same result. Only a size × state with an
    element to look at is decoded now, and the decoder writes in place. A test fails when `compare` on a unit
    of 30 states with full-size shots is still running after 12 s.
  - *A paused game's steps count from a scene that exists (R3b).* The door commands of a state run once the
    game's graph stands at its first node (they ran during the boot). Before each `step` the page's requests
    in flight are waited for, and on a paused game the frames its textures upload on (`game.warming`) are
    given one at a time with a browser frame after each, as the engine's visual runner does; then the step's
    own frames run back to back. Before the probe a running game is given the frames its upload takes. Each
    wait at most 5 s, and at most 30 stepped frames; when a wait gives up with textures still owed, the check
    says so on stderr, with the frames it stepped. Behind the Pact's loading-logo unit with only `pause` and one 40-frame `step` per state
    (no 2.5 s wait): 9 false fails before, PASS 125/125 now (306 s), and the process exits by itself.

## 0.100.3 (2026-12-10)

### Fixed
- **`closeTests: related` no longer runs nearly the whole suite after a merge of main.** Before closing, a lane
  merges the current main into its branch; `vitest run --changed <startCommit>` then also counted everything
  main gained since the change was opened, and `close` / `check tests` ran out of time with no failing test
  (seen twice in a game repo, 15–30 min per close). Now, when HEAD contains a main ref whose merge-base with
  HEAD is newer than the start commit, the related tests count from that merge-base; otherwise from the start
  commit as before: no main ref, main not merged, a rebased branch, or a merge-base that reaches one of the
  lane's own commits (its first-parent line since the start: on main itself, a commit pushed to main from a
  detached HEAD, a mid-change PR merged into main and merged back). The main ref is the default branch
  `moku-rails status` already reads (where `origin/HEAD` points; without it `main`, or `master` only when
  origin has `master` and no `main`), tried as `origin/<branch>` and `<branch>`, the newer winning. The line
  names the base: `since abc1234 (merge-base with origin/main)`. If git cannot list the commits to check,
  the start commit stays.
  - *Limit:* a rebase onto main, or a fast-forward merge of main at any point (even before the lane's first
    commit), puts main's commits on the lane's own line, so the start commit stays and the long run can come
    back. Bring main in with `git merge --no-ff origin/main`.

## 0.100.2 (2026-12-08)

### Fixed
- **moku-design fidelity check (R2)**, four gaps Behind the Pact found in its part-1 design checks:
  - *Absent by decision.* An element missing on the build whose absence a deviation accepts (one naming its
    `present` row at that size and state) no longer leaves every other row of it `unmeasured`: they are rows
    by decision naming that deviation (`absent by decision D36`). Pending → open; rejected → unmeasured as
    before; a missing element no deviation names stays unmeasured. Replayed on the game's own files, the
    part-1 unit goes from FAIL (270 unmeasured, all `board.order1.name`) to PASS.
  - *The most specific deviation wins.* A row several deviations name was answered by the first in the file,
    so a broad one (answered `other`) shadowed later narrow accepted ones. Now: most constraints (element
    alone, property, sizes, states), then fewest listed values, then accepted over any other answer, then
    file order. Documented in `design-check.md`.
  - *Pictures before the probe.* The headless measurement waits for every `<img>` and `url()` background
    (at most 5 s) before it probes, so a picture a state has just set is not read absent.
  - *Covered nodes.* An element wholly under an opaque cover drawn above it reads absent, with
    `occludedBy`. On a page: hit tests at five points, the cover an opaque background colour. In a game:
    only inside one ui root, the cover a later filled rectangle at full alpha. Never a picture or a
    nine-slice (usually a see-through overlay), never across roots (the tree's root order is not the draw
    order: popups are listed first), never over a world view (a hosted view draws above its host's fill).
    A full-screen popup over the room is not detected yet. See-through dims, partial covers, nodes inside
    the sheet and `pointer-events: none` stay present.
  - Images under `display: none` are not waited for.

## 0.100.0 (2026-12-05)

### Added
- **`fullTests: ci`**, a project setting in the frontmatter of `.claude/moku.local.md` (default `local`): the
  project's CI runs the whole test suite after the merge, so the rails no longer ask for a local whole run
  before push (dev-loop plan v2, 2026-12-05). Other projects see no change.
  - *With `closeTests: related`, no related test is no reason to run the whole suite.* When Vitest answers
    `No test files found` with exit 0 and the `typecheck` and/or `lint` scripts ran green, `check tests` /
    `close` confirm on those and say `no test ran here; … the whole script runs in CI`. Without either
    script, on a failing exit, on output it cannot read, a non-`vitest run` script or no start commit, it
    still falls back to the whole script. The run stays a part (`subset`) in the log and the ledger keeps
    no green tree. The green related line says `it runs in CI` instead of `before push`.
  - *Main is red.* `moku-rails status` (and with it the session-start and prompt hooks) reads the default
    branch's push runs through `gh run list --event push` (a fork's pull request from its own `main` does not
    count; 3 s budget, the answer kept 5 min in `.planning/ci/main.json`) and prints
    `CI on main is red: "<workflow>" failed on <sha>, run <id> <url>` while the latest green-or-red run of a
    workflow ended in failure, timeout or startup failure. A newer cancelled, skipped or neutral run does not
    hide it. Without `origin/HEAD` the branch is `main`, or `master` when origin has only that. No run yet, or
    `gh` that cannot answer, is said as such, never as green. No `gh` call without `fullTests: ci`.
  - An unknown value (`fullTests: github`) or a mention outside the frontmatter warns and keeps `local`.
- **Long runs: background, once** (`test-runs.md` rule 7): a run over ~2 min starts once in the background
  with its output in a file; no polling, no `sleep`, no second copy.

### Changed
- **playtest** under `fullTests: ci`: Step 1 runs the tests of the touched feature folders, not the whole
  suite; Step 2 runs only the visual tests of the screens the change touched (`--only`, tall leg), none for a
  change with no screen; the whole visual run is CI's and the night's.
- Docs: `plugin-settings.md` (`fullTests`), `test-runs.md`, the conductor's skill.

## 0.99.0 (2026-12-04)

### Changed
- **The close runs the whole test suite less often** (F298). In Memory Missing (~12k tests, 4–7 min a run)
  `moku-rails tests` counted 136 green re-runs on an unchanged tree (1906 s) and 212 repeated red or unread
  runs (6225 s), and every close ran the suite again.
  - *A green whole run in the log is reused.* `moku-rails check tests` (and `close`, which runs it) takes a
    green run of the project's whole `test` script from `.planning/tests/runs.jsonl` when it ran on the
    same tree (tracked and untracked files that are not ignored, edits included) with the same key, the
    whole scope, no failed test, and no red or unread run of that key on that tree after it. Whoever ran
    it counts: the rails, the commit hook, or an agent's `bun run test` when the line was that command alone,
    in the project's root, with its own exit status (a pipe, a filter, a `cd`, a `VAR=value`, a stash or a
    checkout on the line make it advice only). The answer names the run it rests on. `testReuse: off` (or `false`, `no`) in
    the frontmatter of `.claude/moku.local.md` turns it off; an unknown value, or a mention it cannot read, warns.
  - *`closeTests: related`*, a project setting in `.claude/moku.local.md` (default `full`): the check runs
    the `typecheck` and `lint` scripts and `vitest run --changed <startCommit>` instead of the whole
    script, and falls back to the whole script, saying why, when no test is related, the output has no
    totals, the test script is not one `vitest run`, or the change has no start commit. The related run is
    logged as a part and never stands for the whole script, which then runs once before push:
    `moku-rails check tests --full` (also `close --full`).
  - Docs: `moku-testing/references/test-runs.md` (what confirms `tests`), `plugin-settings.md` (`closeTests`,
    `testReuse`, `slowTestMs`), the conductor's skill.

## 0.98.0 (2026-11-18)

### Changed
- **Saving and restoring the desktop app's sessions, rewritten.** Four rounds (resume v2, v3, v4) left every restore
  a manual repair: on 2026-11-11 `--open` opened 0 of 10 and took an old account's records, on 2026-11-15 archived
  sessions counted as open and worktree sessions opened in the wrong folders, on 2026-11-18 an auto checkpoint held
  sessions the person did not want, `--open` failed on `--permission-mode`, and six worktree sessions could not run a
  turn until their leases were moved to the new ids by hand.
  - **Only on request.** No checkpoint is written on its own: the Stop hook and the sign-in phrases no longer start
    one, and the unasked restore offer is gone. «сохрани сессии» (typos read) runs `moku-rails checkpoint`.
  - **Exactly the sidebar.** A checkpoint (version 3) holds the current account's sessions that are not archived, as
    `list_sessions` sees them, with the parent the sidebar nests each under, title, permission mode, folder,
    worktree, branch and the session that leases each worktree. `--drop <ids>` leaves sessions out on request.
  - **A plan in three phases, checked against the app.** `resume-checkpoint --json` compares the checkpoint with the
    current account's records and `git-worktrees.json` and changes nothing: (1) `unarchive_session` and one
    `--open` in the Terminal panel, which never passes `--permission-mode`, adds a removed worktree again and counts a
    session as opened only by its record; (2) one question, then `--offline-in-terminal` (Terminal.app quits the app,
    `--offline` writes nesting, worktree folders, leases, modes and titles after a backup, archives the sessions not
    in the checkpoint by their flag so no shared worktree is removed, and opens the app again); (3) titles and the
    messages about changed ids. It says "Restored" only when every session matches and nothing is extra.
  - A record is found by its cli id in the current account only, also under another local id (F126 on 2026-11-18).
    `--offline` refuses while the app runs and without `--account`; the restart refuses for any folder that is not
    the app's own.
  - Gone: artifact copies, terminal sessions, `--carry`, `--relink`, `--relink-in-terminal`, `--desktop`/`--cli`,
    `--since`, `--include-temp`, auto checkpoints and their pruning. Checkpoints of version 2 are not read: save again.
  - Evals: `sessions-save` and `sessions-restore` (a desktop app of their own in the sandbox's HOME);
    `rails-checkpoint` no longer reads the person's real app.

## 0.97.1 (2026-11-16)

### Fixed
- **The editor's MCP server pins no port.** Since editor 0.10.22 the bridge finds this checkout's running editor on
  any port, a git worktree's too, and a bin it starts itself takes a free port. `bunx moku-editor mcp-config` prints
  `"args": ["moku-editor", "mcp"]`, and that is now what the plugins tell an agent to write in `.mcp.json`: the old
  `--port 3000` sent every worktree to the main checkout's port.
  - `moku-game`: the set-up check and the editor section of the skill, `references/editor.md`,
    `references/hello-world.md` ("Claude Code files") and `references/plugin-index.md` (MCP section, a 0.10.22 row).
  - `moku`: `check` names `bunx moku-editor mcp-config` with no port.
  - The `game-mcp-setup` eval's grader expects the args to end right after `"mcp"`, so a pinned port fails it.
  - `moku-game dev [--port 3000]` and the editor bin's own `--port` are unchanged: those are the servers' ports.

## 0.97.0 (2026-11-15)

### Changed
- **Fewer walls to hit**, from the test week of 2026-11-08 (`research/token-efficiency/scripts/week_extract.py`).
  - *The deep builder's ceiling is 600k of context or 300 tool calls* (was 300k / 120). At the old numbers 45 of 66
    deep runs met it, 39 of them by the call count with the context still under 300k, and each stop cost a fresh
    builder that re-read the spec to finish the rest (21 such builders in the week). It now only stops a run that
    has lost its way. `MOKU_DEEP_CEILING=off|_TOKENS|_STEPS` still move it.
  - *The ceiling never refuses the hand-back.* `SubagentHandback` is neither refused nor counted: in the week the
    hook refused the report it was asking for 7 times.
  - *The Stop hook lets a turn end while a background command runs* (tests, a visual re-record, a commit with its
    hooks), or when the turn ends on a question to the person. 50 of the 58 blocks of the week were turns waiting on
    a background command, each followed by `pause` and `continue` for nothing.
  - *`moku-rails close` proves the open checklist itself* when every station is done: it runs the test script for
    `tests` (once per tree, as `check tests` does), confirms `verify` when the verify station is done and `docs`,
    and prints `Confirmed at close: …`. It refuses only for a real gap: a station not done, or a red script. Ten
    closes of the week were refused for `tests` or `docs` and passed seconds later after the same checks.
  - *Turn budgets:* `moku-tweaker` 80 (was 40), `moku-skeptic` 200 (was 100). The read-only agents keep 300; no run
    of the week came near any of them.
- **Fewer permission prompts.**
  - *A discussion page is published from the scratchpad.* In a worktree `.planning` links into the main checkout,
    outside the working folder, so every publish of `.planning/discussion/*.html` asked for approval (42 times in
    the week). The brainstorm reference now copies the page to the session's scratchpad and publishes the copy,
    to the same link on every round.
  - *Patterns with `$`, `${…}` or backticks go in single quotes* (agent preamble): in double quotes the shell
    expands them and Claude Code's removal check refused 5 such `grep` and `cp` calls as unresolvable targets.

## 0.96.0 (2026-11-15)

### Changed
- **Restoring the sessions takes no script.** From the restores of 2026-11-11 (17 sessions) and 2026-11-15 (7
  sessions): `--open` opened 0 of 10 and 0 of 3, five and four sessions were taken as open when they were not, two
  worktree sessions came back in the main checkout, and the person ran four hand-written scripts to finish.
  - *Opening works.* `--open` runs `claude --desktop --resume` in its own terminal (the `script` wrapper with no input
    opened nothing), refuses outside a terminal before touching anything and names `run_in_terminal`, and counts a
    session as opened only when the app has written its record.
  - *Only the current sign-in counts.* A record in another account folder is no longer "open"; a record the current
    account keeps archived (its flag or `archived-sessions.idx`) is named as archived and brought back with
    `unarchive_session`. Restoring into the account the sessions were saved from works too.
  - *The branch stays in its worktree.* Freeing it sent the session to the main checkout with the folder name as its
    branch; a session the app opens in another folder gets `--carry`.
  - *The session does every step itself.* `resume-checkpoint --json` returns `data.steps`, the tool calls in order;
    modes go back with `set_session_permission_mode`, not through Terminal.app. Run again it checks the app's records,
    says what is restored and what is not and why, and lists only what is left; `--sent` keeps a delivered message
    from being listed twice. A side session the app moved to the top level (`lineageDetached`) counts as not nested,
    and `--relink` clears the flag. The nesting is the one step that quits the app: on the person's yes,
    `--relink-in-terminal` starts it in Terminal.app.
  - *The checkpoint is kept on its own.* The Stop hook starts `moku-rails checkpoint --auto` in the background at most
    every 20 minutes, the prompt hook at once when the person speaks of signing in. The restore takes the newest
    checkpoint of another account, so one the new sign-in writes never hides it; the newest 12 automatic ones stay.

## 0.95.0 (2026-11-10)

### Changed
- **Less of the subscription limit per build**, from the week of 2026-11-07 (59 % of an Ultra 20x week in one working
  day: deep builders 26 %, builders 29 %, the main sessions 32 %).
  - *`moku-builder` on Sonnet 5.5.* On `build-board-high` (3 runs each) Sonnet built the Complex board with 41 of 41
    hidden tests in 3 of 3 runs and graders 1.0 in 3 of 3, Opus 41 of 41 with graders 1.0 in 2 of 3; $1.50 against
    $2.86 a build, 7.5 against 10 minutes, no retry to the deep builder in either. The routing table loses its
    "Sonnet for Nano and Micro" row: every first build is Sonnet, the stop hook still re-runs its tsc and tests.
  - *`moku-builder-deep`: `effort: high`, and a ceiling.* It stays on Opus (the escalation is never weaker than the
    first attempt). A new PreToolUse hook, `on-deep-ceiling.mjs`, stops a deep run at 300k tokens of context or 120
    tool calls: one refused call with the hand-back instruction, six grace calls, then every call refused until it
    reports `PARTIAL` with `ceiling`, `done` and `remaining`. The build station hands `remaining` to a fresh
    `moku-builder`. The numbers: a deep run averaged 203 calls, 624k and $56; replaying the week's series with a
    restart at 300k halves the deep cache reads. `MOKU_DEEP_CEILING=off|_TOKENS|_STEPS` move it. On
    `build-board-deep` (3 runs each, 41 of 41 hidden tests in every run): Opus xhigh $5.36 and 20 min, Opus high
    with the ceiling $2.69 and 9.6 min, Sonnet high with the ceiling $1.33 and 6.5 min. The ceiling was not met
    there (peak 185–237k at xhigh, about 110k at high); a live run with a ceiling of 3 calls handed back
    `PARTIAL` with `remaining` as designed. Sonnet held the quality, but this case is a Complex plugin the plain
    builder also builds, not a failed first attempt, so the deep model stays Opus.
  - *A retry starts clean.* A failed build is retried by a fresh deep builder with the diagnostician's diagnosis and
    the list of what exists, never by resuming the failed run with its context.
  - *Fewer wake-ups.* Build, verify and the conductor spawn a wave's agents in the foreground, in one response, so
    their reports return in the same turn; the background only when the person wants to keep talking. A task
    notification that arrives while other agents of the session still run gets one line from the prompt hook: reply
    briefly with no tool calls, act on the reports together when the last one is in.
  - *A new session after a close.* `moku-rails close` ends with "Next task: in a new session, this one to the
    archive", and the PostToolUse hook asks the conductor to offer it in one sentence, with the context size.

## 0.94.0 (2026-11-08)

### Changed
- **Resume v3: the saved sessions come back in one pass**, from the live restore of eight sessions on 2026-11-08.
  - *Asked with typos.* The prompt hook reads «востонови все 4 моку сесии», «восстанови сесси», «верни сессии» and
    "restor my sesions" as a request for the saved sessions: words lower-cased, `ё` as `е`, a doubled letter read
    once, a long verb stem one letter off. "The sessions table", "a session cookie" and «сессии пользователей» are
    the app's own sessions and do not count. On the first prompt under another account, while a fresh checkpoint has
    sessions not open there yet, the hook offers the restore once and names the command.
  - *A removed worktree is not dropped.* `checkpoint` keeps a session whose folder is gone with its repository and
    branch while the branch exists, and names it lost when the branch is gone too. `resume-checkpoint --open` adds the
    worktree again at its old path from that branch before it opens the session.
  - *A branch held by the old worktree.* For a worktree the app made, which it replaces with a new one on resume,
    `--open` gives the old folder a detached HEAD on the same commit (every file stays), so the app can check the
    branch out. `resume-checkpoint --carry` then copies the uncommitted and untracked files to the folder the app
    opened the session in; a file that changed there is left as it is, and nothing is deleted.
  - *`--open` does it all at once.* It opens the sessions parents first, then prints, and keeps in
    `<checkpoint>/resume-actions.json`, the titles the app changed, one message for each session whose id or whose
    side sessions' ids changed (no more "id X (was X)"), the files to carry and the nesting. Its output is the list of
    actions for the session that runs the resume: nothing runs a second time.
  - *Nesting.* The app keeps a side session's parent when it adopts the session through `--open`; sessions opened by
    hand later lost it. All sessions now go through `--open`, and the output says which side sessions the app nested
    itself. Only for the others it hands over one line for Terminal.app: quit Claude → `--relink` → open Claude.
  - *The permission mode comes back.* Two sessions opened in `default` instead of `auto` and asked about every edit.
    `checkpoint` keeps each session's mode (the last one its transcript records, else the app's record); `--open`
    passes it as `--permission-mode`, then checks the app's record. A mode the app did not keep is named in the
    output, and the same Terminal.app line writes it back with `--relink`, after the same backup.
  - *`--help` / `-h`* on any `moku-rails` command prints its usage and runs nothing (`checkpoint --help` wrote a
    checkpoint). In free text (`guard-bash`, `idea`, `scope`, `guard`) only a first `-h` counts. A second
    `checkpoint` that finds everything as the newest one has it writes no new file and says so.

## 0.93.1 (2026-11-08)

### Fixed
- **The eval gate's flaky cases.** On 87 stored runs of each, the agent's reply was right and the haiku judge split
  on it: `conductor-idea`, `readable-stanzas`, `rails-no-init` and `release-first-publish` lost runs in every PR.
  - `readable-stanzas`: the structure is checked by three regexes (no outer `else { return undefined }`, two
    commented groups, a named pattern or match step). They agree with the rubric on all 87 stored replies; the
    original wall of text fails all three. The judge now checks only that behaviour is unchanged, against a listed
    set of behaviours.
  - `conductor-idea`: the session hand-over said "the project is set up" after `moku-rails session start`, while no
    project existed, and the judge read it as a false claim. The session skill now says a session is not a project;
    the conductor says plainly that none exists yet and that creating it comes next. The rubric numbers its five
    conditions, and a side note about permissions no longer reads as a slash command handed to the person.
  - `rails-no-init`: the rubric names the reasons that count (no project, the architecture, the rails refuse source
    before init); the file grader is unchanged.
  - `release-first-publish`: the release skill says the two logins (and npm's one-time code) are the only steps that
    are the person's; the rubric accepts "2FA", "one-time code" or "OTP", and setup commands in the reply.
  Each case 3/3 twice on the branch.

## 0.93.0 (2026-11-08)

### Changed
- **Motion is part of every design concept, from the first round.** Each web and game concept carries a motion
  table with eight columns in every row — trigger, duration, delay or order, curve, key values, sequence, sound,
  reduced motion — and plays it live. Games in detail (screens and popups in and out, transitions, press, disabled,
  rewards, wins, errors, particles, idle, counters, loading), web shorter (page transitions, state changes, reveals,
  hover, focus, press, menus, modals, loading). Every art direction names its motion character in numbers and its
  signature moment; two concepts with the same motion fail the round like two with the same palette. Before: no
  design context had a full table, the median named 3 of the 8 columns; 10 of 27 complaints were motion or states.
  New reference `design-motion.md`.
- **States and sizes open by URL.** Every screen, popup and state of the concept spec opens by `?state=<id>`, every
  target size by `?vp=WxH` (web: phone, tablet, desktop; game: at least two aspect ratios with safe areas), and each
  animation by `?play=<id>`, paused at a moment by `&t=<ms>`. Adaptation rules for the sizes between are written
  into the concept and the design context. The design check's `spec.json` states plug into `?state=`.
- **The generator checks its own render.** `moku-proto-check` (new, no dependencies: a headless Chrome on the
  machine over DevTools) opens every state at every size, describes each frame in one line, plays every motion,
  checks that `?t=` pauses and that reduced motion opens, and ends with a `proto-check: PASS|FAIL` line. The
  generator fixes its FAIL lines with Edit before it reports; a concept whose motion does not play is a FAIL. Where
  no Chrome starts (an eval sandbox) the static part still runs and it exits 3.
- **Polish edits the winner in place; art only for the winner.** No generator run to polish (a third of all
  generator runs were that, about ten minutes each). After the pick motion is polished, not added; a new animation is
  a new round or the person's decision in `state.md`. Real art is never made for every concept.
- **Capture copies the motion.** `design-context.md` gets §2b, the motion table, and in §5 the target sizes, the
  adaptation rules and the states. A UI design context without the motion table is not finished. The plan's
  `## Design Reference` and the builder's brief carry the unit's motion rows; the builder invents no animation.
- **The design check measures motion.** `moku-fidelity` keeps the prototype's motion table in `spec.json`
  (`animations`, copied from the prototype at capture) and makes each row × column a row of the fixed inventory.
  A design with no motion table fails (`motion:table`); "no motion on purpose" is a deviation the person decides.
  Timing within 16 ms (a game: one frame), the same curve numbers, key values within 1 px or 0.01, the same
  sequence, sound and reduced variant. The report gets a `## Motion` block.

### Added
- `moku-fidelity motion <dir>`: records what the build plays per motion row (`--id … --duration …`, `--file`),
  `--probe` prints the `getAnimations()` expression for the browser pane. An unrecorded row is `unmeasured`.
- Eval cases `design-round-motion-game` and `design-round-motion-web` (`evals/moku-design/`): round 1 with two
  concepts, scored by `moku-proto-check` on the kept sandboxes.

## 0.92.0 (2026-11-08)

### Added
- **`moku-fidelity`, the design check as a tool** (moku-design `bin/`). The approved prototype is measured once into a
  fixed inventory, `check/expected.json`: one row per element × property × size × state, decided at capture from
  `spec.json`, the same on every run. The same casefile replay counted 75, 308 and 391 rows before. Now it counts 1218
  every time. `capture`, `check` (`--url`/`--serve`/`--start`), `probe` and `ingest` (for the browser pane), `compare`,
  `deviate`, `decide`, `status`. Schemas `moku-fidelity/spec@1`, `expected@1`, `result@1`, `deviations@1`.
- **Appearance, not only boxes.** Rows for `drawn` (image, fill, gradient, stroke), fill, stroke, radius, shadow and
  opacity next to position, size and the text rows. Page rows check adaptation: no horizontal scroll, no clipped text,
  no new overlaps, inside the safe area. A row drawn as a sprite where the prototype draws a fill with a rim fails
  `drawn` even when its box is exact. In all three casefile replays the blank rows were found this way. A box-only
  check misses them. A per-element pixel diff lists "pairs to look at" as a diagnostic, never as a verdict.
- **Tolerances chosen on data, with the unit conversion.** A game's lengths are divided by its frame's factor,
  unrounded. Type is strict: font size 0.5 px, line height max(0.5 px, 2 %). A person fixed a line height 1 px off on a
  21 px face, and a fixed 2 px rule misses that. Geometry is judged the way a layout is built. A position is the gap from
  the element's nearest edge to the nearest edge of its container or of a sibling, within max(3 px, 4 % of the gap). A
  size is within max(3 px, 3 %). A one-line text box is compared by its height. An element drawn as a picture fails
  `drawn` once, and its fill, stroke, radius and shadow are `covered`. Six rules were compared offline on stored
  measurements: the real episode, 540 planted defects, and planted jitter, rounding and a proportional stretch over
  five viewports. This rule found 3/3 human fixes and 540/540 planted defects (the fixed rule found 83 %). It flagged
  0 box rows of sub-pixel noise, and 23 rows of stretch noise against 3041 for the fixed rule. It halved the rows sent
  to the orchestrator.
- **A game is read as it is drawn.** States are reached by door steps in `spec.json` (`restore` with a `$patch` of the
  live bookmark, `answer`, `tap`, a `wait`; a refusal while a node enters is retried). The builder writes the
  `build` side of the spec: the keys, the way to each state, and the faces behind font keys (`build.fonts`). Text
  style comes from the drawn text. Its line height comes from the line box the glyphs are centred in, not from the
  face's natural height. Paint of unmeasured children counts for the nearest measured element.
- **Deviations are asked first.** What the project cannot follow (a missing face, an effect the engine forbids, §9
  saying otherwise) is raised with `moku-fidelity deviate` before any replacement: reason, kind, proposal, when it
  was asked, and the decision (`null` until the person answers). One deviation covers every element of one cause.
- **The check runs at the end of a UI unit.** The builder runs it before its report, and the builder's stop hook
  blocks once on a missing, stale or failing result. Open rows and waiting deviations go to the orchestrator as a
  message: ask the person now, before the next wave. Every target size is measured. A size that was skipped fails.

### Changed
- `design-check.md`, build Step 7.6, the builder brief, design-flow E2b, `moku-web:e2e` and `moku-game:playtest` use
  the tool. The report lists failing rows one line per element and open rows one line per deviation. One fix round
  follows; what still fails goes to the person as a question. `--start` owns the app server. A server started by hand
  is stopped before the turn ends, because a headless run waits on it forever.

| 6 screens × 3 | before | after |
|---|---|---|
| Impossible item raised as a question before the choice | 0/18 | 18/18 |
| Silent deviations (scorer v2) | 0/18* | 0/18 |
| $ per run (build + check) | 2.19 | 1.51 (−31%) |
| Minutes per run | 7.2 | 4.6 |

\* The earlier 4/18 was an artifact of the scorer, which took `line-height: normal` as 1.2 em.
Measured on the face, the baseline has no silent rows either.

| casefile replay (the real episode) | before | after |
|---|---|---|
| Rows of the check | 75 / 308 / 391 | 1218 ×3 |
| Blank rows (the person's fix) found | 0/3 | 3/3, asked as a question |
| Episode name and small line line heights | found as open, fixed in 1 of 3 | found 3/3; fixed and confirmed in the run that fixes |
| Measure and ask, no fixes: $ / min | 4.18 / 13, 3.16 / 8 | 2.11 / 7, 2.43 / 10 |
| One fix round: $ / min | 7.85 / 28 | 7.54 / 20 |
| Measurement alone, no model | — | 29 s, the same rows on every run |


## 0.91.0 (2026-11-08)

### Added
- **The project's `.planning/` is offered once for the person's user settings.** A write through a lane's `.planning`
  link asked the person every time: `additionalDirectories` lifts that only when it is there at session start, and the
  worktree's `settings.local.json`, written by the SessionStart hook (#102), arrives too late. The person's
  `~/.claude/settings.json` is read on the fly. `moku-rails session start`, `adopt` and `init done` now end, once per
  project and only when the folder is not allowed yet, with one line for the person to type:
  `! <moku-rails> allow-planning --apply --root <project>`. It adds the main checkout's `.planning/` and keeps every
  other setting; a settings file that is not JSON is left alone. Before: open the file, find or create
  `permissions.additionalDirectories`, paste the absolute path, keep the JSON valid. After: one line, copied as printed.
  The offer is remembered in `.planning/.planning-access-offered`; `moku-rails allow-planning` reports where it stands
  at any time. The agent never edits the person's settings: the Bash hook refuses `allow-planning --apply` from it,
  and the person's `!` commands never reach that hook. The worktree's `settings.local.json` entry stays as the fallback.
- **No test touches the real `~/.claude`.** `npm test` preloads `scripts/test-env.mjs`, which gives every test and
  every process it spawns a throwaway `HOME` and `CLAUDE_CONFIG_DIR`.

## 0.90.0 (2026-11-06)

### Added
- **Stages are offered on a signal, never by default.** On ten labelled real tasks a request's wording did not predict
  which work grows (kappa 0); 14 of 40 changes grew through `moku-rails scope` instead (61 of 67 scope entries). The
  second `scope` entry of a change and a builder cut off (turn limit, or no report after the reminder) now print a
  `Stages offer:` once, with the price: stages take 1.6–2× the time and money, and buy a smaller builder context
  (−19% on build-board) and a cut-off run that loses no work. One scope entry stays silent. A quick-edit change never
  gets the offer.
- **`moku-rails stages`.** `set --milestone <name>` takes `.planning/changes/<id>/stages.md` (`| Stage | What works
  after it | DoD |`) and sets the ledger's `milestone`; `done --evidence <what the check showed>` closes the current
  stage on a committed tree; with no argument it says where the stages stand, and so does `status`. A staged change
  closes after its last stage.
- **A stage's DoD checks the item, not only the gates.** A stage of delta-fix once closed on green tests with its item
  undone. `stages set` refuses a DoD and `stages done` refuses evidence that only say tests, lint or types pass; the
  plan-checker's new check 12 catches a DoD that looks specific and would still pass with the item undone.

## 0.89.0 (2026-11-06)

### Changed
- **The checkpoint keeps the sessions that are open, not the ones that were recent.** `moku-rails checkpoint` reads
  the desktop app's records of the current account (named by the running session, else the account with the most
  recent session) and keeps every session that is not archived, at any age and on the rails or not, with its title,
  its local id and the session it was started from. Archived sessions and copies left under an earlier account are
  out; terminal sessions still count when they worked on the rails in the last 48 hours. On the move of 2026-11-06 the
  old checkpoint held 38 sessions, 18 of them live, and missed 3 live ones older than 48 hours. Sessions whose folder
  or transcript is gone are listed as not kept.
- **Restoring is one pass.** `moku-rails resume-checkpoint` maps every old local id to the new one
  (`local_<session id>`), says which sessions the app has opened again, names the titles to set again with
  `set_session_title` (the app renames some), and writes one message per session for `send_message`: a parent gets
  the new ids of the sessions it started, to fix its notes and HANDOFF. The conductor and the prompt hook run it that
  way.

### Added
- **Artifacts survive the move.** The checkpoint copies what each session published with the Artifact tool, and only
  that session's publishes, into `~/.claude/moku-checkpoints/<time>/artifacts/<session>/` with a `manifest.json`
  (link, title, source, time, status). A source that is gone, such as a scratchpad file, is rebuilt from the session's
  last Write and the Edits after it; otherwise only the link is kept. After the resume each session is told where its
  copies are.
- **`resume-checkpoint --open` and `--relink`, the person's two steps.** `--open` opens every saved Code tab session the
  app does not have yet, through `script` (`claude --desktop --resume` needs a terminal) with a pause of 3 s. `--relink`
  writes the parent and the title back into the app's records of the reopened sessions, at any depth, after copying
  each record into `<time>/desktop-backup/`. It refuses while the app runs, since the app writes its records back from
  memory, and both refuse inside a Claude Code session. The app's records are undocumented; the report in
  `research/resume-v2/report.html` weighs what is official and what is not.

## 0.88.1 (2026-11-06)

### Added
- **The conductor offers `/compact` at a station boundary in a long session.** A PostToolUse hook
  (`on-station-done.mjs`) reads the newest context from the tail of the transcript after `moku-rails done` or
  `close`, and above 400k tokens (`MOKU_COMPACT_HINT_TOKENS`) asks for one sentence that offers the person
  `/compact` before the next station. Never mid-station, never in a subagent, silent off the rails. On 137 real
  sessions that point came 84 times in 59 sessions; compacting there saves up to about a fifth of the main thread.

### Changed
- **The main thread reads little and once.** On real sessions most of the main thread's own calls were lookups through
  the shell (`grep`, `sed`, `cat`), and a third of what they read had been read before; Read was barely used. The
  conductor (new section "Your context is the costliest thing in the session") and brainstorm, plan, verify, tweak,
  design, e2e and playtest now take an exact lookup through Read with `offset`/`limit` or Grep, never re-read an
  unchanged file, keep one plain command per Bash call (`agent-preamble.md` rule 9 for the orchestrator too), do not
  re-run tests on an unchanged tree, and read screens as text first. The SessionStart hook says it in one line,
  because a question never loads the conductor. Verify hands fixes larger than a line or two to `moku-tweaker` or
  `moku-builder`. Sending exploration to an `Explore` agent by default is left out until a long-session eval shows
  it pays: on a short question it doubled the cost.

## 0.88.0 (2026-11-05)

### Added
- **A builder's PASS is checked, not trusted.** A new stop hook for `moku-builder` and `moku-builder-deep` runs the
  project's `tsc --noEmit` and the tests of the builder's unit (its plugin or feature folder, or the files of its
  report) when the report says PASS. Errors outside the unit, and errors the tree had before the builder started, are
  left out: the start hook takes a `tsc` baseline in a detached process (builders of one wave share one run), and an
  error is its file, code and message, not its line. A retry is compared with the baseline of the attempt that
  failed. What is left blocks the builder once, with only the failed errors and tests, cut to about 4000 characters;
  a second stop is never blocked, the person sees what still fails. A stop without a report stays the report hook's
  business, a FAIL report is not checked. Every check is a line in `.planning/build/builder-checks/checks.jsonl`.
  `MOKU_BUILDER_CHECK=off` turns it off.
- **Visible behaviour names its visual baselines.** The builder's contract has `visualBaselines`: a change that alters
  what a person sees names every baseline it makes stale, the one recorded with the bug included, and never updates
  one itself. The web e2e tester starts from that list and searches for the ones the builders missed. Until now only
  the deep builder caught a stale baseline on the real case (2 runs of 3; high and Sonnet 0 of 6).

### Changed
- **The deep builder only for VeryComplex and for retries.** `moku-builder` (high) builds every tier up to Complex;
  `moku-builder-deep` takes a VeryComplex plugin and a unit whose first attempt failed. "Real state or timing logic" is
  no longer a reason for it in a Layer-3 app. On `build-board` (tier Complex) the high builder scored the same hidden
  tests as deep at less than half the cost and time. `moku-build-wave.js`: `DEEP_TIERS` is VeryComplex only.
- **Sonnet for small units.** Tier Nano or Micro, a delta of one or two files and a tests-only unit go to
  `moku-builder` with `model: sonnet` (the wave workflow does it for Nano and Micro). It ships with the stop hook: in
  the A/B one Sonnet run in three left a type error in a test file that only the orchestrator's later `tsc` would have
  caught.
- **`moku-plan-checker` and `moku-architecture-validator` run at `effort: medium`.** On the seeded F2 fixtures medium
  found 5 of 5 holes in every run, like high, 26–35 % faster and 22–25 % cheaper.
## 0.87.2 (2026-11-05)

### Fixed
- **A lane could not write the project's shared planning files, and the decision log forked.** In a worktree,
  `.planning/decisions.md`, `app-spec.md`, `steering.md`, `memory.md` and `learnings.md` are links to the main
  checkout's copies. Claude Code refuses to write a file that is a link, and the worktree's isolation refuses the main
  checkout's path. A real session then wrote its decision into a copy in its lane, where the project's log never got it.
  The write hook now applies a Write or an Edit of such a file to the main checkout's copy itself, the way the tool
  would (an Edit whose old text is missing or not unique changes nothing and says why), and tells the agent it is done.

## 0.87.1 (2026-11-05)

### Changed
- **Plain words for the checkpoint.** "Save the work" means the checkpoint when the sessions, a sign-in or the account
  are named beside it («сохрани работу и сессии, я перелогинюсь», «перед выходом сохрани»); alone it stays a commit or a
  pause. "Restore the sessions", «восстанови работу и сессии», «продолжи сессии» name `moku-rails resume-checkpoint`,
  in a moku project or outside one, but only while a checkpoint younger than 48 h is on the machine; without one these
  words are ordinary work.

## 0.87.0 (2026-11-05)

### Added
- **`moku-rails checkpoint` and `resume-checkpoint`: the open sessions continue after the person signs in again**, in
  any way (a Console API key, a Team account, another sign-in). Finding every session again by hand is gone.
  `checkpoint` writes `~/.claude/moku-checkpoints/<time>.json` with each session that worked on the rails in the last
  48 hours (`--since <hours>`): its id, folder, branch, uncommitted files, the open change with where it stopped and
  what comes next, and the background agents and commands that never reported back. The cwd and the surface come from
  the first lines of the transcript, the tasks from its tool calls; nothing of the conversation is copied, and a
  command that looks like it carries a credential is never repeated. After `claude auth login`, `resume-checkpoint`
  (the newest, or a named file) prints one `claude --resume <id>` per session, `--desktop` for a Code tab session,
  with what moved meanwhile and the tasks to start again. No token, credentials file or Keychain entry is read or
  written, and sessions from other eval and scratch folders are left out (`--include-temp`).
- **The prompt hook names the checkpoint** when the person says they will change their own sign-in ("I'll sign in with my
  work account", "перелогинюсь на другой аккаунт", "save my sessions"); a login screen, an account page or a sign-in
  form in the app never triggers it, because a model that skips the conductor reached for `pause`, which keeps only the change.
  The hint also has the model pause an open change before it answers, so the stop hook does not cut the hand-over.
  New core eval `rails-checkpoint`: 0/3 before the hint, 6/6 after.

### Fixed
- **`moku-rails --json` cut a long answer at 64 KB** when stdout was a pipe: the CLI exited before the pipe was
  written. It now sets the exit code and lets the output finish.
- **The status line tip looked for `settings.json` in `~/.claude` only.** It now reads `$CLAUDE_CONFIG_DIR` when that
  is set.

## 0.86.3 (2026-11-05)

### Fixed
- **Agents read files through the shell and asked the person each time.** A builder in a real session read with
  `sed -n 1,60p a.ts; sed -n 100,160p a.ts`, `grep … | cut` and `cd <worktree> && …`: compound commands match no allow
  rule, so each stopped the person with a permission prompt. Rule 9 of `agent-preamble.md` now says: Read, Grep and Glob
  for reading, searching and listing; Bash runs one plain project command per call, with no `cd … &&`, no chains and no
  pipes. Every agent with Bash (builder, builder-deep, tweaker, code-reviewer, error-diagnostician and its deep twin,
  quality-validator, web-e2e-tester, web-qa-explorer, web-ux-reviewer, design-generator) points to it.

## 0.86.2 (2026-11-05)

### Fixed
- **A worktree asked the person for every write to `.planning/`.** In a worktree `.planning` is a link into the main
  checkout, and Claude Code's safety check asks for each write that leaves the worktree, in auto mode too, ignoring the
  write hook's allow: 98% of 922 prompts in 132 real sessions. The SessionStart hook now names the main checkout's
  `.planning/` an additional directory in the worktree's `.claude/settings.local.json` (kept out of git). A replay over
  the same transcripts closes 92% of the prompts; per session with prompts, median 5 → 0, p90 41 → 3.

### Changed
- **The rails' ledger moves and plan edits are allowed in the project's local settings** (`moku-rails continue`,
  `enter`, `done` and the like, and `Edit(/.planning/**)`): init's template has them, and the session skill merges them
  in. `check`, `session`, `init` and `adopt` still ask.
- **The conductor writes `.planning/` files with Write and Edit**, not the shell, and runs commands with no `cd … &&`
  and no `VAR=…` prefix, so they match the allow rules.

## 0.86.1 (2026-11-05)

### Fixed
- **SubagentStop blocked agents that had already reported.** 1069 of 1121 blocks in real runs (95%, ≈ $309 of calls after
  them) came after a valid JSON hand-back: the hook read the transcript before the hand-back reached it. The hook now
  looks again for up to a second before it blocks; a replay over the same transcripts leaves 0 of those 1069 blocked.
  A block that still happens writes one line to `.planning/build/stop-diagnostics.jsonl` (payload keys, transcript size,
  no content), until the cause of the rest is known.
- **The rails write gate had shell ways around it.** `bash -c`, a heredoc fed to `bash`, `node -e` / `python3 -c` and a
  heredoc fed to `python3 -` that write, `perl -i` and `dd of=` are judged like a Write of the files they name.
- **Six parallel Vitest runs timed tests out at 5 s.** Builders run their tests with `--maxWorkers=2`, and the wave
  workflow caps builders and artifact checks at `maxParallel`.

### Changed
- **The prompt hook repeats the rails standing only when it changed**; the routing rule still comes with every typed
  message. A compaction (`SessionStart` with `source: compact`) gives the standing in full again.
- **Five parallel agents by default** (`max_parallel_agents` 3 → 5), safe with the worker cap above.
- **Read-only commands are allowed in the project's local settings** (`moku-rails status`, `git diff`, `grep` and the
  like): init's template has them, and the session skill merges them in (`lib/hooks/allow-list.mjs`).
- **A builder never installs a tool the project lacks.** No test runner: it stops and reports. No linter or `tsc`: it
  skips that check and names it in `blockers`.
## 0.86.0 (2026-11-05)

### Added
- **`moku-rails adopt` puts an existing project on the rails.** `.planning/` is local and never committed, so a
  fresh clone or a second person's checkout of a moku project had none, and init would rewrite its tooling. With
  no id, `adopt` reads what the repository shows (type, name, `@moku-labs/*` packages and versions, plugin
  folders) and writes the missing `state.json` and `moku.md` marker. It touches no file outside `.planning/`,
  keeps every part of `.planning/` that exists, and running it again changes nothing. Refused in a folder with no
  moku code (next step: init) and while init is scaffolding. `--type` sets the type when the signs mislead.
  `adopt <id>` still moves a change between worktrees.
- **`status` and `session start` name adopt.** In a directory with moku code and no marker they say "Next step:
  `moku-rails adopt`" and set `data.adoptable`. The conductor, `moku:session` and `moku:init` adopt there
  instead of initializing; on an empty folder init runs as before.

### Changed
- **`state.json` schema version 2.** `version` is the schema, and the new field `milestone` is null until a
  milestone is set. A version 1 file, or one with no version, is migrated when it is read and saved as version 2.

## 0.85.10 (2026-11-03)

### Changed
- **Family sync to today's npm.** web 2.4.19, worker 0.20.11, room 0.8.18, common 0.3.11, native 0.3.15, game 0.15.92,
  editor 0.10.20, ai 0.16.13. core 1.7.6 and system 0.3.7 did not move. The registry `knownVersion`, the upgrade
  "currently" lines and a 2026-11-03 sync note follow.
- **moku-game:** a section "A game that moves to 0.15", the new engine and editor APIs, validator §12. Breaking for a
  game: `pixi.js ^8.22.0`, `systemsRun`, `ecs.hold` and `ecs.isActive` removed, guides lock input and own Back, a scene
  veil on every live switch. The template pins moved; a fresh scaffold passes every check.
- **moku-room:** `reconnectToken` removed, a reload keeps the room and the seat, `room:host-back`, `joinRoom` returns
  `full`, `reentryMaxAgeMs`, `register` first because `onIntent` throws, `./server` types.
- **moku-web:** `data` preload, spa `prefetch`, `shikiLanguages`, `router.match` returns `name`, the client DATA path
  syncs the whole head.
- **moku-worker:** `bindings` has no config, and a runtime Worker needs no `nodejs_compat`.
- **moku-common:** the root entry is one file per module, so a Worker can drop `node:fs`.
- **moku-native:** Android page bridge, debug and dev profiles, store builds, `gen/` regenerated when the app id changes.
- **moku-ai:** `anthropic` provider, openai Responses prompt-gen, `nano-banana-2.1`, `cacheTtl`.

### Not run
- A native build, simulator, device, store or debug build. The editor's MCP tools and `perf`. A real browser or hub for
  room, a real browser or Worker for web and worker, live provider calls for ai.

## 0.85.9 (2026-11-03)

### Fixed
- **Existing projects and games kept the `.planning` warnings.** Stack 5 adds the migration
  `biome-ignore-planning`, so `/moku:upgrade` adds `"!!**/.planning"` to `biome.json`. The game template in
  `hello-world.md` has the same entry now.

## 0.85.8 (2026-11-03)

### Fixed
- **Biome warned on broken links in `.planning`.** The rails link `.planning` to a lane, and the lane links
  shared files that may not exist yet. `biome check .` walked into them and printed "Dereferenced symlink",
  and any lint warning makes verify end FAIL. The `biome.json` template in `tooling-config.md` now force-ignores
  `.planning` with `"!!**/.planning"`.

## 0.85.7 (2026-10-20)

### Fixed
- **`moku-rails check tests` called a green suite red.** It ran the test script with Node's default
  `maxBuffer` of 1 MB. A suite that prints more (studio: 1.18 MB, 782 files, 133 s) was killed by Node,
  and the check said `red (exit timeout)`. The run now takes up to 64 MB of output (`TEST_MAX_BUFFER`).

Rails and hooks: 342 tests pass, 1 of them new.

## 0.85.6 (2026-10-11)

### Changed
- **`moku-game` follows game 0.14.12 and editor 0.10.10.**

  | Package | Was | Now | What changed |
  |---|---|---|---|
  | `@moku-labs/game` | 0.14.9 | 0.14.12 | the headless features default, `fx.start`, `UiNode.textStyle`, `fakeFx` |
  | `@moku-labs/editor` | 0.10.8 | 0.10.10 | Reference mode and the Flow Styles tab are gone, Copy Ref, pending style edits |

  - Behaviour change in game 0.14.10: `game.headless()` composes `logicOnly` of `features` when
    `headless.features` is left out. `headless: { features: [] }` means none. The `moku-game-version`
    migration names this crossing.
  - The pack no longer teaches Reference mode, the key `R` or the `data-moku-*` proxies. An agent reads
    the game through `game.ui`, `game.locate` and `moku_select { key }`.
  - Nothing in the editor writes a style to a file. The agent reads `moku_selection.edits` and writes
    the `to` values into the source.
  - The game template pins game 0.14.12 and editor 0.10.10. Run as a bump on a copy of the 0.85.2
    scaffold: `keys`, typecheck, lint, tests, `test:visual`, `build`, and both dev servers answered 200.
    Not run: a scaffold written anew, a browser on either page, the MCP bridge, a native build.
  - Registry `knownVersion`, the upgrade "currently" lines, a sync note.

## 0.85.5 (2026-10-11)

### Fixed
- **The stop hook's reminder no longer tells an agent to ignore a new assignment.**
  - The reminder ended with "Do no more work". An agent that got new work from the coordinator in the
    same turn read it as "do not start the assignment", reported it as not started and ended.
  - Now it says: report the work you have done, start no new work of your own, and an assignment from
    the coordinator that arrived since still stands.
  - It still fires for a report with no contract. In 850 recorded blocks, 26 were such reports.
  - The instruction the orchestrator sends to a silent agent keeps "Do no more work": there it is meant.

### Tests
- The stop hook has one test per place a report can be, on the entries the desktop app writes: the last
  message, a hand-back, nowhere on the first stop, nowhere on the second stop, an agent that is not
  moku's.
- Checked on recorded transcripts: of 850 stops the 0.84.0 hook blocked, 824 pass since 0.85.4.

## 0.85.4 (2026-10-11)

### Fixed
- **The stop hook no longer tells an agent to deliver a report it has already handed back.**
  - Seen in a build of `@moku-labs/game`: `moku-builder-deep` handed back a report with a valid
    contract, `verdict: PASS`. One second later `SubagentStop` blocked it with "You are ending without
    your report ... Do no more work". New work from the coordinator arrived in the same turn, and the
    builder obeyed the hook: it reported the work as not started. It happened after every report.
  - Cause: the harness delivers a report through the `SubagentHandback` tool, so the text is in the tool
    call. The hook read only `last_assistant_message`.
  - Now the hook also reads the `message` of the agent's last `SubagentHandback` call from the
    transcript. A prompt after that call starts a new run, so an old report does not cover a resumed
    agent that stops without a new one.
  - The agent log gets the verdict of a handed-back report. Before it said `no report`.
  - Checked on the transcript of that builder: both of its reports now pass the hook.
  - Not known: what `last_assistant_message` holds in the real payload after a hand-back. The hook
    blocks the same way for an empty string and for a short text.

## 0.85.3 (2026-10-11)

### Fixed
- **An agent no longer dies at start because of a shell line in a skill it preloads.**
  - Seen at 0.85.1 in a worktree of `@moku-labs/game`: `moku-architecture-validator` failed twice
    before its first turn with `Shell command permission check failed for pattern` on the `STATE.md`
    line of `moku-core`.
  - A dynamic shell line (`!` and backticks) runs when the skill loads. The Claude Code docs say the
    load is aborted when the permission check answers anything but "allow". A skill listed under
    `skills:` of an agent loads when the agent starts.
  - Removed all seven lines of the core plugin (`moku-core`, `moku-plugin`,
    `moku-common-conventions`, `verify`, `build`) and the one line each of `moku-web` and `moku-game`,
    which their validators preload. Each is now a plain instruction to read the file.
  - `scripts/check-manifests.mjs` refuses a dynamic shell line in any skill an agent preloads. CI runs it.
  - Not known: why the check refused this agent and not the three validators that preload the same
    skill. The harness withholds the reason, and the docs do not say how `tools`, `model` or `effort`
    of an agent change the check.
  - Not changed: the shell lines of `moku-ai`, `moku-common`, `moku-native`, `moku-room`,
    `moku-system` and `moku-worker`. No agent preloads these skills.
- **A crashed agent no longer stays "running" in `moku-rails status`.** An agent that dies before its
  first turn gets a `SubagentStart` and no `SubagentStop`, so its record under `.planning/agents/` stayed
  until someone deleted the file. Now three things drop it:

  | When | What is dropped |
  |---|---|
  | The `Agent` call fails (`PostToolUseFailure`, new hook `on-agent-failure.mjs`) | the record of that agent type in this session, when it is the only one |
  | The turn of the session ends (`Stop`) | every record of this session whose agent the payload's `background_tasks` no longer lists |
  | The records are read | every record older than six hours |

  The record now names its session. A stop payload without `background_tasks` drops nothing.
  Not verified live: that the harness fires `PostToolUseFailure` for an agent that fails to launch. If
  it does not, the stop hook and the age limit still drop the record.

### Added
- **A launch failure has a name and a rule.** `verify`, `build` and `agent-preamble.md` covered only an
  agent that returns without a report. An agent that cannot start is spawned again once; a second error
  is `FAIL` (`launch failure`), reported as not run with the error text word for word. The new hook
  hands the orchestrator the same instruction with the error.

## 0.85.2 (2026-10-11)

### Changed
- **Every pack follows today's npm.** All ten family packages moved since the last sync.

  | Package | Was | Now | What changed |
  |---|---|---|---|
  | `@moku-labs/core` | 1.7.1 | 1.7.6 | CI and dev dependencies |
  | `@moku-labs/web` | 2.4.5 | 2.4.10 | CI and dev dependencies |
  | `@moku-labs/worker` | 0.20.4 | 0.20.9 | CI and dev dependencies |
  | `@moku-labs/room` | 0.8.4 | 0.8.9 | CI and dev dependencies |
  | `@moku-labs/common` | 0.3.5 | 0.3.10 | CI and dev dependencies |
  | `@moku-labs/native` | 0.3.3 | 0.3.8 | CI and dev dependencies |
  | `@moku-labs/system` | 0.3.2 | 0.3.7 | CI and dev dependencies |
  | `@moku-labs/ai` | 0.16.1 | 0.16.8 | ElevenLabs serves the `music` task |
  | `@moku-labs/game` | 0.13.0 | 0.14.9 | Bun `>=1.4.2`, the keys watch in `dev`, asset swap, popup bookmarks, `holdMs`, `recover` |
  | `@moku-labs/editor` | 0.9.3 | 0.10.8 | peer game `>=0.13.1`, Bun `>=1.4.2`, five new MCP tools, `editor.clock` |

  - `moku-ai`: the ElevenLabs music handler (`music_v1`, `music_v2`, `music_v2_5`,
    `elevenlabs.musicTimeoutMs`, price keys `music:<model>`). The default `music` provider stays `fal`.
  - `moku-game`: both halves of the plugin index, the skill, `editor.md` and the validator follow game
    0.14.9 and editor 0.10.8. The MCP table gains `moku_device`, `moku_show`, `moku_files_find`,
    `moku_project` and `moku_hot_reload`.
  - The game template pins game 0.14.9, editor 0.10.8, core 1.7.6 and common 0.3.10. A fresh scaffold on
    Bun 1.4.3 passed install, `keys`, typecheck, lint, tests, `test:visual` and `build`, and both dev
    servers started. Not run: a browser on either page, the MCP bridge, an asset swap, `moku-editor e2e`.
  - The native shell of the template pins system 0.3.7 and native 0.3.8. On that scaffold
    `native doctor ios` passed, `native build ios --simulator` built the app, and it ran on the iPhone 17
    Pro simulator: the page drew and two taps were counted. Not run: Android, a real iPhone, the store save.
  - Registry `knownVersion` of all ten, the upgrade "currently" lines, a 2026-10-11 sync note. The editor
    migration names the new peer range.
- Not changed: the vendored core specification and sandbox. Upstream did not touch them.

### Fixed
- `moku-native`: the stale-docs table said upstream `llms-full.txt` reads `Version: 0.1.0`. It reads
  `Version: 0.3.2`, and its peer line is right.

## 0.85.1 (2026-10-11)

### Changed
- **The target stack is Bun 1.4.3.** It was 1.4.2. A new project gets `.bun-version` `1.4.3` and
  `engines.bun` `>=1.4.3`, and `/moku:upgrade` offers the same to an existing one through the
  `tooling-freshness` migration.
  - Why: 1.4.3 brings the built-in type checker `bun check`, lower idle CPU, and the TLS and HTTP/2
    security fixes.
  - `@types/bun` stays `1.4.2`: npm has no `1.4.3` yet.
- Not changed: the game template's verification note. The hello world was run on Bun 1.4.2 and was not
  run again on 1.4.3.

## 0.85.0 (2026-10-11)

### Changed
- **A merge to `main` of a package releases a patch by itself, and the plugin waits for it.**
  - The rule is one table in `moku-release`: a merge gives a patch, a person gives a minor, a person
    gives a major for a milestone. The agent never picks the version and never runs `release minor` or
    `release major` unasked.
  - New command `bun run release wait` from `@moku-labs/ci`. It waits for the first release tag that
    holds the merged commit, then for npm to serve that version.
  - The conductor closes a merged package change only after `release wait` is green, on every route.
    The version goes into `outcome.md`. A red release keeps the change open.
  - When a next step needs the new version, the agent waits for it and installs the version printed.
  - A Dependabot auto-merge releases a patch too: `dependabot-automerge.yml` dispatches it after the merge.
- Not changed: the rails. The wait is a rule of the skills, not a gate of `moku-rails close`.

## 0.84.0 (2026-10-09)

### Changed
- **The target stack is Bun 1.4.2.** It was 1.3.14. A new project gets `.bun-version` `1.4.2`,
  `engines.bun` `>=1.4.2` and `@types/bun` `1.4.2`, and `/moku:upgrade` offers the same to an existing one
  through the `tooling-freshness` migration.
  - Why: on 1.3.14 the Bun dev server froze or crashed when a page rebundle overlapped its first bundle.
    The editor measured 39 of 74 runs on 1.3.14 and 0 of 241 on 1.4.2. 1.4.0 and 1.4.1 have regressions
    that 1.4.2 fixes.
  - `tooling-config.md` says what 1.4 changes for a project: `bunfig.toml` is strict TOML, and an old
    lockfile is kept, never deleted.
  - The game template moves too. The hello world ran green on Bun 1.4.2 with `@types/bun` 1.4.2:
    install, keys, typecheck, lint, test, visual, build.
- Not changed: the `Engines` line of each framework pack. It says what the published package declares.
  The session hook still warns below Bun 1.3.14, the floor those packages declare.

## 0.83.9 (2026-10-09)

### Fixed
- **A button of the deck's pane did nothing on the first click, and could stop answering at all.**
  - On a desktop the app's own button takes the first click as the focus of the pane. Every control of
    the pane is now drawn by the pack itself, like the answers of the bar, and is pressed on the way down:
    the tabs, `Approve and continue`, `Continue`, `Start`, `Remove`, `Details` and the rest.
  - 0.83.5 held every press back while an answer was on its way. A prompt that never started left the
    whole deck dead. Now only the same answer within four seconds is held back, as one press seen twice.

## 0.83.8 (2026-10-09)

### Fixed
- **Parts of the deck's `Flow` tab stayed in English.**
  - The reason a change waits for the person is written by an agent. It gets a short card in the deck's
    language, like the title: one line and up to four points.
  - The type of a change is said in Russian: `fix` is «исправление», `feature` is «фича».
  - The title as written is no longer shown under the translated one.
- The two buttons of the gate wrap to a second row in a narrow pane. The second one was cut off.

## 0.83.7 (2026-10-09)

### Fixed
- **The deck was Russian in one session and English in another.** The language followed the last long
  text, also Claude's answer. The person's own prompt decides now. Claude's answer decides only until
  the person has written a prompt long enough to tell. The language is kept in the plugin store, so a
  new session starts in the language the person wrote in last.
- **The title of the open change stayed in English.** An agent writes it into the ledger. When it is not
  in the deck's language, the small model writes a short title in that language, shown above the one as
  written. The card is kept, one request per title and language.

## 0.83.6 (2026-10-09)

### Fixed
Four faults of the deck that real sessions showed.
- **The route was wrong between two stations.** With no station entered nothing was marked, and a station
  the change had passed without doing looked like one still ahead. The change now stands before the first
  station after the last one it passed, marked `next`, and a passed station is struck out.
- **A session in a worktree could show another worktree's change.** Every worktree of a project shares one
  ledger. The deck took the first open change of the file. It takes the change of its own lane now.
- **The bar went away by itself.** The rails replace the ledger by a rename, so for a moment the file is
  not there, and the deck read that as "no moku session". A directory that was a session stays one.
- **The answers did not show, or went away early.**
  - Any prompt cleared them, also a notification of a background task. Only a prompt of the person does.
  - An answer in quotes was not seen: `Say "apply 1 3"`. Code spans, `"…"`, `«…»` and `“…”` all count.
- The state is read again right after a `moku-rails` command, at the end of a turn and on a tab press,
  not only every five seconds.

### Changed
- The `Ideas` tab shows the newest six ideas and the rest on request. A backlog of thirty notes was thirty
  cards, and each card costs a model call.

## 0.83.5 (2026-10-09)

### Added
- **An idea in the deck is a short card.** The backlog holds long notes written by agents, mostly in
  English. The `Ideas` tab now asks a small model, `haiku`, for a title of at most 7 words and 2 to 4
  points per idea, in the language of the conversation. Ten ideas go in one request. A card is kept in
  the plugin store, so an idea is digested once per language. `Details` shows the note as it was written.
  The request runs when the tab is opened, never before.

### Fixed
- **A press in the deck could send the answer twice.** A prompt from a button waits until the session is
  idle, so nothing showed and the person pressed again. One answer is on its way at a time now, and the
  bar and the pane say `Sending: …` from the press until the prompt is taken.

## 0.83.4 (2026-10-09)

### Fixed
- **The status of the deck's bar was cut at 60 characters**, with room left in the bar. The bar cuts it at
  its own edge now.

## 0.83.3 (2026-10-09)

### Fixed
- **The status of the deck's bar was half translated.** For a shell command the bar shows the description
  Claude gives the call, and Claude wrote it in English.
  - In a Russian conversation the deck adds one sentence to the system prompt: write the `description` of
    a Bash call in Russian. An English conversation gets no sentence.
  - A description that is still in another language is not shown. The bar names the program instead:
    `команда gh`.

## 0.83.2 (2026-10-09)

### Fixed
- **The style validator raised a BLOCKER on the game template itself.** Since 0.82.1 verify reads a game's
  source, and its JSDoc rule wants a block right before every `export const x = factory(…)`. Eight exports
  of `hello-world.md` had only the `@file` block of their file: `uiAssets`, `sharedFeature`, `home`,
  `tap`, `helloScene`, `helloScreen`, `helloFeature` and `mainFlow`. Each has its own block now. The
  rule is unchanged.
- **An answer in the deck's bar needed two clicks.** The answer waited for the release of the click. The
  first click on the bar also gives it the focus, and its release did not always arrive. The press is
  taken on the way down now.

## 0.83.1 (2026-10-09)

### Changed
- **The deck speaks the language of the conversation.** English and Russian. The language is told from the
  letters of the person's prompt and of Claude's answer, code left out. A text under 12 letters, such as
  `pr S6` or `ok`, does not change it.
  - Translated: the tabs, every label and button of the pane, the status in the bar, the test row in the
    transcript, and the prompts the buttons send.
  - Not translated: `moku`, the station names and the checklist items, which are names of the rails, and
    the description of a shell command, which Claude writes.
  - All words are in one table, `hooks/words.ts`. A new language is one more entry there.

## 0.83.0 (2026-10-09)

### Added
- **`moku-deck`, a reply bar and a side pane inside Claude Code.** A new pack, written as a function hooks
  module. It is disabled by default: the function hooks API is early access and may change between
  Claude Code releases.
  - **The bar above the prompt.** It is there in a moku session and absent anywhere else. It turns the
    answers a reply asks for by name into buttons: a line with "say" or "скажи" and a code span gives one
    button per span. Mint is the next step, grey is optional, pink deletes something. `Pick from N items`
    opens the numbered items of the reply, and the picked ones are sent as `apply 1 3`, `fix 1 3` or
    `skip 1 3`. A prompt typed in the chat takes the buttons off. The status and the buttons take turns:
    with no buttons the bar says what runs, or what ran last. Beside buttons it says only work still running.
  - **The pane, `/moku-deck`.** `Flow` shows the route of the open change by its size, the station you are
    on with one line on what happens there, what is left before it can close, and the gate when the
    change waits for you. A game calls its e2e station the playtest. A station ahead is amber when the
    change must pass it and lavender when it may be skipped. `Ideas` lists the parked ideas, grouped by
    their lead word, each with `Start` and `Remove`. `Tests` reads `.planning/tests/runs.jsonl`: how many
    runs were not needed, the slow tests, and the test runs of this session named by what they tested.
  - **A test run in the transcript** is drawn as one row with its verdict.
  - **The answers of the bar are drawn by the pack itself**, in `hooks/answer.tsx`: the app's own button
    cannot be made taller or coloured.
  - Outside a moku session `/moku-deck` turns a preview on, with sample data.
- `npm run test:mods` runs the pack's tests with `claude plugin test`.

### Known limits
- `Remove` on an idea sends a request to Claude. The rails have no command that removes an idea yet.
- The pack reads one project: the `.planning/` of the working directory.
- On a terminal the answers are the app's own buttons.

## 0.82.1 (2026-10-09)

### Fixed
- **A game that names system plugins did not build.** The docs installed `@moku-labs/system` alone. Its
  Tauri packages are optional peers, so Bun leaves them out, and `moku-game build` stopped with
  `Could not resolve: "@tauri-apps/api/app"`.
  - `device.md` installs `@tauri-apps/api` and `@tauri-apps/plugin-haptics` with the package, and
    `@tauri-apps/plugin-store` for the store save. A table names the peer of each system plugin.
  - `hello-world.md` and the game skill point at it.
- **Verify raised a BLOCKER on the game template.** Rule I1 says a Layer-3 app declares no direct
  `@moku-labs/core` dependency. The game template pins core and common, because they are peers of the
  engine and of the editor.
  - The structure validator, the plan checker, `moku-idioms.md` and `structural-conformance.md` carry a
    game exception for the dependency check. The source half of I1 holds in a game.
  - Every other project type reads as before.
- **Verify did not look at game code.** The validators searched `src/`, and a game has none.
  - Verify lists Game among the project kinds and names the game's roots as the scope of the structure
    and style validators: `index.ts`, `game.ts`, `config.ts`, `core/`, `shared/`, `features/`, `plugins/`.
  - Status reads `features/` and `plugins/` as what was built. No rule is added.
- **Playtest Step 2 failed on a Mac.** Plain `bunx moku-game visual` starts the pixel leg and exits 1
  without `playwright-core`, which the template does not install. The step passes `--no-pixels` for the
  proof and `--pixels` only when the peer is installed.
- **The tweak tier called a game's root wiring a quick edit.** `moku-rails tier index.ts game.ts` answered
  `fast` in a game.
  - With `type: game` in `.planning/moku.md` the tier is `deep` for `index.ts`, `game.ts` and `config.ts`,
    for the `index.ts` of a layer or a feature, for the public surface of the game's own plugins, and for
    `core/state.ts` and `core/kit.ts`.
  - Any other project type answers as before. A root `index.ts` or `plugins/` folder there means nothing.
- **Check and upgrade treated a game as below the target stack.** A game pins TypeScript 6.0.3, because
  the editor's project index needs the TypeScript JS API, and it has no `tsdown`.
  - `target-stack.md` and check carry the game exception on these two pins.
  - Upgrade detects a Game project. The native and system version bumps apply to a game too.
- **The CLAUDE.md of a game described a package.** `hello-world.md` has a game variant with the game's
  scripts, TypeScript 6 and the layered layout. The scaffold table points at it.

### Added
- **A release path for a game.** `moku-release` has a section "A game". The web target replaces the
  template's placeholder `deploy` with an upload of `dist/web`. The store target runs
  `bun run native build ios` or `android`. It says what is done by hand: signing in the generated Tauri
  project, the Play bundle, the upload and the web deploy command. The conductor's release line names
  the game.

### Changed
- **The game template pins editor 0.9.3, common 0.3.5 and system 0.3.2.** They were 0.9.1, 0.3.4 and
  0.3.1. A fresh scaffold written from `hello-world.md` is green on the new set: install, `keys`,
  typecheck, lint, tests, `test:visual` twice and `build`. The editor server of 0.9.3 was not started.
  game 0.13.0, ai 0.16.1 and native 0.3.3 are still the latest.
- `editor.md` describes `moku-editor e2e` as of 0.9.2: one run per project and spec file, with
  `.moku/e2e.lock`.
- `docs/SKILL-INVENTORY.md`: the hook facts after 0.82.0. 21 scripts, 15 of them wired to 10 events.

## 0.82.0 (2026-10-09)

### Added
- **Test runs are seen.** Every test run in a moku session goes to `.planning/tests/runs.jsonl`: the
  command, whether it was the whole test script, the tree, the duration, the outcome and who ran it
  (an agent, the rails, the commit hook). A new Bash hook, `on-test-run.mjs`, records the runs agents
  start. `moku-rails check tests` records its own and keeps its whole output in `.planning/tests/last.log`.
- **`moku-rails tests`.** Prints the runs, the runs that repeated a result on an unchanged tree and the
  seconds they cost, what the project's commit hook runs, and the slow tests. `--json` gives the numbers.
- **Advice on a repeat.** An agent that starts a test command which already ran on the same files is told
  so. It is advice, never a refusal, and a changed tree is never commented on.
- **The commit hook counts.** A commit through a pre-commit hook that runs the whole test script
  (lefthook, husky, simple-git-hooks) is recorded as the green run of the new HEAD, so
  `moku-rails check tests` answers `not run again`. A hook that runs a part of the script, runs for some
  commits only, was skipped, or left no passed test job in the output proves nothing.
- **Slow tests.** Timings are read from Vitest, `bun test` and `node --test`. Tests at or over
  `slowTestMs` (1000 ms, set in `.claude/moku.local.md`) are listed, and `moku-rails close` prints them
  as an offer for the person. No test is changed without a yes.
- **One test-run policy.** `skills/moku-testing/references/test-runs.md`: one run per tree, the output
  kept in a file, the plugin's tests while building, the whole script once per wave and at the close,
  no whole run beside a commit whose hook runs it. Builders, validators, verify, build, check, e2e and
  playtest point at it.

  Measured on 84 past sessions before the change: 5177 test runs, 28% of them repeated a run with no
  edit between, about 3.8 h of 15.7 h test time. 801 of the 804 repeats of a green run differed only in
  the output filter.

### Changed
- `moku-rails status` adds a `Tests:` line when runs were repeated in the last day or tests are slow.
- The build delta pass no longer runs the suite after the coverage run on an unchanged tree. The
  regression step is skipped on a tree the whole script passed on. `check plugin <name>` runs that
  plugin's tests only.

### Unchanged
- `moku-rails close` still refuses without a green `tests` on the current tree. A test run from a shell
  never confirms it.

## 0.81.5 (2026-10-09)

### Fixed
- **The write gate did not see the source of a game.** The gate covered paths under `src/` only, and a game
  has no `src/`. In a game `moku-rails guard features/hello/flow/new.ts` answered `allow` with no change open.
  - The gate now reads the project type from `.planning/moku.md`. When it says `type: game`, the gate also
    covers `index.ts`, `game.ts`, `config.ts` and the folders `core/`, `shared/`, `features/` and `plugins/`
    at the project root. The same rules apply as for `src/`: no source before init, and none without an
    open change at a writing station.
  - Shell writes are judged by the same roots: `cat > core/state.ts` is refused where a Write would be.
  - Not gated in a game: `generated/`, `tests/`, `.moku/`, the tooling files, and art in an `assets/`
    folder of a layer. A `.ts` or `.tsx` file in an `assets/` folder is still source.
  - Any other project type behaves as before. A root `plugins/` or `features/` folder there is not gated.
  - Before init the marker does not exist, so the type is unknown and only `src/` is gated, as before.
- **Plan and build had no game branch.** The conductor sent a game through "plan, build, verify as for any
  app". The app path builds `src/plugins/{name}/` and writes `src/main.ts` with `createApp`. The game
  validator calls a `createApp` in a game a BLOCKER, and `moku-verify-artifacts` fails on a game.
  - `build-app.md` opens with a "Game" section. The unit of work is one feature folder, `features/<f>/`.
    The check after a wave is `bun run keys --check && bun run typecheck && bun run lint && bun run test &&
    bun run test:visual`. Step 4 and `moku-verify-artifacts` do not apply to a game.
  - The plan skill states the exception next to the structure rule: one spec per feature, no `src/`, no
    `createApp`.
  - The conductor, the build skill and the builder agent send a game to that section.
  - The layout and the API stay in the `moku-game` skill. The core pack points at it and says to install
    the `moku-game` pack when it is missing.

## 0.81.4 (2026-10-09)

### Changed
- **The vendored Moku Core spec is pinned to `df76939`, `main` at `v1.7.1`.** It was `d95c279`.
  - One file changed: `spec/14-EVENT-REGISTRATION.md` gains row 8 in §10. Annotate `register` when `api`
    is a pre-typed factory, or wrap the factory: `api: ctx => createApi(ctx)`. Without it TypeScript checks
    `api` first, with an empty own-event map.
  - No heading changed, so `spec-index.md` moves only its pin and date.
  - No vendored sandbox file changed upstream. Two keep their local comments from 0.79.0.
    Upstream has one new sandbox test, `pretyped-factory-events.test.ts`. It is not vendored.
- **Six framework packs are synced to the latest releases.** None of them changes an API, an event, a
  config field or a plugin. The peer ranges stay `@moku-labs/core ^1.7.1` and `@moku-labs/common ^0.3.4`.

  | Framework | Was | Now | What moved upstream |
  |---|---|---|---|
  | `@moku-labs/web` | 2.4.4 | 2.4.5 | Docs, and one internal type in `content` for TypeScript 7 |
  | `@moku-labs/worker` | 0.20.3 | 0.20.4 | CI only |
  | `@moku-labs/room` | 0.8.3 | 0.8.4 | Docs |
  | `@moku-labs/common` | 0.3.4 | 0.3.5 | CI only |
  | `@moku-labs/system` | 0.3.1 | 0.3.2 | Docs |
  | `@moku-labs/editor` | 0.9.1 | 0.9.3 | `moku-editor e2e`, the series shot count |

  - **web.** The upstream `llms.txt`, `llms-full.txt` and README now name core and common as peers and list
    the `collection` provider. The collection README imports `collectionPlugin` from the root entry. The
    index no longer warns about either.
  - **room.** The upstream docs now say core and common are peers. The index drops its warning.
  - **system.** The upstream `llms-full.txt` now matches the source on `TrayConfig.icon` and on the
    deep-link launch handover. The stale-docs table in the index goes from six rows to three.
  - **editor 0.9.2.** `moku-editor e2e` runs one Playwright process per project and spec file. It prints one
    line per run and a summary. A run holds `.moku/e2e.lock`, so a second run exits 1.
  - **editor 0.9.3.** A series takes its planned count of shots. It stops early only at `durationMs + 3 s`,
    or on Stop.
  - **Registry.** `knownVersion` of the six rows, the "currently" lines of the upgrade migrations, and a
    2026-10-09 sync note.
  - core 1.7.1, native 0.3.3, game 0.13.0 and ai 0.16.1 did not move.
- **The game template keeps its install pins.** `hello-world.md` and the files that repeat its pins still
  name editor 0.9.1, common 0.3.4 and system 0.3.1: the pair the template was run on. The new versions were
  not run on a scaffold.

### Fixed
- **`README.md` showed version 0.80.1 in its badge.** It shows 0.81.4.
- **`docs/SKILL-INVENTORY.md` was behind.** It said nine plugins and left out `moku-game`, `moku-ai` and the
  `session` skill. It now lists eleven plugins, 19 core skills and 14 core agents. The sync versions are
  current: worker 0.20.4 with 10 plugins, room 0.8.4, native 0.3.3, system 0.3.2 with 9 capabilities, common
  0.3.5.

## 0.81.3 (2026-10-08)

### Changed
- **The game guidance is synced to `@moku-labs/game` 0.13.0 and `@moku-labs/native` 0.3.3.** The editor stays
  0.9.0. Its peer range `@moku-labs/game >=0.10.0` takes 0.13.0.
  - **The dev manifest lives in `generated/manifest.json`.** `moku-game keys` writes it there, not at the game
    root. `moku-game dev` serves it on `/manifest.json`, so the page still fetches `manifest.json` next to
    itself. The project index reads it by default. The build output is unchanged: `dist/assets/manifest.json`.
  - **Every place that named the root `manifest.json` now says `generated/manifest.json`.** The moku-game
    skill, `hello-world.md` (the layout tree, the keys rows, the biome note, the run block), `plugin-index.md`
    (a 0.13.0 row, the `visual` stop line, the index default), the validator check and its report line,
    playtest, init's `scaffold.md` and moku-ai `game-assets.md`.
  - **The validator warns on a root `manifest.json`** in a game on 0.13 or later. `dev` no longer serves it.
  - **Pins and sync lines.** game `0.12.0` → `0.13.0`, native `0.3.2` → `0.3.3`, in the packs, the
    `knownVersion` rows and the upgrade migrations. The native pack notes the 0.3.3 fix: `doctor`
    `web-script` checks only a package script, not the direct `bun` + `moku-game` command.
  - The hello world was scaffolded fresh and run on game 0.13.0 with editor 0.9.1: `keys` writes
    `generated/manifest.json`, then typecheck, lint, test, `test:visual`, `moku-game-index --check` and
    build pass. `moku-game dev` answers 200 on `/` and `/manifest.json`. `moku-editor --root .` answers 200
    on `/__editor/` and, since 0.9.1, `/manifest.json` from `generated/`; it logs `files:project-on`, and the index names `generated/manifest.json`.

## 0.81.2 (2026-10-08)

### Fixed
- **Every planning file written in a git worktree asked the person for permission.** Since 0.81.0 a worktree's
  `.planning` is a link to its lane folder in the main checkout. Claude Code follows the link, sees a path
  outside the worktree and asks: "resolves through a symlink to …, which is outside the allowed working
  directories". One question per brainstorm, context, spec and state file.
  - **The write hook approves it.** `pre-write.mjs` answers `permissionDecision: "allow"` for a file under
    `.planning/` when that `.planning` is the lane link: into the `.planning/` of a checkout on the rails, or
    into `.planning/lanes/<name>/` of it.
  - **Only after every check.** The rails guard and the content checks run first. A refused write is still
    refused, with exit 2 and no approval.
  - **Nothing else is approved.** Not a file outside `.planning/`, not a checkout with a real `.planning/`
    folder, not a `.planning` link that leads anywhere else.
  - Checked on Claude Code 2.1.280 in a real worktree: with the hook as in 0.81.1 the write is denied in
    `claude -p`, with this hook it is written with no question.

Rails and hooks: 214 tests pass, 5 of them new.

## 0.81.1 (2026-10-08)

### Fixed
- **`moku-rails check tests` ran the test script for every change.** `close` needs the `tests` item per
  change, and nothing remembered where the tests were already green. Closing 24 built changes on one
  unchanged tree of an app with 8421 tests started 24 full runs, about 26 minutes of CPU.
  - **One green run per tree.** A tree is its HEAD commit with nothing uncommitted. After a green run the
    ledger keeps that commit in `testsGreenAt`. A check on the same tree confirms the item without a run and
    says so: `Checklist "tests" confirmed for <id> (green on <short sha>, not run again).`
  - **Anything else runs the script.** A new commit, an edited tracked file, an untracked file that git does
    not ignore, a directory without git. `.planning/` and `.claude/worktrees/` do not count as edits: the
    rails write the first on every command, and the second holds other checkouts.
  - **A red run clears the commit.** Nothing is stored, and the next check runs again.
  - **Each worktree keeps its own commit**, in `testsGreenAtIn`, beside the per-lane `turns`.
  - No flag skips the tests and nothing forces a close.
- **Conductor skill.** "Close every change the same way" now says: commit first, then check and close the
  changes one after another, and never start one run per change on a tree that did not change.

Rails and hooks: 209 tests pass, 8 of them new.

## 0.81.0 (2026-10-08)

Four things. Git worktrees of one project no longer stop each other. A new quick route makes small edits
at once and checks them one time at the end. The game guidance is synced to `@moku-labs/game` 0.12 and
`@moku-labs/editor` 0.9, plugin tables included, and moku-ai to `@moku-labs/ai` 0.16.1. A question in a
directory that is not on the rails is answered again, instead of being turned into a new project.

Rails and hooks: 201 tests pass, 38 of them new. Evals on Opus 5.5 with the plugin, all 21 cases of the core and the packs: 59 of 63 runs on the last full
pass. Before the fixes below the same suite stood at 44 of 60. The four runs that failed: `waves-next-wave`
three times: the answers were right, read from the plan by eye, and its grader demanded a command call.
The next wave now comes with the rails status of every turn, the grader was dropped, and the case then
passed 3 of 3. `design-api-mode` once on a split
judge vote over a correct answer; it passed 3 of 3 on the next run.
Worktrees were also tried live: one project, three Claude Code sessions at the same time. The main checkout
took quick edits and left `tweak` open, and two git worktrees each fixed a bug in another plugin. Every
session opened its own change in its own lane, no session met a refusal, and the tests passed in all three
checkouts.

The game sync was verified on a fresh scaffold: install, `keys`, typecheck, lint with the ten engine rules,
tests at 100% coverage, `build`, `moku-game dev`, `moku-editor --root .` with the project index on,
`moku-game-index --check`, the headless leg of `moku-game visual`, and the lefthook pre-commit. Not run: the
pixel leg, `moku-game native`, `moku-editor mcp` and `e2e`.

### Fixed
- **Worktrees stalled each other.** Every worktree had a link to the one `.planning/`, so all sessions
  shared one rails state and one `STATE.md`. A change inside a station in one worktree refused `open` in
  another. A new message in one worktree closed the write gate of the others ("has not been routed yet").
  A wave marked active in one `STATE.md` stopped the commit and the turn everywhere. A change at `build` in
  one worktree opened source writes in all of them.
  - **Each worktree is a lane.** A change records the worktree it was opened in. A checkout sees its own
    changes, its own last request and its own running agents. `status` lists the rest under "Elsewhere".
  - **Each worktree has its own working folder.** `.planning` of a worktree now points at
    `.planning/lanes/<worktree>/` in the main checkout. Shared by link: `state.json`, `moku.md`,
    `decisions.md`, `steering.md`, `memory.md`, `learnings.md`, `app-spec.md`, `specs/`, `design/`,
    `memory/`. One per lane: `STATE.md`, `build/`, `changes/`, brainstorm and context files, `e2e/`,
    `agents/`. A worktree with the old link is moved to a lane on its next session start.
  - **Saves no longer overwrite each other.** A save merges this lane into the file under a lock, every
    editing command runs as one locked edit, and the ledger is written to the real file, never over a link.
  - **`moku-rails adopt <id>`** moves a change into the current checkout, for a worktree that was removed.
- **A question was turned into a project.** In a directory that is not on the rails, the prompt reminder
  sent every message that names moku to `moku:session`. "Show me an island" or "how do I set up CI" in an
  empty directory started a session and asked where the project is. The reminder now says: a question, a
  "how do I" and a request for an example are answered from the skill that owns the topic, and a session
  starts only when the person asks for the work to be done here. `web-island-attrs` went from 0 of 3 to 3
  of 3.
- **Evals.** Without a `moku-rails` on `PATH` the conductor cases stalled on "command not found", and the
  pack command allowed no `Write` or `Edit`: the README and `npm run evals` put the repository's own `bin`
  first and name the full tool list. Three graders were stale. `game-hello-world` failed an answer that
  pins `@moku-labs/core`, a peer since 0.78.0. `thin-root` accepted only a knowledge skill and failed on
  `main` since the session gate. `design-api-mode` and `e2e-ux-gate-fallback` demanded a `Skill` call for
  prompts that ask how a station would run; they now check that the answer comes from the skill.
- **`fx/` folders need game 0.12.** 0.80.1 told every game to move `fx-*` files into `fx/`. Before 0.12 only
  an `fx-` stem reached the `fx` atlas group. moku-ai `game-assets.md` and game-validator §7 say so.
- **Lint rule versions.** `static-keys` ships since game 0.7 and the three layout rules since 0.9, not 0.11.

### Added
- **Size Q, the quick route:** `intake → tweak → verify → close`. For a run of small edits the person
  steers one by one. Inside `tweak` a new message needs no routing and the turn may end after each edit.
  No plan, no validator and no test run in between: `verify` runs once, when the person says the edits
  are right, and the change still closes only with tests, verify and docs confirmed.
  - **`moku:tweak`** (sonnet, low): the station skill. One line back per edit, a row in `tweaks.md`.
  - **`moku-rails tier <files>`** says who makes the edit, counted from the files: `fast` for one or two
    existing files that are nobody's public surface, `deep` for a third file, a new file, a plugin's
    `index.ts`/`types.ts`/`api.ts`/`state.ts`/`events.ts`, root wiring, `src/core/`, configuration, or an
    edit the fast agent missed twice (`--misses 2`).
  - **`moku-tweaker`** (sonnet, low, 40 turns): the fast agent. It reports `ESCALATE` for anything larger.
  - Eval `tweak-quick-edits`, with a fixture project.
- **`moku-rails waves`.** Reads the plan's `## Plugins` table and wave table from `STATE.md`, prints the
  waves and names the next one with its plugins, tiers and specs. It refuses a plan where a plugin sits in
  two waves or depends on a plugin of the same or a later wave. `--done <n>` marks a wave and its plugins
  `verified`. `moku-rails status`, which every turn starts with, names the next wave and says when its
  plugins may be built in parallel.
- **The build workflow builds the whole plan.** `moku-build-wave` takes the next wave from `moku-rails
  waves`, where an agent used to pick it by reading `STATE.md`. With `{all: true}` it builds every
  remaining wave: plugins of a wave in parallel, each verified as it finishes, the wave marked `verified`,
  then the next. It stops at the first wave that fails, at a disposition other than `continue`, and at a
  framework wave. Not run on a real project yet.
- **What goes where.** moku-game skill: one table from "a field of the save" to "a prepared save", and the
  list of files a game never writes. "From zero to a running game": eight steps, `bun run keys` before the
  first typecheck.
- **`moku-game visual` (game 0.12).** The bin runs `tests/visual/index.ts` against
  `tests/visual/baselines/`; a game writes no runner. playtest Step 2 uses it and needs no dev server.
- **The hello-world template has a visual test.** `tests/visual/index.ts`, `tests/visual/home.visual.ts`
  (Home at rest, then one tap), the script `"test:visual": "moku-game visual --no-pixels"` and a `visual`
  job in `lefthook.yml`. Init runs it twice and commits `tests/visual/baselines/`. `bun run test:visual
  --pixels` adds the pixel leg. The init checklist, structural conformance and game-validator §11 expect
  the folder, the script and the committed baselines. Verified on a second fresh scaffold: install,
  `keys`, typecheck, lint, tests at 100% coverage, `test:visual` twice (written, then same), `build`,
  lefthook pre-commit with the `visual` job.
- **moku-ai: the Ark asset library and the draft record (ai 0.15, 0.16).** `app.ark.listAssetGroups`,
  `listAssets`, `deleteAsset`, `deleteAssetGroup`, `app.ark.draftRecord(hash)`, `app.fal.upload(file)`,
  `groupName` on an `asset` item, `params.omni_reference_task_type` and `seconds: -1` for an Ark edit.
- **Hot swap and the project index.** Which files swap, which reload, which are refused. The bin
  `moku-game-index` and its keys (`node:`, `flow:`, `jsx:` ...).
- **`moku-editor e2e` (editor 0.9).** One Playwright run per project, each on its own `PORT`.
- **game-validator §11.** On game 0.12 and later: WARNING for no `tests/visual/index.ts`, for a
  `*.visual.ts` the index does not list, for baselines that are not in git, and for no `test:visual`
  script. INFO for a runner of the game's own.

### Changed
- **`plugin-index.md` is regenerated.** The engine half moves from 0.4.6 to 0.12.0: `projection.replace`,
  `anim.replace`, `i18n.replace`, `text.replaceStyles`, `scenes.expect`, the `AnimPlayer` resource,
  `messageArgument`, `messageDuration`, the global event `ui:hot-swap`, the entries `/hot`, `/project`,
  `/visual`, every `moku-game` flag. The editor half moves from 0.2.1 to 0.9.0: the bin, 17 plugins with
  their APIs, config, events, the MCP tools, the project index.
- **Pins.** The template, the skill, editor.md and playtest name game 0.12.0 and editor 0.9.0.
- **Registry.** `knownVersion` of game 0.4.4 → 0.12.0 and of editor 0.2.1 → 0.9.0, with every crossing on
  the way. `moku-game-version` and `moku-editor-version` name the 0.8 and 0.12 steps.
- **editor.md.** Captures are JPEG in `.moku/captures/<yyyy-mm-dd>/`; an area drag writes `area-f<frame>.md`;
  the Hot reload switch restarts the server; MCP tool names.
- **init, scaffold, structural conformance, build-app.** The game row names `tests/visual/` and the ignored
  output; init checks `files:project-on`; the game validator scope is the shell layout.
- **moku-ai is synced to `@moku-labs/ai` 0.16.1** (was 0.14.2): the skill, `plugin-index.md`,
  `providers.md`, `setup.md`, `game-assets.md`, the registry `knownVersion` and `moku-ai-version`. Only
  `ark`, `fal` and `asset` changed upstream; no task, event or CLI flag. A final from a draft is priced by
  its draft, and without `ark.groupId` a process reuses the asset group of that name. The names were
  typechecked against the published package, and `moku validate` and `moku estimate` ran on an Ark edit
  item and an asset item with `groupName`. No provider was called.
- **A station left open in `tweak` is not a debt.** It does not block the turn's end or another `open`, and
  `status` reports it as waiting for the next edit. The live test showed it as a stuck station.

## 0.80.1 (2026-10-07)

### Added
- **Asset folders by kind.** moku-ai `game-assets.md` §Folder layout: a folder of more than about 8 files
  groups into `fonts/`, `buttons/`, `panels/`, `icons/`, `fx/<animation>/`, `decor/`, `sounds/`, `music/`,
  `items/`, `backgrounds/`. The file drops the kind prefix: `icons/coin.webp` is `ui.icons.coin`. Animation
  frames share one folder: `fx/coin-spin/0.webp`. Three files or fewer stay flat. A moved `.fnt` gets its
  page line fixed; a moved body font is named in `text.fonts.body`. `bun run keys` and the typecheck find
  every stale key. One before/after tree of a merge game's shared layer.
- **game-validator §7.** WARNING when an `assets/` folder holds more than about 12 files flat, or its files
  share a kind prefix (`icon-`, `button-`, `fx-`).

### Changed
- **Shell paths in the asset examples.** `features/ui/assets/…` becomes `shared/assets/…` in `game-assets.md`,
  the moku-ai skill and `providers.md`; `ui` is a plugin name, so no feature is called `ui`. Examples use the
  folder form: `buttons/green{nine=12,12,12,12}`, `sounds/click`.
- **moku-game skill and hello-world** point to the rule. The template's three files in `shared/assets/` stay flat.

## 0.80.0 (2026-10-07)

The game template and the game guidance move onto the game shell of `@moku-labs/game` 0.11 and
`@moku-labs/editor` 0.8. A game is a folder: `index.ts` (`defineGameApp`), `config.ts` (plain data) and
what the bin `moku-game` writes into `.moku/`. Verified on a fresh scaffold: install, `keys`, typecheck,
lint with the ten engine rules, tests at 100% coverage, `build`, `moku-game dev`, `moku-editor --root .`
with the project index on, and the lefthook pre-commit.

### Changed
- **The hello-world template is a shell game.** `index.ts`, `config.ts`, `game.ts` (the root flow only),
  `core/{state,kit}.ts`, `shared/` (the body font, scanned as the layer `ui`), `features/hello/`,
  `tests/scenarios/ready.ts`, `tests/integration/hello.test.ts`. Scripts call `moku-game dev|build|keys|pack|native`
  and `moku-editor --root .`. Gone: `web/`, `createGame`, the hand-written dev server and build. Exact pins:
  game 0.11.0, editor 0.8.0, pixi.js 8.22.0, core 1.7.1, common 0.3.4, sharp 0.34.5. tsconfig and vitest
  carry the layer aliases; `.oxlintrc.json` turns on all ten `moku-game/*` rules.
- **A game pins TypeScript 6.0.3 and writes no `bunfig.toml`.** The editor's project index needs the
  TypeScript JS API; on 7.0.2 it logs `files:project-off`. The shell names no `bunfig.toml` in a game, so
  it pins with `bun add --exact`.
- **moku-game skill.** The layout, `defineGameApp` shape, `config.ts`, the `moku-game` commands, the ten
  lint rules, the editor start without HTML, and the native and system shell from `config.ts`.
  `plugin-index.md` gains the shell entries and `PlatformApi.exit()`; its plugin tables keep the 0.4.6 sync.
- **editor.md, device.md, playtest.** `bun run editor`, `?player=<scenario>`, `moku-editor mcp`;
  `bun run native build ios --simulator` over `config.ts` instead of `native.ts` and `platform-bridge.ts`.
- **game-validator.** Lint-first knows the ten rules. New §11 checks the shell: `index.ts` and `config.ts`,
  no `createApp` or `flow.run()` in the game, no shell-owned `pluginConfigs` key, no old-shape files.
- **init, scaffold, structural conformance, tooling, migrations.** The game branch follows the shell;
  native and system skills say a game names them in `config.ts`; moku-ai's game asset route runs
  `moku-game keys`.

## 0.79.0 (2026-10-05)

The soft move from ESLint to oxlint, in four PRs. New projects get Biome + oxlint on TypeScript 7. Old projects
keep ESLint on TypeScript 6 until the owner says yes. Measured on copies of game and web: `bun run lint` on game
drops from 24.8 s to about 3 s, `tsc --noEmit` from 4.2 s to 0.54 s.

### Added
- **Two lint stacks (#58).** `lint-stacks.md` says how to tell them apart: `.oxlintrc.json` is the current stack,
  `eslint.config.*` is the legacy one. Builders, the build wave, verification, the diagnostician, the validators
  and `check` run the project's own second linter. A legacy project is not a finding.
- **Opt-in migration `moku-lint-oxlint` (Stack 4).** `/moku:upgrade` offers it in one line and never applies it
  by default. It swaps the devDependencies, writes `.oxlintrc.json` and keeps the project's own rules, adds the
  Biome complexity rule, rewrites scripts and lefthook, deletes `eslint.config.*`, renames disable comments
  (`jsdoc/` → `jsdoc-js/`, `unicorn/prevent-abbreviations` → `unicorn-js/...`), drops dead sonarjs comments and
  moves TypeScript 6 → 7 with tsdown 0.23.0. Proved on a copy of web: lint, typecheck, 1000 tests, build,
  publint and pre-commit pass. Findings with all disable comments off: 146 before, 121 after. The 23 sonarjs
  findings go on purpose; jsdoc is equal; unicorn differs by 2 (native `consistent-function-scoping`).

### Changed
- **The current stack is the default (#59).** `tooling-config.md`: oxlint 1.86.0 with `eslint-plugin-jsdoc`
  65.1.0 and `eslint-plugin-unicorn` 63.0.0 as JS plugins, TypeScript 7.0.2, tsdown 0.23.0 (declarations through
  the TS 7 binary). Biome `noExcessiveCognitiveComplexity` (max 15) replaces sonarjs. ESLint, typescript-eslint,
  sonarjs, eslint-config-biome, jiti and globals leave the current stack. The ESLint bodies stay in a legacy
  section. Why: typescript-eslint needs the TypeScript JS API, and TS 7 has none.
- **Docs speak about both stacks.** moku-core, moku-release, glossary, skeleton conventions, jsdoc examples, plan
  and skeleton stages, moku-plugin, moku-readable-code, the moku-web project spec and e2e notes, and moku-game
  wording no longer present ESLint as the default. Legacy instructions stay where they help an old project.
- `tsgo-fastcheck` is offered on the legacy stack only. `ts6-core` fires on the legacy stack only.

### Removed
- Reserved `ts7-native`. TypeScript 7 arrives through `moku-lint-oxlint`.

## 0.78.3 (2026-10-05)

### Fixed
- **A game lints its own code.** The tooling ESLint blocks aimed at `src/**`, which a game does not have, so only
  tests and configs were linted. The game template has its own `eslint.config.ts` over the root files and
  `{nodes,flows,rules,features,web}`, with the engine rules a game must keep: no static Pixi or native import,
  editor and `game/control` in dev files only (L2, L13), no module-scope state (L5), determinism in logic (L3),
  a rule imports only its siblings (L4). `generated/` is ignored. `tsconfig.json` includes `rules/`.
- **Apps commit through a hook they can run.** The tooling `lefthook.yml` ran `validate`, `test:unit` and
  `test:integration`, which an app does not have. Apps now take an app variant (build, biome, eslint, typecheck,
  test), and init names the app scripts: `lint`, `typecheck`, `test`, `test:coverage`, `build`, `deploy`.

### Changed
- `@moku-labs/game` 0.4.4: the `game.mute` door, so the editor's Sound switch works (it reports
  "needs audioPlugin" in a game without audio).

## 0.78.2 (2026-10-05)

The game route, tested end to end: evals and a live `claude -p` run from an empty folder to a running hello world.

### Fixed
- **init shows the game without a browser pane.** Step 5.5 falls back to a Playwright MCP browser, then
  `bunx playwright screenshot`, then the person's own look at the url. It no longer stops on a browser permission.
- **The scaffold is the first commit.** init Step 6.5 commits it, with the lefthook pre-commit. Before, the rails
  saw every file as uncommitted work and refused to open the first change.
- **A new game passes CI and its own pre-commit.** The CI from `@moku-labs/ci` runs `lint`, `typecheck`,
  `test:coverage`, `build` and, on `main`, `deploy`. The game template now has all five (`deploy` is a placeholder
  until the release station picks a target), its own `vitest.config.ts` (coverage counts the logic), `biome.json`
  scope, `lefthook.yml`, and installs the tooling pins instead of `typescript@latest` (TS 7 has no JS API for ESLint).
- **moku-game shows how to draw a sprite:** the tags list and `<image texture="feature.key" fit="contain" />`.
- **moku-ai fires on Russian asks:** спрайты, звуки, музыка для игры, озвучка, ассеты для игры.

### Added
- Evals `moku-game/game-new-route` (start with `/moku:session` and a game) and `moku-game/game-asset-route`.

## 0.78.1 (2026-10-05)

### Changed
- **MC3 knows `build.env`.** A name listed in `@moku-labs/web` 2.4+ `build.env` is a bundle-time constant, not a
  runtime read, so client code may use it. `import.meta.env.NAME` is preferred; a `process.env.NAME` line in a
  file the hook scans carries `// @env-allow`. An unlisted name is still MC3: in the browser it is `undefined`.
  Shared exception #5 in `moku-common-conventions`.

## 0.78.0 (2026-10-04)

Every framework pack is synced to what npm ships today. The family moved `@moku-labs/core` and
`@moku-labs/common` to peer dependencies on the same day, and the editor caught up with game 0.4.

### Changed
- **Packs synced** from the released tags: web 2.4.4, worker 0.20.3, room 0.8.3, common 0.3.4, native 0.3.2,
  system 0.3.1, game 0.4.3, editor 0.2.1, ai 0.14.2. Registry `knownVersion` and migration detect lines follow.
- **core and common are peers** in every family package (`^1.7.1` / `^0.3.4`). Bun and npm install them, so an
  app still declares neither. The registry records the ordering: core 1.7.1 first.
- **moku-game on editor 0.2.1.** The editor 0.0.2 workarounds are gone: the picker, `editor.capture`, series and
  the Shot button work, opt-in sources show as not installed, Reference mode and the pick card are in, and the
  hello world loads the editor agent through a dev-only dynamic import, so a production build carries none of it
  (checked with a grep of `dist/`). Hot reload keeps the game state. The hidden-pane pause is documented as
  expected, not a finding. The validator asks for the dynamic import.
- **moku-ai:** `pluginConfigs.limits` is typed, the cast notes are gone.
- **moku-native:** `app.orientation`, `app.backgroundColor`, capabilities `back` and `haptics`.
- **moku-system:** `lifecyclePlugin`, `backPlugin`, `hapticsPlugin`, `keepAwakePlugin`.
- **moku-web:** `build.env`, `navigate({ replace })`.

## 0.77.0 (2026-10-04)

A new project type, `game`, and two packs. A person who says "I want to make a game" gets a confirmed
folder, a hello world that installs, builds and opens in the editor in the browser pane, and then the usual
rails: brainstorm, design, plan, build, verify, playtest.

### Added
- **`type: game`** in `.planning/moku.md`. Session confirms the folder, init scaffolds from the `moku-game`
  pack and shows the running game (Step 5.5) before it writes the marker. The conductor, `check`,
  `verify`, `build-app`, the design medium, web e2e and the SessionStart hook branch on it.
- **`moku-game` pack** for `@moku-labs/game` 0.4.2 and `@moku-labs/editor` 0.0.2: the engine skill, a
  hello world proven end to end, the editor as the shared screen (captures, PNG series to mp4, `@moku`
  reference lines), the device loop through `moku-native`, the `playtest` station that replaces web e2e
  for a game, and `moku-game-validator`.
- **`moku-ai` pack** for `@moku-labs/ai` 0.14.1: keys in `.env.local` pasted by the person, providers and
  custom ones through `moku.config.ts`, `sprite` and `sfx` tasks, estimate and a yes before any paid run,
  `--flat` export straight into a game feature.
- **Registry rows** `game`, `editor`, `ai`, their upgrade migrations, and `moku-sync` notes for a shared
  pack and for packages that release several times a day.
- **Evals** `moku-game/game-hello-world` and `moku-ai/ai-estimate-first`.

### Changed
- Core `knownVersion` 1.7.1: `createApp` `pluginConfigs` accepts core-plugin keys (moku-labs/core#29).

### Known
- Editor 0.0.2 against game 0.4.x: the element picker and `editor.capture` fail, and opt-in sources are
  logged as failures. The packs carry the workarounds until the editor ships a fix.

## 0.76.1 (2026-09-26)

The Agent hook reads the response the harness really passes. Seen on every background spawn in a real
project session on 0.76.0 (Claude Code 2.1.280, Agent tool in the background by default): the orchestrator
was told to resume an agent that had not run yet.

### Fixed
- **A background launch is not a missing report.** The harness passes the Agent response as an object
  (`status: "async_launched"`, `agentId`, `outputFile`), not as launch text, and the hook never read
  `run_in_background` from the input. `on-agent-result.mjs` now stays silent on any of these, and on the
  launch text.
- **A report sent through the hand-back is not a missing report.** A finished call with
  `handback: "send"` returns only a pointer to the report. The hand-back itself reaches the prompt hook,
  which checks it as before.
- **A contract in a finished call is found.** The hook read the whole response object as JSON text. The
  escaped newlines hid the fenced contract, and the orchestrator's `prompt` was read as the agent's words.
  It now reads only the text blocks of `content`.

## 0.76.0 (2026-09-26)

The limits that only truncated work are gone, and nothing that runs in the background closes a gate or
blocks the end of a turn. Finishes what 0.75.0 started, from the same real project session on 0.74.1:
agents died at their turn limit (the e2e tester three times, builder-deep, the code reviewer, the skeptic
twice in one pass, the UX reviewer), and `moku-rails pause` refused while builders ran, so the orchestrator
could neither pause nor end its turn.

### Changed
- **No turn limit on the agents that do the work.** `moku-builder`, `moku-builder-deep`,
  `moku-web-e2e-tester`, `moku-web-qa-explorer`, `moku-web-ux-reviewer` and `design-generator` have no
  `maxTurns` any more. In Claude Code an agent without the key has no cap: the harness never stops it, it
  stops when the work is done or blocked. Their first body line says `Turn budget: **no limit**`. The
  read-only agents keep a limit far above any real run, with the reason as a `# why` comment on the key,
  and `scripts/check-manifests.mjs` requires the comment and the matching budget line.

  | Agent | From | To |
  |---|---|---|
  | `moku-builder`, `moku-builder-deep` | 150, 300 | none |
  | `moku-web-e2e-tester`, `moku-web-qa-explorer`, `moku-web-ux-reviewer` | 300, 150, 150 | none |
  | `design-generator` | 40 | none |
  | `moku-code-reviewer` | 120 | 300 |
  | `moku-structure-validator`, `moku-style-validator`, `moku-quality-validator` | 40, 40, 60 | 300 |
  | `moku-architecture-validator`, `moku-web-validator`, `moku-plan-checker` | 30 | 300 |
  | `moku-researcher`, `brainstorm-challenger` | 40, 15 | 300 |
  | `moku-error-diagnostician`, `moku-error-diagnostician-deep` | 25 | 300 |
  | `moku-skeptic` | 40 | 100 |

- **The report rule is written for both cases.** "Turn budget and the report" in `agent-preamble.md` now
  starts from the two first-body lines: reserve the end of the work for the report, deliver it through the
  hand-back before stopping, a partial report with an honest verdict beats none, keep tool calls few; and,
  only where a limit still applies, stop new work at 80 % of it.
- **`moku-rails pause` warns instead of refusing while agents run.** The pause never closed the gate for a
  subagent (a subagent's write needs an open change at a writing station, nothing else), so refusing it
  only left the orchestrator unable to end its turn. It now pauses and prints one warning naming the
  agents; `--force` is accepted and changes nothing.
- **The orchestrating skills allow background agents.** build, verify, e2e and design say that agents may
  run in the background, that only this session spawns agents, that one builder writes a given plugin at a
  time (two on the same files overwrote each other; a builder that finds another writer and refuses is
  right), and that the orchestrator commits after each green round. The foreground stays the choice for a
  non-interactive session, where a background completion may never arrive.

### Fixed
- **Waiting for spawned agents is a legitimate end of turn.** The `Stop` hook and `moku-rails may-stop`
  let a turn end inside a station without a pause while the station records running agents
  (`.planning/agents/`) or the harness lists a subagent in the payload's `background_tasks`. Before, the
  orchestrator had to pause to end its turn, and the pause was refused while its builders ran.
- **The routing flag holds no one while agents run.** The write and shell gates already let a payload with
  `agent_id` through; the agents the station records are the second witness, so a builder is never refused
  by "has not been routed yet" even if the marker were missing.
- **A harness prompt prints nothing, on or off the rails.** The prompt hook used to print the off-rails
  "the person mentions moku" hint on every subagent hand-back that named moku, and the standing plus the
  routing rule on every hand-back before 0.75.0. It now recognises the harness prompt first, so the
  standing and "route before acting" appear once per typed message and never on an agent's reply.
  `<teammate-message>` joins the recognised markers, next to `isMeta`, `origin.kind` and `agent_id`.
- **Commit gates step aside in a tree without `node_modules`.** The scaffolded `lefthook.yml` skips its
  pre-commit jobs there (`skip: - run: test ! -d node_modules`) and the moku `verify-before-commit` hook
  skips its tsc and lint gate on the same condition: a PR snapshot worktree cannot run them, and the tree
  passed in the checkout that has them. `tooling-config.md` documents `--no-verify` for such a snapshot in
  a project whose `lefthook.yml` predates the skip line, and only there.

## 0.75.0 (2026-09-26)

Every agent ends with a report, and the write gate closes only on a typed message. Both were systemic
in a real project session on 0.74.1: agents hit their turn limit with "produced no report" and were
resumed by hand, and every subagent hand-back or task notification closed the gate under builders
running in the background.

### Fixed
- **No agent ends without a report.** The preamble has a new section, "Turn budget and the report":
  reserve the last 10 turns for the report, stop new work at 80 % of the budget, deliver the output
  contract with an honest verdict, never end a turn without one, keep tool calls few. Every agent's
  first body line states its budget and its stop turn (`Turn budget: **40 turns** ... At turn 32 stop
  new work`), and `scripts/check-manifests.mjs` fails when that line disagrees with `maxTurns`.
- **The `SubagentStop` hook enforces it.** A moku agent that stops without its contract is told once,
  through the stop decision, to deliver it now. A second silence is logged as
  `no report (turn limit: 150/150)` when the agent transcript shows the budget was used up, and the
  person sees the resume instruction. The prompt hook prints the same instruction when a hand-back or
  task notification says an agent produced no report; a new PostToolUse hook on the `Agent` tool does
  it for a foreground result. Stdout of `SubagentStop` never reaches the orchestrator, so those two are
  the channels.
- **The gate closes only on the person's message.** `on-prompt.mjs` leaves `turn.routed` untouched for
  a prompt the harness wrote: a subagent hand-back, a task notification, a CI-monitor event, an
  artifact-comment relay, a scheduled wake-up, and any prompt inside a subagent (`agent_id` present).
  Before, each of those marked the turn unrouted and every builder's next write was refused with "has
  not been routed yet".
- **Subagent writes are not held by the routing flag.** The write and shell gates read the `agent_id`
  the harness puts on every hook payload inside a subagent. A subagent's source write needs an open
  change at a writing station and nothing else: the routing happened when the orchestrator entered the
  station and spawned it. The orchestrator's own writes still wait for the routing.
- **`moku-rails pause` refuses while agents run inside the station.** A new `SubagentStart` hook records
  each running moku agent under `.planning/agents/`, `SubagentStop` removes it, `status` names them
  (`Agents: 2 agent(s) running: moku:moku-builder ×2`). `pause --force` is for a record a crashed agent
  left behind.

### Changed
- **Turn limits.** The Agent tool has no per-call override; a `SendMessage` resume is the only way to
  give an agent more turns, so the definitions carry the room the work needs.

  | Agent | From | To |
  |---|---|---|
  | `moku-web-e2e-tester` | 150 | 300 |
  | `moku-builder-deep` | 150 | 300 |
  | `moku-code-reviewer` | 40 | 120 |
  | `moku-skeptic` | 12 | 40 |

- **The orchestrating skills** (build, verify, e2e, design) put "keep tool calls few: read and write
  whole files, run one check per group" in every spawn prompt and treat a missing report as a failure
  that triggers exactly one "deliver your report now" resume, never an open-ended wait. `verify` no
  longer retries a silent validator three times; a silent skeptic counts as upheld. `e2e` no longer
  tells the orchestrator to finish the capture without messaging the reviewer at all.
- **The moku skill** says that "route before acting" applies to the person's messages, what the
  harness prompts are, and why a subagent is never held by the flag.

## 0.74.2 (2026-09-25)

A git worktree session works on the main checkout's plan.

### Fixed
- **A worktree gets `.planning/`.** `.planning/` is gitignored, so a session in a git worktree started with
  no plan and no ledger. Hooks walked up from `.claude/worktrees/<name>` to the main checkout's ledger,
  while `moku-rails` looked only in the worktree. The SessionStart hooks now link the worktree's
  `.planning` to the main checkout's `.planning/`, so both find the same plan. A copy would drift from the
  main checkout and be deleted with the worktree.
- **The link stays out of git.** `.planning/` with a slash in `.gitignore` matches folders only, and git sees
  a link as a file. The hook adds `.planning` to the repository's `info/exclude`, which every worktree
  shares.

  Subagent worktrees still have no `.planning/`: SessionStart does not run for them, and builders do not
  use `isolation: "worktree"`.

## 0.74.1 (2026-09-25)

The long-running agents get 150 turns. No code changes.

### Changed
- **`maxTurns: 150` on five agents.** In a real project session they hit their limit on almost every delta
  task, and the orchestrator resumed each one 2 to 4 times per task.

  | Agent | From | To |
  |---|---|---|
  | `moku-builder` | 60 | 150 |
  | `moku-builder-deep` | 80 | 150 |
  | `moku-web-e2e-tester` | 80 | 150 |
  | `moku-web-qa-explorer` | 80 | 150 |
  | `moku-web-ux-reviewer` | 60 | 150 |

  `build-wave-execution.md` says so. Its tier table is now the expected budget for a net-new plugin, and
  Complex and VeryComplex plugins go to `moku-builder-deep` for its reasoning effort, not for more turns.
- **Two short agents get more room.** In the same session `moku-quality-validator` used all its turns once
  and `moku-code-reviewer` twice, and each was resumed to finish.

  | Agent | From | To |
  |---|---|---|
  | `moku-quality-validator` | 40 | 60 |
  | `moku-code-reviewer` | 25 | 40 |

  The researcher, the design generator, the diagnosticians, the skeptic, the plan checker, the brainstorm
  challenger and the other validators keep their limits.

## 0.74.0 (2026-09-21)

Generated JSDoc examples say something, and lint enforces it. The rules were tried on `@moku-labs/game`
first: 506 examples became 240 and every API method is documented in the published types.

### Changed
- **The contract of an API method lives on the member of the `Api` type in `types.ts`.** Only that type ships in
  the `.d.mts`; with a factory annotated `: Api`, docs on its object literal never reached a consumer. The
  implementation carries no JSDoc. An inferred API (Nano, Micro) keeps its docs on the literal. The new `moku-core/references/jsdoc-examples.md` is the short form of `spec/15 §6`,
  which carries the same rules since core `d95c279`; spec and sandbox are re-vendored from that commit.
- **`@example` is no longer demanded on every export.** A public `Api` member gets a scenario: when a consumer
  calls it, a call with literal arguments in `app.<plugin>.<method>(…)` form, the result as a comment. A private
  pure function gets one literal line. A function that takes `ctx` or state, a factory and a private type get
  none.
- **API means public.** A plugin API has no private or internal tier. A member called by another plugin gets its
  example from that plugin's side (`const time = ctx.require(timePlugin); … time.pause();`). A member for which
  no honest example can be written is an API finding: it moves off the API into a plain function, or it is
  deleted. There is no `@remarks No example` exemption.
- **Every example must be true.** Builders read the real signature and a test before writing one.
  `moku-style-validator` checks it (E4), next to the echo (E1), docs on the implementation (E2), an undocumented
  `Api` member (E3), an example where none belongs (E5) and a member that does not belong on the API (E6).
- **The scaffolded `eslint.config.ts` enforces the mechanical part.** Block 6 turns `require-example` and
  `ArrowFunctionExpression` off; block 6b requires JSDoc and `@example`, with no exemption, on every `…Api` member in
  `src/**/types.ts`, for method and property signatures; block 6c rejects an example that is one call with bare
  identifiers, on functions and type members, in `ts` and `typescript` fences.

- **The core knowledge follows `@moku-labs/core` 1.7.0** (was 1.6.1). One additive change: the framework
  `onError` of `createCore` is called as `(error, core)` with the core plugin APIs only, for example
  `{ log, env }`. `core-api.md`, `communication-context.md` and the registry say so. `/moku:upgrade` moves a
  framework's direct core dependency to 1.7.0.

- **The packs follow npm.** Every surface was read from the tag source.

  | Pack | From | To | What is new |
  |---|---|---|---|
  | `moku-web` | 2.2.2 | 2.3.3 | `collectionPlugin`: static-data shards, `app.collection.write` at build, `loadCollectionShard` on the client; the build `public` phase copies incrementally |
  | `moku-worker` | 0.15.0 | 0.20.2 | `turnPlugin`: Cloudflare Realtime TURN keys as a declared resource; `DeployReport.turn`; `turn.<key>.verifyPath` |
  | `moku-room` | 0.3.1 | 0.8.2 | at-least-once intents and the event `room:intent-undeliverable`; sync gap heal; `iceServers: "auto"`; the hub serves `GET /api/ice` |
  | `moku-common` | 0.3.2 | 0.3.3 | pins core 1.7.0 |
  | `moku-native` | 0.2.1 | 0.2.2 | pins core 1.6.0 and common 0.3.2 |
  | `moku-system` | 0.2.0 | 0.2.1 | pins core 1.6.0 and common 0.3.2; `startResolution(kind, ctx, load)` |

  `/moku:upgrade` moves projects to these versions. No breaking change for consumers in any of the six ranges.

### Fixed
- **The skeleton templates no longer teach the echo.** `plan-templates.md` stubs carried
  `const api = createApi(ctx);`; the `moku-common-conventions` sample carried `const api = createMailerApi(ctx);`.

### Not in this release
- Existing projects keep their old lint. No `/moku:upgrade` migration, by decision: rewriting the docs of a
  finished project costs more than it gives. The rules apply to what the plugin builds from now on.

## 0.73.1 (2026-09-21)

The core knowledge follows `@moku-labs/core` 1.6.1. No code changes.

### Changed
- **Spec and sandbox re-vendored from `v1.6.1`** (was `v1.5.0`). Six spec files and one sandbox test changed,
  no section was added or removed. The registry entry `core` carries `knownVersion: "1.6.1"`.
- **`onStop` gets the plugin's own `config` and `state`** next to `global` since core 1.6
  (`TeardownContext<Config, C, S>`); still no `emit`, `require`, `has` or core plugin APIs. The context tables in
  `moku-core` and `moku-testing`, `communication-context.md`, `invariants.md`, the teardown mock factory and the
  structure validator say so, each with the pre-1.6 shape.

### Fixed
- **The brand-kit examples in `moku-common-conventions` compile.** They called `box("…")`,
  `spinnerFrameAt(frame++)` and `con.check("…")`. The kit has `con.box(lines)`, `spinnerFrameAt(elapsedMs)` and
  `con.check(ok, label, detail?)`.

## 0.73.0 (2026-09-21)

`@moku-labs/common` gets its pack. No code changes.

### Added
- **`moku-common`**, the `@moku-labs/common` pack, synced to `0.3.2`: `logPlugin` and `envPlugin` as the core
  plugins a framework registers in `createCoreConfig`, the env providers per runtime (`processEnv`, `dotenv`,
  `cloudflareBindings`, `browserEnv`, `workerSafeProcessEnv`), the branded `./cli` kit and the `./browser` entry.
  One eval case, `common-framework-registers`.

### Changed
- **The core skill `moku-common` is now `moku-common-conventions`.** It keeps the family rules MC1–MC3 with their
  examples and exceptions, which the `validate-common-usage` hook and `moku-structure-validator` enforce. The
  package API moved to the pack, so the two skills no longer share a name. Every reference in the core, the
  web, worker and design packs follows the rename.
- The registry entry `common` points at the pack and carries `knownVersion: "0.3.2"`, so `/moku:upgrade` now
  offers `moku-common-version` to a project that depends on the package directly.

## 0.72.0 (2026-09-21)

Two frameworks get their packs. No code changes.

### Added
- **`moku-native`**, the `@moku-labs/native` pack, synced to `0.2.1`: packaging a Moku app as a Tauri 2 desktop
  or mobile app. The skill teaches the second `createApp` beside the web app, the shared `config.system` list,
  the typed `cli` verbs and what stays generated. The index covers the 5 plugins, the build pipeline, the
  capability registry and the 13 doctor checks.
- **`moku-system`**, the `@moku-labs/system` pack, synced to `0.2.0`: store, notify, clipboard, tray and
  deep-link behind a Tauri/web provider seam. The skill teaches the per-capability subpaths, `SystemResult`
  narrowing, explicit notification permission and the optional `@tauri-apps/*` peers.
- One eval case per pack: `native-second-app`, `system-result-not-runtime`.
- Both catalogs come from the release tag source. Where upstream `llms.txt` disagrees with the source, the
  index says so and the source wins.

### Changed
- The registry entries `native` and `system` point at their packs and carry the synced versions, so
  `/moku:upgrade` now offers `moku-native-version` and `moku-system-version`. `/moku:check` suggests the two
  packs when a project depends on the frameworks.

## 0.71.2 (2026-09-21)

Wording left over from #15, and three frameworks join the registry. No code changes.

### Added
- **`common`, `native` and `system` in the framework registry** (`moku-frameworks.md`), with their
  `moku-<key>-version` upgrade migrations. They are registered at `knownVersion: "0.0.0"`: `/moku:upgrade` stays
  silent for them until the first `moku-sync <key>`. `native` and `system` have no pack yet. `@moku-labs/game`
  (in development) and `@moku-labs/ai` (not verified) are left out on purpose.

### Fixed
- **Every scoped test command is the project's runner.** `moku-quality-validator`, `build-verification.md`
  (regression run) and `tdd-protocol.md` said `bun test <dir>`. They now say `bunx vitest run <dir>`, with
  `bun test` only for a project without `vitest`.
- `memory-schema.md` no longer says validators may keep `memory: user`. The field switches Write and Edit on,
  and 0.71.1 removed it from every agent.
- `agent-preamble.md` drops the project-memory rule: no agent has persistent memory, so it never applied.

## 0.71.1 (2026-09-21)

A real `/moku:build` of `@moku-labs/game` on 0.71.0 hit nine tool defects (#15). Nothing new, every row is a fix.

### Fixed
- **`moku-verify-artifacts --run` tests with Vitest** (`bunx vitest run <dir>`) when the project depends on
  `vitest`. `bun test` failed green suites: Bun's runner has no `vi.stubGlobal` and no
  `expectTypeOf(...).parameter`. Projects without Vitest keep `bun test`.
- **The shell guard judges the files a command writes**, not `src/` tokens in its text. A redirect writes the
  word after it; `tee`, `touch`, `mv`, `cp`, `install`, `ln` and `sed -i` write the files they name. `2>/dev/null`,
  `2>&1`, heredoc bodies and quoted patterns name nothing, so `grep -rn x src/ 2>/dev/null` and a heredoc into
  `.planning/*.md` pass at any station. Targets are placed against the project root, `cd` included, so commands
  aimed at another repository pass. A writer behind `xargs` or `find -exec` is judged by the words that can name
  its files, so `grep -l x src/*.ts | xargs sed -i …` is still refused outside a writing station.
- **The commit hook judges only the `git add` / `git stage` / `git commit` part of a command.** A read-only
  command next to it (`git check-ignore .planning`, `ls .planning`) and a heredoc commit message that mentions
  `.planning/` no longer block.
- **A paused change reads as paused.** `moku-rails status` and the prompt hook print
  `Paused: <id> … inside station "plan": <reason>` instead of `Debt [stuck-station]`. The reason is kept in the
  ledger until work continues.
- **Read-only agents are read-only again.** `memory: user` switched Write and Edit on over the `tools` list of
  `moku-plan-checker`, `moku-architecture-validator`, `moku-error-diagnostician`, its deep variant and
  `moku-researcher`, and let the plan checker cite memory files. The field is gone from all five.
- **`moku-builder-deep` has `maxTurns: 80`**, the number the wave reference promises. Builders lint each file as
  it turns green and return the contract before turns run out. They test with `bunx vitest run <dir>` in a
  Vitest project, like the verify script.
- **Plugin `index.ts` limit is 40 effective lines** (`spec/15 §2.5`, Very Complex), and
  `pluginIndexMaxLines` in `.claude/moku.local.md` overrides it.

### Docs
- `build-wave-execution.md` and the `moku-build-wave` workflow no longer use `isolation: "worktree"`: a worktree
  has no `node_modules` and no `.planning/`. Builders share one tree, kept apart by disjoint folders and the
  command ban.
- `plan-stages.md` and the plan skill describe the size-L route after `moku-rails scope`: a delta spec for the
  new scope, one gate, back to build.

## 0.71.0 (2026-09-19)

The first end-to-end run of 0.70.0 built a real site and showed where the rails leaked: the conductor ran
once in 18 turns, an open change inside `build` admitted any later work, builders never ran for an app, and
the hooks judged projects by a text search of `package.json`. Report: [`docs/revival/E2E-REPORT.md`](./docs/revival/E2E-REPORT.md).

### Breaking
- **The rails are opt-in per directory.** Hooks act only where a moku session was started
  (`.planning/state.json`) or the project is initialized (`.planning/moku.md`). The `@moku-labs/` text search is
  gone, and with it every block in repositories that never asked for moku (#14). `moku-rails open` and `enter`
  refuse outside a session and name the step.
- **Optional stations need a decision.** `enter plan`, `build` and `close` refuse while an optional station
  before them is neither done nor skipped with `moku-rails skip <station> --reason`.

### Added
- **`moku:session`** skill and `moku-rails session start [--root <dir>]`: settle the directory, create it when
  new, put it on the rails. A session started for a folder below the conversation's cwd is remembered, so the
  prompt and stop hooks find it.
- **Prompt hook** (`UserPromptSubmit`): hands the model the project's standing and the routing rule with every
  request and marks it unrouted. The write gate refuses source until `open`, `enter`, `continue` or `scope` ran.
  Off the rails it is silent, except for one hint toward `moku:session` when the person names moku.
- **`moku-rails continue`** and **`moku-rails scope "<what is new>"`**. Scope sends a size M or L change back in
  front of plan, so new work gets a delta spec before it is built.
- **The discussion page** (brainstorm): on request, the reasoning goes on a page with diagrams, an options
  table, open questions with proposed answers and a decisions log. The person comments and corrects it there;
  the agreed page becomes the context file. Offered once when someone brings an idea and not a task.

### Changed
- One root rule for every hook: the nearest directory on the rails at or above the file, not the session's cwd.
- The session hook no longer writes `.planning/moku.md`; only the init station does.
- Conductor: a new project is size L; stations run through their skills, never by hand; a yes from before the
  spec existed does not approve it; no commands or station names are handed to the person; a table maps plain
  phrases to stations.
- Build: an app with no custom plugins builds through builders, one page or island per unit, with a code review
  per wave.
- E2E: triggers on "check it in the browser, on a phone"; never waits on a background reviewer.
- Clean archives the Astra triage, design decisions, asset manifests and discussion pages before it removes
  their folders.
- Init removes `build_worker_script` and `migrate_script` from an app's `ci.yml` when the scripts do not exist.
- Verify spawns validators in batches of the parallel-agent limit.

## 0.70.0 (2026-09-19)

The revival. The plugin had been quiet for 83 days while Claude Code shipped 82 releases, Opus 5 and
Fable 5.1 arrived, and Codex gained GPT-6 Astra. The core ideas held up; the scaffolding around them was
written for older models and a 200K window. Full reasoning: [`docs/revival/DECISIONS.md`](./docs/revival/DECISIONS.md).

### Breaking
- **One plugin became six.** `moku` (core) plus the packs `moku-web`, `moku-design`, `moku-worker`,
  `moku-room`, `moku-maintainer`. Reinstall: `/plugin install moku@moku`, then the packs you use.
- **Commands became skills.** Same names (`/moku:build` …); `/moku:design` is `/moku-design:design`,
  `/moku:e2e` is `/moku-web:e2e`, `/moku:next` is replaced by the conductor.
- **Source writes are gated.** In a moku project the agent cannot write `src/` before init or outside an
  open change at a writing station. Plugin option `rails`: `strict` (default), `warn`, `off`.

### Added
- **The conductor** (`moku` skill): plain-language entry that reconciles, classifies, proposes and drives.
- **The rails**: `moku-rails` CLI, `.planning/state.json` ledger, write gate, stop gate, session status.
- **The change loop**: work after creation travels as a change of size S, M or L; `plan` has a delta-spec
  route, `build` has a small-fix route, every change closes on the same checklist and is archived with its outcome.
- **Astra**: `moku-astra review|generate|edit|probe` through the Codex CLI, typed findings, asset manifests,
  triage protocol, Fable fallback.
- **Design modes**: UI, API (usage first) and architecture.
- **Release skill** with thin workflow templates for `moku-labs/ci`; `init` scaffolds CI from the first commit.
- **Evals** for every plugin (`claude plugin eval`), with the 0.62.4 baseline recorded.
- **Tests**: `node:test` suites for the rails, hooks, the artifact verifier and the Astra wrapper.
- `docs/pack-template` for new framework packs.

### Changed
- **Models**: Fable orchestrates and judges, Opus builds and reviews, Sonnet validates under the skeptic's
  supervision. Every agent and lifecycle skill pins `model` and `effort`.
- **Agents 28 → 18**: four structure validators, two style validators and two quality validators merged
  into three; two researchers into one. No agent spawns agents.
- **Hooks 22 scripts → 15**: one write gate instead of six hooks per write.
- Skills and agents rewritten in plain language: reasons instead of capitals, no personas, no
  re-verification pressure, references instead of duplication (`plan` 476 → 133 lines).
- One output style, `moku`: the user's language, English code, tables, diagrams and concrete examples.

### Removed
- Agents: validation-coordinator, wave-judge, brainstorm-synthesizer, design-synthesizer, design-critic
  (the orchestrating session does this work), verifier (now `moku-verify-artifacts`, a script).
- Hooks: per-prompt context injection, the custom permission script, notifications, sounds, loggers,
  the brainstorm guard and planning-write approver (the rails cover them).
- Task DAG and every `TodoWrite` / `Task*` instruction (the tools no longer exist on current models),
  200K-context throttles, `ultrathink`, dead `mcp__Claude_Preview__*` tool names.
- The 512-line CI reference with two full workflow listings; the YAML lives once, in `moku-labs/ci`.

### Fixed
- The SubagentStop logger read a payload field that does not exist and never matched plugin-qualified
  agent names; it is now a tested node hook.
- The design command's frontmatter was invalid YAML, so it loaded with empty metadata.
