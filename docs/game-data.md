# Game data

**No game data is bundled.** The user exports from their own running game
and imports the file, so data matches their game version, SF+ version and
mod list. Each source format gets one importer in `src/core/import/` that
converts it into the internal schema ([architecture.md](architecture.md)).

## Sources

| Source                                                      | How the user gets it                                                                           | Status                                                                  |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `ProductionModeler.kdata` from the **KModelerExporter** mod | In-game chat command `/modeler-generate`; written to `<game>/FactoryGame/KMods/ModelerExport/` | **Primary.** Structure below verified on a real SF+ export (2026-12-03) |
| `game_data.json` from the **Modeler Mod Recipes** mod       | In-game chat command `/mmr "<path>"`                                                           | Not needed while `.kdata` covers everything                             |
| Vanilla `Docs.json`                                         | `<game>/CommunityResources/Docs/`                                                              | Not needed; `.kdata` covers vanilla too                                 |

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
| `wiki/**`                   | Wiki records and 80+ language files (100 MB) — not needed by the planner                                                                                                                                                      |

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

- Ids are game asset paths, stable across re-exports.

## What the importer keeps

Read only `kdata.json` and `catalog/*` except `i18n.json`, then the icons
of what was kept; `wiki/` is never read. On the SF+ export above that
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
    in the boiler's description, heater fuel use nowhere.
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

The pack's id is the export's `dataVersion`, so importing the same export
again replaces it.

## Known gaps

- **SF+ special buildings without rates:** boilers, heaters, slug
  hatcheries, Modular Miner rates (roadmap _Waiting on export data_). Their
  products count as materials to supply.
- **Building footprints and port positions** (roadmap M9) are not in the
  export.
- SF+ is in alpha and changes often — expect frequent re-imports, which is
  why plans carry version stamps.

## Test data

- The real export never enters git. Importer tests use small hand-written
  fixtures in the `.kdata` shape.
- For manual checks, copy an export into `local-data/` (gitignored). The
  dev server serves it at `/local-data/ProductionModeler.kdata`.
- The old KMods wiki dumps from the original brief
  (`Satisfactory-KMods/SatisfactoryPlusWiki`,
  `Satisfactory-KMods/contentlib_compare_tool`) have no license and are
  superseded by real exports: don't use them.
