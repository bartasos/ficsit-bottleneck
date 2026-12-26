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
  all as mirror images.
- **One line per item**, along the whole row, on one side of it.
  - The lowest line runs half an attachment beyond the footprint: 2 m for a
    belt (a splitter's or merger's box is 4 × 4 m), 1.2 m for a pipe (a
    junction's is 2.4 m), so the attachments touch the buildings. In "4x
    Constructor row" the splitter boxes touch the buildings exactly; "4
    Washers" and "4x Foundry row" leave 1 m and 0.5 m more.
  - More lines on the same side **stack**, belts lowest
    ([Heights](#heights)): a second belt line is 4 m (a lift's rise) higher
    and fed down by lifts, as "4x Foundry row" does with its second input;
    pipes run over the belts, as in "4 Washers".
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
  - The feeder has its 2 m turn before the column's middle and another
    before its line, so a port near its building's side or edge pushes the
    column or the line further out.
- **Size:** the buildings, the lines and their attachments; in 8 m
  foundations, rounded up.
- **Turbines** count with the platform they stand on
  ([game-data.md](game-data.md#platforms)), one turbine each: 9.2 m of
  Converter Platform and a 2 m gap for the pipe out of the turbine's side
  make an 11.2 m pitch, 34.2 m for the Super HV Turbine. The generator
  behind the turbine is not drawn.

The last building may run underclocked: the row has as many buildings as
the recipe card ([planner.md](planner.md)).

Across the whole SF+ pack (2026-12-04), only Flexible Blast Furnace and
turbine rows need gaps; every Reformer recipe fits its notches.

## Heights

Where a side's lines run (`stackedOn` in `layout.ts`; `RowLine.z`, to the
line's middle), so that nothing in a row runs into anything else and the
[layout file](layout-file.md) can be built. Until 2026-12-26 lines were
only drawn stacked: most pipe ports are 1.75 m up, where a belt line's
splitters stand.

- **Belts** at 1 m, 5 m, 9 m, …, one straight over another. Over one line,
  a lift stands between each splitter and its port, so that side's lines
  move out until 2 m are free there.
- **Pipes** at their ports' height where nothing stands there, else raised
  by whole 2 m (a support's step) to 1 m over the splitters or junctions
  below: a 1.75 m port's line runs at 3.75 m over one belt line, at 7.75 m
  over two. The Wet Washer's ports are at 3.75 m already.
- **A raised pipe's feeder** climbs right at its port, in two bends of the
  2 m a pipe turns in at least (wiki, Pipelines, read 2026-12-26), with a
  stretch straight up between them from 4 m: 3.5 m of room for 2 m up,
  4 m for more. Its line stands that far out, and the lines under it far
  enough that the feeder has passed over their splitters.
- **The lower port's pipe** is the lower line. Where two pipe ports are
  one over the other (the Chemical Reactor's), two climbs of 2 m would
  touch, so the upper line goes 2 m higher.

Checked 2026-12-26 on every recipe of the default game data as rows of 1,
4, 12 and 13, belts, pipes, lifts, splitters and junctions as solids: none
meet. The check assumed the ports of splitters, mergers and junctions, and
did not hold them against the buildings' own shapes.

## Double rows

A row longer than 6 foundations (48 m) **folds in two**: the second half
turned 180° (buildings can't be mirrored in the game, only turned) and
facing the first across their lines in, the way "4Blast furnace all
inputs output" stands its furnaces at yaw 90 and −90.

- **When:** two buildings at least, and one side's lines all inputs, the
  other side's all outputs, and a way for the halves to face each other
  (below). A row with lines in on both sides stays in one piece.
- **The first half** keeps ⌈n/2⌉ buildings, the second the rest, at the
  same pitch from the same end.
- **The lines in are shared:** they run between the halves, all as far
  from each as the farthest needs, and their splitters feed both sides
  where the ports are opposite each other.
- **Facing** (`faced`): along each shared line the halves' splitters are
  one, or clear of each other with room for a belt or pipe between. Turned
  180°, a building with two inputs side by side (Assembler, Foundry,
  Manufacturer) has them swapped, so its items take each other's ports in
  the second half and every splitter is shared. Ports swap only where the
  feeders stay the same: one kind, facing, height and distance. Where that
  isn't enough (a belt and a pipe side by side, as on a Refinery), one
  half shifts along the row, by the least that fits: 0.5 m for the
  Refinery, 4 m at most (A.I. Fluid Packer, Composter).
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
  pipes run in **lanes**, three to a foundation at 2, 4 and 6 m into it:
  the way the user builds them, one down a foundation's middle and one
  2 m to either side. A channel that needs more widens by whole
  foundations. Each level ([Levels](#levels)) takes the lanes from the
  left on its own, so a lane holds a stack of belts.
- **A connection** leaves its source's line to the right, runs up or down
  a lane in the next channel and enters its target's line. The space right
  of a short row is free: rows of a column never share a y range.
- **Row edges:** a row's lines on one side run one over another, so where
  the floor's belts meet them they jog outward along the row's edge until
  they stand 2 m apart (`endsOf`), clear for a lift each. The upper line
  stays and the lower one passes under it, or the other way round where
  the upper one's belts come down. A row's bounds keep room for it.
- **Splitters and mergers:** connections leaving the same line on the
  same level share a trunk from its end, at the line's height, and each
  turns off at its own lane through a splitter; the farthest has none, the
  trunk itself turns there. Connections into the same line join one trunk
  into it through mergers, but for the leftmost lane, where the trunk
  starts. A splitter's or merger's box is 4 m across, two lanes, so its
  lane keeps a free lane on either side wherever another belt on its
  level passes within 2 m of the box. A line with trunks on several levels
  splits at its row edge, on the floor: a splitter for each level but one,
  then a lift. Pipes get pipe junctions by the same rule.
- **Skipping stages,** it climbs to lanes over all the columns it passes,
  or drops to lanes under the whole floor. The longest run outermost, so
  none climbs through the lane of one it lies inside; a column's first row
  moves down to make room for the lanes over it.
- **Which side:** the one nearer its ends. Until levels (2026-12-04) each
  connection then tried the other side, kept where fewer belts crossed;
  with crossings taken by levels that search is gone.
- **Running back** (a loop in the chain), it climbs to a band above
  everything, runs left along it and comes down the channel before its
  target.
- **Lanes in a channel** are ordered so two belts going the same way cross
  at most once: going down, the one starting lower takes the left lane
  (from the same start, the one going farther); going up, the one starting
  higher. Belts whose spans don't overlap share a lane.
- **Crossings:** where a belt running across meets another's lane on its
  level, or two run along each other at one height on one level (but for
  a shared trunk), one has to go over the other. Levels take almost all of
  them; the few left are counted, once where belts share a trunk, and
  marked.
- **Crossing is not the fault** (the user, 2026-12-04): belts passing over
  each other on different levels is what elevation is for. The aim is a
  floor without hundreds of same-level crossings, in tidy patterns of
  stacked belts, not one with none at any cost.
- **Size:** the floor's bounds, in m and foundations, against the sum of
  the rows on their own.

## Levels

Belts and pipes stack on **levels**: 0 on the floor, 1 is 4 m up, 2 to 4
are 2 m more each, a stackable pole's step (`heightOf`,
[game-data.md](game-data.md#building-geometry)). The first is 4 m up as the
game's lifts are 4 to 48 m high
([wiki](https://satisfactory.wiki.gg/wiki/Conveyor_Lifts), read
2026-12-26). They stack 5 high at most, as the user builds them (decided
2026-12-04: up to 5 high, 3 preferred). Belts on different levels pass over
each other and share lanes; on one level they must not cross.

- **Parts of a connection,** each on one level: one between two columns
  has one part. One skipping stages or running back has three: from its
  row edge up its first channel, the band over or under the columns (or
  above them, running back), and down its last channel to its row edge.
  A band only ever runs across and the channels' runs only along, so most
  of the crossings that are left once each connection keeps one level
  (passing belts whose spans overlap without nesting cross once, where one
  climbs through the other's band) go when band and channels choose
  apart.
- **Lifts** where a part changes level: at a row edge, from its line's
  level (`Belt.ends`: the one nearest to the line's height, `levelOf`) to
  its part's, and at a band's ends, where a belt turns onto it or off it. A
  line's belts on one level share a lift. No belt steps between two
  neighbouring levels above the floor, as that lift would be 2 m
  (`levelsFor`, `short`); a pipe may, it climbs without a lift.
- **Stacks:** a line whose belts leave it (or enter it) on several levels
  has them one over another along its trunk from the row edge, the way
  the user stacks belts on poles: its splitters (one per level but one)
  and lifts stand at the row edge, and how they stand there is left to
  whoever builds it. `Factory.stacks` lists each with its levels.
- **Several lines on one connection** ("2× Mk.3", when one isn't
  enough) stack too: each line on its own level, one over another in one
  lane, so a part takes its level and the ones above it (`Belt.line`
  says which line a belt is). Lanes, crossings and lifts count every
  level a part takes, and a stack's count includes every line: a line
  with 1 + 2 lines leaving it reads ×3. More than 5 lines go in stacks
  side by side, each in a lane of its own and evened out (6 lines: 3 and
  3, 7: 4 and 3), each with its own lifts; no splitter where they part.
  Before (until 2026-12-04) the lines past the fifth were left out of the
  drawing and the build list.
- **Lift room:** a lift fills its spot from its bottom level to its top.
  Belts on different levels share lanes and bands, so a band's end can
  lie in another belt's lane or band on a level the lift passes; there
  another belt would run through it (`Factory.clashes`). Such a lift moves
  a lane's step or two (2 or 4 m) along its own belt, back down the
  channel or on along the band, to the first spot no other belt runs
  through; the stretch it leaves behind takes the level beyond the lift,
  and must not meet another belt on that level. Not past a belt's first or
  last turn, where trunks turn off. The lifts that can't move are marked.
  Lifts move only on the floor kept: moving them in every round of
  choosing levels sent the rounds to other floors (on Modular Engine 5
  crossings at best instead of 2, with as many lifts left in the way).
  Counting a lift's belts as crossings for `chooseLevels` made it worse
  too: lanes are packed level by level, so a lift's spot is shared by
  lane, not by level.
  How big a lift stands is not in the export (its `mClearanceData` is
  empty), so only a belt through its very spot counts.
- **Choosing levels:** the floor is laid out with every part on the floor;
  where belts cross gives a graph of parts that must not share a level. It
  is coloured one part at a time (DSatur, `chooseLevels`): next, the part
  whose crossed neighbours already take the most levels, then the most
  crossed; it takes the level where it crosses fewest of them, when even up
  to 2 before 3 and 4, then its connection's other parts' level (one lift
  fewer), then the lowest. Coloured one at a time, a connection can end up
  on three levels (Ethylene Gas: 2, then the floor, then 4), each change a
  lift. So then a connection whose parts took different levels moves all of
  them to one, the level where they cross fewest (up to 2 before 3 and 4,
  then the lowest), if they cross no more there. Lanes are then packed
  level by level, which moves belts, so the crossings found on that floor
  join the graph and it is coloured again: up to six rounds, stopping at
  none left. The floor kept is the one with fewest crossings and lifts in
  a belt's way together, then the lowest stacks, the smallest area, the
  fewest lifts. The drag preview colours once.
- **Two tries:** the rounds run first with no belt below its line where
  another line of the row runs under it, so nothing comes down in that
  line's way; if that leaves crossings or lifts in the way, again with any
  level. The first does best on small floors, the second on big ones. On
  the default game data (2026-12-26), crossings + lifts in a belt's way:

  | Floor                 | Lines at one spot | Lines led apart |
  | --------------------- | ----------------- | --------------- |
  | Motor                 | 1 + 13            | 5 + 0           |
  | Modular Engine        | 5 + 38            | 18 + 5          |
  | Adaptive Control Unit | 1 + 29            | 6 + 0           |

The Modular Engine plan of 2026-12-04: 54 rows over 22 stages and 119
connections. On 1,088 × 288 m (136 × 36 foundations), 2 crossings left;
173 lifts, 36 of them at band ends; of the 119 belts 32 stay on the floor
and 95 within 3 high, 17 reach level 3 and 7 level 4; 49 splitters and
mergers, 25 of them where a line splits between levels, in 20 stacks at
row edges, 2 to 4 high. One lift is left in a belt's way. Dagre's stages
take about 40 ms, once per chain (`floorStages`); the rounds of levels
about 35 ms, so a part moved by hand takes ~35 ms and the preview while
it is dragged ~5 ms. These numbers come from `floor.local.test.ts` (see
[game-data.md](game-data.md#test-data)), the timings from the browser.

- **Before a connection was moved to one level:** 1,088 × 296 m, 195
  lifts, 58 of them at band ends.
- **Moving its parts one at a time** instead, each to the level that
  saves its connection a lift: 180 lifts and a wider floor; after the
  move of all parts, where that can't be done: 169 lifts but 3 crossings.
- **Moving only where it saves a lift** (a connection on 2, 0, 0 has as
  many on 3, at both row edges): 179 lifts. Across the rounds the move
  that saves none on its own still came out fewer.

- **Before levels,** every belt on the floor in lanes 2 m apart: 1,248 ×
  304 m (156 × 38) and 350 crossings, after a search of which side each
  passing connection takes (568 without it).
- **One level per connection,** row edge to row edge: 1,088 × 272 m but
  36 crossings and 27 belts on levels 3 and 4: the passing belts' graph
  needs more than five levels.
- **Stacks capped at 3 high** (10 lines as 3, 3, 2 and 2), so belts can
  pass over a connection of many lines: on Adaptive Control Unit
  (60/min, tier 10) 42 crossings to 35, 8 m wider, 8 lifts more; at 4
  high, 36. Kept at 5 (the user, 2026-12-04).
- **Spreading parts over levels** to balance lanes, as a tie-break, made
  the floor no smaller (±5 % between runs) and cost lifts: dropped.
- **Channels one foundation wide at least** instead of two would take the
  floor to 1,016 × 296 m: 15 of the 21 inner channels sit at the two
  foundations now. Decided (2026-12-04): two stays the minimum, for belt
  room between rows.
- Earlier still: before splitters and their room, with belts drawn over
  each other at shared line ends, 604 crossings on 1,144 × 296 m; the
  corridor between rows nearest each belt's height, 1,070; the
  stage-by-stage floor with straight belts, 1,152 × 704 m.

## Build list

What the floor takes besides its buildings, and what it costs
(`buildList` in `src/core/build-list.ts`; costs as
[game-data.md](game-data.md#what-the-importer-keeps) reads them). The
buildings themselves, and their cost, are in the Summary.

- **Foundations:** the floor's whole rectangle, as Foundation (1 m).
- **Belts and pipes** by Mk: each row's lines along the row (a folded
  row's lines out along both halves and across), each building's feeders
  from its port to its splitter's edge, and the belts between rows; a
  pipe's rise counts as pipe. A trunk belts share counts once, each
  stretch of it at the Mk (and number of lines) for what the belts still
  on it carry together. Priced per 2 m, rounded up per belt.
- **Lifts** by Mk: the floor's, and one per feeder of a row line a level
  up. Priced per 2 m of height. One lift is 48 m high at most, so a
  building's higher ones count as several, chained.
- **Splitters, mergers, junctions:** one per building on each line, and
  the floor's on trunks.
- **Poles and supports,** an estimate: a stack wherever a belt turns on one
  level, and every 48 m (6 foundations, under a belt's 56 m) along a
  straight stretch, on a grid so stacked belts share it; as many as the 2 m
  steps up to the top belt, + 1. Pipes on supports, belts on poles, apart
  even at one spot. Row lines hang on their splitters; a row line a level
  up has no poles counted.

On Modular Engine (tier 6, the floor above, levels 2 m apart then): 4,896
foundations; belts Mk.1 to Mk.4 9,563, 4,909, 3,571 and 179 m; 173 lifts,
706 m; 13,849 m of Pipeline Mk.1; 169 splitters, 161 mergers, 110
junctions; 996 poles and 776 supports. The foundations' 9,792 Concrete is
most of the 13,336. Connections kept on one level need fewer lifts but
taller poles along them: before that, 852 poles.

**A finished building** has a list per [storey](building.md#splitting-the-chain),
and one of all storeys (`joinLists`). Its foundations are the halls' floors
and the spine's; a lift between storeys counts on the lower one. Then the
building's own pieces (`shellLists`):

- By kind and size: columns and beams with their length, walls (8 × 4 m,
  lower, sloped), windows, gates, roofs and glass roofs by rise, walkways,
  railings, lamps; what has a shape of its own (canopies, plinths, spires)
  together as trim. Trees are left out.
- **No cost,** as a piece is a size and a look, not one of the game's
  buildables: which wall or roof set to use is the user's choice.
- A piece counts on the storey it starts on, a column on each it runs
  through; nothing of a hall above its own top storey, though a taller hall
  has another one that high.
- The foundations outside the halls (yard, path, under wing and towers)
  count on the ground, with their cost.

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

- A building without a footprint or ports: turbines in game data
  imported without the game folder, or before 2026-12-25.
- **Farming plots.** Their platforms' sizes and ports are known
  ([game-data.md](game-data.md#platforms)), but don't fit a row: 4 or 9
  plots share a platform, and every plot recipe makes a crop and Leaves
  while a platform has one belt out, so they leave mixed on one belt. A
  row has a line per item.
- Boilers: a recipe's fuel goes into the heater under the boiler, whose
  ports are not read, so the boiler has too few.
- A plan used as a building: it has its own floor plan.
- Game data imported before the solid boxes were read lays every building
  out as its bounding box: no notches, so the Reformer gets gaps until the
  game folder is imported again.

## Not yet

- **Floors are left to the user** (decided 2026-12-04): the plan is one
  floor; stacking parts of it is theirs to do. A generated
  [building](building.md#splitting-the-chain) splits the chain on its own
  (2026-12-26).
- **The last crossings:** a few are left on one level (18 on Modular
  Engine, [Levels](#levels)), marked with rings; the order of lanes in a channel is not
  searched. Not a goal in itself ([crossings](#the-floor)).
- **The last faults in a building:** most storeys have no crossing and no
  lift in a belt's way; on three SF+ plans, seeds 1 to 6, 3 in
  all are the most on one storey. They are ringed, and left to the user.
- **Lift sizes:** a lift is drawn 2 m square at its point; only belts
  through that point count against it, and a stack's splitters and lifts
  at a row edge share one spot in the drawing.
- **Choosing ports** (looked at 2026-12-04, not done): a row's lines on
  one side stand at the same spot, a level apart (see [A row](#a-row)),
  so which item takes which port only picks which line is on the floor
  and moves where a belt meets the row by 2 m. The three
  buildings with ports of one kind facing different ways have them as
  mirror images. No smaller floor to win, and at most the crossings at a
  row edge.
- Foundations' own height and ramps. Power lines are not planned: the
  user wires buildings in a daisy chain (decided 2026-12-04).
- Blueprint files: not planned before the floor plan is complete. A row as
  a file for a game mod: [layout-file.md](layout-file.md).
