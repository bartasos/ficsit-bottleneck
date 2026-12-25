# Planner

`planChain` in [src/core/planner.ts](../src/core/planner.ts) builds a
production chain from what the user has and wants (roadmap M2). It is a
short sequence of linear programs solved by HiGHS; the UI loads the solver
([src/solver.ts](../src/solver.ts)) and passes it in, so core stays free of
WebAssembly loading.

## Input and output

- **Resources:** items and rates the user has, each a hard limit: the
  chain takes at most that much of the item and none is supplied on top
  (0 keeps the item out). Any other item the chain needs is a material to
  supply.
- **Targets:** a **fixed** rate (a breakpoint, met exactly) or a **share**
  with a priority. Shares split what the resources allow, relative within
  one priority; priority 1 is served first, priority 2 gets only what is
  left.
- **Tier** and **research:** a standard recipe counts when one of its
  unlocks does (`unlockDone` in `src/core/alternates.ts`): a milestone up
  to the tier, or research done (`researched`: unlock names, or `'all'`).
  Alternate schematics and AWESOME Shop entries that unlock a standard
  recipe are ticked the same way; events never count. `researchList`
  gives what can be ticked: every such unlock with the standard recipes
  it unlocks that have a building. A plan saved before the choice has no
  `researched`: all of it with `research` on, none with it off. `research`
  stays in plans as "any research done", for older versions of the app.
  Names are the key, so two research nodes of one name are one tick.
  Partial picture: the research tree (which node needs which) is not
  read, so nothing stops ticking a node without the ones before it; a
  research-unlocked building is not checked for standard recipes. Recipes
  without a machine are left out. SF+ special buildings (farming plots, Air
  Collector, turbines) take part like any recipe.
- **Alternates** (`alternates`: recipe ids, or `'all'`): the alternate
  recipes (the export's `alternate` flag) the user has. `allowedIn` in
  `src/core/alternates.ts` decides: an alternate only when chosen, then
  whatever unlocks it counts as done, research included (SF+ unlocks its
  alternates by MAM-like research, "Alternate Recipes: …", several at
  once), and only from **its tier** on. `research` then covers the other
  recipes only (`researched`, above). A plan saved before the choice has no `alternates`: all
  of them with `research` on, none with it off, as the one switch did
  then. The SF+ export has 135 alternates with a building: 88 unlocked by
  research, 39 by an alternate schematic, 8 by both.

  **An alternate's tier** (`alternateTiers`): research carries none (it
  is exported as tier 0), so the tier is worked out: the highest of its
  own unlock's tier (a milestone's, or an alternate schematic's, which
  carry one: 2 to 10), its building's unlock tier and each input's tier.
  An item's tier is the lowest tier a standard recipe makes it at, from
  raw materials at 0; items standard recipes can't reach (SF+ Turbofuel,
  Ionized Fuel) take what alternates give them; an item no recipe makes
  (slugs, Universal Paint) counts as 0, an event's alternate never comes.
  On the SF+ export (2026-12-09) this lists 4 alternates at tier 0, 33 by
  tier 4 and all 135 by tier 9: steel ones from tier 3 (Foundry at T2,
  Steel Ingot at T3), aluminium ones from 7. Partial picture: raw
  materials count as tier 0 whatever extracts them (Crude Oil too, though
  its extractor comes later), and research that the game
  holds back until some tier is not seen.

- **Rates per building** (`rates`, by recipe id): what one building makes
  of a recipe's first output where its placement decides it (Air
  Collector). The recipe's other flows scale with it; the run carries the
  scaled recipe.
- **Power** is the item `power` (MW): turbine recipes output it, so a
  target or resource of Power plans generators and their fuel like any
  chain.
- **Somersloops** (`sloops`, per recipe: how many in each building; more
  than its slots fill them all). Its outputs are multiplied by the boost,
  its inputs stay, so the solve sees a cheaper recipe. Each slot adds an
  equal share of the building's full amplifier (2× for most): 1 of 2 slots
  gives 1.5×, as in vanilla; not checked for SF+ buildings.
- **Max clock** (`clock`, 1–2.5): buildings run up to it, so fewer are
  built; it changes no rate. A recipe's own clock (`clocks`) takes its
  place for that recipe, below 100 % too: more buildings, less power.
- **Locked recipes** (`locked`): a locked recipe alone makes its main
  output; the other recipes whose first output is that item are left out
  (those making it as a byproduct stay). A lock on a recipe that the tier
  doesn't allow does nothing.
- **Limits** (`limits`, per recipe): one port kept at exactly, at most or
  at least a rate. A recipe's ports all scale with its machines, so a limit
  is a bound on them.
- **Building counts** (`counts`, per recipe: a whole number, at least 1):
  the buildings the user has or will build. They run at most at the
  recipe's max clock (its own or the plan's, within the building's range),
  so a count caps the recipe's machines at count × that clock; with a limit
  on the same recipe, the tighter bound wins.
- **Importance** (`importance`, per item: plentiful, normal, scarce or never):
  how much it matters to take little of the item from outside the chain,
  as supply or as a resource. A unit counts 0, 1 or 5 (`importanceOf`):
  unset is normal, except Water, plentiful until set otherwise
  ([Importance](#importance)).
- **Weights** (`weights`: materials, buildings, power, byproducts; each 0
  or more): what a unit of each costs when the last step picks the route
  (`routeWeightsOf`: materials 1, the rest 0, unless set;
  [Weights](#weights)).
- **Plans as buildings** (`embeds`): copies of other saved plans, each its
  name, its whole input (its own embedded plans included), the id of the
  plan it was copied from and, if set by hand, how many copies run ([Plans as buildings](#plans-as-buildings)).
- **Output:** recipe runs (machines at 100 % clock, fractional), products,
  materials to supply, resources used, byproducts. Values under `1e-3` are
  solver tolerance and dropped. Each run also says how it is built
  (`buildOf` in `src/core/machines.ts`): as few buildings as the max clock
  (the recipe's own or the plan's) and the building's own range allow, or
  exactly its building count, all at one clock; a power shard per 50 %
  above 100 %; the somersloops in them; power drawn, which grows with clock
  to the building's exponent and with the boost to the amplifier's (2×
  output draws 4× power).
  Each embedded plan in use comes with its copies (fractional), its own
  solved chain and its net flows per copy.
- **Totals** (`src/core/totals.ts`): buildings per type, their build cost,
  power drawn and made, shards, somersloops, and per recipe the unlock
  that allows it at the plan's tier (the lowest milestone if one does;
  tier 0, the HUB tutorial, is left out). An embedded plan adds its own
  totals per copy times its copies, unlocks at its own tier; buildings (per
  type), shards and somersloops are rounded up to whole ones: 2.5 copies of
  3 Smelters are 8 Smelters.

## The model

Columns: one per recipe run, one per embedded plan (its copies), resource
use (capped at what the user has), supply, surplus per item, and one scale
per priority group of share targets. Rows: one balance per item, equal to the fixed target rate (0 for
the rest). A group's scale is its total output; its column takes
`share / total` of it from each target item.

**Who can be supplied:** raw materials (the export's
`special.json` `resourceSources`, see [game-data.md](game-data.md)) and
items the allowed recipes cannot make from them, except items the user
lists as a resource and items set to Never. Loop recipes don't count
as a way to make something: one that needs its own output (Coolant in, less
Coolant out) or one that undoes another (Unpackage Steam). Without this
rule, intermediates like Computers would be supplied outright.

**Supply levels**, minimized in this order: first non-raw supply (items
locked at this tier, or made only by buildings without exported rates, like
Steam from boilers in game data imported without the game folder), then raw
supply.

**A unit of supply weighs what it holds.** Each unit counts 1, except an
item that an allowed loop recipe takes apart on its own: it counts as what
that recipe gives per unit. Unpackage Steam turns 1 Packaged Steam into
2 m³ Steam and 1 Empty Fluid Tank, so Packaged Steam weighs 3. Counted in
plain units, the packed form won whenever both forms could be supplied
(Steam from boilers, Ionized Fuel before its tier): it needs fewer units.
Weighed, supplying a packed item never beats supplying its contents, so a
Packaged Steam target at a tier without boilers is planned as supplied
Steam, packed in tanks the chain makes from raw. That weight is then
multiplied by the item's [importance](#importance).

The solve:

1. **Fixed targets alone:** least supply, level by level → the base supply.
2. **Each priority group**, priority 1 first:
   - With resources unlimited, the least supply per unit of the group's
     output → the per-unit supply.
   - Maximize the group's scale while supply stays within base +
     per-unit × scale. Without this budget, a route made purely of supplied
     materials would stand in for the resources and the scale would grow
     without limit.
   - Unbounded → error "Nothing limits …": no resource the user listed
     limits the group.
3. **Scales fixed:** least non-raw supply, then the cheapest route by the
   plan's [weights](#weights) (by default: least raw supply), then least
   resource use (each resource as a fraction of what the user has, times
   its importance), then least of what is plentiful, then fewest machines.

### Weights

Step 3 picks the route with the lowest sum of:

| Weight     | Default | Times                                                    |
| ---------- | ------- | -------------------------------------------------------- |
| Materials  | 1       | raw supply, weighed as in the supply levels (importance) |
| Buildings  | 0       | machines at 100 % clock, fractional, each by its ports   |
| Power      | 0       | MW those machines draw at 100 % clock, somersloops in    |
| Byproducts | 0       | items per minute left over (not Power)                   |

So buildings at 3 lets a route take 3 more items per minute to save one
building. With the defaults the sum is the raw supply and the plan is as
before weights existed.

**A building counts by its ports** (`complexityOf`): half its recipe's
inputs and outputs, Power aside, so one input and one output make 1. A
building that only gives something (Air Collector: 0.5) is cheap to place;
one with four inputs (2.5) is what makes a floor hard. Ten Air Collectors
weigh as much as two such Manufacturers.

- **Only step 3.** Steps 1 and 2 go by supply alone: what a share target
  gets is decided by materials, then the weights pick how it is made.
- **The raw budget goes** from step 3 once buildings, power or byproducts
  weigh anything: a route with more raw supply must be allowed. Non-raw
  supply stays first, and its budget stays.
- **No machine tie-break** when buildings weigh something: they are in
  the sum, and as a later objective they spent the sum's `1e-6` tolerance
  on a sliver of the other route (0.005 Oil/min in the test pack). An
  objective that is all zeros is left out for the same reason.
- **An embedded plan** counts its machines and its power as built, per
  copy; inside, it follows its own weights.
- **Not weighed:** resource use (free up to its rate, as before), build
  cost, and the rounding up to whole buildings: 2.4 machines weigh 2.4.

Hand-drawn chains ignore the weights.

### Importance

Every unit of supply counts the same unless the item's importance says
otherwise, so of two routes the planner takes the one needing fewer
units: 100 Ore beats 67 Ore with 133 m³ Water.

- **Plentiful (0):** the item drops out of the supply levels, in every
  step. A fixed target takes the route with the least of everything else,
  whatever it costs in the plentiful item. A share target gets more: the
  per-unit supply and the budget no longer count the item, so a route that
  spends it to stretch the resources is allowed. The last step then takes
  no more of it than the chain needs; without that the solver is free to
  supply any amount and leave it over as a byproduct.
- **Scarce (5):** a unit counts as five.
- **Never:** the item is not supplied at all, so it leaves "who can be
  supplied". A chain that can't do without it fails with "No way to make
  what is asked without …" (with a share target too: its per-unit step
  is infeasible).
- **A listed resource** is free up to its rate and never supplied beyond
  it. A fixed target that needs more fails with the same message, the
  item named "more …". Its importance only orders which resources the
  last step saves; the UI sets none on a resource (one setting per item:
  an amount or an importance), plans from before may carry one.
- **Nothing limits:** a share target whose chain can be made of plentiful
  items alone has nothing holding it back, and fails with "Nothing limits
  …" like any share target without a resource that limits it.

Between two routes that both need supply, importance is a dial; between a
route that needs none and one that needs some (a share target fed by
listed resources), any weight above 0 picks the first, so there it is a
switch: only plentiful lets the second in.

On the SF+ export (2026-12-10, tier 6, research on) Water as plentiful
turns 120 Crude Oil into 216 Plastic with 72 m³ Water, where Water as
normal gives 100; a Modular Engine at 5/min takes 131 m³ Water in place
of 55 and 64 Siterite Ore in place of 94, in 86 buildings in place of 79.

Not covered: hand-drawn chains ignore importance, and an embedded plan
follows its own.

Limits and building counts bound their recipe's column in every step but
one: the per-unit step of a group leaves out the limits' lower bounds, as
what they force is in the base supply already. Limits or counts that leave
no way to make a fixed target make step 1 infeasible, and the planner says
"The limits on cards leave no way to make what is asked".

Each optimum that becomes a constraint is loosened by `1e-6` relative
(`loosen`), or tolerance makes the next solve infeasible.

## Plans as buildings

A saved plan B used in plan A (roadmap M8) is planned like a recipe whose
run is one copy of B:

1. B is solved alone (`planChain` on B's input, same game data), at B's own
   tier, research, clock and card settings. If that fails, so does A, with
   an error that starts `In "B", used as a building:`. Products or
   resources of B that this game data lacks are such a failure.
2. One copy takes in what B uses and supplies, and puts out B's products
   and byproducts, net, power included: a power plant plan is a generator.
3. A gets a column for B's copies, fractional and at least 0, entering the
   item balances like a recipe run. In the last step a copy weighs its
   machines (B's own embedded plans included).
4. **B alone makes its products in A**, as if locked: A's recipes whose main
   output is one of B's products are left out. Without this rule A mostly
   made them itself, since B solved alone wastes what A's chain could share,
   and the plan the user put in read "not used". Which and how many copies
   is still the solver's choice: two plans making Plate compete on supply.
   Not so with [fixed copies](#fixed-copies).
5. Embedded plans count as a source in "who can be supplied", like recipes.

### Fixed copies

`copies` on an embedded plan, a whole number from 1, runs exactly that many:
the column's lower and upper bound in every step but the per-unit one, which
leaves the lower bound out as it does for limits.

- **Too many:** they run all the same, needed or not; what is left over is a
  byproduct.
- **Too few:** rule 4 is off for that plan (its copies run anyway, so nothing
  has to keep them from reading "not used"), and A's recipes make the rest,
  or another plan does. Where nothing else can, or a resource can't feed the
  copies, the solve fails with the message for limits on cards.
- It belongs to A's use of B, not to B: "Update" keeps it, and setting it
  doesn't make B's copy out of date. One set inside B holds per copy of B.

A plan stays self-contained: its embedded plans are copies, so plan files
and shared plans carry them, and changing B changes A only when A takes
B's new version (`withEmbed` in `src/core/plans.ts`; the UI's "Update").
Copies form a tree, never a cycle: a plan that holds a copy of A can't go
into A. Plans nest at most 4 deep (`MAX_NESTING`), at most 32 in one tree
(`MAX_EMBEDS`, checked on every plan read from a file or a peer): every
solve of A solves each of them again.

On the SF+ export a solve takes 15–80 ms, on the main thread.

## Hand-drawn chains

`balanceHand` in [src/core/hand.ts](../src/core/hand.ts) balances a chain
the user drew (roadmap M4). Its nodes and links are given; the solver finds
how many machines each recipe node runs and what each link carries, and so
how splitters split.

- **Nodes:** recipe nodes, plan nodes (one of the plan's `embeds`, by its
  `planId`), and one-item nodes. A supply has a cap or none
  (as much as needed); a product has a target or none (it takes what
  reaches it, a byproduct); a sink takes any amount; a splitter or merger
  passes on what comes in, with any number of links (no 3-port limit).
- **Plan nodes** are balanced like recipe nodes, one copy of the plan
  ([solved alone](#plans-as-buildings), only when drawn) in place of a
  machine: ports for its net inputs and outputs, shortfalls and leftovers
  the same. Several nodes can use one plan. A node's `copies` runs
  exactly that many, needed or not; without it, as many as the links ask
  for. The card takes whole numbers from 1; only freezing sets a part copy
  (Power, below). A node whose plan is
  not among the `embeds` is left out like one the game data lacks; a plan
  that fails to solve fails the chain. "B alone makes its products" has no
  meaning here: the links say who makes what.
- **Links** go from an output port to an input port of the same item; a
  port takes any number of them. A link between ports that don't exist, a
  self link or a repeat is left out.
- **Settings** of a recipe node live in the plan's maps (`rates`, `clocks`,
  `sloops`, `limits`, `counts`) under the **node id** (`n3`) instead of the
  recipe id, so two nodes of one recipe can differ; recipe ids are paths,
  so the two never collide. `locked` has no meaning here, and the tier and
  research only filter what the UI offers to add. Modules are not applied
  (`plan.modules` waits for the solved chain).
- **Freeze** (`freeze`): the solved chain, as laid out, becomes a hand chain:
  resources become supply capped at what the plan has, materials to supply
  uncapped supply, products products at their rate, byproducts products
  without one; each recipe's settings are copied to its node's id. Going
  back to the solved chain drops the drawing and the node-keyed settings;
  the `embeds` stay. **Power has no links**, so nothing would pull a
  generator: where Power is a product, a recipe that makes it is frozen
  with a limit of at least the power it makes (unless it has a limit), a
  plan that makes it with its copies fixed. [Copies fixed](#fixed-copies)
  in the solved chain stay fixed on the node.
- **Copy and paste** take the plans that copied nodes use along; pasting
  into another plan adds those it lacks (`withEmbeds` in
  `src/core/plans.ts`), refused like any plan that can't go in.

The model: one row per recipe port and per other node, what comes in equals
what leaves. Columns: machines per recipe node (bounded by its limit and
building count as in [Input and output](#input-and-output)), copies per
plan node (weighing its machines), a shortfall per input and an excess per
output of both, one per supply, product and
sink, one per link.

The solve, lexicographic:

1. **Most of the product targets**, each at most its target. Each product
   then keeps exactly what it got.
2. **Least shortfall** on recipe and plan inputs; each keeps exactly what it got. So
   a target can be met while an input up the chain is short: the chain
   shows what it makes once fed, and the port shows what it misses.
3. **The rest in order** (`lexMin`, loosened by `1e-6` as above): least
   uncapped supply, least capped supply (each as a fraction of its cap),
   fewest machines, least excess (output that has a link to go to takes
   it), least total flow on links (no flow running in circles).

Steps 1 and 2 fix each column rather than keep a sum within `loosen`: with
a sum, the later steps shaved met targets to 0.999999 machines.

Output: a plan (runs and embedded plans keyed by node id), flow per link, what each one-item
node carries, what each node misses (recipe and plan inputs; a product's target
less what it got), the sink flows, and how many nodes this game data lacks
(left out). Limits or counts that clash fail with "The limits on cards
leave no way to balance the chain".

## Comparing recipes

`compareRecipes` in [src/core/compare.ts](../src/core/compare.ts) sets the
recipes for one item side by side: every recipe whose main output it is
and that the plan's tier allows (a standard one by tier and research, an
alternate by [its tier](#input-and-output), chosen or not). Each is a
whole chain, `planChain` with:

- one fixed target, the item at the rate asked for;
- that recipe locked (other locks for the item dropped), and ticked if an
  alternate;
- no resources, so everything from outside is supply; no limits, building
  counts or plans as buildings, which belong to the plan's own chain;
- the rest as the plan has it: tier, research, chosen alternates, clocks,
  somersloops, rates.

Per chain: its totals (buildings, power, build cost), the buildings of the
recipe itself, byproducts, and what goes in from outside, raw materials
apart from the rest. `scoreOf` weighs it: each unit in times its input
weight (missing = 1, Water 0.2 by default: the most plentiful resource),
less each unit of byproduct times its worth (missing = 0); lower is
better. The plan's [weights](#weights) enter too: the inputs' sum times
materials, machines by their ports times buildings, power drawn times
power, each unit of byproduct times byproducts. The per-item weights only
score the chains: inside each chain the solver picks the other recipes by
the plan's [importance](#importance) and weights; importance is a setting
of its own (Water: weight 0.2 here, plentiful there).

## Known limits

- **Different materials are summed in units, three weights only.** Within
  a level a unit counts 0, 1 or 5 by its [importance](#importance), and
  packed forms by what they hold; there is no finer weight per item, and a
  plentiful item can pull in a long chain to save one unit of another
  unless buildings [weigh](#weights) something.
- **Machines sit within the tolerance.** A later objective spends the
  `1e-6` an earlier optimum was loosened by, so a recipe can come out at
  1.000001 or 1.999999 machines (seen once a resource became a hard
  limit: before, a sliver of supply absorbed it). `planMachines` rounds
  the building count with an epsilon of `1e-5`, so that is still 1 or 2
  buildings.
- **One limit per recipe, a clock is a maximum.** A range on one port, or
  limits on two, are not offered. A building count is a maximum too: it
  caps the recipe, and the buildings it sets clock down to what the chain
  needs of them.
- **A copy is B as planned.** Fractional copies scale B's flows and power
  linearly; buildings are rounded up per type, not re-planned for the
  part copy. Recipes inside an embedded plan are not stamped, so new game
  data that changes them is not flagged on A.
- **An at-most limit or a building count and share targets.** A group's
  supply per unit is measured at one unit of output, where such a bound
  rarely binds; if it binds at the group's full scale, the group stops there
  rather than take a route with more supply.
- **Hand-drawn chains:** flows after step 2 sit within the `1e-6`
  tolerance, so a sink may get 4.999999/min where 5 fits. A drawn recipe is
  not checked against the tier. A plan with a hand-drawn chain used as a
  building is planned from its products and resources, not from its
  drawing. A limit of at most on a recipe that makes a Power product is
  kept when frozen, so nothing makes it run: set it to at least. Links to
  a port that an updated plan no longer has are left out, uncounted.
