# Layout file

A planned recipe row as JSON, for a game mod that builds it: every part
placed in 3D, every port it uses linked. `rowFile` in
`src/core/layout-file.ts` writes it; "Save layout file" in the floor plan's
Rows tab ([ui.md](ui.md#floor-plan)) saves it.

The planner decides every position and connection; the mod only builds
what the file says. The format lives here, the mod in a repo of its own
(planned, not started).

> **Unverified:** no file has been built in the game yet, and none has been
> written from real splitter, merger and junction ports. The checks below
> used the default game data with those ports assumed.

## Format

`Layout` in `layout-file.ts` is the full definition. Lengths in cm, angles
in degrees, axes as the game's (z up, yaw turns x toward y), rates a
minute (m³ for pipes), clock 1 = 100 %.

- **`format`, `version`:** `bottleneck-layout`, 1. A reader refuses a
  version it doesn't know and ignores fields it doesn't know.
- **`gameData`:** the game data's id and mods it was planned with.
- **Origin:** the row's left end at x 0; z 0 is the top of the floor it
  stands on. The floor itself is not in the file. `size` is the ground it
  takes.
- **`parts`:** what is placed on its own: buildings, splitters, mergers,
  pipe junctions. An `id`, the `class` to load (`<package>.<name>_C`),
  `position` and `rotation` of its origin. A building also has its
  `recipe` class, `clock`, and the `shards` and `sloops` in it. `recipe` is
  null where there is none to set: the importer makes recipes up for
  generators, the Filtrator and the like.
- **`links`:** a belt, pipe or lift from an output to an input, each a part
  and the game's name of its port, with the `class`, the item and rate it
  carries, and its `path`: points with the way it runs there. A turn is a
  quarter circle between two points.
- **`ends`:** the ports left for what is outside: where each item comes in
  and goes out.

**Room to grow:** a wall, a roof or a foundation is a part with a class
and a place, a storey a height, so a [finished building](building.md) needs
no new shape, only optional fields such as a part's storey.

## How a row becomes parts

From `rowLayout`'s row ([floor-plan.md](floor-plan.md#a-row)):

- A splitter (in) or merger (out) per building on each belt line, a
  junction on a pipe line, turned so its own ports face the line and the
  building. Port places come from the game folder, as buildings' do.
- A belt line a level up stands 4 m higher, a lift from each splitter down
  to its port. A pipe line runs at its ports' height.
- A folded row's halves share the splitters of their lines in where their
  ports are opposite each other. Each half's output leaves at an end of its
  own: the belt that joins them is not in the file.
- Each belt along the line carries what is left of it, at the line's Mk.

## What is refused

`rowFile` gives a reason instead of a file it knows can't be built:

- Game data without the class paths of belts and splitters, or their
  ports: imported before 2026-12-26, or without the game folder.
- **Two lines at one height** on one side: most pipe ports are 1.75 m up,
  where the belts' splitters stand, so most rows mixing the two on a side.
  The floor plan draws them stacked; in the game they'd meet.
- **No room:** under 0.5 m for a belt, under a 2 m turn (both from the
  wiki's Conveyor Belts page, read 2026-12-26; taken for pipes too), under
  2 m for a lift, or a rise under its 4 m. This takes in folded rows of buildings with two inputs
  side by side (Assembler, Foundry): the halves' splitters would touch.
- A side port fed from a line a level up; a line of several belts.
- Recipes flagged `special` ([architecture.md](architecture.md#internal-schema)):
  turbines stand on a platform, slugs and air need more than the building.

With the default game data at tier 10 and rows of 4 (2026-12-26), 200 of
603 recipes can be written: every Constructor, Smelter, Assembler and
Fuel-Powered Generator one, 21 of 28 Foundry ones. Another 159 have no row.

> **Partial picture:** where a lift stands between its two ports is not
> known, only that the game lets one join a splitter to a machine when the
> distance fits (wiki, Conveyor Lifts). Lifts, belts and the machine's
> clearance are not checked against each other.

## Not yet

- More than one row: the belts between rows, storeys, walls and roofs.
- Power: the floor plan has none.
- Poles and pipe supports.
