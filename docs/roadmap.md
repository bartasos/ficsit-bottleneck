# Roadmap

Reference point: K-Mods' Production Modeler
(<https://docs.k-mods.com/production-modeler/>) — closed source, so we build
our own, with modded games (mainly SF+) as a first-class target.

## Phases

1. **Flow planning.** A canvas of recipe nodes and connections; calculates
   item rates, machine counts, clock speed and power.
2. **Automatic chain planning.** Given a target item and rate, find the
   production chain with linear programming (HiGHS as WebAssembly, see
   [stack.md](stack.md)).
3. **Physical layout.** Place buildings in space. Needs building footprints
   and port positions, which no recipe dump contains — a separate extraction
   job ([game-data.md](game-data.md)).

## Next steps

1. Get a real `game_data.json` export from a modded save.
2. Design the internal schema against it and write its importer.
3. Build the canvas: recipe nodes, connections, rate propagation.

## Open questions

- Exact fields in `game_data.json` (blocks step 2).
- Where power figures come from if the recipe dump lacks them.
- How to model SF+ systems that are not plain recipes.

## Reference projects

- Ficsit Companion — MIT, C++/imgui, node-based planner:
  `github.com/adepierre/ficsit-companion`
- Yet Another Factory Planner — solver-based:
  `github.com/hamuz/yet-another-factory-planner`
- `satisfactory-docs-parser` (npm) — `Docs.json` parsing
