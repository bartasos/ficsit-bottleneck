# Planner

`planChain` in [src/core/planner.ts](../src/core/planner.ts) builds a
production chain from what the user has and wants (roadmap M2). It is a
short sequence of linear programs solved by HiGHS; the UI loads the solver
([src/solver.ts](../src/solver.ts)) and passes it in, so core stays free of
WebAssembly loading.

## Input and output

- **Resources:** items and rates the user has. Anything else the chain needs
  is a material to supply.
- **Targets:** a **fixed** rate (a breakpoint, met exactly) or a **share**
  with a priority. Shares split what the resources allow, relative within
  one priority; priority 1 is served first, priority 2 gets only what is
  left.
- **Tier** and **research:** recipes come from `availableAtTier`; recipes
  without a machine are left out. SF+ special buildings (farming plots, Air
  Collector, turbines) take part like any recipe.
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
- **Output:** recipe runs (machines at 100 % clock, fractional), products,
  materials to supply, resources used, byproducts. Values under `1e-3` are
  solver tolerance and dropped. Each run also says how it is built
  (`buildOf` in `src/core/machines.ts`): as few buildings as the max clock
  (the recipe's own or the plan's) and the building's own range allow, or
  exactly its building count, all at one clock; a power shard per 50 %
  above 100 %; the somersloops in them; power drawn, which grows with clock
  to the building's exponent and with the boost to the amplifier's (2×
  output draws 4× power).
- **Totals** (`src/core/totals.ts`): buildings per type, their build cost,
  power drawn and made, shards, somersloops, and per recipe the unlock
  that allows it at the plan's tier (the lowest milestone if one does;
  tier 0, the HUB tutorial, is left out).

## The model

Columns: one per recipe run, resource use (capped at what the user has),
supply, surplus per item, and one scale per priority group of share
targets. Rows: one balance per item, equal to the fixed target rate (0 for
the rest). A group's scale is its total output; its column takes
`share / total` of it from each target item.

**Who can be supplied:** raw materials (the export's
`special.json` `resourceSources`, see [game-data.md](game-data.md)) and
items the allowed recipes cannot make from them. Loop recipes don't count
as a way to make something: one that needs its own output (Coolant in, less
Coolant out) or one that undoes another (Unpackage Steam). Without this
rule, intermediates like Computers would be supplied outright.

**Supply levels**, minimized in this order: first non-raw supply (items
locked at this tier, or made only by buildings without exported rates, like
Steam from boilers), then raw supply.

**A unit of supply weighs what it holds.** Each unit counts 1, except an
item that an allowed loop recipe takes apart on its own: it counts as what
that recipe gives per unit. Unpackage Steam turns 1 Packaged Steam into
2 m³ Steam and 1 Empty Fluid Tank, so Packaged Steam weighs 3. Counted in
plain units, the packed form won whenever both forms could be supplied
(Steam from boilers, Ionized Fuel before its tier): it needs fewer units.
Weighed, supplying a packed item never beats supplying its contents, so a
Packaged Steam target at a tier without boilers is planned as supplied
Steam, packed in tanks the chain makes from raw.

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
3. **Scales fixed:** least supply, then least resource use (each resource
   as a fraction of what the user has), then fewest machines.

Limits and building counts bound their recipe's column in every step but
one: the per-unit step of a group leaves out the limits' lower bounds, as
what they force is in the base supply already. Limits or counts that leave
no way to make a fixed target make step 1 infeasible, and the planner says
"The limits on cards leave no way to make what is asked".

Each optimum that becomes a constraint is loosened by `1e-6` relative
(`loosen`), or tolerance makes the next solve infeasible.

On the SF+ export a solve takes 15–80 ms, on the main thread.

## Known limits

- **Different materials are summed in plain units.** Within a level, 1 m³
  of Water weighs as much as one Siterite Ore, so of two routes the planner
  takes the one needing fewer units, not the one easier to supply. Only
  packed forms are weighed, by what they hold.
- **One limit per recipe, a clock is a maximum.** A range on one port, or
  limits on two, are not offered. A building count is a maximum too: it
  caps the recipe, and the buildings it sets clock down to what the chain
  needs of them.
- **An at-most limit or a building count and share targets.** A group's
  supply per unit is measured at one unit of output, where such a bound
  rarely binds; if it binds at the group's full scale, the group stops there
  rather than take a route with more supply.
