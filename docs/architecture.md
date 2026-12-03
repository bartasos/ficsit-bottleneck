# Architecture

## Two layers

- **`src/core/`** — the planner itself, plain TypeScript: internal schema,
  importers, rate calculation, solver. No Svelte imports, no DOM, no
  `window`. Every function is testable with Vitest in Node.
- **UI** (`src/*.svelte`, later `src/ui/`) — Svelte components that render
  core data and turn user actions into core calls. No game logic lives here:
  if a component computes a rate, that computation belongs in core.

The split keeps the expensive-to-get-right logic independent of the canvas
library, and lets Phase 2 move the solver into a Web Worker without
touching the UI.

## Data flow

```
game export file ──► importer ──► data pack ──► plan ──► calculator / solver ──► UI
  (game_data.json,    (core/import/)  (internal     (nodes,     (rates, machines,
   Docs.json, …)                       schema)       links)      clock, power)
```

1. The user exports data from their running game (see
   [game-data.md](game-data.md)) and imports the file.
2. An **importer** validates the file and converts it into a **data pack**:
   items, recipes, machines, unlocks in the internal schema. One importer
   per source format; nothing else reads an exporter's format.
3. A **plan** references recipes in a data pack by id and adds the user's
   layout: nodes, links, target rates, clock settings.
4. The calculator (Phase 1) or solver (Phase 2) derives rates, machine
   counts, clock speeds and power from plan + data pack.

## Internal schema

Not defined yet — it is designed against a real `game_data.json` export, see
[roadmap.md](roadmap.md). Fixed so far:

- The schema is ours. Exporter formats change with mods and game versions;
  only the importers absorb that.
- Ids are the game's class names (e.g. `Desc_IronIngot_C`,
  `Recipe_IngotIron_C`), so a plan survives a re-import.

## Units

| Quantity        | Unit in core          | Notes                                                                                 |
| --------------- | --------------------- | ------------------------------------------------------------------------------------- |
| Item rate       | items / min           | What the game shows                                                                   |
| Fluid rate      | m³ / min              | Game data stores fluids ×1000; importers convert. **Unverified** for `game_data.json` |
| Recipe duration | seconds               |                                                                                       |
| Clock speed     | fraction, `1` = 100 % | Range 0.01–2.5 in the vanilla game                                                    |
| Power           | MW                    |                                                                                       |

A name carries its unit where it is not obvious: `durationSec`,
`ratePerMin`.

## Versioning

Every data pack and every saved plan carries a version stamp (game version,
mod list with versions, import time, schema version). On re-import, plans
whose recipes changed or disappeared are flagged, not silently recomputed.
