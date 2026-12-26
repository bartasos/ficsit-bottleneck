# Roadmap

Reference point: K-Mods' Production Modeler
(<https://docs.k-mods.com/production-modeler/>) — closed source, so we build
our own, with modded games (mainly SF+) as a first-class target.

## The goal

The first thing the app must do well:

1. Say what you **have**: resources at given rates (e.g. 480 Iron Ore/min).
2. Say what you **want**: one or more products.
3. Say how far you are: the **unlocked tier**, so only unlocked recipes and
   buildings are used.
4. The app **builds the production chain**: picks recipes, counts machines,
   and lists the materials you still have to supply.
5. Several products from one chain are balanced by **priority or
   percentage**; the app decides the numbers, unless a product has a fixed
   amount (a breakpoint) you set.

Hand-editing on the canvas comes after this works. Audience: you and a few
friends — little onboarding needed.

Each milestone ends in something usable and has a **done when** check.
Status: ✅ done, ▶ current.

## Milestones

### M0 — Foundation ✅

Docs and conventions, Svelte + Vite stack, first core function.

### M1 — Game data in ✅

The `.kdata` export ([game-data.md](game-data.md)) becomes a data pack.

- Internal schema: items, fluids, recipes, machines, progression tiers,
  version stamp.
- `.kdata` importer: read the zip in the browser, validate, convert;
  readable errors.
- Data packs and icons stored in IndexedDB; since M9 only the latest
  import is kept.
- Data browser: search items and recipes with icons, "made by" / "used in",
  filter by tier.

- Since 2026-12-09: a default game data hosted by the site, for a phone
  or anyone without the game at hand, chosen on a first screen next to
  the import ([game-data.md](game-data.md#default-game-data)). Published and
  checked on the live site.

**Done when:** your SF+ export imports, and recipe numbers match the game.

### M2 — Planner core ✅

The goal above, as linear programs solved by HiGHS ([planner.md](planner.md)).

- Inputs: available resources and rates, targets (priority, percentage or
  fixed amount), unlocked tier, alternate recipes on / off.
- Output: chosen recipes, machine counts and clock, every flow rate, and
  the materials still to supply.
- Objective: targets first (fixed amounts as hard constraints, then
  priority or shares), then fewest missing materials, then fewest
  resources.
- SF+ special buildings came later, with M6.
- Simple page: input form, results as tables.
- Since 2026-12-09: the alternate recipes a plan may use are chosen one
  by one, apart from MAM research; since 2026-12-12 MAM research too,
  node by node, and new plans start from the progress last set
  ([planner.md](planner.md#input-and-output)), from their tier on; the
  recipes for one item compared side by side, each as a whole chain,
  with weights per resource
  ([planner.md](planner.md#comparing-recipes)).
- Since 2026-12-25: tier, research and alternates read from a save file
  ([game-data.md](game-data.md#save-files)).

Numbers rest on the imported data, so M2 counts as proven: no chain is
checked in game one by one.

**Done when:** "I have X, I want Y and Z at 70 / 30, tier 4" gives a
balanced chain whose numbers check out in game.

### M3 — Plan on the canvas ✅

- The solved chain drawn as a graph, auto-arranged, in the Production
  Modeler style ([ui.md](ui.md)).
- Node cards: recipe, building, machine count, clock, per-port rates.
- Edges with rates; belts / pipes needed per connection.
- Side panel: inputs, outputs, materials to supply.
- Modules: lines of the chain grouped into one card each, opened and
  closed at will, regrouped by hand; click a node to trace it
  ([ui.md](ui.md#modules)).

**Done when:** the M2 result is readable at a glance.

### M4 — Edit and re-solve ✅

Done, as [planner.md](planner.md) and [ui.md](ui.md#recipe-settings)
describe:

- Lock a recipe, set a card's clock, somersloops and building count, limit
  a port (exactly / at most / at least); the solver works around them.
- Undo / redo, your own edits only in a shared plan.
- Hand-drawn chains ([planner.md](planner.md#hand-drawn-chains),
  [ui.md](ui.md#hand-drawn-chains)): freeze the solved chain, or start an
  empty one; add, remove and connect nodes by hand; splitters, mergers,
  sinks (with sink points); copy / paste; a port that misses input is
  highlighted with the amount. The solver only balances the flows. "Back
  to solved" throws the drawing away.
- Since 2026-12-25: plans as buildings in a hand-drawn chain: frozen with
  it, added, copied and linked like recipes, with a fixed number of copies
  if wanted.

Later:

- Modules in a hand-drawn chain (it is shown without them).
- Copy in a solved chain (paste there freezes it first), find and arrange.
- A splitter's or merger's 3 ports; the tier checked on drawn recipes.

**Done when:** a generated chain can be adjusted and stays balanced.

### M5 — Plans persist, first release ✅

- Autosave to IndexedDB; plan list (new, rename, duplicate, delete).
- Plan export / import as a file, with version stamp.
- Re-importing game data flags nodes whose recipes changed or vanished.
- Static deploy for you and friends: Cloudflare Workers, from `main` on
  every push ([build.md](build.md#deploy)).

**Done when:** a plan survives closing the browser, and friends can open
the site.

### M10 — Real-time collaboration ✅

Next after M5, decided 2026-12-03.

- Share a plan by link; everyone who opens it edits it together, live.
- Only the plan's inputs sync (products, resources, tier, rates, groups);
  each browser solves the chain itself, so a few KB travel, not the graph.
- Yjs merges simultaneous edits; a Durable Object on the app's Cloudflare
  Worker relays them. No accounts: the link is the key.
- Everyone imports their own game data; a plan made with different game
  data (mods, versions) shows a warning.
- Open windows and zoom stay per person; everyone sees the others' names,
  pointers and selections in their colour, and what they change flashes.
- Built as [collaboration.md](collaboration.md) describes. On the live site
  a change reached a second browser in 125 ms; the same inputs gave the same
  chain in both (checked against the local relay, with game data).

**Done when:** two people editing one plan from two browsers see each
other's changes within a second, and get the same chain.

### M6 — SF+ special buildings ✅

Everything the export gives rates for is planned like any recipe
([planner.md](planner.md)):

- Farming plots: normal, watered and fertilised recipes, at the export's
  ideal rates; seeds come from the Seed Extractor. In SF+ all of farming is
  MAM research, so crops are planted only with that research ticked.
- Air Collector: what one collector makes where it stands is a setting on
  its card, within the export's range.
- Turbines: Power is a product in MW; a turbine runs at full RPM and needs
  the Steam (or Energized Slug Slime) for it.
- Boilers on heaters, the Filtrator: read from the game folder, as the
  export has no rates for them
  ([game-data.md](game-data.md#the-games-files)). Generators that burn a
  fuel: from the export, by the base game's rule.

The rest has no rates in the export, so it moved to _Waiting on export
data_ below.

**Done when:** a chain using each building gives the export's numbers.

### M7 — Totals that matter ✅

Built as [planner.md](planner.md) describes:

- Power shards: one overclock for the whole plan (up to 250 %), shards
  counted per card and in total.
- Somersloops: "Amplify" per recipe fills every slot of its buildings
  (fewer since M4); the planner uses the extra output, power grows with
  it.
- Summary panel: buildings per type, build cost, power drawn and made,
  shards, somersloops, unlocks needed.
- A clock per card and partly filled slots came with M4.

**Done when:** plan totals match the game. Like M2, the numbers rest on
the export: building costs, clock and amplifier power formulas as the
export gives them. The SF+ Refinery's 1.5× amplifier is not checked in
game ([game-data.md](game-data.md#what-the-importer-keeps)).

### M8 — Big factories ✅

- A group of nodes shown as one node came early, as M3's modules.
- A saved plan used as a building in another plan: done, as
  [planner.md](planner.md#plans-as-buildings) and
  [ui.md](ui.md#plans-as-buildings) describe. A copy of the plan goes in,
  so plan files and shared plans stay self-contained; the solver picks how
  many copies. Checked with SF+ data: a Reinforced Iron Plate plan (5/min,
  tier 2) in a Modular Frame plan ran as 2.5 copies, its 10 buildings ×
  2.5 rounded up per type in the totals.
- A fixed number of copies, set by hand on the card or in the left panel.
- An embedded plan's chain opens from its card, in a window, and from there
  the saved plan it came from.

Later:

- A plan card in a module; "Changed" for recipes inside an embedded plan.
- Keep each embedded plan's solve between solves of the plan that uses it.

**Done when:** a multi-floor factory stays readable.

### M9 — Physical layout ✅

Tried on the live site by the user and found working (2026-12-09).

Buildings and belts placed on 8 m foundations. Research and a test run
(2026-12-03): footprints and foundation sizes are in the `.kdata` export;
port positions are not, but they are in the game's own files, for vanilla
and mods alike, and they matched belts in real blueprints to the
centimetre ([game-data.md](game-data.md#building-geometry)).

Decided (2026-12-03): the `.kdata` stays the source of game data; the
app reads only ports from the game folder the user points it at, in the
browser. No SF+ patch touches a port, so ports don't depend on how mods
change their numbers; recipes and unlocks do, which is why they stay with
the export ([game-data.md](game-data.md#the-games-files)). Built
(2026-12-04): "Import game folder…" imports the export and the ports of
its buildings in one go ([game-data.md](game-data.md#how-the-app-reads-them)).

Scope (decided 2026-12-04): an **in-app floor plan** first, built from by
hand. Blueprint files later, if at all: the game's Blueprint Designer
holds only a few foundations a side, so a whole factory doesn't fit one
blueprint anyway.

- Done (2026-12-04): footprints from the export, and each recipe of the
  chain as a row of its buildings with a line per item, in a Floor plan
  view ([floor-plan.md](floor-plan.md)).
- Done (2026-12-04): side ports fed through notches or gaps, so every row
  can be built; the whole chain on one floor, stages left to right, with
  straight belts and pipes between rows.
- Done (2026-12-04): long rows folded in two; belts and pipes routed in
  lanes around the rows, crossings counted and marked.
- Done (2026-12-04): splitters and mergers where a line feeds or takes
  several connections; each skipping connection's side searched for fewer
  crossings (568 → 350 on the Modular Engine plan); rows moved by hand
  between slots, saved in the plan.
- Done (2026-12-04): the Factory tab as a canvas like the Graph's (pan,
  zoom, minimap); a dragged part shows where it will land.
- Done (2026-12-04): belts and pipes in their item's colour, read from
  its icon; tiers drawn by width and moving dashes; a legend that lights
  one item's lines.
- Done (2026-12-04): belts stacked on levels 2 m apart, in lanes on the
  foundation grid, lifted at row edges and band ends: 350 crossings down
  to 2 and the floor 14 % smaller on the Modular Engine plan
  ([floor-plan.md](floor-plan.md#levels)).
- Done (2026-12-04): stacks of one item's belts marked with how many;
  one level shown at a time; lifts moved out of other belts' way (6 → 2
  on Modular Engine), the rest marked; a connection's several lines
  stacked one per level, each counted in its stack.
- Decided (2026-12-04): **no floors.** The floor plan stays one floor;
  stacking parts of it is left to the user.
- Decided (2026-12-04): crossings on different levels are fine; the aim
  is tidy stacks, not none. Choosing ports looked at and left: no gain
  ([floor-plan.md](floor-plan.md#not-yet)).
- Done (2026-12-04): a build list for the floor: foundations, belts,
  pipes and lifts by Mk, splitters, mergers, junctions, poles, and what
  they cost, from the export ([floor-plan.md](floor-plan.md#build-list)).
- Decided (2026-12-04): **no power lines.** The user wires buildings in a
  daisy chain, so the floor plan doesn't lay out poles or lines.
- Done (2026-12-04): a connection kept on one level where it crosses no
  more (lifts 195 → 173 on Modular Engine); a row or belt clicked is
  described and its chain lit; find a recipe or item on the floor; row
  labels with building counts; stages shaded and numbered, the foundation
  grid zoomed in; the build list ticked off as built, saved with the plan
  ([ui.md](ui.md#floor-plan)).
- Done (2026-12-09): more than 5 lines of a connection in stacks side by
  side; a trunk belts share counted once and picked as one; big floors
  drawn in layers ([floor-plan.md](floor-plan.md#levels),
  [ui.md](ui.md#floor-plan)).

**Done when:** a solved chain can be built from its floor plan.

### M11 — Finished buildings ▶ current

The planned floor as a finished, good-looking factory building, a new
design at each regenerate ([building.md](building.md)).

- Done (2026-12-26): one style, drawn in 3D around the floor plan as it is.
- Done (2026-12-26): the chain split over several halls and storeys, belts
  between them in a spine; one floor on request.
- Done (2026-12-26): each storey drawn from above, and its build list.
- Done (2026-12-26): six styles, each with its own roofs, walls, windows,
  towers and grounds.
- Done (2026-12-26): columns, walls, windows and roofs counted by storey.
- Then: pieces as the game's buildables, for their cost and a game mod that
  builds them.

**Done when:** regenerating a real plan keeps giving buildings worth
building.

### M12 — Built by a game mod

A mod, in a repo of its own, that builds a planned layout in the game.

- Done (2026-12-26): one recipe row as a [layout file](layout-file.md).
- Next: build one such row in the game with an existing mod, to choose
  between extending it and writing one.
- Then: whole floors, power, a finished building's storeys and walls.

**Done when:** a row planned here runs in the game without building it by
hand.

## Later / ideas

- **Waiting on export data** (KModelerExporter marks these unsupported or
  leaves them out):
  - Farming platform, Harvester and plot modules: plots run at ideal rates.
  - Slug Hatchery / Terrarium: recipes made from the export's item records
    ([game-data.md](game-data.md#slugs)); the chance of another slug, and
    the heat and humidity modules, are not modelled.
  - Modular Miner heads, boosters and modules: profiles exported, the rate
    formula is not; part of planning extractors per resource node, which
    the planner doesn't do yet (resources are rates you have).
  - Modular Reactor, Solar Tower, Icarus: not in the export. FaxIT and the
    Dimensional Depot move items, they don't make them.

- A plan that skips a milestone within its tier: a save import knows which
  ones are open, a plan only has whole tiers
  ([game-data.md](game-data.md#save-files)).

## Reference projects

- Production Modeler (closed source) — feature and look reference.
- Ficsit Companion — MIT, C++/imgui, node-based planner:
  `github.com/adepierre/ficsit-companion`
- Yet Another Factory Planner — solver-based:
  `github.com/hamuz/yet-another-factory-planner`
