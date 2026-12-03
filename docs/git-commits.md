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

## For AI agents

- Read `git log --oneline -20` before drafting a message; mirror it.
- If a bullet needs more than a few words, it is two changes or it is
  explanation — cut it.
