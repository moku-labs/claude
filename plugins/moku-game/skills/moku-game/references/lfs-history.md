# Moving a game's picture history into Git LFS

For a game whose baselines and art were committed to plain git before `.gitattributes` put them in LFS.
A new game from `hello-world.md` starts in LFS and never needs this. The rewrite changes every commit
hash, so it is a decision for the person, taken once, with every session of the game paused.

Measured on one game (rehearsal on a throwaway bare clone, 2026-12-07): `.git` packs 4.49 GiB → 347 MiB.
`git lfs migrate import` took 145 s for 2 205 commits on 261 refs, `git gc --prune=now` 478 s. 10 486
objects (4.2 GB) moved to LFS: the baselines and, in that game, its art too.

## The trap: `refs/remotes`

`git lfs migrate import --everything` rewrites the local branches and tags. It does **not** rewrite the
remote-tracking refs (`refs/remotes/origin/*`). They keep the old commits, and with them every old
picture, alive: in the rehearsal they held 2.8 GB and the pack did not shrink. So: first make every
remote-only branch a local ref (step 4), rewrite, then delete the remote-tracking refs before the gc
(step 7).

## Before

- Every session of the game is paused, its work committed, its editor stopped. Each worktree shows a
  clean `git status`.
- `git-lfs` is installed and `git lfs install --local` ran in the game.
- Free disk: at least the size of `.git` three times over (a bundle, the LFS objects and the gc).
- A tool that reads pictures through `git show` breaks; one that reads files from disk does not. A lane
  script that sets skip-smudge filters for the whole worktree turns the art into pointers after the
  rewrite: fix it first.

## The run

Run it in the main checkout. Nothing leaves the machine before step 9.

1. **List.** `git worktree list` and
   `git for-each-ref --format='%(refname:short) %(objectname:short)' refs/heads > ~/backup/<game>-refs-before.txt`.
2. **Backup**, kept until the person says it can go:
   ```sh
   mkdir -p ~/backup
   git bundle create ~/backup/<game>-pre-lfs.bundle --all
   git bundle verify ~/backup/<game>-pre-lfs.bundle
   ```
3. **Detached worktrees out of the way.** A worktree on a detached old commit keeps the old history
   alive. Remove only one that is re-made by a script (a night checkout), with `git worktree remove`.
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
   The object map translates old commit hashes in notes and reports. The baselines are what a new game
   keeps in LFS. Art, sound and fonts (`*.png,*.webp,*.mp3,…`; the measured game took those too) belong in
   the list only for a game whose CI fetches LFS objects: `@moku-labs/ci` does not yet, and its `build`
   packs the art.
6. **Check** before anything is deleted:
   - main's tree outside the LFS paths and `.gitattributes` equals the old main from the bundle;
   - each LFS pointer's oid equals the sha256 of the old bytes;
   - `git lfs fsck` and `git fsck --connectivity-only` pass;
   - `bun run keys --check`, `bun run typecheck`, `bun run test:visual` and `bun run pack` are green.
7. **Drop the remote-tracking refs and shrink:**
   ```sh
   for r in $(git for-each-ref --format='%(refname)' refs/remotes); do git update-ref -d "$r"; done
   git reflog expire --expire=now --all
   git gc --prune=now
   ```
   `git count-objects -vH` shows the new `size-pack`.
8. **Each other worktree** with committed work: `git reset --hard` (the branch now points at the
   rewritten commit with the same content), then `git merge main`.
9. **Push, only on the person's word at that moment:**
   ```sh
   git lfs push --all origin
   git push --force origin main <the branches already on the remote>
   git push --force origin 'refs/heads/origin-only/*:refs/heads/*'
   git fetch origin
   ```
   Never push branches that were never on the remote. Pull requests keep their old refs on GitHub's side
   until GitHub's own gc; that counts against the repository size, not against LFS.

## Undo

Before step 9: `git clone ~/backup/<game>-pre-lfs.bundle`, or `git fetch <bundle> 'refs/*:refs/*'`. After
step 9 the same bundle can be force-pushed back.
