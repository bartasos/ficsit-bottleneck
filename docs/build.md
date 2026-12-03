# Build & run

## Toolchain

- **Node 24+** (`engines` in `package.json`).
- **pnpm**, the version pinned in `package.json` (`packageManager`). Install
  once with `npm i -g pnpm`.
- VS Code: install the recommended Svelte extension (`.vscode/extensions.json`).

## Scripts

```powershell
pnpm install       # after cloning or when package.json changes
pnpm dev           # dev server at http://localhost:5173
pnpm check         # svelte-check (types + Svelte warnings) and prettier --check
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

## Deploy

The app is served by **Cloudflare Workers** as static files at
<https://ficsit-bottleneck.bartasos.workers.dev>: `wrangler.jsonc` points
Cloudflare at `dist/`, with no Worker code yet. Workers Builds is connected
to the GitHub repo and deploys `main` on every push:

- Build command: `pnpm build` (Node 24 and the pinned pnpm come from the
  build image and `packageManager`).
- Deploy command: `npx wrangler deploy`.

The Worker's name in the Cloudflare dashboard (`ficsit-bottleneck`) must
match `name` in `wrangler.jsonc`; the URL is `<name>.<account subdomain>.workers.dev`,
and the account subdomain is changed on the Workers & Pages page. No
Cloudflare token or secret lives in the repo: the dashboard holds the
connection.

## Tests

- Test files sit next to the code: `machines.ts` → `machines.test.ts`.
- Core logic gets tests; UI components don't, until a component holds logic
  worth testing (which usually means the logic belongs in core).
- `pnpm vitest` runs Vitest in watch mode while working.
