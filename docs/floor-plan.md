# Floor plan

Roadmap M9's first slice: each recipe of the chain laid out as a **row**
of its buildings, the way players build a manifold, drawn in the app to
build from by hand ([ui.md](ui.md#floor-plan)). `src/core/layout.ts`
(`rowLayout`). Arranging the rows relative to each other is not done yet
(see [Not yet](#not-yet)).

The rules come from the game's own boxes (the footprints and the splitters'
clearance, [game-data.md](game-data.md#building-geometry)) and from the
user's blueprints, read in the research of 2026-12-03/04.

## A row

- **Buildings side by side** along x, all turned the same way, each
  footprint touching the next: the pitch is the footprint's width. The
  user's "4x Constructor row", "8x Smelter row" and "4x Foundry row" stand
  at exactly that pitch (8, 5 and 10 m).
- **Turned 0° or 90°** about the vertical, whichever has most of the used
  ports facing across the row (±y).
- **Ports to items:** the recipe's inputs go to the building's input ports
  of the right kind (belt for solids, pipe for liquids and gases), its
  outputs to output ports; a pipe port that takes either way counts for
  both. Ports are taken in name order (`Input0`, `Input1`, …). A building
  with too few ports for the recipe is not laid out.
- **One line per item**, along the whole row, on the side its ports face.
  - It runs half an attachment beyond the footprint: 2 m for a belt (a
    splitter's or merger's box is 4 × 4 m), 1.2 m for a pipe (a junction's
    is 2.4 m), so the attachments touch the buildings. In "4x Constructor
    row" the splitter boxes touch the buildings exactly; "4 Washers" and
    "4x Foundry row" leave 1 m and 0.5 m more.
  - A second line on the same side goes **a level up**, 4 m (a lift's
    rise), at the same distance, fed down by lifts: as "4x Foundry row"
    does with its second input.
  - Each building's port is fed straight across from its splitter, merger
    or junction on the line.
  - The line's belt or pipe carries the whole row's rate; each feeder one
    building's share. Both use the slowest unlocked tier that carries it
    (`linesAt` in `graph.ts`), or several of the fastest.
- **A port facing along the row** would point into the next building: it
  is drawn, gets no line, and a note asks to leave room by hand.
- **Size:** the buildings, the lines and their attachments; in 8 m
  foundations, rounded up.

The last building may run underclocked: the row has as many buildings as
the recipe card ([planner.md](planner.md)).

## Not laid out

- A building the export has no footprint for (SF+ turbines, the farming
  plots) or no ports were read for (game folder not imported).
- A plan used as a building: it has its own floor plan.

## Not yet

- **Choosing ports** to keep lines from crossing; name order is used.
- **Rows together:** placing the rows relative to each other and the belts
  between them, floors.
- Power lines and poles, foundations' own height and ramps.
- Blueprint files: not planned before the floor plan is complete.
