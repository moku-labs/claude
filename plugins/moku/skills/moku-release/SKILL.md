---
name: moku-release
description: Sets up and runs CI, versioning and npm publishing for moku packages, and CI plus Cloudflare deploy for moku apps, the same way in every project. Also orders the steps for shipping a moku game: the web build or a store build. Use when someone asks how to publish, release, version, ship a game, set up GitHub Actions or CI, fix a failed release, or when the conductor reaches the release station.
when_to_use: First publish of a package, any later release, a release or CI that fails, migrating a project off a hand-written workflow, or the release station of a change.
allowed-tools: Read, Write, Edit, Bash, Glob, Grep, AskUserQuestion
model: fable
effort: medium
---

# Releases for moku projects

Every moku package releases the same way: a merge to `main` ships a patch, a person ships a minor
or a major, and two thin workflow files with no tokens do the work. The
logic lives once, in the `moku-labs/ci` repository, so a fix there reaches every project. Do not
write or paste workflow YAML by hand; hand-written copies are what drifted apart before.

On the rails this is the `release` station: `moku-rails enter release` first, `moku-rails done release`
last. It is optional for a change, and required once: the first cycle of a package closes only with a
green `release:doctor`.

## Who releases what

| Who releases | Version | How |
|---|---|---|
| a merge to `main` | patch, always | `publish.yml` runs on the push. Nobody dispatches it. |
| a Dependabot auto-merge | patch, always | `dependabot-automerge.yml` dispatches `publish.yml` after its merge. |
| a person | minor | `bun run release minor` |
| a person, for a milestone | major | `bun run release major` |

- You never choose the version. A merge gives a patch, and that is the only release you cause.
- Run `release minor` or `release major` only when the person asks for that release in their own
  words. Never propose a major yourself.
- Do not run `release patch` after a merge: the merge already released it. It stays for one case, a
  failed auto-release that the person asks you to repeat.

## Wait for the release before you close

A change to a package is not finished at the merge. It is finished when npm serves a version that
holds the commit.

```bash
git checkout main && git pull
bun run release wait
```

`release wait` refuses a commit that `origin/main` does not hold. Then it waits for the first
release tag that holds `HEAD` and for npm to serve that version. It prints the version.

- Run it after every merge of a package change, before `moku-rails close` and before you say the
  work is done. Report the version it printed.
- Run it when the next step needs the new version: a consumer app or another package that has to
  install it. Do not install `latest` and hope; wait, then install the version it printed.
- A red result is not a close. Read `gh run view <id> --log-failed`, then `release:doctor`. Tell the
  person what failed. The change stays open until a version is out or the person says to close anyway.
- "no publish.yml run started" has two causes. `publish.yml` has no `push: branches: [main]` yet:
  `release:doctor` warns about it, and the fix is that one trigger. Or the PR was merged by
  `GITHUB_TOKEN`, and GitHub starts no push run for such a merge. A Dependabot merge is covered:
  `dependabot-automerge.yml` waits for its merge and dispatches the patch itself. An old copy of that
  file has no such step; take the current one from `node_modules/@moku-labs/ci/examples/package/`.

## The commands

| Command | When | What it does |
|---|---|---|
| `bun run release:setup` | once per project | Idempotent wizard: thin workflows, `package.json` contract, first publish, first tag, trusted publisher (`npm trust github`), branch ruleset, then doctor. |
| `bun run release:doctor` | any time, and before every release | Read-only. One line per check, and for every red line the exact fix. |
| `bun run release wait` | after every merge to `main` | Dispatches nothing. Waits for the auto-release of `HEAD` and verifies the version on npm. |
| `bun run release minor` | a release the person asks for (`minor`, `major`, `prerelease`) | Refuses unless the PR is merged and `HEAD == origin/main`, dispatches the workflow, watches it, verifies the version and dist-tag on npm. |

They come from the `moku-release` bin in `@moku-labs/ci`, a dev dependency of every moku project (`bun add -d @moku-labs/ci`). The same package holds the workflows the thin callers point at.

## What only the human can do

Two logins, once per machine. Ask the person to run them; never handle credentials, one-time codes
or tokens yourself, and never suggest an `NPM_TOKEN` secret. Say in the answer that these logins (and
npm's one-time code at the first publish) are the only steps that are theirs: the rest is commands you
can run.

```bash
gh auth login
```

```bash
npm login
```

When `release:setup` reaches the first publish, npm may ask for a one-time code. That prompt belongs
to the person: run the command with the terminal attached and let them answer.

## The project contract

The central workflows call only these script names. Project quirks live inside the scripts, never in
YAML: a project with two tsconfigs chains both inside its own `typecheck`.

```json
{
  "scripts": {
    "lint": "biome check . && oxlint",
    "typecheck": "tsc --noEmit",
    "test": "vitest run",
    "build": "tsdown",
    "validate": "publint && attw --pack . --profile node16",
    "release:setup": "moku-release setup",
    "release:doctor": "moku-release doctor",
    "release": "moku-release"
  },
  "publishConfig": { "access": "public" }
}
```

The script name is the contract, not its body. A legacy-stack project keeps
`"lint": "biome check . && eslint ."` (`lint-stacks.md`), and CI does not change.

`repository.url` has to match the git remote, or provenance fails with `E422`.

## Files a project carries

| Project | File | Source |
|---|---|---|
| package | `.github/workflows/ci.yml` | `examples/package/ci.yml` |
| package | `.github/workflows/publish.yml` | `examples/package/publish.yml`. The file name is a contract: npm trusts this name. |
| app | `.github/workflows/ci.yml` | `examples/app/ci.yml`: validate on PRs, deploy to Cloudflare on `main`. |

Sources are paths inside the installed package, `node_modules/@moku-labs/ci/`. The CLI reads them from
its own install and this plugin keeps no copy: one home for the files, nothing to drift.

`release:setup` writes the package files itself. The `init` skill copies them at scaffold time, so CI
exists from the first commit. For an app the person sets the two Cloudflare secrets themselves:

```bash
gh secret set CLOUDFLARE_API_TOKEN
```

```bash
gh secret set CLOUDFLARE_ACCOUNT_ID
```

## Trying a package before it is released

Every pull-request commit of a package is published to pkg.pr.new by the `preview` job of the shared
CI. Nothing reaches npm and no token is involved; a bot comments the install command on the PR. Use it
to test a framework change in a consuming app before cutting a version:

```bash
bun add https://pkg.pr.new/@moku-labs/core@42
```

`42` is the PR number; a commit sha works too. A preview URL must never reach `main`: the `lint` job
and `release:doctor` both refuse it, so switch the dependency back to a real version before merging.
The pkg.pr.new GitHub App has to be installed on the organization once, and the package repository
has to be public.

## A game

A game is not a package. Nothing goes to npm, and the three `release:*` commands do not apply. At this
station the person picks a target: the web, the stores, or both. The scripts and the `config.ts` of a
game belong to the `moku-game` skill (`references/hello-world.md`, `references/device.md`), and the
packager to the `moku-native` skill. Load them for the details. This section only orders the steps.

**Web.** `bun run build` writes the production page and the packed assets to `dist/web`. A game got
the app caller at init, `examples/app/ci.yml`. It runs `lint`, `typecheck`, `test:coverage` and `build`
on every pull request, and the `deploy` script on every push to `main`. The template's `deploy` only
prints that no target is picked. To ship the web build, replace that script with the command that
uploads `dist/web` to the host the person names. The workflow passes the two Cloudflare secrets, as
for an app.

**Stores.** The game needs a `native` section in `config.ts` and `@moku-labs/native` as a dev
dependency. The builds run on the person's machine:

```bash
bun run native doctor ios        # what the machine lacks for the target; a warning does not fail it
bun run native build ios         # the device build: the .ipa lands in dist-native/ios/
bun run native build android     # the release .apk lands in dist-native/android/
```

`bun run native build ios --simulator` builds the unsigned `.app` for the simulator. That is a check
for the e2e station, not a release.

Not automated. Say so before the person expects it:

- **Signing.** The `config.ts` of a game has no signing field. For iOS the person signs in to Xcode
  and picks the team by hand in the generated Xcode project under `.moku/tauri/`, Signing &
  Capabilities, before the device build. That folder is generated and git-ignored, so the choice is
  not in the repository. Never enter Apple or Google credentials yourself, and never write a secret
  into the game.
- **The Play bundle.** `moku-game native build android` builds an `.apk`. `@moku-labs/native` can
  build an `.aab` and sign an Android release from a keystore, but the `config.ts` of a game reaches
  neither.
- **The upload.** No command here sends a build to App Store Connect or Google Play. The person does
  that with the store's own tools.
- **The web deploy command.** No pack ships one for a game, and none was run. Agree on it with the
  person, and run it once by hand before `main` runs it.
- **CI.** The game's `ci.yml` builds the web page only. It builds no native app.

The rails are the same as for any project: `moku-rails enter release` first, `moku-rails done release`
last. A game has no `release:doctor`, so the station stays optional for it in every cycle.

## Merging a performance or render PR

`gh pr merge --auto` waits only for the **required** checks. A `perf` check (or a demos run) that is not
required can still be running when the PR merges: that is how a perf PR once landed before its `perf`
check had finished. A PR that changes performance or rendering merges only after every check has
finished, `perf` included:

```bash
gh pr checks <number> --watch      # until every check is done; then read them: all green?
gh pr merge <number> --squash      # only then (the repo's merge method), no --auto for such a PR
```

Any other PR may use `--auto`.

## Walking someone through it

1. New package: run `bun run release:doctor` and read it together. Usually the two logins come first.
2. `bun run release:setup`, staying with the person through the confirmations.
3. From then on: merge the PR, then `bun run release wait`. The patch ships by itself. The person
   runs `bun run release minor` when they decide the work is a release, and `major` for a milestone.
4. A red release: start with `release:doctor`, then the failed job's log (`gh run view --log-failed`),
   then `references/release-model.md`, which lists the known traps with their causes.

## Migrating a project that has hand-written workflows

`release:doctor` reports them as legacy. `release:setup` replaces them and keeps a `.bak`. Extra jobs
a project really needs (a TypeScript version matrix, a CLI end-to-end suite, a bundle-size check)
either move inside a contract script, or stay as an additional local job next to the `uses:` job in
`ci.yml`. They never go back into a copied release workflow.

## Gotchas

- `package.json` `version` on `main` lags behind the tags. That is by design: tags and npm are the truth.
- Dispatching before the PR is merged publishes the old code under a new version. `release` refuses
  to do it; do not bypass it with a raw `gh workflow run`.
- Two merges close together give one run each, and GitHub keeps only the newest waiting run. The
  later version then holds both commits. `release wait` handles it: it asks which tag holds the commit.
- A minor right after a merge comes after the patch of that merge, so the same code has two versions.
  That is expected.
- Required checks are named `ci / lint`, `ci / types`, `ci / test`, `ci / build`. Renaming the job in
  `ci.yml` without updating the ruleset blocks every PR.
- An OIDC identity mismatch on publish means npm did not accept the central workflow as publisher.
  Switch to `node_modules/@moku-labs/ci/examples/package/publish.local-publish.yml` and re-run; details in the reference.
- The first publish has no provenance. Every later one does.
