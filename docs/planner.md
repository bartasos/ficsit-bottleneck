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
- **Somersloops** (`amplified`, recipe ids): every slot of the recipe's
  buildings filled. Its outputs are multiplied by the building's amplifier
  (2× for most), its inputs stay, so the solve sees a cheaper recipe.
- **Max clock** (`clock`, 1–2.5): buildings run up to it, so fewer are
  built; it changes no rate.
- **Output:** recipe runs (machines at 100 % clock, fractional), products,
  materials to supply, resources used, byproducts. Values under `1e-3` are
  solver tolerance and dropped. Each run also says how it is built
  (`buildOf` in `src/core/machines.ts`): as few buildings as the max clock
  and the building's own range allow, all at one clock; a power shard per
  50 % above 100 %; somersloops when amplified; power drawn, which grows
  with clock to the building's exponent and with the amplifier squared.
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

Each optimum that becomes a constraint is loosened by `1e-6` relative
(`loosen`), or tolerance makes the next solve infeasible.

On the SF+ export a solve takes 15–80 ms, on the main thread.

## Known limits

- **Units of supply are not weighed.** Supply is summed in plain items and
  m³, so when two forms of one material can both be supplied, the planner
  picks whichever needs fewer units: a Computer chain supplied Packaged Air
  instead of Air.
- **One clock per plan, all or no somersloops per recipe.** Setting a
  clock or a machine count on one node comes with roadmap M4; partly
  filled slots are not offered.
