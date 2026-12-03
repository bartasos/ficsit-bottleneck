# TypeScript

## Names

- `camelCase` for variables and functions, `PascalCase` for types and
  Svelte components, `UPPER_SNAKE` only for true module-level constants.
- Files: `kebab-case.ts` for modules, `PascalCase.svelte` for components.
- Names carry units where not obvious: `ratePerMin`, `durationSec`
  ([architecture.md](architecture.md#units)).
- Game ids stay exactly as exported (asset paths), never shortened to `ironIngot`.

## Types

- `type` over `interface`, unless declaration merging is needed (it isn't).
- No `any`. `unknown` at trust boundaries (imported files, `JSON.parse`),
  narrowed by validation.
- No `enum` or `namespace` (`erasableSyntaxOnly`). Use a string-literal union:
  `type Phase = 'flow' | 'solve' | 'layout'`.
- `import type { … }` for type-only imports (`verbatimModuleSyntax`).
- Indexing yields `T | undefined` (`noUncheckedIndexedAccess`): handle the
  missing case instead of asserting it away with `!`.

## Functions and modules

- Named exports only; no default exports (except where a tool demands one).
- Core functions are pure where practical: data in, data out, no hidden
  state. Side effects (storage, files, workers) sit at the edges.
- A one-use helper stays inline; extract it when a second caller appears.

## Errors

- Throw `Error` with a message that names the thing and the value:
  `` `Unknown recipe ${id}` ``. No custom error classes until code needs to
  tell errors apart.
- An importer rejecting a file reports **what** is wrong and **where** (path
  in the file), because the user has to act on it.
- Never swallow an error silently.
