# Floor plan

Roadmap M9: each recipe of the chain laid out as a **row** of its
buildings, the way players build a manifold, and the rows placed together
on **one floor** for the whole chain. Drawn in the app to build from by
hand ([ui.md](ui.md#floor-plan)). `src/core/layout.ts`: `rowLayout` for a
row, `factoryLayout` for the floor.

The rules come from the game's own boxes (the footprints, the solid boxes
and the splitters' clearance, [game-data.md](game-data.md#building-geometry))
and from the user's blueprints, read in the research of 2026-12-03/04.

## A row

- **Buildings side by side** along x, all turned the same way, each
  footprint touching the next: the pitch is the footprint's width, plus a
  gap where side ports need one (below). The user's "4x Constructor row",
  "8x Smelter row" and "4x Foundry row" stand at exactly that pitch (8, 5
  and 10 m).
- **Turned 0° or 90°** about the vertical: both are laid out, and the row
  whose bounds take less area wins. When even, the one with fewer belts
  run out between buildings (pipes bend easier), then the unturned one.
  Counting used ports facing across the row instead got the Reformer's
  Polyethylene wrong: turned, its side outputs lose their notch (20 m
  pitch instead of 14 m).
- **Ports to items:** the recipe's inputs go to the building's input ports
  of the right kind (belt for solids, pipe for liquids and gases), its
  outputs to output ports; a pipe port that takes either way counts for
  both. Ports are taken in name order (`Input0`, `Input1`, …). A building
  with too few ports for the recipe is not laid out. Choosing among ports
  would change nothing yet: only the Flexible Blast Furnace, the Reformer
  and the Super HV Turbine have ports of one kind facing different ways,
  the first two as mirror images, the turbine without a footprint.
- **One line per item**, along the whole row, on one side of it.
  - It runs half an attachment beyond the footprint: 2 m for a belt (a
    splitter's or merger's box is 4 × 4 m), 1.2 m for a pipe (a junction's
    is 2.4 m), so the attachments touch the buildings. In "4x Constructor
    row" the splitter boxes touch the buildings exactly; "4 Washers" and
    "4x Foundry row" leave 1 m and 0.5 m more.
  - A second line on the same side goes **a level up**, at the same
    distance. Belts take the lower levels: a belt a level up is 4 m (a
    lift's rise) higher and fed down by lifts, as "4x Foundry row" does
    with its second input. A pipe a level up is stacked over the line
    below at its ports' height: in "4 Washers" the pipe junction sits
    right over the splitter (3.75 m against 1 m).
  - The line's belt or pipe carries the whole row's rate; each feeder one
    building's share. Both use the slowest unlocked tier that carries it
    (`linesAt` in `graph.ts`), or several of the fastest.
- **A port facing across the row** (±y) is fed straight from its splitter,
  merger or junction on the line on that side.
- **A port facing along the row** (±x) would point into the next building.
  Its feeder runs out of the building to a **2 m column** beside it, then
  turns to the line on the nearer edge (when even, the side with fewer
  lines); its attachment stands at the column.
  - The column is tried first inside the bounding box, in a notch of the
    building's outline: the solid boxes that reach below 4 m. It must run
    to the edge without crossing a box. The Reformer's back part is 4 m
    narrower than its body, so its side outputs turn in the notch and run
    back: no gap, a 14 m pitch, as in "Full reformers x2".
  - Where no notch has room, the column goes beyond the bounding box and
    the row gets that much of a **gap**, on that side of every building;
    a second side port on the same side gets the next column. The Flexible
    Blast Furnace (one 10 m box) gets 12 m with one pipe input in a gap,
    14 m with both.
  - "4Blast furnace all inputs output" stands its furnaces 12 m apart with
    both pipe inputs used: two mirrored rows share one belt line, and one
    pipe column feeds the furnaces on both sides of it. A column per
    feeder is the simpler rule; mirrored rows are not laid out yet.
- **Size:** the buildings, the lines and their attachments; in 8 m
  foundations, rounded up.

The last building may run underclocked: the row has as many buildings as
the recipe card ([planner.md](planner.md)).

Across the whole SF+ pack (2026-12-04), only Flexible Blast Furnace rows
need gaps; every Reformer recipe fits its notches.

## The floor

The whole chain, recipe by recipe (no modules), on one floor:

- **Stages left to right** in chain order, as dagre lays out the graph
  (`layoutGraph` in `graph.ts`, with the spacing in cm): one foundation
  between rows of a stage, two between stages. Every row and marker
  stands on the 8 m foundation grid.
- **Rows run left to right:** lines in enter at a row's left end, lines
  out leave at its right end.
- **Markers,** one foundation each, for what has no row: resources,
  materials to supply, products, byproducts, plans used as buildings, and
  recipes not laid out.
- **Belts and pipes between rows,** one per connection of the graph, from
  the source's line out to the target's line in (or a marker's side), as a
  straight Z: right, across, right. They run over whatever stands between.
- **Size:** the floor's bounds, in m and foundations, against the sum of
  the rows on their own.

The Modular Engine plan of 2026-12-04 comes out at 1,152 × 704 m for
54 rows over about 18 stages: chains this deep get long and mostly empty
when laid out stage by stage.

## Not laid out

- A building the export has no footprint for (SF+ turbines, the farming
  plots) or no ports were read for (game folder not imported).
- A plan used as a building: it has its own floor plan.
- Game data imported before the solid boxes were read lays every building
  out as its bounding box: no notches, so the Reformer gets gaps until the
  game folder is imported again.

## Not yet

- **Routing** belts and pipes around rows, with lifts where they cross.
- **Floors:** stages or rows stacked, to shorten deep chains.
- **Mirrored double rows** sharing one input line, and splitting long
  rows.
- **Moving rows by hand.**
- **Choosing ports** to keep lines from crossing; name order is used.
- Power lines and poles, foundations' own height and ramps.
- Blueprint files: not planned before the floor plan is complete.
