# Look and feel

Reference: Production Modeler's canvas (screenshot shared 2026-12-03),
which the user is happy with — but **dark**.

## Direction

- **Dark only** for now (`color-scheme: dark` in `src/app.css`). Colours are
  still written with `light-dark()` ([svelte.md](svelte.md)). Svelte Flow's
  style follows the system's scheme, so its canvases are told to inherit.
- **Accent:** FICSIT yellow-orange for the primary action, selection and
  rate pills; everything else neutral greys.
- Clean and dense, not decorative: small type on cards, clear numbers,
  icons from the game data ([game-data.md](game-data.md#kdata-structure)).

## Layout

| Area                          | Content                                                                                |
| ----------------------------- | -------------------------------------------------------------------------------------- |
| Top bar                       | Plan name, plans, plan menu, undo, redo, save status, people, share; [import](#import) |
| Floating toolbar (top centre) | Edit by hand, add a node, copy, paste, delete, back to solved; find, arrange (planned) |
| Canvas                        | Node graph, dotted background                                                          |
| Right side panel              | Summary (inputs, outputs, to supply, power, unlocks), inspector, messages              |
| Bottom left                   | Zoom controls, fit view, grid snap                                                     |
| Bottom right                  | Minimap                                                                                |

Until the canvas lands (roadmap M3), the top bar switches between two
pages:

- **Planner:** inputs on the left (tier, overclock,
  [MAM research and alternate recipes](#alternate-recipes), materials,
  products, weights, [plans as buildings](#plans-as-buildings)); the
  chain in the
  middle as a graph, a table of recipes or a [floor plan](#floor-plan); on
  the right, the clicked recipe's settings ([Recipe settings](#recipe-settings))
  above the summary: products, to supply, resources used, byproducts;
  buildings per type with power drawn, made and to spare (or short), power
  shards and somersloops; build cost; unlocks. "Copy list" beside
  Buildings puts a shopping list on the clipboard as plain text: plan name,
  products, buildings per type, build cost, to supply, power drawn and
  made, shards and somersloops when any (a prompt to copy by hand without
  clipboard access). The Materials section holds what the chain may take from
  outside, one row and one setting per item: a select with At most (a
  resource: a rate beside it, all the chain may take) or an importance,
  Plentiful, Normal, Scarce or Never
  ([planner.md](planner.md#importance)). It lists the resources, the items
  with an importance set and Water; × brings an item back to unset, the
  picker below adds one as At most, at what the chain takes of it now.
  The same select sits under each item's name in "To supply" (beside its
  rate the row is wider than the panel).
  The Weights section below it has one number each for materials,
  buildings, power and byproducts ([planner.md](planner.md#weights));
  emptying a field brings back its default.
  A hand-drawn chain shows none of them.
  **What a change did** (`src/core/diff.ts`): the summary keeps the result
  from before the last change that moved it and marks the difference:
  under a value, how much it went up or down (green when that is good:
  more product or power made, less of everything else), "new" on a row
  that was not there, and a row that is gone stays, struck through, with
  what it was. Products, to supply, resources used, byproducts, buildings,
  power and build cost have it; differences within solver tolerance are
  not shown. A line on top sums it up (buildings, power drawn, supply);
  Pin keeps the result shown as the one every later change is compared
  with, until Unpin; × stops showing differences. It lives in the open
  planner only: not saved, not shared, gone when another plan opens. Both
  side panels collapse and resize with the splitter beside them; sizes are
  kept in `localStorage`.
- **Game data:** a list on the left (search, items / recipes, tier filter),
  the selected item's "made by" / "used in" or the selected recipe on the
  right. A selected recipe gives its buildings' footprint (width × depth,
  height) and lists their ports: kind, way, name, position in m, facing.

## Import

"Import game folder…" is a folder picker: the user picks the folder
Satisfactory is installed in. The app imports KModelerExporter's export
from it, then reads the ports of that game data's buildings
([game-data.md](game-data.md#sources)); the files are read in the
browser, nothing is uploaded. A `.kdata` dropped on the window still
imports, without ports. The app keeps only the latest import: each one
replaces the game data before it, so there is no game data picker.

- **Without game data,** the app is one screen and nothing else
  (`Welcome.svelte`), centred under a faint accent glow: the name large,
  a line on what the app does, then two choices side by side, one under
  the other on a narrow screen. Each choice is one big button: a raised
  card with a tag, a title, its details and a pill at the bottom saying
  what a click does; it lifts with an accent edge on hover or focus. The
  default is the primary one: accent border, filled pill. Behind it all,
  when the site has default game data, 24 of its building and item icons
  ([game-data.md](game-data.md#default-game-data)), others on every
  visit: one to a cell of a 6 × 4 grid, each a little off, turned up to
  12°, greyed, at 10 %. The grid is a 3 : 2 sheet that covers the window
  as a background image would, centred, the icons 4.5–9 % of its width:
  resizing the window scales or crops them together, and none moves
  against another. Each falls
  80 px into place as it loads (900 ms). Every 1.8 s one of them, picked
  at random, falls another 80 px and fades out while a new one drops
  into its cell. Under `prefers-reduced-motion` they show at once and
  stay.
  "Use the default game data" names its mods, its date and
  the size of the download
  ([game-data.md](game-data.md#default-game-data)); it is disabled, with
  "None is available right now", when the site has none. "Import my own
  game folder" is the folder picker, with how to make the export. The
  choice is not stored as such: the game data it brings is, so the screen
  shows again only when the browser has none. Errors show under the
  choices; a `.kdata` dropped there imports too. Nothing is drawn until
  the browser's stored game data is looked up, so the screen never
  flashes for someone who has some.
- **With game data,** the top right holds the **import pin**: "Import ✓" (green
  tick) while nothing is missing; "Import · No ports", "Import · n
  warnings" or "Import · Newer default" (the default game data was
  published again since it was taken) in accent when something is. Hovering it, or focusing it,
  opens what was imported: the game data (items, recipes, buildings,
  import time, mods, n of m buildings with footprints) and its warnings;
  the building ports (n of m
  buildings with belt or pipe ports, or "Not read") and what the folder
  read warned about (no export in the folder, mods the folder lacks,
  buildings it couldn't read). At the bottom, the import button again,
  with when to use it (after a new export, or another install) and how to
  make the export; under it "Use the default game data" for someone on
  their own import, or "Update the default game data" when a newer one
  was published. The default says "The default game data, as of" its date
  in place of the import time. The warnings are kept with the game data,
  so they survive a reload.
- **Errors** (nothing usable in the folder) still come up in the red
  banner under the top bar.

## Floor plan

"Floor plan", the third view next to Graph and Table, draws the chain
in four tabs: three seen from above, one in 3D. The rules are in
[floor-plan.md](floor-plan.md). When the game data has no footprints or
no ports at all yet, it shows only a note to import the game folder
(again).

**Factory** (the default): the whole chain on one floor.

- **Top:** the floor's size in m and in 8 m foundations, against the
  foundations all rows take if each stood on its own; how many belts and
  pipes run between rows, how high they stack and with how many lifts,
  with how many splitters and mergers, in how many places they cross on
  one level, and how many lifts stand in another belt's way.
- **Canvas,** a Svelte Flow one like the Graph's (`FactoryFloor.svelte`,
  each part a node of `nodes/PartNode.svelte`, the belts in SVG behind
  them): drag the background to pan, the wheel or a pinch to zoom; zoom
  and fit buttons bottom left, a minimap bottom right. It opens fitted to
  the view. Dots mark the foundation corners; zoomed out until a
  foundation is under 6 px, the rows' own foundation grids go. The floor
  is a faint slab, each stage's column shaded a little more and numbered
  under the floor ("Stage 3"; "3" where the column is under 56 px on
  screen, none under 14 px); zoomed in until a foundation is 16 px or more,
  the 8 m grid runs across the whole floor. Strokes keep their width on
  screen at any zoom, set once the view stops moving. "Reset layout" top
  left while any part is moved by hand puts every part back.
- **Speed** on a big floor (measured 2026-12-04 on Adaptive Control Unit
  at 60/min, 19,000 elements, the whole floor in view):
  - While the view pans or zooms, the drawing keeps the zoom it is styled
    for (`--zoom`; strokes and labels scale with the view until it stops):
    restyling every line and row cost about 90 ms a step, now 1 ms and
    100 ms once at the end.
  - Meanwhile the viewport is a layer of its own, scaled as last painted
    and sharp again once it stops (`will-change: transform`), and the
    dashes rest: about 50 ms a step to 23, the main thread free.
  - What is drawn behind the rows is three SVGs, each a layer of its own:
    the floor, the belts and pipes, and over them the splitters, lifts,
    rings and badges. Moving dashes repaint the middle one only, not the
    rows nor the thousand lift squares: 17 fps to 50 with the belts apart
    from the rows; then (2026-12-05, zoom 0.18) 60 to 129 with the
    squares apart too. A layer is made by `will-change: opacity`, as one
    that will change transform keeps the scale it was painted at and
    blurs once zoomed.
  - The dashes step together, 20 times a second, by one clock that sets
    how long they have run (`--t`) on each: a step repaints the belts
    once, where a CSS animation per line repainted them every frame, at
    its own time. 129 fps to 237, as good as paused (240). Zoomed out
    until a foundation is under 6 px, where the lanes run together, they
    rest.
- **Drawing:** each row drawn as in the Rows tab, without line letters,
  its recipe name and building count ("×24", muted) above it at a
  constant 11 px, edged dark so it reads over belts: from 40 px wide on
  screen, cut short with an ellipsis at the row's width; a box's name and
  rate from 24 px, up to 140 px wide. A one-foundation box for each
  resource, material to supply (accent border), product, byproduct and
  plan used as a building, and a dashed accent box for a recipe that
  can't be laid out. Belts and pipes
  along their lanes between rows, each in its item's colour
  ([Colours](#colours)); a 4 m square in `--panel`, edged in the item's
  colour, for each splitter, merger or pipe junction; a small hollow
  ring, 3 m across but never under 6 px, where two cross on one level.
  Hovering a row gives recipe and building count (and why it isn't laid
  out); a box its flows; a belt its item, rate, tier and level ("level 2,
  4 m up"); a square "Splitter · Iron Ingot"; a ring which goes over
  which.
- **Levels** ([floor-plan.md](floor-plan.md#levels)): a belt, splitter
  or merger a level up is drawn up and right per level, 3 px on screen
  or 40 cm, whichever shows larger, over a dark edge, after the levels
  below it: where it crosses a lower belt, it shows as a bridge over it,
  and a stack in one lane fans out. At 3 px a pipe (4–6 px wide) still
  covers the one under it: zoomed in, the 40 cm parts them, so each can be
  seen and hovered on its own. A
  lift is a 2 m square filled in its item's colour, edged dark, on each
  level from its bottom to its top, so the squares reach from where its
  belt ends below to where it goes on above, and nothing seems to run past
  the turn ("Lift · Iron Ingot · from the floor to level 2, 4 m up"; a
  pipe's "Pipe up").
  - **A stack:** where a line's belts or pipes leave it (or enter it) on
    several levels, one over another, a badge above the row edge in the
    item's colour says how many: "×3", 24 × 14 px at any zoom ("Crushed
    Gangue · 3 belts stacked here, from the floor to level 2, 4 m up,
    split off the line at its row edge").
  - **A lift in a belt's way:** a dashed accent ring, the crossing ring's
    size, where another belt runs through a lift ("Lift · Rotor from the
    floor to level 3, 6 m up, in the way of Steel Rod on level 1, 2 m
    up").
  - **One level at a time:** "Level: All, Floor, 1, 2 …" (the levels
    used) under the legend's title, shown folded too: a level picked keeps
    its belts, splitters, crossings and the lifts and stacks that reach it,
    and dims the rest to 12 %, out of the pointer's way; picked again, or
    "All", shows every level. Combines with an item lit.
- **Tiers** (`BeltLine.svelte`), placed by Mk among the pack's tiers of
  that kind, the first to the last: a belt 1.5 to 4.5 px wide with slats
  moving along it, a pipe a hollow tube 4 to 6 px wide with drops moving
  in it, both the way the item flows and faster the higher the tier (one
  step in 1.2 s at the first, 0.24 s at the last). Two or more lines on
  one connection ("2× Mk.5") are a belt each, stacked a level over the
  last ("pipe 2 of 2" on hover).
- **Legend,** a panel top right (`FloorLegend.svelte`), open on a canvas
  at least 1000 px wide, folded on a narrower one: each item on a belt
  or pipe with its icon, a sample of its line, name and total rate;
  below, each tier used, drawn as it looks, and when belts stack, a
  sample of a level up over a lower belt, of a lift and of a stack's
  badge, and of the dashed ring when a lift is in a belt's way. Hovering an item
  lights its belts, pipes and squares and dims the rest, a click pins it
  (hovering a belt lights its item the same way). "Pause" stops the
  dashes; `prefers-reduced-motion` stops them too, and they rest while
  the view moves or is zoomed far out (Speed, above).
- **Picking** (`FloorInspector.svelte`, top left under "Reset layout"):
  clicking a row or box describes it in a card: recipe, "24 ×
  Manufacturer at 100 %", size in m and foundations, why it isn't laid
  out, what goes in and out with rates. It is outlined in accent, and
  what feeds it and what it feeds, however far, stay lit while the rest
  dims to 30 % (rows) and 12 % (belts and squares of other items), as the
  Graph traces a card. A belt clicked: item, rate and tier, from and to
  (each a link that picks that row and zooms to it), its length, how its
  lines stack when it has several, the levels they run on and their
  lifts; only it and its two rows stay lit.
  Where belts share a trunk (merged into one line or split off it), a
  click there picks all of them: their total rate and the tier that total
  needs, each source or target with its own rate, and all of them lit. A
  lift clicked: its tier, from which level to which, how high. × or
  Escape, or a click on the empty canvas, puts it away. The keyboard
  picks rows by Find.
- **Find,** above the card: a box listing every recipe and item on the
  floor. Enter, or a name picked from the list, finds the recipe or item
  of that name, else the first whose name holds what was typed. A
  recipe's row is picked; an item is pinned, as the legend pins it
  (clearing the box unpins it); the view zooms to the row, or to the rows
  that make or use the item, clear of the card. "Not on this floor" when
  nothing matches.
- **Moving** a row or box ([floor-plan.md](floor-plan.md#moving-parts-by-hand)):
  drag it and it follows the pointer; the column under its centre lights
  up, a dashed accent outline shows where it will land, and the other
  parts slide to where they would go (200 ms). The columns keep their x
  while dragging, so the lit column stays under the pointer; the belts
  fade until the drop and come back once the parts have slid. Escape
  calls the drag off and puts the part back. Each part is focusable: the
  arrow keys move it past its neighbour (↑ ↓) or to the next column
  (← →). Undo takes a move back like any edit. The canvas is an
  `application` for screen readers, each part a button "Move …".

**Rows:** each recipe of the chain as a row of its buildings, sorted by
building, then recipe.

- **Top:** the foundations all rows take if each stood on its own.
- **Per recipe:** its name; "4 × Constructor at 100 %", the row's size in
  m and in 8 m foundations; the drawing; one line per item below it.
- **Drawing,** to one scale for every row (7 px a metre), scrolling
  sideways when wide: the foundation grid, the buildings' solid boxes
  (the Reformer's T shows), their ports (filled when used), each line with
  its splitters, mergers or junctions to scale and the feeder to every
  port, bent where a side port's feeder turns to its line, each line
  lettered at its start. Lines and feeders in their item's colour; a line
  a level up is dashed, and the line under it drawn 2 m further out, where
  the floor's belts meet it, so both show. A
  folded row draws its second half turned, beyond the shared lines, and
  the belt or pipe joining the two lines out at the row's end.
- **Lines list:** letter, item, in or out, the whole row's rate with the
  belt or pipe for it ("2× Mk.5" when one isn't enough), the tier each
  building's share needs when slower, and for a line over another "4 m up,
  fed down by lifts" (a belt) or "over the line below, 3.75 m up" (a pipe).
- A recipe that can't be laid out says why: no footprint read
  for its building, no ports read, or too few ports for the recipe. A
  plan used as a building points to its own floor plan.
- **"Save layout file"** under a row saves it for the auto-builder mod
  ([layout-file.md](layout-file.md)), or a line there says why it can't.
  With game data that lacks what it takes, one line at the top says to
  import the game folder again.

**Building** ([building.md](building.md)): the chain in a finished factory
building of several halls and storeys, in 3D (`BuildingView.svelte`,
`building-scene.ts`). The camera moves as in the Unity editor's Scene view
(asked for 2026-12-26, `fly.ts`): hold the right button to look around; WASD
or the arrows fly, Q and E go down and up, Shift is 4 times faster, and held
on it speeds up; the wheel while looking sets the speed. The left button
(with Alt or without) orbits, the middle one pans, the wheel zooms to the
pointer, F fits. The keys go by their place on the keyboard, work without
the right button too, and count once the view is clicked; it stops at eye
height over the ground. On a touch screen one finger orbits, two pan and
zoom. "Regenerate" gives another design, kept with the plan, so Undo brings
the last one back; "Look inside" takes the roofs off, and the numbers beside
it all over that storey, with the recipes standing on it listed below; "One
floor" keeps the floor plan as it is, with the building around it; "Fit"
brings the camera back to the front. "From above" swaps the 3D view for the
storey's floor drawn as in the Factory tab (`FactoryFloor.svelte` with a
`storey`), to look at only: hall outlines, the spine's floor, and the lifts
to other storeys as squares, ▲ to or from above, ▼ below, hollow where one
passes; a belt picked says what it leads to and on which storey. The view
stays when the storey changes, as all share one corner. The line beside them
gives the design's number, style, colours, roof, halls, size and the foundations it
covers against the floor plan's. Machines are plain orange boxes, belts and
pipes in their item's colour. It is drawn again only when something moves or
changes. three.js loads the first time the tab opens; without WebGL the tab
says so.

**Build list** ([floor-plan.md](floor-plan.md#build-list),
`BuildList.svelte`): "Floor plan" or, unless the building keeps to one
floor, "Building by storey" (`StoreyLists.svelte`): all storeys or one. What
the floor takes besides its buildings, one row each with the game's name:
foundations, belts and pipes by Mk in m, lifts by Mk as how many · their
height in m, splitters, mergers, junctions, poles and supports, and for a
building its columns, walls, windows, roofs and trim by size; below, the
build cost per item with its icon, most first, as the Summary lists the
buildings'. A short note says how belts and poles are counted and that the
buildings are in the Summary. Game data without costs: the counts, and a
note to import the game folder again. Each entry has a tick box for building
along: a ticked one is struck through and muted, and "Tick what you have
built: 3 of 21" counts them. Ticks are kept with the plan (`built`, by
entry: "belt 3", "pole"; a building's by design and storey too, "7/2/belt
3", as another design has other storeys, and a tick under "All" ticks each
storey's), shared and undone like any edit, and stay when the amounts
change.

## Node card

Modelled on a Production Modeler card the user picked (2026-12-03), built
in `src/ui/nodes/`. Resources, materials to supply, products and
byproducts are small one-port cards; supply has an accent border.

- **Header:** recipe icon in a box, recipe name, building name (with
  "· Locked" in accent for a locked recipe), outlined pill with the main
  output's rate.
- **Body:** "Inputs" and "Outputs" labels with counts; one tile per port
  with name above rate, its icon next to the connector, the connector on
  the card edge. Long names end in an ellipsis, never overflow. In a
  [hand-drawn chain](#hand-drawn-chains) a port that misses input is tinted
  danger, the amount in its tooltip ("Iron Ingot: 10/min short").
- **Footer:** net power (drawn minus generated; a surplus shows as `+` in
  green), machine count × clock (accent when the card has its own clock
  or building count),
  and the power shards that clock takes. A building with somersloop slots
  gets an "Amplify" toggle that fills them all or empties them ("1.5× · 4
  sloops" when some are in); clicking it does not select the card. A
  limited port shows as "≤ 780/min" (`=`, `≥`) in accent. An
  Air Collector adds its rate per building, an input bounded by
  the export's range; changing it re-solves. Ideal-rate recipes (plots,
  turbines) get an "Ideal rate" chip whose tooltip says why; a recipe that
  new game data changed gets a "Changed" chip ([Plans](#plans)). (Planned:
  built and lock flags.)
- Edges carry a rate label and the slowest unlocked belt or pipe that
  carries it (`2× Mk.3` when one line isn't enough).
- Power travels without infrastructure, so it gets no port, node or edge:
  a generator shows what it makes in its pill and as a green surplus in its
  footer; Power as a product stays in the side panel.
- The chain is laid out left to right with dagre; a new set of recipes is
  fitted to the view, new rates and regrouping keep it. Dragged nodes snap
  back when the plan or its modules change.

## Recipe settings

Clicking a recipe card opens its settings in a card above the right
panel: as wide as the panel, with the same see-through gap above it as
below it, a faint accent glow, and the recipe's icon, name, building and
count at its head. Card and panel have rounded left corners and run to
the window's edge, without a right border. Hiding the
panel (its toggle sits beside the panel, below the card) leaves the card
floating over the canvas's top right corner. × or a click on the empty
canvas closes them. Every change re-solves the chain
([planner.md](planner.md)), and the settings stay open meanwhile, also
when the solve fails, so the change that broke it can be taken back.

- **Lock recipe:** only this recipe makes its main output. Beside it,
  "Compare recipes" ([Comparing recipes](#comparing-recipes)).
- **Clock up to:** these buildings' own max clock in %, within the
  building's range; empty means the plan's overclock.
- **Buildings:** how many the recipe has or will have, a whole number from
  1; the chain keeps within them and they clock down to what it needs.
  Empty means as many as needed; the placeholder shows that count.
- **Somersloops:** none up to every slot, with the output boost each
  gives.
- **Limit:** one port, then at most / exactly / at least a rate; it starts
  from what the port carries now.

## Alternate recipes

Under Progress, "Alternate recipes" with how many the plan has of those
its tier allows ("12 of 33") opens a list
(`src/ui/AlternatesPicker.svelte`): a search (recipe name, what unlocks
it, or the items it uses and makes), All and None, and the alternates of
tier 0 up to the plan's tier
([an alternate's tier](planner.md#input-and-output)) with icon and tick;
hovering shows its inputs and outputs. Ticks above the tier stay, hidden,
and All takes later ones too, so raising the tier brings them in ticked.
Alternates that one research unlocks together (SF+) sit under its name,
with one tick for the lot (half-ticked when some are). What the ticks
mean for the solve: [planner.md](planner.md#input-and-output).

Above it, "MAM research" with how many are done ("5 of 40") opens the
same kind of list (`src/ui/ResearchPicker.svelte`) for the standard
recipes: one tick per research node, the recipes it unlocks under its
name, alternate schematics and shop entries marked "Alt" and "Shop"; a
search (research, recipe or item it makes), All and None. Alternates are
never in it: a research that also unlocks alternates is ticked there.

**Your progress:** each change to the tier, research or alternates is
kept in `localStorage` (`bottleneck.progress`), and new plans start from
it. A plan whose progress differs shows "Use my progress" beside the
tier, which sets the plan's to it. A shared plan's progress stays the
plan's: opening it changes nothing kept.

**From a save:** "From save…" beside the tier picks a `.sav` and sets all
three to what it has unlocked
([game-data.md](game-data.md#save-files)). A line under it says so, and
how many recipes the plan's whole tier allows that the save doesn't have
yet; hovering names them. A file that can't be read, or a save that
doesn't fit the game data, says why there and changes nothing. Undo takes
it back like any edit.

## Comparing recipes

"Compare" beside a product, or "Compare recipes" in a recipe's settings,
opens a dialog (`src/ui/CompareRecipes.svelte`) with every recipe for that
item at the plan's tier, each as a whole chain
([planner.md](planner.md#comparing-recipes)): one row per recipe, an
alternate the plan hasn't ticked marked "not ticked". It makes what the
plan makes of the item now (60/min when nothing), changed in the head.

- **Columns:** score per minute, buildings (in brackets the recipe's own),
  raw materials per minute, power drawn, build cost summed, byproducts as
  icons and anything to bring in from outside. The best in each column is
  green; a heading sorts by it. Hovering lists what a number sums (each
  raw material, building or cost item); the recipe's second line is its
  own step, what it takes for one made.
- **Weights:** per item, an input weight (1 = an ore; Water 0.2 by
  default) and a byproduct's worth (0 by default), for the items the
  chains show; kept per browser in `localStorage`, Reset brings back the
  defaults. The plan's own weights count in the score as well.
- **Use this:** locks the recipe for the item in the plan, alone, and
  ticks it if an alternate; the dialog closes.

## Hand-drawn chains

A solved chain frozen so its nodes and links are the user's; the solver
only balances the flows ([planner.md](planner.md#hand-drawn-chains)).

- **Toolbar** (top centre of the chain): "Edit by hand" freezes the solved
  chain as it is laid out; a plan without products offers "draw a chain by
  hand", an empty one. Then a kind (Recipe, Plan, Splitter, Merger, Sink,
  Supply, Product) and a picker: recipes the plan's tier, research and
  alternates allow, found by name or by any item they make or use; for Plan,
  the plans used here already, then the other saved ones; items for the
  rest. The new node lands in the middle of the view. Copy, Paste and
  Delete act on the selection; Ctrl+C, Ctrl+V and Delete (Backspace) do
  too, outside a text field. A paste lands a little apart from the last,
  selected, as one undoable edit with the links among the copied nodes and
  their settings. Adding or pasting into a solved chain freezes it first,
  in the same edit. "Back to solved" throws the drawing away. On a canvas
  narrower than 1200 px the toolbar moves left of centre and the grouping
  toolbar below it.
- **Linking:** drag from an output to an input of the same item; a port
  takes any number of links. Nodes stay where they are dragged; a selected
  link deletes like a node.
- **Cards:** recipe cards as in a solved chain; their settings work, Lock
  aside. A [plan's card](#plans-as-buildings) gets a copies field: a
  whole number from 1 runs exactly that many ("· Fixed"); empty, the
  placeholder shows how many the chain takes. Splitters and mergers are one-item cards with a dashed border and
  what passes through. Supply and product cards get a rate field: a
  supply's cap and a product's target, empty for "any"; a product without
  a target reads "Byproduct". A sink shows what it takes and its sink
  points per minute. A product short of its target gets the danger style.
- **Left panel:** "Drawn by hand" with a line on how it works and "Back to
  the solved chain" in place of materials, products and weights. Plans as
  buildings stay when there are any, for Update and ×, which also deletes
  the plan's cards. The right panel adds "Short" (what each port misses) and
  "Sunk" to the summary; nodes the game data lacks are left out and
  counted.
- No modules: the chain shows every recipe, and "Auto groups" and "Close
  windows" are hidden. The grouping comes back with the solved chain.

## Modules

A long chain is a tangle, so its recipes are grouped into **modules**
(`src/core/modules.ts`): one card that takes in X and puts out Y, opened
when you want the detail.

- **Automatic:** chains of 12 recipes or more. A recipe that feeds only one
  line of the chain joins that line; lines of 3 or more recipes become a
  module named after what they make, the small shared rest one "Base
  materials" module. Recipes that make a product stay loose. On a
  55-recipe Modular Engine chain this leaves 7 modules and 1 recipe.
- **On the chain:** a card like a recipe card, drawn as a stack: name (click
  to rename), recipe count, its net inputs and outputs, net power and
  buildings, "Open" and "Ungroup". The chain always shows modules closed,
  so it stays as calm as the overview.
- **Open:** a floating window over the chain, so the detail never floods
  it. The window has its own canvas and layout: the module's recipes, with
  what comes in on the left and what goes out on the right. It moves by
  its title bar, resizes from its corner, and comes to the front when
  clicked; several can be open, and the module's card is outlined while
  its window is.
- **Trace:** clicking one node dims every node and edge of that canvas that
  neither feeds it nor is fed by it.
- **By hand:** Shift-drag or Ctrl-click to select; the toolbar (top right
  of each canvas) groups the selection, moves it to a module or takes it
  out of every module. Dropping a recipe card on a module card moves it
  there. A window and the chain are separate canvases: a card does not
  drag from one to the other. Once edited, the grouping is yours until
  "Auto groups" brings the automatic one back.
- The hand-made grouping is saved with the plan. Open windows (where they
  are, their size) are this browser's view: kept per plan in
  `localStorage`, never in the plan or its file.

## Plans as buildings

Another saved plan used in this one as a building, as many copies as the
chain needs ([planner.md](planner.md#plans-as-buildings)).

- **Left panel**, below the products: one row per plan used, with its
  copies, × to remove it, and "Update" when the saved plan it was copied
  from has changed in this browser (the tooltip names that plan). The
  copies are a field: empty, the placeholder shows how many the chain
  takes ("not used" beside it for none); a whole number from 1 runs
  exactly that many ([planner.md](planner.md#fixed-copies)). "Add a plan…"
  lists the other saved plans; one that holds a copy of this plan, or would
  nest plans too deep, is refused with a message.
- **On the chain:** a card like a module card, drawn as a stack: the plan's
  first product's icon, its name, "Plan · 2.5 copies" ("· Fixed" in accent
  when set by hand), the first product's rate in the pill, "Open"; the net
  inputs and outputs of all copies, net power, the buildings in one copy,
  and the same copies field. It connects like a recipe card and joins no
  module.
- **Open:** the chain inside, in a window like a module's
  (`PlanWindow.svelte`), with the rates of one copy, every recipe loose. It
  is there to look at: its cards show the copy's own settings and can't be
  changed, as editing is done in the saved plan. A plan card inside opens a
  window of its own. "Open plan" in the title bar leaves this plan for the
  saved plan the copy came from, as it is now; it is there only when this
  browser has that plan (a shared plan's may be someone else's).
- **Table:** a row per plan used: name, "Plan", copies, its inputs and
  outputs.
- A plan that fails to solve fails this one too: the canvas shows the error,
  naming the plan.

## Plans

Every change is saved at once; there is no save button
([architecture.md](architecture.md#versioning)).

- **Top bar:** the plan's name, renamed by clicking it (Enter keeps,
  Escape reverts); "Plans", a list of every plan (the open one ticked,
  shared ones marked "· shared") that opens the one picked; and a `⋯`
  menu: new plan, duplicate, export to file, import from file, delete. The menu closes on a click outside it or Escape. A plan
  file (`<name>.bottleneck.json`) dropped on the window is imported as a
  new plan; a `.kdata` dropped there is still game data.
- **Undo / redo:** ↶ ↷ next to the menu, or Ctrl+Z and Ctrl+Shift+Z
  (Ctrl+Y) outside a text field: every edit of the plan since it was
  opened, up to 100. In a shared plan only your own edits, and none whose
  field someone has changed since
  ([collaboration.md](collaboration.md#what-is-shared)).
- **Save status**, next to the menu: "Saving…", then "✓ Saved" (it
  flashes green on every save; the tooltip says where and when). A shared
  plan shows "Syncing…" until the room confirms it stored the edit, and
  "Not synced" (accent) for edits made while offline. "Not saved" (danger)
  if the browser refused to save.
- **Game data changed:** a plan opened with game data that changed
  recipes of its chain says so at the top of the right panel, naming the
  changed and the gone ones; changed recipe cards, and module cards holding
  one, carry a "Changed" chip until "Got it".
- **Missing items:** products or resources that are not in the current
  game data are left out of the plan, and the right panel counts them.
- **Sharing** ([collaboration.md](collaboration.md)): "Share" in the top
  bar shares the plan and copies its link in one click. While the plan is
  shared the button is "Copy link", next to "n here" in green with a dot
  in each person's colour, "Connecting…" or "Offline"; "Stop sharing" is
  in the menu. Without clipboard access the link comes up to copy by hand.
- **People:** hovering "n here" lists everyone with their colour. Your own
  row is where you change your name and pick your colour of 8. Clicking
  someone else's row centres your view on their pointer once, at your zoom
  ([collaboration.md](collaboration.md#who-is-here)); a row whose pointer
  is off every canvas is greyed and its tooltip says so.
- **Others on the canvas** ([collaboration.md](collaboration.md#who-is-here)):
  their pointer, an arrow in their colour with their name beside it; the
  cards they selected, outlined in their colour.
- **What the others changed** flashes in their colour for 2 seconds: the
  plan's name, a product or resource row (the whole list when one is
  removed), the progress settings, a recipe or module card, a node of a
  hand-drawn chain, a plan used as a building (its row and card; the section when one is removed).
- **Shared plan without game data:** says the plan is shared and how to
  import game data to see its chain.
- **Other game data:** a shared plan made from game data that differs from
  yours says so at the top of the right panel, with the mods only one side
  has.
- The first plan of a browser that used the app before plans were saved
  is the one it had then.

## Colours

Defined once as custom properties in `src/app.css`: `--bg`, `--panel`,
`--raised`, `--border`, `--text`, `--muted`, `--accent` (with
`--accent-text` on top of it), `--danger`, `--good` (power to spare,
live, saved), `--person-0` … `--person-7` (the signature colours of the
people in a shared plan), `--belt` and `--pipe` (a floor plan line until
its item's colour is known), plus `--radius`. Components use the
variables, never literal colours.

**Item colours,** on every belt, pipe, line and feeder of the floor plan,
are the one exception: computed per item from its icon
(`src/core/colour.ts`, read once per icon at 32 × 32 by
`src/ui/colours.svelte.ts`).

- The hue the icon's most vivid pixels share: each opaque pixel weighs
  its chroma, less the further it is from the middle, so shading counts
  little and an SF+ fluid's tube shows its fluid, not its copper caps.
- Lifted for the dark canvas: saturation 45–95 %, lightness 55–80 %,
  darker icons darker within that.
- A grey icon (iron, steel, coal) stays a grey as light as it is,
  45–85 %, faintly warm or cool as it is, so greys still tell apart.
- An item without an icon: a hue from its id.

On the Modular Engine plan (2026-12-04) that gives 70 items 69 colours;
copper and bronze items share hues 12–25° and differ in lightness only.
