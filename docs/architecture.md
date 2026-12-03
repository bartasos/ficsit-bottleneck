# Architecture

## Two layers

- **`src/core/`** — the planner itself, plain TypeScript: internal schema,
  importers, rate calculation, the planner's linear programs, the chain
  graph and its layout (`graph.ts`), its modules (`modules.ts`). The HiGHS
  solver is loaded by the UI
  (`src/solver.ts`) and passed in. No Svelte imports, no DOM, no
  `window`. Every function is testable with Vitest in Node.
- **UI** — `src/App.svelte` and components in `src/ui/` render core data
  and turn user actions into core calls; `src/state.svelte.ts` holds app
  state, `src/storage.ts` the IndexedDB access. No game logic lives here:
  if a component computes a rate, that computation belongs in core.

The split keeps the expensive-to-get-right logic independent of the canvas
library, and lets the solver run in a Web Worker without touching the UI.

## Data flow

```
game export file ──► importer ──► data pack ──► plan ──► solver ──► UI
  (.kdata)            (core/import/)  (internal     (nodes,    (rates, machines,
                                       schema)       links)     clock, power)
```

1. The user exports data from their running game (see
   [game-data.md](game-data.md)) and imports the file.
2. An **importer** validates the file and converts it into a **data pack**:
   items, recipes, machines, unlocks in the internal schema. One importer
   per source format; nothing else reads an exporter's format.
3. A **plan** references recipes in a data pack by id and adds the user's
   layout: nodes, links, target rates, clock settings.
4. The **solver** derives rates, machine counts, clock speeds and power
   from plan + data pack. Until the canvas (M3), the planner takes a plain
   input (resources, targets, tier) instead of a plan; see
   [planner.md](planner.md). One solver serves both modes: the planner
   (roadmap M2) also chooses recipes; for a hand-edited plan (M4) the
   nodes and links are fixed and it only balances flows.

## Internal schema

`src/core/pack.ts` defines the **data pack**: items, recipes and machines,
plus the mod list and a source stamp.

- **Item:** solid, liquid or gas; icon, stack size, sink points. One
  synthetic item, `power` (form `power`, MW), is what generators output.
- **Recipe:** inputs and outputs as rates at 100 % clock, the machines that
  run it, its unlocks (kind and tier; none = available from the start), a
  `special` flag for recipes on SF+ special buildings, a `note` when the
  rates are an ideal case, and a `rateRange` when placement decides the
  rate (Air Collector).
- **Machine:** clock range, average power at 100 %, power exponent,
  somersloop slots.
- **Raw:** ids of the items extractors take from the map.
- **Transport:** belt and pipe tiers: Mk., capacity, unlocks.

`indexPack` builds the lookups (made by, used in); `availableAtTier` says
whether a recipe is unlocked at a tier.

- The schema is ours. Exporter formats change with mods and game versions;
  only the importers absorb that.
- Ids are the game's asset paths as the export gives them (e.g.
  `/Game/FactoryGame/Resource/Parts/IronIngot/Desc_IronIngot`), so a plan
  survives a re-import.

## Units

| Quantity        | Unit in core          | Notes                                               |
| --------------- | --------------------- | --------------------------------------------------- |
| Item rate       | items / min           | What the game shows                                 |
| Fluid rate      | m³ / min              | `.kdata` stores fluids ×1000; the importer converts |
| Recipe duration | seconds               |                                                     |
| Clock speed     | fraction, `1` = 100 % | Range 0.01–2.5 in the vanilla game                  |
| Power           | MW                    | Also as a flow: the `power` item's rate is MW       |

A name carries its unit where it is not obvious: `durationSec`,
`ratePerMin`.

## Versioning

A data pack carries `schemaVersion` (our schema), its source (format,
format version and the export's `dataVersion`) and its mod list; storage
adds the import time. A stored pack with an older `schemaVersion` is not
loaded: the user imports the file again. Saved plans (roadmap M5) will carry the pack's stamp,
so after a re-import plans whose recipes changed or disappeared are
flagged, not silently recomputed.
