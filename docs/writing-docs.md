# Writing docs

## One topic per file

Each file under `docs/` covers **one topic** and is named after it, lowercase
kebab-case: `game-data.md`, `git-commits.md`. A reader (or agent) picks what
to open from the file name and its row in the [AGENTS.md](../AGENTS.md) docs
table, so both must say plainly what the doc governs.

- A new topic gets a new file **and** a row in the AGENTS.md table in the
  same change. A doc missing from the table is effectively invisible.
- A topic that grows a distinct sub-topic splits into its own file; two docs
  that keep repeating each other merge.
- No `docs/` subfolders until the flat list stops being scannable.

## What goes where

| Kind of knowledge                       | Place                                                                                 |
| --------------------------------------- | ------------------------------------------------------------------------------------- |
| A rule every task must respect          | AGENTS.md _Non-negotiables_, one line, linking to its doc                             |
| How a topic works, conventions, the why | `docs/<topic>.md`                                                                     |
| A design proposal not yet built         | `docs/<topic>.md`, marked **Proposal** at the top; rewritten as plain docs once built |
| Why one piece of code is the way it is  | a comment at that code ([comments.md](comments.md))                                   |
| What changed                            | the commit message ([git-commits.md](git-commits.md))                                 |

## Confidence, not coverage

Write what you verified. Mark what is only a partial picture, in the text:

> **Unverified:** field names below are from the exporter's source, not yet
> checked against a real export.

Leave out what you half-guessed. Wrong documentation costs more than none.

A doc describes the system **as it is now**. When a change makes a doc wrong,
fix the doc in the same change; history lives in git.

## Markdown style

- Wrap prose at about 80 columns; don't be pedantic about it.
- Fenced code blocks always carry a language tag (` ```ts `, ` ```powershell `).
- Link files in the repo with relative links.
- Prettier formats Markdown as part of `pnpm format`.
