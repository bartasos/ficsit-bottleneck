# Encoding, line endings, whitespace

## UTF-8 without BOM, everywhere

Every text file is UTF-8 **without** a BOM. This deviates from the SBCR
default (BOM on hand-edited files), which exists for Delphi and Windows
editors. In a JS/TS project the BOM only causes trouble: JSON forbids it,
and frontmatter parsers (e.g. `.claude/skills/*/SKILL.md`) miss the first
key when it is there.

Check a file from bash: `head -c 3 file | od -An -c` must **not** print
`357 273 277`.

## Line endings: LF

LF for every file, Windows included. `.gitattributes` (`* text=auto eol=lf`)
normalises line endings in the repo, `.editorconfig` tells editors.

## Whitespace

- Two-space indent (`.editorconfig`, Prettier follows it).
- Trailing whitespace trimmed, except in Markdown, where two trailing spaces
  are a line break.
- Final newline required.

`.editorconfig` declares all of this; Prettier enforces it on the files it
formats. Some AI agents' write tools ignore `.editorconfig`, so `pnpm check`
(Prettier) is the backstop.
