# Floor plan

Roadmap M9: each recipe of the chain laid out as a **row** of its
buildings, the way players build a manifold, and the rows placed together
on **one floor** for the whole chain. Drawn in the app to build from by
hand ([ui.md](ui.md#floor-plan)). `rowLayout` in `src/core/layout.ts` for
a row, `factoryLayout` in `src/core/factory.ts` for the floor.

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
    both pipe inputs used: two rows facing each other share one belt line,
    and one pipe column feeds the furnaces on both sides of it. A column
    per feeder is the simpler rule; a column shared across rows is not
    laid out yet.
- **Size:** the buildings, the lines and their attachments; in 8 m
  foundations, rounded up.

The last building may run underclocked: the row has as many buildings as
the recipe card ([planner.md](planner.md)).

Across the whole SF+ pack (2026-12-04), only Flexible Blast Furnace rows
need gaps; every Reformer recipe fits its notches.

## Double rows

A row longer than 6 foundations (48 m) **folds in two**: the second half
turned 180° (buildings can't be mirrored in the game, only turned) and
facing the first across their lines in, the way "4Blast furnace all
inputs output" stands its furnaces at yaw 90 and −90.

- **When:** two buildings at least, and one side's lines all inputs, the
  other side's all outputs. A row with lines in on both sides stays in
  one piece.
- **The first half** keeps ⌈n/2⌉ buildings, the second the rest, at the
  same pitch from the same end.
- **The lines in are shared:** they run between the halves, half an
  attachment from each (the larger, when belts and pipes mix), and their
  splitters feed both sides.
- **Each half has its own lines out** along its outer side, joined at the
  row's right end by a belt or pipe across it; the floor's connections
  leave from the first half's line.

Eight Constructors fold into 4 + 4: 32 m long and 4 × 4 foundations
instead of 64 m and 8 × 3.

## The floor

The whole chain, recipe by recipe (no modules), on one floor. Every row,
marker and lane stands on the 8 m foundation grid.

- **A column per stage,** left to right in chain order. Dagre
  (`layoutGraph` in `graph.ts`) gives each node only its stage and its
  order within it. A column is as wide as its widest row; its rows stand
  left-aligned, so every line in starts at the column's left edge, top to
  bottom in dagre's order, a foundation apart.
- **Rows run left to right:** lines in enter at a row's left end, lines
  out leave at its right end.
- **Markers,** one foundation each, for what has no row: resources,
  materials to supply, products, byproducts, plans used as buildings, and
  recipes not laid out. A marker with several items gives each its own
  height, spread evenly down its side.
- **Channels** between columns, two foundations wide at least. Belts and
  pipes run in **lanes** 2 m apart (a lift or a splitter is 2 m across),
  with a lane's room on either side; a channel that needs more widens by
  whole foundations.
- **A connection** leaves its source's line to the right, runs up or down
  a lane in the next channel and enters its target's line. The space right
  of a short row is free: rows of a column never share a y range.
- **Splitters and mergers:** connections leaving the same line share a
  trunk from its end, at the line's height, and each turns off at its own
  lane through a splitter; the farthest has none, the trunk itself turns
  there. Connections into the same line join one trunk into it through
  mergers, but for the leftmost lane, where the trunk starts. A splitter's
  or merger's box is 4 m across, two lanes, so its lane keeps a free lane
  on either side wherever another belt passes within 2 m of the box. Pipes
  get pipe junctions by the same rule.
- **Skipping stages,** it climbs to lanes over all the columns it passes,
  or drops to lanes under the whole floor. The longest run outermost, so
  none climbs through the lane of one it lies inside; a column's first row
  moves down to make room for the lanes over it.
- **Which side:** first the one nearer its ends. Then each connection
  skipping stages, the longest first, tries the other side and keeps it
  where fewer belts cross; up to three passes over all of them, stopping
  when one changes nothing.
- **Running back** (a loop in the chain), it climbs to a band above
  everything, runs left along it and comes down the channel before its
  target.
- **Lanes in a channel** are ordered so two belts going the same way cross
  at most once: going down, the one starting lower takes the left lane
  (from the same start, the one going farther); going up, the one starting
  higher. Belts whose spans don't overlap share a lane.
- **Crossings:** where a belt running across meets another's lane, one has
  to go over the other. They are counted, once where belts share a trunk,
  and marked; the choice of side above is the only thing that avoids them.
- **Size:** the floor's bounds, in m and foundations, against the sum of
  the rows on their own.

The Modular Engine plan of 2026-12-04: 54 rows over 22 stages and 119
connections. On 1,248 × 304 m (156 × 38 foundations), with 49 splitters
and mergers and 350 crossings. Dagre's stages take about 40 ms, once per
chain (`floorStages`); routing once 0.7 ms, the side search's tries about
80 ms in all, so a part moved by hand takes ~80 ms and the preview while
it is dragged, routed once (`quick`), under a millisecond. Before the
side search it crossed 568 times on 1,296 × 296 m; before splitters and
their room, with belts drawn over each other at shared line ends, 604
times on 1,144 × 296 m. Taking the corridor between rows nearest each
belt's height, in lanes in no particular order, crossed 1,070 times, most
of them on connections skipping 8 to 16 stages. The stage-by-stage floor
with straight belts before it was 1,152 × 704 m.

## Moving parts by hand

A row or marker moves between **slots**: into any column, above, between
or below the parts there. Belts are routed again by the rules above; a
connection whose target ends up left of its source runs back over the
band, as loops do. Placing parts freely would need a general router.

- **Saved in the plan** (`floor`, shared as one key,
  [collaboration.md](collaboration.md#what-is-shared)): each moved part's
  column, counted from 0 in stage order, and its rank there. Unmoved parts
  rank by dagre's order (0, 1, 2, …); a moved part takes a rank between
  its new neighbours, so it stays between them.
- **Columns are indexes:** a chain that gains or loses a stage before a
  moved part shifts it with the stages; a column past the last means the
  last. A part no longer in the chain is ignored; a column left empty is
  dropped.
- `placeAt` finds the slot for a point (the column under it, else the
  nearest; above the first part whose centre is lower); `nudge` the slot a
  step away (past the next part in the column, or the next column at the
  same height).

## Not laid out

- A building the export has no footprint for (SF+ turbines, the farming
  plots) or no ports were read for (game folder not imported).
- A plan used as a building: it has its own floor plan.
- Game data imported before the solid boxes were read lays every building
  out as its bounding box: no notches, so the Reformer gets gaps until the
  game folder is imported again.

## Not yet

- **Floors are left to the user** (decided 2026-12-04): the plan is one
  floor; stacking parts of it is theirs to do.
- **Fewer crossings** still: the order of lanes in a channel is not
  searched, only each skipping connection's side; lifts where belts cross
  are drawn as rings.
- **Choosing ports** to keep lines from crossing; name order is used.
- Power lines and poles, foundations' own height and ramps.
- Blueprint files: not planned before the floor plan is complete.
