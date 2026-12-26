# Stack

Goal: modern, fast, lightweight. A single-page app served as static files:
data comes from files the user imports, plans are stored in the browser.
The only server code is the Worker: the relay that passes shared plans'
edits along ([collaboration.md](collaboration.md)), and a route that
hands out the default game data
([game-data.md](game-data.md#default-game-data)).

## In use

| Tool                                    | Role              | Why                                                                                                                                      |
| --------------------------------------- | ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| **TypeScript** (strict)                 | Language          | Types for the internal schema catch importer and calculator mistakes at compile time                                                     |
| **Svelte 5**                            | UI framework      | Compiles to small, direct DOM updates. Runes (`$state`, `$derived`) recompute "graph changed → rates → node labels" without memo tuning  |
| **Svelte Flow** (`@xyflow/svelte`)      | Node canvas       | Same team and model as React Flow; pan/zoom, handles, edges, minimap. Nodes are plain HTML + CSS, so they are easy to style              |
| **Vite**                                | Dev server, build | Instant dev reload, Rolldown-based production build                                                                                      |
| **Vitest**                              | Tests             | Shares Vite's config and transforms; runs `src/core` tests in Node                                                                       |
| **svelte-check**                        | Type check        | Type-checks `.ts` and `.svelte` files together, plus Svelte's a11y warnings                                                              |
| **Prettier** + `prettier-plugin-svelte` | Formatting        | One formatter for TS, Svelte, Markdown, JSON                                                                                             |
| **pnpm**                                | Package manager   | Fast, strict `node_modules` (no undeclared dependencies)                                                                                 |
| **fflate**                              | Zip reading       | Small; reads only the needed entries of the 184 MB `.kdata`                                                                              |
| **Valibot**                             | Import validation | Small, tree-shakeable schemas that check imported files at the trust boundary and name the failing path                                  |
| **IndexedDB** (native, no wrapper)      | Persistence       | Holds data packs and icons, too big for `localStorage`, and plans; a few lines of promise wrapping in `src/storage.ts` cover it          |
| **dagre** (`@dagrejs/dagre`)            | Graph layout      | Layered left-to-right layout for the chain; handles loops                                                                                |
| **HiGHS** (`highs`, WebAssembly)        | LP solver         | The planner is a sequence of linear programs ([planner.md](planner.md)); fast and exact                                                  |
| **oozextract** (Rust, WebAssembly)      | Oodle decoder     | The game's files are Oodle Kraken; a Rust port of ooz, wrapped in `tools/kraken-wasm/`. The built `.wasm` is committed: no Rust to build |
| **Cloudflare Workers** (static assets)  | Hosting           | Free, deploys from GitHub on push ([build.md](build.md#deploy)); a Durable Object in the same Worker relays shared plans                 |
| **Cloudflare KV**                       | Default game data | Free without a payment card (R2 asks for one), one command uploads it; holds the pack in parts under its 25 MiB a value                  |
| **Yjs**                                 | Shared plans      | A CRDT: edits from several people merge in every browser alike, so the relay only stores and passes on updates                           |
| **three.js** (`three`)                  | 3D view           | Draws the finished building ([building.md](building.md)); instancing keeps thousands of pieces cheap. Loaded when its tab first opens    |
| **Wrangler**                            | Worker tooling    | Runs the relay locally (`wrangler dev`) and deploys the Worker; pinned so local and Cloudflare builds use the same version               |

Plain Vite + Svelte, **not SvelteKit**: one page, no routing, no server
rendering. Styling is **plain CSS** — Svelte's component-scoped `<style>` plus
custom properties; Svelte Flow themes itself with CSS `light-dark()`.

Every free Kraken decoder comes from **ooz**, which is GPL-3.0-or-later,
so the app is GPL-3.0-or-later too ([LICENSE](../LICENSE)). oozextract
0.5.7 says MIT but calls itself a port of ooz.

TypeScript is pinned to `~6.0` because svelte-check does not support the
TypeScript 7 native compiler yet. Revisit when it does.

## Deliberately left out

| Not used                 | Instead                        | Revisit when                                         |
| ------------------------ | ------------------------------ | ---------------------------------------------------- |
| SvelteKit                | Plain Vite SPA                 | We need routes or server rendering                   |
| Tailwind / CSS framework | Scoped CSS + custom properties | Styling grows hard to keep consistent                |
| ESLint                   | svelte-check + strict tsconfig | A class of bug shows up that a lint rule would catch |
| State library            | Runes in `.svelte.ts` modules  | — (Svelte 5 covers it)                               |
| Accounts                 | A share link is the key (M10)  | Plans are shared with more than friends              |

## Planned additions

Added when the feature that needs them is built, not before:

- **Web Worker for the solver:** HiGHS runs on the main thread; a solve
  takes 15–80 ms on the SF+ export. Move it to a worker when solves get
  slow enough to stutter typing.
- **Layout canvas:** possibly a WebGL renderer (e.g. PixiJS) for roadmap M9 if
  the DOM-based canvas cannot handle building footprints at scale.
- **Desktop app:** wrapping the SPA in Tauri, only if reading the export file
  directly from disk becomes worth it.
