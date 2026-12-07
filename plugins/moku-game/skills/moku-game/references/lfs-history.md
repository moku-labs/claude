# Moving a game's baseline-picture history into Git LFS

For a game whose visual-test baselines (`tests/visual/baselines/**/screen*.webp`) were committed to plain
git before `.gitattributes` put them in LFS. A new game from `hello-world.md` starts that way and never
needs this. Art, sound and fonts stay in plain git, as in the scaffold: CI's checkout fetches no LFS
objects yet.

> **This is a history rewrite with a force-push.** Every commit hash changes. Every other clone (other
> machines, teammates, CI caches) must re-clone or hard-reset to the rewritten branches afterwards. If
> any of them pushes an old branch, the old pictures come back into the history. It is the person's
> decision, taken once, with every session of the game paused.

What to expect:
- **Measured, in a rehearsal that also moved the art** (on a throwaway bare clone, 2026-12-07): `.git`
  packs 4.51 GiB → 347 MiB. `git lfs migrate import` took 145 s for 2 205 commits on 261 refs,
  `git gc --prune=now` 478 s.
- **Baselines only, estimate, not measured:** that game's `screen.webp` history was 3.16 GB of the pack,
  so the pack would end near 1.5 GB.

## The trap: `refs/remotes`

`git lfs migrate import --everything` rewrites the local branches and tags. It does **not** rewrite the
remote-tracking refs (`refs/remotes/origin/*`). They keep the old commits, and with them every old
picture, alive: in the rehearsal they held 2.8 GB and the pack did not shrink. So: first make every
remote-only branch a local ref (step 4), rewrite, then delete the remote-tracking refs before the gc
(step 8).

## Before

- Every session of the game is paused, its work committed, its editor stopped. Each worktree shows a
  clean `git status`.
- `git-lfs` is installed and `git lfs install --local` ran in the game.
- Free disk: at least the size of `.git` three times over (a bundle, the LFS objects and the gc).
- Every other clone is listed (machines, teammates, CI with a cached checkout): each must re-clone or
  hard-reset after step 9.
- A tool that reads baseline pictures through `git show` breaks; one that reads files from disk does not.
- Only if you also include art: a lane that skips the LFS smudge (the `pointers` line of `moku:check`)
  would turn that art into pointers after the rewrite. First run the `undo` line `moku:check` prints next
  to it in every such lane: `git -C <lane> config --worktree --unset filter.lfs.smudge; git -C <lane>
  config --worktree --unset filter.lfs.process; git -C <lane> lfs checkout`. The same holds for moving
  art to LFS later in any other way.

## The run

Run it in the main checkout. Nothing leaves the machine before step 9.

1. **List:**
   ```sh
   mkdir -p ~/backup
   git worktree list
   git for-each-ref --format='%(refname:short) %(objectname:short)' refs/heads > ~/backup/<game>-refs-before.txt
   ```
2. **Backup**, kept until the person says it can go:
   ```sh
   git bundle create ~/backup/<game>-pre-lfs.bundle --all
   git bundle verify ~/backup/<game>-pre-lfs.bundle
   ```
3. **Detached worktrees.** Every worktree on a detached HEAD pins the old history and keeps the old
   pictures alive through the gc. Put each one on a branch (`git -C <worktree> switch -c <name>`), so the
   rewrite carries it, or remove it (`git worktree remove <worktree>`) when a script re-makes it, such as
   a night checkout.
4. **Remote-only branches made local:**
   ```sh
   git fetch origin
   for r in $(git for-each-ref --format='%(refname:lstrip=3)' refs/remotes/origin); do
     [ "$r" = HEAD ] && continue
     git show-ref --verify --quiet "refs/heads/$r" || git update-ref "refs/heads/origin-only/$r" "refs/remotes/origin/$r"
   done
   ```
5. **Rewrite every local ref.** The include list writes the same pattern into `.gitattributes` of
   every rewritten commit, so new baselines follow:
   ```sh
   git lfs migrate import --everything --yes \
     --include="tests/visual/baselines/**/screen*.webp" \
     --object-map=.planning/lfs-object-map.csv
   ```
   The object map translates old commit hashes in notes and reports. Art, sound and fonts
   (`*.png,*.webp,*.mp3,…`, as the rehearsal did) belong in the list only for a game whose CI fetches LFS
   objects: `@moku-labs/ci` does not yet, and its `build` packs the art.
6. **Check** before anything is deleted:
   - main's tree outside the LFS paths and `.gitattributes` equals the old main from the bundle;
   - each LFS pointer's oid equals the sha256 of the old bytes;
   - `git lfs fsck` and `git fsck --connectivity-only` pass;
   - `bun run keys --check`, `bun run typecheck`, `bun run test:visual` and `bun run build` are green.
7. **Each other worktree**, before the gc: `git -C <worktree> reset --hard` (its branch now points at the
   rewritten commit with the same content), then `git -C <worktree> merge main`. Its index still holds
   the old picture blobs until this reset, and the gc keeps every object an index names: run the gc
   first and the pack does not shrink (in a scratch repo it shrank only after a second gc).
8. **Drop the remote-tracking refs and shrink:**
   ```sh
   for r in $(git for-each-ref --format='%(refname)' refs/remotes); do git update-ref -d "$r"; done
   git reflog expire --expire=now --all
   git gc --prune=now
   ```
   `git count-objects -vH` shows the new `size-pack`. A worktree reset after this keeps old objects
   alive again: then repeat the expire and the gc.
9. **Force-push, only on the person's word at that moment:**
   ```sh
   git lfs push --all origin
   git push --force origin main <the branches already on the remote>
   git push --force origin 'refs/heads/origin-only/*:refs/heads/*'
   git fetch origin
   ```
   Never push branches that were never on the remote. Pull requests keep their old refs on GitHub's side
   until GitHub's own gc; that counts against the repository size, not against LFS.
10. **Every other clone, at once:** re-clone, or `git fetch origin && git reset --hard origin/<branch>` on
    each branch it keeps, then delete its old local branches. A CI cache of the checkout is cleared. Until
    then nobody pushes from an old clone: one push of an old branch brings the old pictures back.

## Undo

Before step 9 (the push): `git clone ~/backup/<game>-pre-lfs.bundle`, or `git fetch <bundle> 'refs/*:refs/*'`. After
step 9 the same bundle can be force-pushed back.
