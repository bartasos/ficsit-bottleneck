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
  carries, and its `path`: points with the way it runs there. Between two
  points it runs straight, or in an arc where the ways differ.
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
- Lines stand at the row's [heights](floor-plan.md#heights): a lift from
  each splitter of a belt line up down to its port, a pipe in two bends
  from its port up to a line over the belts.
- A folded row's halves share the splitters of their lines in where their
  ports are opposite each other. Each half's output leaves at an end of its
  own: the belt that joins them is not in the file.
- Each belt along the line carries what is left of it, at the line's Mk.

## What is refused

`rowFile` gives a reason instead of a file it knows can't be built:

- Game data without the class paths of belts and splitters, or their
  ports: imported before 2026-12-26, or without the game folder.
- A port the row leaves no room for: under 0.5 m for a belt, 1 m for a
  pipe, a 2 m turn, 2 m for a lift or its 4 m rise (wiki, 2026-12-26). The
  row makes that room, so only a belt port off its line's height is left.
- A side port fed from a line a level up; a line of several belts.
- Recipes flagged `special` ([architecture.md](architecture.md#internal-schema)):
  turbines stand on a platform, slugs and air need more than the building.

With the default game data at tier 10 and rows of 4 (2026-12-26), 495 of
594 recipes can be written, before the row's heights 200. Of the rest, 58
need several belts or pipes along the row, 33 are `special` and 8 are
Reformer ones with a side port under a line a level up. Another 159 have
no row.

> **Partial picture:** where a lift stands between its two ports is not
> known, only that the game lets one join a splitter to a machine when the
> distance fits (wiki, Conveyor Lifts). Lifts, belts and climbing pipes
> are not checked against the machine's own shape.

## Not yet

- More than one row: the belts between rows, storeys, walls and roofs.
- Power: the floor plan has none.
- Poles and pipe supports.
