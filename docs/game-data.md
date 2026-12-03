# Game data

**No game data is bundled.** The user exports from their own running game
and imports the file, so data matches their game version, SF+ version and
mod list. Each source format gets one importer in `src/core/import/` that
converts it into the internal schema ([architecture.md](architecture.md)).

## Sources

| #   | Source                                                | How the user gets it                                                                                                                    | Status                                                            |
| --- | ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| 1   | `game_data.json` from the **Modeler Mod Recipes** mod | In-game chat command `/mmr "<path>"`; dumps all loaded vanilla and modded recipes. Recipe multipliers from the save are already applied | First importer. **Field layout unverified** — needs a real export |
| 2   | Vanilla `Docs.json`                                   | `<game>/CommunityResources/Docs/`                                                                                                       | Planned; `satisfactory-docs-parser` (npm) is a reference          |
| 3   | KDataForge `/kdf-reflection` dump                     | In-game command                                                                                                                         | Maybe; only if 1 and 2 leave gaps                                 |

## Known gaps

- **Power draw** may not be in the recipe dump.
- **SF+ systems that are not plain recipes:** modular miners, filtrator, air
  collector, slug breeding. They may need a second export or a small
  hand-maintained supplement file.
- **Building footprints and port positions** (Phase 3) are in no recipe dump;
  they need a separate extraction job.
- SF+ is in alpha and changes often — expect frequent re-imports, which is
  why plans carry version stamps.

## Dev test data — never shipped

Both sets are outdated and **have no license**: use them locally to develop
importers, never commit them, never ship anything derived from them. Keep
them outside the repo (or in a gitignored folder).

- `github.com/Satisfactory-KMods/SatisfactoryPlusWiki`, `public/sf/`
  (Apr 2024): 434 items, 1,087 recipes (573 building costs, 38 alternates)
  with inputs, outputs, durations, machine, unlocking milestone, resource-node
  map data. No power figures.
- `github.com/Satisfactory-KMods/contentlib_compare_tool`, `new/`
  (Jul 2025): 525 ContentLib recipe files; only 337 name their machine. These
  are patches over vanilla, not a complete set.
