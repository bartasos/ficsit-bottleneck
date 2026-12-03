# Look and feel

Reference: Production Modeler's canvas (screenshot shared 2026-12-03),
which the user is happy with — but **dark**.

## Direction

- **Dark only** for now (`color-scheme: dark` in `src/app.css`). Colours are
  still written with `light-dark()` ([svelte.md](svelte.md)).
- **Accent:** FICSIT yellow-orange for the primary action, selection and
  rate pills; everything else neutral greys.
- Clean and dense, not decorative: small type on cards, clear numbers,
  icons from the game data ([game-data.md](game-data.md#kdata-structure)).

## Layout

| Area                          | Content                                                                   |
| ----------------------------- | ------------------------------------------------------------------------- |
| Top bar                       | Plan name, game data pack, solve / save actions                           |
| Floating toolbar (top centre) | Undo, redo, copy, paste, delete, find, arrange                            |
| Canvas                        | Node graph, dotted background                                             |
| Right side panel              | Summary (inputs, outputs, to supply, power, unlocks), inspector, messages |
| Bottom left                   | Zoom controls, fit view, grid snap                                        |
| Bottom right                  | Minimap                                                                   |

Until the canvas lands (roadmap M3), the top bar switches between two
pages:

- **Planner:** inputs on the left (tier, resources, products), results on
  the right as tables (products, to supply, resources used, byproducts,
  machines per recipe).
- **Game data:** a list on the left (search, items / recipes, tier filter),
  the selected item's "made by" / "used in" or the selected recipe on the
  right.

## Node card

- **Header:** icon, recipe name, building name, rate pill (machine count
  or output rate).
- **Body:** inputs on the left, outputs on the right; one row per port with
  icon, name and rate. A port in deficit is highlighted.
- **Footer:** clock, power, somersloops / shards, built and lock flags.
- Edges carry a rate label; the belt or pipe tier when more than one line
  is needed.

## Colours

Defined once as custom properties in `src/app.css`: `--bg`, `--panel`,
`--raised`, `--border`, `--text`, `--muted`, `--accent` (with
`--accent-text` on top of it), `--danger`, plus `--radius`. Components use
the variables, never literal colours.
