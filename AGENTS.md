# Bottleneck+ — Agent / AI guide

Factory / production planner for **Satisfactory**, built to work with modded
games, first of all **Satisfactory Plus (SF+)**. No game data is in the
repo: the user exports it from their own running game and imports the game
folder, so the app matches their game version, SF+ version and mod list;
or, without the game at hand (a phone), takes the default game data the
site hosts.

One repo, one app: a static, local-first web app (Svelte 5 + TypeScript +
Vite), plus a small Cloudflare Worker that relays shared plans and serves
the default game data. Repo:
`github.com/bartasos/ficsit-bottleneck`, live at
<https://ficsit-bottleneck.bartasos.workers.dev>.

## Workflow for every task

**Docs-first comes before any other action — answering, planning or
editing.** It applies to every task, however small it looks: a commit
message, a rename, a one-line fix. The docs exist precisely to govern the
small, easy-to-get-wrong things (commit style, units, naming, where code
goes). If you are about to act without having listed the docs in this
conversation, stop and list them first.

1. Run `Get-ChildItem docs -Filter *.md | Sort-Object Name` to see the docs.
2. Read every doc whose title plausibly governs the task, and its examples,
   **before** drafting output. When unsure whether a doc is relevant, open
   it — listing is cheap, guessing wrong is not.

Then, scaled to the size of the task:

- Present the plan to the user as todo items (one line for a tiny task —
  the docs step above is still not optional).
- Once the user accepts, work through the todo items.
- Use the skills and commands that fit the task.

## Write down what the digging taught you

When a task forces a deep dive — an exporter's format, a solver quirk, how
SF+ models some system — the last step is to record that picture so nobody
has to buy it again: a doc under `docs/` (see
[docs/writing-docs.md](docs/writing-docs.md)), a short comment at the code
it concerns, or the agent's own memory for working habits. This is the
deliberate exception to "comment sparingly" in
[docs/comments.md](docs/comments.md).

The bar is **confidence, not coverage**: write what you verified, mark what
is only a partial picture, leave out what you half-guessed. Wrong
documentation costs more than none.

## Docs

| Doc                                            | Covers                                                                     |
| ---------------------------------------------- | -------------------------------------------------------------------------- |
| [docs/writing-docs.md](docs/writing-docs.md)   | How docs work here: one topic per file, naming, this table, Markdown style |
| [docs/stack.md](docs/stack.md)                 | Chosen tools and why, what is deliberately left out, planned additions     |
| [docs/architecture.md](docs/architecture.md)   | `src/core` vs UI, data flow, internal schema, units, versioning            |
| [docs/game-data.md](docs/game-data.md)         | Export sources and importers, default game data, SF+ gaps, test data       |
| [docs/roadmap.md](docs/roadmap.md)             | The planner goal, milestones M0–M10 with status and done-when checks       |
| [docs/planner.md](docs/planner.md)             | The planner's linear programs: supply rules, solve steps, known limits     |
| [docs/floor-plan.md](docs/floor-plan.md)       | Floor plan: rows of buildings and lines, the chain on one floor; sources   |
| [docs/building.md](docs/building.md)           | Finished building: styles, split over halls and storeys, roofs, walls      |
| [docs/layout-file.md](docs/layout-file.md)     | Layout file: a row in 3D with its ports linked, for the auto-builder mod   |
| [docs/ui.md](docs/ui.md)                       | Look and feel: dark, Production Modeler-style layout, node cards, colours  |
| [docs/collaboration.md](docs/collaboration.md) | Shared plans: share links, what syncs, the relay Worker, limits            |
| [docs/build.md](docs/build.md)                 | Toolchain setup, scripts, the gate before "done"                           |
| [docs/typescript.md](docs/typescript.md)       | TypeScript conventions: strictness, naming, types, errors                  |
| [docs/svelte.md](docs/svelte.md)               | Svelte 5 conventions: runes, components, styling, Svelte Flow              |
| [docs/comments.md](docs/comments.md)           | Whether and when to comment                                                |
| [docs/git-commits.md](docs/git-commits.md)     | Commit messages, branches, linear history on `main`                        |
| [docs/encoding.md](docs/encoding.md)           | UTF-8 without BOM, LF, whitespace                                          |

## Non-negotiables

- **English everywhere:** code, comments, docs, commits, UI. Game items,
  recipes and buildings keep the exact names the game uses.
- **No game data in the repo.** Not committed, not in the build. The
  default game data is published by hand to Cloudflare KV, apart from the
  repo and the deploy
  ([docs/game-data.md](docs/game-data.md#default-game-data)); the dev test
  data has no license and stays outside the repo.
- **Importers convert into the internal schema.** Nothing outside
  `src/core/import/` reads an exporter's format. See
  [docs/architecture.md](docs/architecture.md).
- **`src/core/` stays framework-free:** plain TypeScript, no Svelte imports,
  no DOM. Everything the planner computes is testable without a browser.
- **The gate before reporting a change done:** `pnpm check`, `pnpm test`,
  `pnpm build`. See [docs/build.md](docs/build.md).
- **Linear history on `main`:** pull requests are rebased or squashed, no
  merge commits. See [docs/git-commits.md](docs/git-commits.md#linear-history).
- **A doc that a change makes wrong is fixed in the same change.** A new doc
  gets a row in the table above in the same change.
- **UTF-8 without BOM, LF, everywhere.** See [docs/encoding.md](docs/encoding.md).
- **No secrets in the repo**, and build output (`dist/`) is never committed.

## Layout

```
docs/              one topic per file, indexed in the table above
local-data/        real game exports for manual checks (gitignored)
src/
  core/            framework-free TypeScript: schema, importers, solver
    pack.ts        internal schema (data pack) and its helpers
    default-data.ts  the hosted default game data: a pack and icons in parts
    import/        one importer per export format; save.ts reads a save's unlocks
      game-files/  ports, Filtrator and boiler recipes from the game folder: IoStore, packages
    planner.ts     builds a production chain (linear programs)
    alternates.ts  which recipes a plan may use: research and alternates chosen
    compare.ts     the recipes for one item side by side, each as a whole chain
    diff.ts        what a change did to a result: each row beside what it was
    graph.ts       the chain as nodes and connections, and its layout
    layout.ts      the floor plan's rows: buildings side by side, a line per item
    layout-file.ts a row as a file the auto-builder mod can build from
    factory.ts     the floor: the rows placed together, belts routed between them
    building.ts    a finished building around the floor, designed from a seed
    styles.ts      the styles a building can be in, and what a seed picks from them
    ornament.ts    what gives each style its looks: piers, entrances, towers, trees
    split.ts       the chain split over halls and storeys for that building
    build-list.ts  what a floor or storey takes to build besides buildings, and its cost
    modules.ts     groups of recipes shown as one node
    plans.ts       saved plans: file format, game data stamp
  ui/              Svelte components
    nodes/         node cards for the canvas
  App.svelte       app shell
  state.svelte.ts  app state (runes)
  storage.ts       IndexedDB access
  sync.svelte.ts   live connection of a shared plan (Yjs)
  solver.ts        loads the HiGHS solver
  main.ts          entry point
tools/
  default-data.ts  makes the default game data from a game folder
  kraken-wasm/     Rust source of the Oodle decoder (game-files/kraken.wasm)
worker/            Cloudflare Worker: relay for shared plans, default game data
index.html
vite.config.ts
wrangler.jsonc     Cloudflare: static files and the Worker
```
