# Git commit messages

The SBCR style, in English: **very brief**. Not Conventional Commits.

## Style

- **Subject:** one short line, sentence case, no trailing period. Names the
  topic — **never** a `fix:` / `new:` prefix in the subject.
  - `Importer - game_data.json`
  - `Canvas: rate labels on edges`
- **Body** (when there is more than one notable change): one bullet per
  change, a kind prefix and a few words. No other text.
  - `new:` — new feature
  - `update:` — change to existing behaviour
  - `fix:` — bug fix

  ```
  Calculator - clock speed, power shards

  new: per-node clock speed
  update: machine count rounds up per node
  fix: fluid rates 1000x too high
  ```

## What to avoid

- Justifying or explaining. No "because", no "so that", no prose
  paragraphs: the commit says **what**, briefly; the why belongs in docs or
  a code comment.
- Kind prefixes in the subject: ~~`fix: wrong rate`~~.
- Conventional Commits syntax: ~~`feat(core): …`~~.

## Branches

- Small changes go straight to `main`.
- Larger work: `feature/<topic>` or `fix/<topic>` from `main`. Unfinished
  work pushed as a backup goes on `wip/<topic>`, renamed when ready.

## Linear history

`main` is one straight line: no merge commits. Every push to `main`
deploys the live site ([build.md](build.md#deploy)), so each commit on it
passes [the gate](build.md#the-gate).

- **Pull requests** go in one at a time, never with "Create a merge commit":
  - **Rebase and merge** when each commit stands on its own.
  - **Squash and merge** when the branch has fix-up commits or a merge of
    `main`; the squashed message follows the style above.
- **Conflicts:** bring the branch up to date with `main` and run the gate
  on the result before merging. Merging `main` into the branch is fine,
  as squashing drops that merge.
- **Locally:** `git pull --rebase`, `git merge --ff-only`.

## For AI agents

- Read `git log --oneline -20` before drafting a message; mirror it.
- If a bullet needs more than a few words, it is two changes or it is
  explanation — cut it.
