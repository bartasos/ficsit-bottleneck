# Architecture

## Layers

- **`src/core/`** — the planner itself, plain TypeScript: internal schema,
  importers, rate calculation, the planner's linear programs, the chain
  graph and its layout (`graph.ts`), its modules (`modules.ts`), saved
  plans and their file format (`plans.ts`), the floor plan's rows
  (`layout.ts`) and floor (`factory.ts`), and the reader of building
  ports from the game folder (`import/game-files/`). The HiGHS solver and
  the Oodle decoder are WebAssembly, loaded by the UI (`src/solver.ts`,
  `src/state.svelte.ts`) and passed in. No Svelte imports, no DOM, no
  `window`. Every function is testable with Vitest in Node.
- **UI** — `src/App.svelte` and components in `src/ui/` render core data
  and turn user actions into core calls; `src/state.svelte.ts` holds app
  state, `src/storage.ts` the IndexedDB access, `src/sync.svelte.ts` the
  live connection of a shared plan. No game logic lives here: if a
  component computes a rate, that computation belongs in core.
- **`worker/`** — the Cloudflare Worker: the relay for shared plans
  ([collaboration.md](collaboration.md)). It moves and stores Yjs updates
  and knows nothing of plans; the static files come from `dist/` without
  it. It also hands out the default game data from KV, as stored
  ([game-data.md](game-data.md#default-game-data)).

The split keeps the expensive-to-get-right logic independent of the canvas
library, and lets the solver run in a Web Worker without touching the UI.

## Data flow

```
game export file ──► importer ──► data pack ──► plan ──► solver ──► UI
  (.kdata)            (core/import/)  (internal     (inputs,   (recipes, rates,
                                       schema)       groups)    machines, power)
```

1. The user exports data from their running game (see
   [game-data.md](game-data.md)) and imports the game folder that holds it.
2. An **importer** validates the file and converts it into a **data pack**:
   items, recipes, machines, unlocks in the internal schema. One importer
   per source format; nothing else reads an exporter's format. From the
   same folder the machines' ports are added to the pack
   ([game-data.md](game-data.md#the-games-files)). The default game data
   is such a pack, made ahead and downloaded instead
   (`src/core/default-data.ts`).
3. A **plan** (`src/core/plans.ts`) is what the user asked for —
   resources, products, tier, building rates, other plans used as
   buildings — and how they grouped the chain into modules; items and
   recipes by id. A plan used as a building is a copy, so a plan is
   self-contained ([planner.md](planner.md#plans-as-buildings)).
   A plan may also hold a chain drawn by hand (`hand`, `src/core/hand.ts`):
   its nodes, where they are, and their links; the parts of the floor
   plan the user moved by hand (`floor`); and the build list's entries
   ticked as built (`built`); and the seed of its finished building
   (`design`), and whether that keeps to one floor (`oneFloor`).
4. The **solver** derives the chain — recipes, rates, machine counts,
   clock, power — from plan + data pack ([planner.md](planner.md)). Only
   the plan is saved; the chain is solved again whenever the plan opens.
   For a plan with a hand-drawn chain the nodes and links are fixed and the
   solver only balances the flows (`balanceHand`,
   [planner.md](planner.md#hand-drawn-chains)).
5. The **floor plan** lays out each recipe of the chain as a row of its
   buildings, from their footprints, boxes and ports (`rowLayout`), and
   places the rows together on one floor (`factoryLayout`,
   [floor-plan.md](floor-plan.md)), with the parts the plan says were
   moved by hand where they were put.

## Internal schema

`src/core/pack.ts` defines the **data pack**: items, recipes and machines,
plus the mod list and a source stamp.

- **Item:** solid, liquid or gas; icon, stack size, sink points. One
  synthetic item, `power` (form `power`, MW), is what generators output.
- **Recipe:** inputs and outputs as rates at 100 % clock, the machines that
  run it, its unlocks (kind, tier and the schematic's id, absent in data
  imported before it was read; none = available from the start), a
  `special` flag for recipes on SF+ special buildings, a `note` when the
  rates are an ideal case, and a `rateRange` when placement decides the
  rate (Air Collector).
- **Machine:** clock range, average power at 100 %, power exponent, build
  cost, somersloop amplifier (slots, output and power with all filled),
  `unlocks` (absent in data imported before they were read);
  `ports` when imported from the game folder: belt or pipe, in, out or either,
  the game's name, position and facing in the building's frame; in the
  same frame, its solid `boxes` and the `footprint` that bounds them, from
  the export, or from the game folder for a building on a platform.
- **Raw:** ids of the items extractors take from the map.
- **Transport:** belt and pipe tiers: Mk., capacity, unlocks; the belt
  or pipe and its lift with their cost per 2 m.
- **Fittings:** splitter, merger, junction, stackable pole and support,
  foundation, each with its cost: what a floor plan places besides
  buildings. These, belts, pipes and lifts carry their class's asset path
  as `id`, and the first three their `ports` from the game folder (both
  absent in data imported before 2026-12-26), for the
  [layout file](layout-file.md).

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
| Length          | cm                    | As the game: ports, footprints. The UI shows m      |

A name carries its unit where it is not obvious: `durationSec`,
`ratePerMin`.

## Versioning

A data pack carries `schemaVersion` (our schema), its source (format,
format version and the export's `dataVersion`) and its mod list; storage
adds the import time and what the import warned about, for the
[import pin](ui.md#import), and for the default game data when it was
published. A stored pack with an older `schemaVersion` is not loaded: the
user chooses game data again.

Plans are kept in IndexedDB (store `plans`) and saved on every change.
Game data and plans live in this browser only, until there are accounts:
they survive closing it, and the app asks the browser to keep them when
the disk runs short (`navigator.storage.persist()`; a browser may say
no). Clearing the site's data, or a private window, loses them: a plan
file is the backup.

- A plan carries a **stamp**: for each recipe of its chain as last seen,
  the name and a hash of its rates and buildings. Opened with game data
  that changed or dropped one of them, the plan lists them and the canvas
  marks the changed ones, until the user acknowledges; the stamp then
  follows the chain again. The chain itself is solved with the new data
  either way.
- A **plan file** is JSON: `format: "bottleneck-plan"`, `version` (1) and
  the plan. Another version is refused. The file is checked with Valibot
  like an export, and unknown fields are dropped. A field added since
  version 1 is optional, so older files still read: a file without
  `floor` has no parts moved by hand, one without `built` nothing ticked.
- Open module windows are not part of the plan: they stay in this
  browser's `localStorage`, per plan, so sharing
  ([collaboration.md](collaboration.md)) never syncs one person's view to
  another. Neither the stamp nor the share link's key is in a plan file.
