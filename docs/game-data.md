# Game data

**No game data is in the repo or the build.** The user exports from their
own running game and imports the game folder that holds the export, so
data matches their game version, SF+ version and mod list. Each source
format gets one importer in `src/core/import/` that converts it into the
internal schema ([architecture.md](architecture.md)). Without the game at
hand, the user takes the [default game data](#default-game-data) the site
hosts: one such import, published by hand.

## Sources

| Source                                                      | How the user gets it                                                                           | Status                                                                  |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `ProductionModeler.kdata` from the **KModelerExporter** mod | In-game chat command `/modeler-generate`; written to `<game>/FactoryGame/KMods/ModelerExport/` | **Primary.** Structure below verified on a real SF+ export (2026-12-03) |
| `game_data.json` from the **Modeler Mod Recipes** mod       | In-game chat command `/mmr "<path>"`                                                           | Not needed while `.kdata` covers everything                             |
| Vanilla `Docs.json`                                         | `<game>/CommunityResources/Docs/`                                                              | Not needed; `.kdata` covers vanilla too                                 |
| The game folder itself                                      | "Import game folder…" in the top bar                                                           | **Ports, Filtrator, boilers:** [The game's files](#the-games-files)     |

The user imports both from one place, the game folder: the app takes the
`.kdata` from `FactoryGame/KMods/ModelerExport/`, adds the Filtrator's
and the boilers' recipes from the game's files, then reads the ports of
that game data's
buildings from them. Without an export in the
folder, the ports go to the game data already open, with a warning; with
neither, the import is refused. A `.kdata` dropped on the window imports
alone, without ports ([ui.md](ui.md#import)).

The `.kdata` format belongs to K-Mods and is undocumented. The importer
checks `kind` and `schemaVersion` and refuses versions it doesn't know,
instead of guessing.

## `.kdata` structure

Verified on an export with SF+, KLib, FicsitFarming, AB_FluidExtras and
Refined Power: 1,035 parts, 629 machines, 1,358 recipes, about 184 MB.

A zip archive, entries **stored without compression**:

| Entry                       | Content                                                                                                                                                                                                                       |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `kdata.json`                | `{ kind: "production-modeler-game-data", schemaVersion: 2 }`                                                                                                                                                                  |
| `catalog/parts.json`        | Items and fluids: `id`, `name`, `form` (`solid` / `liquid` / `gas` / `unknown` for buildings), `icon`, `stackSize`, `sinkPoints`, `canSink`, `sourceMod`                                                                      |
| `catalog/recipes.json`      | `id`, `name`, `alternate`, `duration`, `ports[]`, `producerIds[]` (machines), `progressionIds[]` (what unlocks it), `excludedFromModeler`, `assemblyId`                                                                       |
| `catalog/machines.json`     | `id`, `name`, `clock { min, max, canChange }`, `power { consumption, production, exponent, scalesWithClock }`, `productionBoost` (somersloop slots), `cost[]`                                                                 |
| `catalog/progression.json`  | Milestones, research, events: `tier` (0–10), `unlockRecipeIds[]`, `unlockMachineIds[]`, `unlockItemIds[]`, `dependencyIds[]`                                                                                                  |
| `catalog/special.json`      | SF+ special buildings: `assemblies` (crops, boilers, heaters, air collector, slug profiles), `resourceSources` (extractors, purity, Modular Miner profiles), `moduleRules`, `transports` (belt and pipe tiers), `depotUpload` |
| `catalog/i18n.json`         | Translations (18 MB)                                                                                                                                                                                                          |
| `assets/static/wiki/**.png` | Icons, 1,328 files, 60 MB                                                                                                                                                                                                     |
| `wiki/**`                   | Wiki records and 80+ language files (100 MB); read from it: `records/building.json` (footprints, generators' water) and `records/item.json` (slugs)                                                                           |

Rules learned from the data:

- **Numbers are strings, often exact fractions:** `"6"`, `"5/2"`,
  `"193/146"`. Parse both forms.
- **Recipe ports** carry `amount` per cycle **and** `perMinute` already
  computed, plus `chance` (all `deterministic` so far).
- **The same item can fill several ports** of one recipe: the SF+
  "Monochrome Crushed …" recipes list two outputs of 15 Crushed X each.
  The importer merges them into one flow with the summed rate.
- **Fluids are stored ×1000:** 20 m³ appears as `20000`. The importer
  divides by 1000 (core works in m³ — [architecture.md](architecture.md#units)).
- **`excludedFromModeler: true`** marks building costs and other
  non-production recipes: 603 of 1,358 recipes are usable.
- **Icons:** an `icon` value such as
  `/KLib/Assets/Parts/Production/Crushed/UI/Icon_CrushedIron_256` is the
  file `assets/static/wiki/KLib/Assets/Parts/Production/Crushed/UI/Icon_CrushedIron_256.png`.
- **Unlocks:** `progressionIds` mixes milestones, MAM research, alternate
  schematics and events, and `tier` alone can't tell them apart (MAM
  research is listed as tier 0). The kind is read from the id's path,
  checked in this order:
  - `/Events/` or `XMas` → event (FICSMAS)
  - `/MAM/` or `/Research/` → research
  - `/Alternative/` (SF+) or `/Alternate` (vanilla) → alternate
  - `/ResourceSink/` or `/Sink/` → shop (AWESOME Shop; no production
    recipe uses one, only cosmetic belt and pipe variants)
  - anything else → milestone, at its `tier` (`Tutorial` and
    `Schem_GameStart` are tier 0)

  A recipe can have several unlocks (Gas Filter: MAM and milestone 8). 12
  usable recipes have none (Air, the turbines, seed extraction): they take
  their building's `progressionIds` from `machines.json` (Air Collector T3,
  Steam Turbine Mk.1 T3, Seed Extractor MAM).

  Buildings keep their own `progressionIds` as `unlocks` too: on the SF+
  export (2026-12-09) 27 of the 28 buildings recipes use have them
  (Foundry T2, Manufacturer T4, Particle Accelerator T8; Converter by
  research or T9), all but "Recipe Helper". They give an alternate its
  tier ([planner.md](planner.md#input-and-output)).

- Ids are game asset paths, stable across re-exports.

## What the importer keeps

Read only `kdata.json`, `catalog/*` except `i18n.json` and two files of
`wiki/records/` (`building.json`, `item.json`), then the icons of what
was kept. On the SF+ export above that
takes under 0.1 s in Node and gives:

- **Recipes:** not `excludedFromModeler` — 603. A recipe naming an unknown
  item is dropped with a warning (none so far).
- **Items:** parts with a known `form` that a kept recipe uses or makes,
  or a kept building costs — 363 (every building cost part is also made
  by a recipe). Equipment, trophies and building descriptors drop out.
- **Machines:** those kept recipes run on — 28, with their `cost` and
  their somersloop amplifier read from `productionBoost`: output with
  every slot filled = `baseMultiplier + slots × multiplierPerSlot`, power
  × that to `powerExponent`. 15 have slots: 2× each, except the Refinery
  (base 1/2) at 1.5×. Partial picture: 2× matches the game for vanilla
  buildings; the Refinery's 1.5× and partly filled slots are not checked
  in game.
- **Icons:** 421 PNGs, 24 MB. An icon missing from the zip becomes `null`.
- **Special:** recipes with an `assemblyId` (39) are flagged; they run on
  SF+ special buildings. Their `special.json` assembly (same id) adds:
  - **Plots** (30): the assembly's `unsupportedReason` as the recipe's
    `note` — ideal rates; platform, Harvester and capacity not modelled.
  - **Air Collector** (3: Air, Toxic Air at a node and at a pillar):
    `airCollectorProfile` `minimumAmount` / `maximumAmount` per
    `productionTime` seconds, ×1000 for gases, becomes `rateRange`: Air
    30–180 m³/min (recipe 50), Toxic Air 45–90 (60) and 30–90 (30). How
    height, scan hits and crowding move it is not exported.
  - **Turbines** (6: Mk.1, Mk.2, Super HV × Steam or Energized Slug Slime):
    `turbineRpm` (15,000 / 30,000 / 100,000) read on the `generator` role's
    `rpmGeneratorProfile.curve` in `machines.json`, the best generator
    wins → a **Power** output in MW: 200, 400, 10,000. Partial picture: it
    assumes one generator per turbine; the export marks the platform
    contract unverified. Curve keys are joined by straight lines (the game
    uses cubic tangents); every exported RPM sits on a key or past the
    last, where the last value holds.
  - **Boilers and heaters** have assemblies but no recipes: rates live only
    in the boiler's description, heater fuel use nowhere. The folder
    import adds them ([Heaters and boilers](#heaters-and-boilers)).
- **Generators that burn a fuel** (Biomass Burner, Coal-Powered and
  Fuel-Powered Generator, Nuclear Power Plant; 17 recipes in SF+): one
  recipe per fuel in `machines.json` `generatorProfile.fuelProfiles`,
  named "<fuel> (<generator>)", Power first. The base game's rule, not
  checked in SF+: power is `generatorProfile.powerProduction` MW; fuel a
  minute is that × 60 over the fuel's `energyMJ` in `parts.json` (per
  item, per litre of a fluid); water or coolant is MW ×
  `fuel.supplementalToPowerRatio` litres a second, from the building's
  record in `wiki/records/building.json`; waste is the profile's
  `wastePerMinute`. The profile's own `supplementalPerMw` (2 for coal's
  ratio of 2.5, 10 for nuclear's 0.1) fits neither and is not used. The
  export's `wiki/records/recipe.json` lists the same burns with every
  time set to 1 s: not to be used. Coal: 20/min + 30 m³ Water → 200 MW;
  Uranium Fuel Rod: 0.8/min + 60 m³ Coolant → 10,000 MW + 24 Uranium
  Waste, the export's own figure.
- **Slugs** (24 recipes in SF+, two per slug): a Slug Terrarium's and a
  Slug Hatchery's, from the eggs' records in `wiki/records/item.json`
  ([Slugs](#slugs)).
- **Power:** an item with id `power`, form `power`, added when a recipe
  outputs it.
- **Raw:** kept items listed in any `special.json` `resourceSources[].resourceIds`
  — 19 in SF+: Dirt, Peat, Loam, Coal, Crude Oil, Nitrogen Gas, the ores
  (Montanion, Callanite, Aurovite, Siterite, Larrussite), Uranium, Raw
  Kyalite, SAM, Sulfur, Water, Chlorine Gas, Kerr Crystal, Algal Mass. SF+
  has no Iron Ore in any recipe; iron comes from Siterite Ore.
- **Transports:** `special.json` `transports`, one entry per kind and Mk.
  (its `tier` field). Lifts and Clean Pipelines repeat a tier and only add
  unlocks. Pipe capacity is ×1000 like fluid rates. In SF+: belts 60, 120,
  270, 480, 780, 1200/min at milestones T0, T1, T3, T5, T7, T9; pipes 150,
  300, 450 m³/min at T2, T4, T6.
  - Each entry's `id` is its buildable in `machines.json`, with its
    `cost`: the belt or pipe (`Transport.built`, not the Clean Pipeline)
    and, for belts, the lift (`Transport.lift`), told apart by name. In SF+
    a belt and its lift cost the same (Mk.1: 1 Screws, 1 Iron Plate); Mk.6's
    lift costs twice its belt.
- **Fittings** (`DataPack.fittings`): what a floor plan places besides
  them, read from `machines.json` by class name, vanilla only: Conveyor
  Splitter and Merger, Pipeline Junction (the cross), Stackable Conveyor
  Pole and Pipeline Support, Foundation (1 m). In SF+ the three foundation
  heights cost the same.
- Each of these keeps its class's asset path (`id`), and the splitter,
  merger and junction get their `ports` from the game folder like a
  building, for the [layout file](layout-file.md). Data imported before
  2026-12-26 has neither. **Unverified:** those three's ports have not been
  looked at on a real folder yet.
- Their cost items are kept like a building's. Data imported before
  2026-12-04 has neither: the floor plan's build list shows counts without
  costs until the game folder is imported again.
- **How a cost scales** is not in the export (only `mMeshLength` 200 on
  belts and pipes, `mMeshHeight` 200 on lifts). The wiki
  (satisfactory.wiki.gg, Conveyor Belts and Conveyor Lifts, read
  2026-12-04): a belt about one price per 2 m, rounded up; a lift one per
  2 m of height, the height rounded up to whole 2 m. Its Pipelines page
  gives no rule: pipes are taken to cost like belts, not checked in game.

The pack's id is the export's `dataVersion`. The app keeps only the
latest import: each one replaces the stored pack before it.

## Default game data

A phone has no game folder to import, so the site hosts one data pack
anyone can take instead ([ui.md](ui.md#import)). It is the maintainer's
own import, ports included, and only matches that game version and mod
list; the user's own import replaces it at any time.

- **Made by** `pnpm default-data "<game folder>"` (`tools/default-data.ts`):
  the folder's export through `importKdata`, the rest through `openFolder`,
  as the app's own import does. The pack as JSON and its icons go into one
  zip, stored, cut into parts of 20 MiB (`src/core/default-data.ts`), and
  are written to `local-data/default-data.json` in the shape
  `wrangler kv bulk put` takes. On the SF+ install above (2026-12-09):
  363 items, 603 recipes, 28 buildings, 384 icons, 22.2 MB in 2 parts.
  Each building's and item's icon is written once more on its own, as
  `art.<n>` (384 of them), for the
  [welcome screen's backdrop](ui.md#import): it shows a few before
  anything is downloaded.
- **Kept in** Cloudflare KV, namespace `DEFAULT_DATA`, apart from the repo
  and the deploy: `meta.json` (the pack's id, when it was published, its
  mods, how many parts, bytes and `art` icons), `data.0`, `data.1`, … and
  `art.0`, `art.1`, … A publish is one write per key, about 390 of KV's
  1,000 free writes a day.
  `pnpm default-data:publish` uploads the file
  ([build.md](build.md#default-game-data)). KV, not R2: free without a
  payment card, one command to upload; its 25 MiB a value is why the zip
  is in parts. Emptying the namespace takes the offer away.
- **Served by** the Worker at `/default-data/meta.json` and
  `/default-data/data.<n>`, and the icons at `/default-data/art.<n>` as
  PNGs. The app asks for parts and icons with `?v=<publishedAt>`
  (not the pack's id: the same export published again, read by a newer
  importer, has other parts under the same id), so they are
  cached for good and a new publish is fetched anew.
- **Taken by** the app like an import: it replaces the game data in the
  browser and is kept in IndexedDB, with `publishedAt` saying it is the
  default. A later publish shows on the import pin as "Newer default".
- The app reads it only if the pack's `schemaVersion` is the app's own:
  after a change of the schema, publish again. Data published before
  buildings had `unlocks` (the publish of 2026-12-09) works, but lists
  alternates on a building from tier 0 until published again.
- Checked on the live site (2026-12-09): a browser without game data took
  the default and opened the planner. For a minute or so after a publish
  the parts can still answer 404 while KV spreads them.
- ponytail: icons go out as exported, 256 px PNGs, most of the 22 MB;
  scale them down in the script if the download is too slow on a phone.

**Rights:** not settled. Coffee Stain ships `Docs.json` for community
tools without a license; the mods' data and icons (SF+, KLib,
FicsitFarming, Refined Power, AB_FluidExtras) are their authors', and no
license was found for them or for the exporter's output (looked
2026-12-09). The site is free and for friends; take the data down if an
author asks.

## Building geometry

`wiki/records/building.json` holds one record per buildable (630 in the SF+
export) with the class defaults as `classData`, matched to a machine by
`classPath` (the machine's id). Checked on that export (2026-12-03/04):

- **Footprints, imported:** `classData.mClearanceData[]`, boxes in
  centimetres (`ClearanceBox.Min` / `Max`), each put through its
  `RelativeTransform` (rotation, scale, translation). `Type` is
  `CT_Default` for the body or `CT_Soft` for small extras on top (poles,
  chimneys). The importer keeps each `CT_Default` box as its bounds after
  its transform (`Machine.boxes`) and the bounds of them all
  (`Machine.footprint`); some boxes have `Min` above `Max`, read either
  way round.
  - The boxes show a building's shape where the footprint hides it. The
    Reformer has two: a 14 m wide body (y −5 to 3 m, 12 m high) and a 10 m
    wide back part (y 3 to 13 m, 9 m high), with its side belt outputs in
    the back part. The Assembler and Smelter have a smaller upper box on a
    full-size lower one; the Manufacturer's front 8 m are 3.8 m high, the
    rest 11 m.
  - 22 of the 28 buildings the planner uses have boxes; the three turbines
    and the three farming plots have none. The turbines get theirs from
    the game folder ([Platforms](#platforms)).
  - Sizes: Constructor 8 × 10 m, Smelter 5 × 10 m, Foundry 10 × 10 m,
    Manufacturer 18 × 20 m. The Particle Accelerator comes out at
    37 × 27 m: 18 of its boxes are turned, and a union without the turns
    overstates it.
  - **Checked against the user's blueprints:** in "4x Constructor row",
    "8x Smelter row" and "4x Foundry row" the buildings stand side by side
    at 8, 5 and 10 m: the footprint widths.
- **Splitters, mergers, pipe junctions:** soft boxes of 4 × 4 m (splitter,
  merger) and 2.4 × 2.4 m (junction); [floor-plan.md](floor-plan.md) uses
  them.
- **Foundations:** `mWidth` × `mDepth` × `mHeight`: 800 × 800 × 100, 200
  or 400 cm; ramps add `mElevation`.
- **Belts and pipes:** splines between two connections, `mConnection0` and
  `mConnection1`, named (`…:ConveyorAny0`) but without a position.
- **Stacking:** the Stackable Conveyor Pole and the Stackable Pipeline
  Support stack every 2 m (`mStackHeight` 200); a Conveyor Lift's mesh is
  2 m high (`mMeshHeight` 200), a belt's 2 m long (`mMeshLength` 200).
  [floor-plan.md](floor-plan.md#levels) stacks belts 2 m apart from this.
- **Port positions are not in the export:** a production building's
  `classData` names none of its belt or pipe connections. They are in the
  game's own files (below).

## The game's files

The app reads building ports from the game folder the user picks, the
[sizes of what stands on a platform](#platforms), and
the recipes of the [Filtrator](#filtrator) and of
[boilers on heaters](#heaters-and-boilers), which the export lacks;
nothing else ([Recipes and unlocks](#recipes-and-unlocks) says why). The
research (2026-12-03, game 1.2.4.1 on Unreal Engine 5.6.1, SF+ and the
mods above) used a throwaway CUE4Parse script, not in the repo; the app's
reader was checked against its output (2026-12-04).

- **Packages:** IoStore (`.utoc` / `.ucas`), every block Oodle Kraken, in
  `FactoryGame/Content/Paks/` and each mod's
  `Mods/GameFeatures/<mod>/Content/Paks/Windows/`. The open-source
  `oozextract` decompresses them ([stack.md](stack.md)); no Epic DLL
  needed.
- **Properties are tagged:** each carries its name, type and size, in the
  game's packages and the mods' alike, so no property map (`.usmap`) is
  needed.
- **SF+ patches** are YAML files on disk, not in the packages (below).

### Ports

- **Where ports live:** components of the building's Blueprint class, as
  `SCS_Node` templates in its `SimpleConstructionScript`:
  `FGFactoryConnectionComponent` (belt; `mDirection` `FCD_OUTPUT`, else
  input), `FGPipeConnectionFactory` / `FGPipeConnectionComponent` (pipe;
  `mPipeConnectionType` `PCT_CONSUMER` / `PCT_PRODUCER`),
  `FGPowerConnectionComponent`. `RelativeLocation` (cm) and
  `RelativeRotation` (degrees) are relative to the parent node
  (`ChildNodes`), else to the building's origin. A parent Blueprint class
  adds its own nodes, which the child's `InheritableComponentHandler`
  overrides; ports a C++ class creates are subobjects of the class default
  object. Example, Constructor: input at (0, −300, 100) facing −Y, output
  at (0, 300, 100) facing +Y.
- **Coverage:** all 222 classes read (208 buildings and their parents,
  vanilla and every mod). 25 of the 28 buildings the planner uses have
  belt or pipe ports; the three FicsitFarming plots have only power.
- **Checked against the game:** in 20 of the user's blueprints, 552 of 582
  belt and pipe ends that plug into a building sit exactly (0 cm) on the
  computed port, vanilla, SF+ / KLib and RefinedPower alike. The other 30
  are expected: a lift's top end moves with its height, and a pump, valve
  or junction placed onto an existing pipe ends both halves at its centre.
- No SF+ patch touches a port; one moves a footprint (the Mini Water
  Extractor's `mClearanceData`).

### Platforms

Refined Power's turbines, generators, heaters and boilers stand on
platforms, and none of them, platforms included, has a clearance box: the
export's `mClearanceData` is empty. The folder import sizes the turbines
and boilers (`game-files/platforms.ts`, read 2026-12-25) from what the
game draws:

- **Mesh bounds:** a building's `StaticMesh`, its `ExtendedBounds`
  (`Origin` and `BoxExtent`, cm), a tagged property of the mesh asset.
  How close that is to a clearance box: the Composter's mesh is
  8.2 × 19.7 m against a box of 8 × 20 m, the Cooking Hub's 12.2 × 16 m
  against 12 × 16 m.
- **Where it stands:** the building's `mPlatformAttachmentClass` (often on
  its Blueprint parent) names what it attaches as. A platform's
  `mDecoratorClass` is a Blueprint with a component per spot, each an
  `mAttachmentClass` and a place. The smallest platform with a fitting
  spot is taken, as the buildings' descriptions have it: Mk.1 and Mk.2
  turbines on the Converter Platform, though they fit the Super Conductor
  Platform too.
- **The footprint** is both, in the building's frame. Converter Platform:
  9.2 × 22.7 m, one turbine and one generator; Super Conductor Platform:
  32.2 × 48.1 m. The generator is left out: only the Super HV one reaches
  past its platform, by 0.8 m.
- Partial picture: without clearance the game lets platforms overlap;
  that they stand edge to edge is the floor plan's rule, not checked in
  game.
- **Farming plots** are not sized. Their Farming Platforms do have
  clearance boxes in the export: Mk1 36 × 32 m for 4 plots, Mk2 52 × 48 m
  for 9 (`mPlotCount`; the classes are named `…Mk2` and `…Mk3`). All
  ports are the platform's, on one side: a belt in, a belt out, four
  pipes in ([why no row](floor-plan.md#not-laid-out)).

### How the app reads them

`src/core/import/game-files/`, in the browser, from the files of the
picked folder (`<input webkitdirectory>`). A `.ucas` (the game's is
7.7 GB) is read only in the ranges a package needs.

1. **Mount:** the folder holding `FactoryGame/Content/Paks/global.utoc`
   is the game's root. Every `.utoc` under `FactoryGame/Content` and
   `FactoryGame/Mods` is read with the package names of its directory
   index; the folder's mods are its `.uplugin` files. Names compare
   without case, as in Unreal: the Water Pump's id and the Mk.2 pump's
   class name differ in case from the files.
2. **Packages** (Zen): a 52-byte summary; versioning info if the package
   has it (the game's don't, the mods' do: Zen version 3, UE5 version
   1017); the offsets of the Verse cell maps; then the names. An export's
   data starts at the header size plus its cooked serial offset. An import
   leads to a native class (the script objects in `global.utoc`) or to an
   export of another package, by its public export hash.
3. **Properties:** tags as Unreal Engine 5.4 and later write them: name,
   full type name, size, flags. Only what the walk needs is decoded
   (objects, names, enums, bools, ints, floats, arrays, vectors,
   rotators, a curve's keys, plain structs); anything else is skipped by
   its size.
4. **The walk** above for each of the pack's machines (ids are package
   names), with full rotation: ports facing up or down get their real
   facing.

Result on the install above: all 208 buildings in 0.6 s (Node, local
disk), every belt and pipe port as the script found it (position to
0.1 cm, same direction). Picked in the browser (2026-12-04), the folder
gave the SF+ game data's 28 machines their ports, 25 with belt or pipe
ports, the same as in Node; not timed there. The ports go into the pack's
machines (`Machine.ports`).

### Filtrator

The Filtrator (KLib `Build_Cleaner2`, class `KLBuildableCleaner`) is in
the export's `machines.json` without a recipe: what it does is not an
`FGRecipe` but five SF+ data assets, one per fluid it takes (Tailings
Slurry, Algal Mass, Wastewater, Flue Gas, Slug Slime). The folder import
reads them (`game-files/cleaner.ts`) and `importKdata` turns each into a
recipe of the Filtrator, named "<fluid> (Filtrator)", unlocked with the
building.

- **The assets:** `/SatisfactoryPlus/AssetDatas/Cleaner/PDA_Cleaner_<Slag,
BioWater, WasteWater, FlueGas, SlimeLow>`, found by that folder name.
  `mProductionTime` (6 s in all five); `mInFluid` and `mOutFluid`, each
  an item and an `Amount` ×1000 (`Desc_None` for no fluid out);
  `mBypassProducts`, the solids, each `mProduceItem`, `mProduceAmount`
  and its own `mProductionTime`; `mCleanerItemInfo`, the same three for
  the filtration medium (only Flue Gas names an item: Crushed Gangue, 1
  per 2 s); `mNeedCleanItem` (Wastewater, Flue Gas), not used.
- **How the game runs them:** every slot at once. The fluid goes in per
  `mProductionTime` while each solid comes out on its own time; one item
  in several slots adds up. Checked in game (the user, 2026-12-09):
  Tailings Slurry 4 m³ → 4 Crushed Iron, 4 Crushed Copper, 2 Crushed Tin,
  2 Cold Slag per 6 s; Wastewater's screen reads 60 m³/min in, Water
  40 m³/min out, 30/min each of Crushed Zinc, Caterium, Nickel and
  Cobalt, "Filtration medium not required", 10 MW: all as imported.
- **The recipe:** the fluid and the medium in; the solids out first, so
  one of them is the main output, then the fluid left over.
- Partial picture: Flue Gas takes its medium as an input used up at the
  asset's rate (30 Crushed Gangue/min), not checked in game; a game mode
  setting (`GM_CleanerSpeed`) scales the Filtrator's speed and is not
  read; Algal Mass and Slug Slime are not checked in game.
- The export has the same assets without the fluids' amounts, which is
  why the folder is read: `wiki/records/item.json`, the record of the
  fluid going in, field `cleaner`.
- The Filtrator's ports read as two belt inputs and two pipes without a
  way (2026-12-09), though it has a belt output: its floor plan row is
  not to be trusted yet.

### Heaters and boilers

Steam for the turbines comes from a boiler standing on a heater (Refined
Power's modular power, with SF+'s numbers). Neither has an `FGRecipe`:
SF+ keeps a data asset per thing a boiler boils and per fuel a heater
burns. The folder import reads them (`game-files/heat.ts`) and
`importKdata` makes one recipe per boiling × fuel, 104 in SF+, named
"<product> (<fuel>, <boiler>)" and built in the boiler.

- **Boiler assets:** `/SatisfactoryPlus/AssetDatas/RRD/RP/Boiler/` (4:
  Water → Steam and Spent → Energized Slug Slime, for Mk.1 and Mk.2):
  `mTier`, `mInput`, `mOutput` (an item and an `Amount`, a fluid's
  ×1000), `mDuration`, `mBoilerCurve`. The curves are assets in the same
  folder: `FloatCurve.Keys`, each a temperature (`Time`) and a speed
  (`Value`).
- **Heater assets:** `…/RRD/RP/Heater/` (28, one per fuel; one disabled
  by `mIsDisabled`): `mType` (which heater takes it: Biomass when not
  stored, Coal, Solution, Nuclear), `mInput` (the fuel), `mOutput` (Flue
  Gas, Sour Gas, Water, nuclear waste; none for some), `mDuration`,
  `mMaxHeatValue`, `mHeat`, `mMinHeatValue`.
- **How it is taken to run:** the heater burns `mInput` and gives
  `mOutput` every `mDuration`, whatever the boiler does (the heaters'
  descriptions say so) and holds `mMaxHeatValue` °C; one boiler on it
  does a cycle every `mDuration` ÷ the curve's value at that
  temperature. Checked against the boilers' descriptions, which list
  their rates per temperature: Mk.1 20 Water → 40 Steam a minute at
  500 °C up to 100 → 200 at 2000 °C, Mk.2 30 → 60 up to 150 → 300; all
  twelve come out as imported. One Mk.1 boiler at 500 °C makes the
  40 m³/min one Mk.1 turbine takes.
- **Values not stored** are the class's defaults, which are in the mods'
  code. `mDuration` 6 s: the Mk.1 boiler stores none and its described
  rates fit only 6; the Mk.1 steam turbine stores none and the export,
  read in the running game, says 6. `mMaxHeatValue` 500: the solid fuel
  heaters' descriptions give 500 °C as their temperature, and no solid
  fuel but Carbon Powder stores one.
- **The recipe:** fuel and the boiled fluid in; the product first, then
  the heater's waste. An item on both sides is counted once (burnt
  Hydrogen leaves Water, which the boiler takes). Unlocked with the
  later of the two buildings. The heater is found by its kind in the
  building's class path (`CoalHeater`), the boiler by `BoilerMk<tier>`.
- Partial picture, none of it checked in game: that a heater holds
  `mMaxHeatValue` in steady running (`mHeat`, taken to be how fast it
  warms up, and `mMinHeatValue` are not used); the 6 s for heater fuels
  that store no time (Fuel, Ionized Fuel, Excited Photonic Matter); one
  heater under one boiler. The heater is not a building of the recipe:
  it is missing from the build list and the floor plan.
- The export's `wiki/records/recipe.json` has 108 "boiler with heater"
  records for the same pairs, every time set to 1 s (Coal 60/min):
  wrong, not used. Its Filtrator records are wrong the same way.

### SF+ patches

SF+ changes vanilla and other mods' classes when the game starts, from
YAML files ("DataForge"): `Mods/GameFeatures/SatisfactoryPlus/DataForge/**`
(849 files) and cross-mod packs in `Mods/KPatchwork/DataForge/**` (220),
which also name mods that are not installed (AB_CableMod).

- **Kinds,** by `type`: `cdo` (709, class default properties), `schematic`
  (32, recipes added to a schematic), `dataasset`, `sound`, `resourcenode`,
  `research`.
- **A `cdo` patch** names a `target` class (or a list), or picks classes
  with `ofClass`, `where`, `matchName` and `excludeClasses`. Each property
  has a `path` and a `value`; `op` is `append`, `append_unique`, `clear` or
  `remove_at`, else the value replaces. Example: Iron Plate becomes 6 Iron
  Ingot → 4 Iron Plate in 12 s.
- Partial picture: the order patches apply in, and what wins when two
  touch one property, are not known.

### Recipes and unlocks

Why game data stays with the `.kdata`: read from the files, it needs SF+'s
patches redone and still misses rules in compiled code, while
KModelerExporter takes the merged state inside the game and comes from
Kyrium, who also makes SF+, KLib and KDataForge. Compared with the SF+
export above:

- **Recipes:** 591 of its 603 usable recipes are classes in the files; the
  other 12 are SF+ data assets (plots, turbines) and Air Collector ids the
  exporter makes up. As the files stand, 519 have the export's
  ingredients, products, duration and buildings; with the `cdo` patches
  applied, 531.
- **The other 60 are all packaging:** the export has 1 container for 1 m³
  of a liquid or 2 m³ of a gas, in 1 s; neither the files nor the patches
  say so. Partial picture: where that rule comes from (compiled code of SF+
  or of the exporter) is not known.
- **Unlocks:** 588 of 617 schematics unlock the export's recipes, from the
  files plus the `schematic` patches for installed mods. The rest: cosmetic
  recipes the export leaves out, and `cdo` patches that replace a
  schematic's `mUnlocks` (Research_Alien_ActiveSAM unlocks SF+'s
  Recipe_Constructor_RSAM), which the check didn't apply.
- Not checked: items, buildings' power, clock and costs, `special.json`,
  icons, translations.

## Save files

`readSave` (`src/core/import/save.ts`) reads what a player has unlocked
from a `.sav`; `progressFromSave` turns it into a plan's tier, research
and alternates. Checked (2026-12-25) on the user's saves of game 1.2 (save
version 60), SF+ and vanilla, against the SF+ export above.

- **The file:** a header (`int32` header version, save version, build,
  then names and the mod list), then zlib chunks of up to 128 KiB, each
  with a 49-byte header: tag `C1 83 2A 9E`, `0x22222222`, chunk size
  (`int64`), algorithm (1 byte), packed and full size (`int64` each),
  both again. A 6.4 MB save inflates to 115 MB, so chunks are inflated
  one at a time and dropped.
- **Two lists are searched for by name,** nothing else is parsed:
  `mAvailableRecipes` (the recipe manager) and `mPurchasedSchematics` (the
  schematic manager: milestones, MAM research, alternates and shop
  alike). Each name is in a save once. Their tag has carried the full type
  (`ArrayProperty` of `ObjectProperty`) since save version 53; older saves
  are refused, load and save them in the game. An entry is a level (empty)
  and a class, `<id>.<name>_C`, where `<id>` is the export's id.
- **They fit the export:** in the SF+ saves all bought schematics (246 in
  the larger one) are in `progression.json`, and a usable recipe is in
  `mAvailableRecipes` exactly when one of its `progressionIds` is bought.
- **Tier:** the highest with a milestone bought. Milestones can be bought
  in any order within the reached tiers, and a plan knows only whole
  tiers, so it allows some recipes the save lacks: 15 in the SF+ save at
  tier 6, 12 by two open tier 6 milestones and 3 by research nodes that
  share a name. Nothing the save has is left out, except FICSMAS recipes,
  which a plan never uses.
- **Research** is ticked by the schematics, not the recipes: recipes the
  importer makes up (Filtrator, boilers, slugs) are not in the save's list.
  That needs `Unlock.id`, which game data imported before 2026-12-25 lacks;
  it must be imported (the default: published) again.
- **A save of other mods** has none of the game data's tier 0 milestones
  and is refused; both vanilla saves were.

## Slugs

A Slug Terrarium and a Slug Hatchery take no `FGRecipe`: KLib keeps one
data asset per slug (12). The export has no recipe for them in
`catalog/`, but the running game's values for each slug sit on its
items' records in `wiki/records/item.json`, field `slugData` (the same
on the slug and on its egg; the egg's has `isEgg`). `importKdata` reads
the eggs' records and makes two recipes per slug:

- **"<egg> (Slug Terrarium)":** 2 slugs every `breeding.dieTime`, 2 ×
  `foodConsumePerCycle` of `food` every `foodDuration`, giving 2 ×
  `productionCountEggs` eggs every `breedingTime`. Blue Slug: 2.4 slugs +
  12 Grain Meal → 12 eggs a minute.
- **"<slug> (Slug Hatchery)":** one egg every `incubation.duration`,
  `fluidConsume` litres of `fluid` every `fluidConsumeTime`, giving one
  slug. Blue Slug: 30 eggs + 6 m³ Water → 30 slugs a minute.
- **Eggs as items:** `catalog/parts.json` has only three of the twelve
  eggs; the others become items from their records (name, `image`,
  `stackSize`).
- **Buildings:** found by the name in their class path (`Build_Breeder`,
  `Build_Hatchery`); the recipes unlock with them.

How sure this is: the times are seconds and a slug lays for as long as
it lives (said by a player, 2026-12-09, not measured). That a terrarium
holds a pair and both lay is read from the export's own
`wiki/records/recipe.json` (class `KAPISugHatchingData`), which lists the
slug and the eggs twice; its hatching records have every time at 1 s and
are not used. Not checked in game: the pair, the fluid's rate, whether a
hatchery takes one egg at a time.

Left out:

- **The other slugs an egg may give** (`incubation.possibleSlugs`, each
  with a `probability`; a Lime egg gives a White Slug at 25): how the
  chances combine, and the asset's "fixed chance" multiplier, are in
  KLib's code.
- **What a slug wants** (`feeling`: heat, humidity, day or night;
  `comfortableWith`) and the hatchery's modules that set it: the recipes
  take it as met. A game mode setting (`GM_SlugEnvironmentRandomizer`)
  can change the wanted heat and humidity per save.

## Known gaps

- **SF+ special buildings without rates:** Modular Miner rates (roadmap
  _Waiting on export data_). Their products count as materials to
  supply.
- **Filtrator and boiler** recipes come only with an import of the game
  folder ([Filtrator](#filtrator),
  [Heaters and boilers](#heaters-and-boilers)): a `.kdata` alone has the
  buildings without them, and leaves them out.
- **Other SF+ data assets in the game folder** (all read 2026-12-09; not
  imported). They are the mods' recipes for buildings that take no
  `FGRecipe`; our package reader opens them. A value equal to the class
  default is not stored, and those defaults are in the mods' code. The
  export's `wiki/records/recipe.json` has records made from the same
  assets, with times that are not the game's.
  - `/SatisfactoryPlus/AssetDatas/RRD/RP/Cooler` (6, the Flue Gas and
    Steam Stacks): `mItem`, `mAmount`, `mDuration`; 75 m³/min of a gas,
    150 of Steam, into the air. Not imported: a recipe that makes
    nothing has no place in a chain, where what is left over is a
    byproduct.
  - `…/RRD/RP/Turbine` (7): `mItem`, `mWasteItem`, `mMaxRPM`; the export
    already gives these as recipes.
  - `…/RRD/RP/Generator` (4, with their curves): power by RPM; in the
    export as `rpmGeneratorProfile`.
  - `…/Miner/PDA_Extract_<resource>` (14, Modular Miner): needed and
    refused modules, drill tier, fluids that speed it up. What a miner
    gives is a resource, which the planner takes as a rate you have.
  - `/KLib/Assets/Buildings/SlugHatching/Desc/PDA` (12, one per slug):
    the slugs' data. Not read: the export has the same with the class
    defaults filled in ([Slugs](#slugs)); here a value at its default
    (a Lime Slug's hatch time) is missing.
  - `…/Manu/ManuModificator_<building>` (19): input and output
    multipliers per building, most disabled; what they do is not known.

- **Buildings that make power from nothing the planner counts**
  (geothermal generators, wind and water turbines, solar panels): not
  imported. The export has their range (`generatorProfile.environmentPower`),
  but as a recipe without inputs any of them would win every Power plan.
- **Ports** (roadmap M9) are not in the export: game data has them only
  when imported from the game folder. Footprints come with the export
  ([Building geometry](#building-geometry)); game data imported before they
  were read has none until it is imported again.
- SF+ is in alpha and changes often — expect frequent re-imports, which is
  why plans carry version stamps.

## Test data

- The real export never enters git. Importer tests use small hand-written
  fixtures in the `.kdata` shape. `local-data/default-data.json`, the
  default game data as made for upload, stays out of git the same way.
- For manual checks, copy an export into `local-data/` (gitignored). The
  dev server serves it at `/local-data/ProductionModeler.kdata`.
- `ports.local.test.ts` reads a real install when `SATISFACTORY_DIR` is set
  and compares it with `local-data/ports.json`, the CUE4Parse script's
  output; skipped otherwise. The game-files tests that always run use
  hand-built bytes.
- `floor.local.test.ts`, when `SATISFACTORY_DIR` is set, lays out the
  Modular Engine floor from `local-data/ProductionModeler.kdata` and the
  install's ports (read once, then kept in `local-data/ports-read.json`)
  and prints what [floor-plan.md](floor-plan.md) measures: size,
  crossings, lifts, levels. Run it with `--silent=false` to see the print.
- The old KMods wiki dumps from the original brief
  (`Satisfactory-KMods/SatisfactoryPlusWiki`,
  `Satisfactory-KMods/contentlib_compare_tool`) have no license and are
  superseded by real exports: don't use them.
