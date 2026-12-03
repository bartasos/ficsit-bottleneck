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

- **Planner:** inputs on the left (tier, resources, products); the chain in
  the middle as a graph or a table of recipes; the summary on the right
  (machine count, products, to supply, resources used, byproducts). Both
  side panels collapse and resize with the splitter beside them; sizes are
  kept in `localStorage`.
- **Game data:** a list on the left (search, items / recipes, tier filter),
  the selected item's "made by" / "used in" or the selected recipe on the
  right.

## Node card

Modelled on a Production Modeler card the user picked (2026-12-03), built
in `src/ui/nodes/`. Resources, materials to supply, products and
byproducts are small one-port cards; supply has an accent border.

- **Header:** recipe icon in a box, recipe name, building name, outlined
  pill with the main output's rate.
- **Body:** "Inputs" and "Outputs" labels with counts; one tile per port
  with name above rate, its icon next to the connector, the connector on
  the card edge. Long names end in an ellipsis, never overflow. (Planned: a
  port in deficit is highlighted.)
- **Footer:** power drawn (buildings that draw any) and machine count ×
  clock. An Air Collector adds its rate per building, an input bounded by
  the export's range; changing it re-solves. Ideal-rate recipes (plots,
  turbines) get an "Ideal rate" chip whose tooltip says why. (Planned:
  somersloops / shards, built and lock flags.)
- Edges carry a rate label and the slowest unlocked belt or pipe that
  carries it (`2× Mk.3` when one line isn't enough).
- Power flows (turbines to the Power product) read in MW and get no belt
  or pipe.
- The chain is laid out left to right with dagre; a new set of nodes is
  fitted to the view, new rates keep it. Dragged nodes snap back when the
  plan changes.

## Colours

Defined once as custom properties in `src/app.css`: `--bg`, `--panel`,
`--raised`, `--border`, `--text`, `--muted`, `--accent` (with
`--accent-text` on top of it), `--danger`, plus `--radius`. Components use
the variables, never literal colours.
