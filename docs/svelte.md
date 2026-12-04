# Svelte

Svelte 5 only — no legacy syntax.

## Reactivity

- **Runes only:** `$state`, `$derived`, `$effect`, `$props`. No `export let`,
  no `$:`, no `svelte/store`.
- Prefer `$derived` to `$effect`. An `$effect` that writes state is almost
  always a `$derived` in disguise.
- Shared reactive state lives in a `.svelte.ts` module (runes work there),
  not in a store library.
- A method of shared state that an `$effect` calls runs its body in
  `untrack` when it reads state it also writes (a counter, a status):
  otherwise that state becomes the effect's dependency and the effect
  loops until Svelte stops it with `effect_update_depth_exceeded`.
- Large arrays replaced as a whole (Svelte Flow `nodes` / `edges`, imported
  data packs) use `$state.raw`: no deep proxy, update by assigning a new
  array.

## Components

- `PascalCase.svelte`, one component per file.
- Props typed with `let { … }: Props = $props()` and a local `type Props`.
- A component renders and dispatches; calculations go to `src/core/`
  ([architecture.md](architecture.md)).

## Styling

- Component-scoped `<style>`; global rules only in `src/app.css`.
- Colours and spacing as CSS custom properties, defined once in
  `src/app.css` ([ui.md](ui.md)). The app is dark (`color-scheme: dark`);
  write colours with `light-dark(<light>, <dark>)` anyway, so a light theme
  stays a one-line switch.
- No inline `style=` except for values computed at runtime (positions,
  sizes).

## Svelte Flow

- Import its stylesheet once, in the component that renders `<SvelteFlow>`.
- Theme it by overriding its `--xy-*` custom properties, not by targeting
  its internal class names: once, on `.svelte-flow` in `src/app.css`, for
  every canvas.
- Custom node types get their own component under `src/ui/nodes/` once they
  exist; node `data` holds ids into the plan and data pack, not copies of
  game data.
