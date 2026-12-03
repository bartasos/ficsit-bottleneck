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

Verified on an export with SF+, KLib, FicsitFarming and AB_FluidExtras:
1,035 parts, 629 machines, 1,358 recipes, about 184 MB.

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
- **Fluids are stored ×1000:** 20 m³ appears as `20000`. The importer
  divides by 1000 (core works in m³ — [architecture.md](architecture.md#units)).
- **`excludedFromModeler: true`** marks building costs and other
  non-production recipes: 603 of 1,358 recipes are usable.
- **Icons:** an `icon` value such as
  `/KLib/Assets/Parts/Production/Crushed/UI/Icon_CrushedIron_256` is the
  file `assets/static/wiki/KLib/Assets/Parts/Production/Crushed/UI/Icon_CrushedIron_256.png`.
- **Unlocked tier:** a recipe is available at tier _N_ when one of its
  `progressionIds` points at a progression entry with `tier ≤ N`. Event
  schematics (FICSMAS etc.) sit in the same list.
- Ids are game asset paths, stable across re-exports.

Read only the entries the planner needs (`kdata.json`, `catalog/*` except
`i18n.json`, the icons); skip `wiki/`.

## Known gaps

- **SF+ special buildings** (roadmap M6) need their own logic on top of
  `special.json`: heights, temperatures, modules, curves. Until modelled,
  their products count as materials to supply.
- **Building footprints and port positions** (roadmap M9) are not in the
  export.
- SF+ is in alpha and changes often — expect frequent re-imports, which is
  why plans carry version stamps.

## Test data

- The real export stays outside the repo. Importer tests use small
  hand-written fixtures in the `.kdata` shape.
- The old KMods wiki dumps from the original brief
  (`Satisfactory-KMods/SatisfactoryPlusWiki`,
  `Satisfactory-KMods/contentlib_compare_tool`) have no license and are
  superseded by real exports: don't use them.
