# Build & run

## Toolchain

- **Node 24+** (`engines` in `package.json`).
- **pnpm**, the version pinned in `package.json` (`packageManager`). Install
  once with `npm i -g pnpm`. pnpm refuses dependencies whose install
  scripts nobody approved; the approved ones (esbuild, and workerd for
  Wrangler) are listed under `allowBuilds` in `pnpm-workspace.yaml`.
- VS Code: install the recommended Svelte extension (`.vscode/extensions.json`).
- **Rust**, only to rebuild the Oodle decoder
  (`src/core/import/game-files/kraken.wasm`, committed) after changing
  `tools/kraken-wasm/`. Once: `rustup target add wasm32-unknown-unknown`.
  Then:

```powershell
cargo build --release --target wasm32-unknown-unknown --manifest-path tools/kraken-wasm/Cargo.toml
Copy-Item tools/kraken-wasm/target/wasm32-unknown-unknown/release/kraken_wasm.wasm src/core/import/game-files/kraken.wasm
```

## Scripts

```powershell
pnpm install       # after cloning or when package.json changes
pnpm dev           # dev server at http://localhost:5173
pnpm dev:relay     # build, then the relay Worker at :8787 (pnpm dev proxies /sync to it)
pnpm check         # svelte-check (types + Svelte warnings), tsc for worker/, prettier --check
pnpm test          # vitest run
pnpm build         # production build into dist/
pnpm preview       # serve dist/ locally
pnpm format        # prettier --write . (whole repo)
```

## The gate

Nothing counts as done before these pass locally:

```powershell
pnpm check; if ($?) { pnpm test }; if ($?) { pnpm build }
```

`pnpm check` fails on unformatted files — run `pnpm format` first. Unlike
Dart in SBCR, Prettier is pinned in the lockfile, so a repo-wide format does
not churn unrelated files.

Strictness lives in `tsconfig.json`: `strict`, `noUncheckedIndexedAccess`
(indexing an array or record yields `T | undefined`), `noUnusedLocals`,
`noUnusedParameters`, `erasableSyntaxOnly` (no `enum`, no `namespace`).
`worker/tsconfig.json` holds the Worker to the same rules, with the Workers
runtime types instead of the DOM.

## First load

What the first paint doesn't need loads with `import()` when first used,
each in its own chunk: the HiGHS solver (`src/solver.ts`), Yjs with the
sync code (`src/sync.svelte.ts`, on the first shared plan), the
`.kdata` importer with fflate, and the game-folder reader with its Oodle
decoder (`src/core/import/game-files/`). That keeps the main chunk at about 415 kB,
under Vite's 500 kB warning; Svelte Flow, its d3 parts and dagre are the
bulk of it. Don't raise `chunkSizeWarningLimit` to hide the warning:
split off the next thing instead.

## Deploy

The app is served by **Cloudflare Workers** as static files at
<https://ficsit-bottleneck.bartasos.workers.dev>: `wrangler.jsonc` points
Cloudflare at `dist/`, and `worker/index.ts` is the relay for shared plans
([collaboration.md](collaboration.md)). Workers Builds is connected to the
GitHub repo and deploys `main` on every push:

- Build command: `pnpm build` (Node 24 and the pinned pnpm come from the
  build image and `packageManager`).
- Deploy command: `npx wrangler deploy`.

The Worker's name in the Cloudflare dashboard (`ficsit-bottleneck`) must
match `name` in `wrangler.jsonc`; the URL is `<name>.<account subdomain>.workers.dev`,
and the account subdomain is changed on the Workers & Pages page. A new
Durable Object class needs a new entry in `migrations`; the free plan takes
`new_sqlite_classes` only. No
Cloudflare token or secret lives in the repo: the dashboard holds the
connection.

## Tests

- Test files sit next to the code: `machines.ts` → `machines.test.ts`.
- Core logic gets tests; UI components don't, until a component holds logic
  worth testing (which usually means the logic belongs in core).
- `pnpm vitest` runs Vitest in watch mode while working.
- `*.local.test.ts` read a real game install and skip unless
  `SATISFACTORY_DIR` points at one
  ([game-data.md](game-data.md#test-data)).
