import type { Highs } from 'highs'
import {
  capped,
  INFEASIBLE,
  lexMin as lexMinLp,
  loosen,
  OPTIMAL,
  SHOWN,
  solveLp,
  sparse,
  type Lp,
} from './lp'
import { boost, buildOf, clockOf, type Build } from './machines'
import { allowedIn } from './alternates'
import { POWER, type DataPack, type Flow, type Recipe } from './pack'

/** A product to make: a fixed rate (a breakpoint), or a share of what the resources allow. */
export type Target =
  | { itemId: string; kind: 'fixed'; ratePerMin: number }
  /** Shares are relative within one priority; priority 1 is served first. */
  | { itemId: string; kind: 'share'; share: number; priority: number }

/** A bound on one port of a recipe: all of a recipe's ports scale together, so it bounds the recipe. */
export type Limit = { itemId: string; kind: 'exactly' | 'max' | 'min'; ratePerMin: number }

/** How much it matters to use little of an item from outside the chain. */
export type Importance = 'plentiful' | 'normal' | 'scarce' | 'never'

/**
 * What a unit counts: a plentiful item never does, a scarce one as several. A `never` item
 * is not supplied at all; as a listed resource it is saved like a scarce one.
 */
const COUNTS: Record<Importance, number> = { plentiful: 0, normal: 1, scarce: 5, never: 5 }

const WATER = '/Game/FactoryGame/Resource/RawResources/Water/Desc_Water'

/** An item's importance in a plan: as set, else normal; Water is plentiful until set. */
export const importanceOf = (input: Pick<PlanInput, 'importance'>, itemId: string): Importance =>
  input.importance?.[itemId] ?? (itemId === WATER ? 'plentiful' : 'normal')

/**
 * What a unit of each thing costs when the plan picks a route; the route with the lowest
 * sum wins (docs/planner.md#weights).
 */
export type RouteWeights = {
  /** An item per minute of raw material supplied, times the item's importance. */
  materials: number
  /** A building with one input and one output (`complexityOf`): a machine at 100 % clock, fractional. */
  buildings: number
  /** A MW drawn at 100 % clock. */
  power: number
  /** An item per minute left over. */
  byproducts: number
}

/** Materials alone decide; buildings then only break ties. */
export const DEFAULT_ROUTE_WEIGHTS: RouteWeights = {
  materials: 1,
  buildings: 0,
  power: 0,
  byproducts: 0,
}

/** A plan's weights: as set, else the defaults. */
export const routeWeightsOf = (input: Pick<PlanInput, 'weights'>): RouteWeights => ({
  ...DEFAULT_ROUTE_WEIGHTS,
  ...input.weights,
})

export type PlanInput = {
  /** What you have of an item, and all the chain may take of it; other items it needs are supplied. */
  resources: Flow[]
  targets: Target[]
  tier: number
  /**
   * Allow all MAM research, in plans without `researched` (and every alternate recipe, in
   * plans without `alternates`). Kept true while any research is done, for older versions.
   */
  research: boolean
  /** The research done, by unlock name, or all; missing = all with `research`, else none. */
  researched?: string[] | 'all'
  /** The alternate recipes the plan may use, by recipe id, or all; missing = all with `research`, else none. */
  alternates?: string[] | 'all'
  /** What one building makes of a recipe's first output, by recipe id, where placement decides it (Air Collector). */
  rates?: Record<string, number>
  /** Highest clock buildings run at, 1 = 100 %; above 1 takes power shards. */
  clock?: number
  /** Recipe ids that alone make their main output: other recipes whose first output it is are left out. */
  locked?: string[]
  /** Highest clock of one recipe's buildings, by recipe id, in place of `clock`; may be below 1. */
  clocks?: Record<string, number>
  /** Somersloops in each building of a recipe, by recipe id; more than its slots fill them all. */
  sloops?: Record<string, number>
  /** A bound on one port of a recipe, by recipe id. */
  limits?: Record<string, Limit>
  /** Buildings of a recipe as built, by recipe id: whole, at least 1; they run at most at its max clock. */
  counts?: Record<string, number>
  /** Other saved plans used as buildings, each a copy (docs/planner.md). */
  embeds?: Embed[]
  /** Importance of items taken from outside, by item id (`importanceOf` for the rest). */
  importance?: Record<string, Importance>
  /** What the route is picked by (`routeWeightsOf` for the rest). */
  weights?: Partial<RouteWeights>
}

/**
 * A saved plan used as a building: a copy of its name and input, and the id of the plan it
 * came from. `copies`: exactly how many run, whole, at least 1; missing = as many as needed.
 */
export type Embed = { planId: string; name: string; input: PlanInput; copies?: number }

/** How deep plans used as buildings may nest below the plan that uses them. */
export const MAX_NESTING = 4

/**
 * One recipe in the chain: `machines` at 100 % clock, fractional, and how they are built.
 * `key` is what its settings are keyed by: the recipe id, or a hand-drawn node's id.
 */
export type RecipeRun = { key: string; recipe: Recipe; machines: number; build: Build }

/**
 * An embedded plan in the chain: `copies`, fractional, each one `plan` (the embed solved
 * alone), which takes in `inputs` and puts out `outputs` per copy, power included. `key` is
 * the id of the plan it came from, or a hand-drawn node's id.
 */
export type EmbedRun = {
  key: string
  embed: Embed
  copies: number
  plan: Plan
  inputs: Flow[]
  outputs: Flow[]
}

export type Plan = {
  runs: RecipeRun[]
  products: Flow[]
  /** Materials the chain needs that the resources don't cover. */
  supply: Flow[]
  /** Resources consumed. */
  used: Flow[]
  byproducts: Flow[]
  embeds: EmbedRun[]
}

type Ports = Pick<Recipe, 'inputs' | 'outputs'>

const UNBOUNDED = [9, 10] // unbounded, or infeasible-or-unbounded (T = 0 is always feasible)

/**
 * Builds the production chain for `input` as a sequence of linear programs (see
 * docs/planner.md): fixed targets are met exactly; share targets get the most
 * the resources allow, priority by priority, using no more material to supply
 * per unit than unavoidable. Throws when nothing limits a share target, or when
 * an embedded plan fails, naming it. `depth`: how deep this plan is embedded.
 */
export function planChain(highs: Highs, pack: DataPack, input: PlanInput, depth = 0): Plan {
  for (const r of input.resources) {
    if (!(r.ratePerMin >= 0)) throw new Error(`Invalid resource rate ${r.ratePerMin}`)
  }
  for (const t of input.targets) {
    const value = t.kind === 'fixed' ? t.ratePerMin : t.share
    if (!(value > 0)) throw new Error(`Invalid target value ${value}`)
  }
  for (const rate of Object.values(input.rates ?? {})) {
    if (!(rate > 0)) throw new Error(`Invalid building rate ${rate}`)
  }
  const maxClock = input.clock ?? 1
  if (!(maxClock >= 1)) throw new Error(`Invalid max clock ${maxClock}`)
  for (const clock of Object.values(input.clocks ?? {})) {
    if (!(clock > 0)) throw new Error(`Invalid clock ${clock}`)
  }
  const limits = input.limits ?? {}
  for (const limit of Object.values(limits)) {
    if (!(limit.ratePerMin >= 0)) throw new Error(`Invalid limit ${limit.ratePerMin}`)
  }
  const counts = input.counts ?? {}
  for (const count of Object.values(counts)) {
    if (!(Number.isInteger(count) && count >= 1)) throw new Error(`Invalid building count ${count}`)
  }
  for (const { name, copies } of input.embeds ?? []) {
    if (copies !== undefined && !(Number.isInteger(copies) && copies >= 1))
      throw new Error(`Invalid number of copies ${copies} of "${name}"`)
  }
  const weights = routeWeightsOf(input)
  for (const w of Object.values(weights)) {
    if (!(w >= 0 && Number.isFinite(w))) throw new Error(`Invalid weight ${w}`)
  }
  const clockFor = (r: Recipe) => input.clocks?.[r.id] ?? maxClock

  const machines = new Map(pack.machines.map((m) => [m.id, m]))
  const machineOf = (r: Recipe) => machines.get(r.machineIds[0] ?? '')
  const allowed = pack.recipes.filter((r) => r.machineIds.length > 0 && allowedIn(r, input, pack))
  // a locked recipe alone makes its main output (with any other locked one for it)
  const locked = new Set(input.locked)
  const pinned = new Map<string, Set<string>>()
  for (const r of allowed) {
    const main = r.outputs[0]?.itemId
    if (main && locked.has(r.id)) pinned.set(main, (pinned.get(main) ?? new Set()).add(r.id))
  }
  // and an embedded plan alone makes its products, as if locked; with its copies fixed it
  // runs anyway, and recipes make what those copies don't
  for (const e of (input.embeds ?? []).filter((e) => e.copies === undefined))
    for (const t of e.input.targets) pinned.set(t.itemId, new Set())
  const recipes = allowed
    .filter((r) => pinned.get(r.outputs[0]?.itemId ?? '')?.has(r.id) ?? true)
    .map((r) =>
      amplify(withRate(r, input.rates?.[r.id]), boost(machineOf(r), input.sloops?.[r.id] ?? 0)),
    )
  const embeds = solveEmbeds(highs, pack, input.embeds ?? [], depth)
  const raw = new Set(pack.raw)
  const loops = loopsOf([...recipes, ...embeds])
  const makeable = reachable(
    [...recipes, ...embeds].filter((r) => !loops.has(r)),
    raw,
  )
  const held = supplyWeight(loops)
  const importance = (id: string) => COUNTS[importanceOf(input, id)]
  const weight = (id: string) => held(id) * importance(id)
  const never = (id: string) => importanceOf(input, id) === 'never'
  // what the user lists is all there is of it: nothing more is supplied
  const listed = new Set(input.resources.map((r) => r.itemId))

  // Rows: one balance per item. Columns: sparse entries (row -> coefficient).
  const rows = new Map<string, number>()
  const row = (id: string) => {
    if (!rows.has(id)) rows.set(id, rows.size)
    return rows.get(id) ?? -1
  }
  const columns: Map<number, number>[] = []
  const column = (flows: [string, number][]) => {
    const entries = new Map<number, number>()
    for (const [id, v] of flows) entries.set(row(id), (entries.get(row(id)) ?? 0) + v)
    columns.push(entries)
    return columns.length - 1
  }

  const runCols = recipes.map((r) =>
    column([
      ...r.outputs.map((f): [string, number] => [f.itemId, f.ratePerMin]),
      ...r.inputs.map((f): [string, number] => [f.itemId, -f.ratePerMin]),
    ]),
  )
  const embedCols = embeds.map((e) =>
    column([
      ...e.outputs.map((f): [string, number] => [f.itemId, f.ratePerMin]),
      ...e.inputs.map((f): [string, number] => [f.itemId, -f.ratePerMin]),
    ]),
  )
  const resources = merge(input.resources)
  const useCols = resources.map((f) => column([[f.itemId, 1]]))

  const fixed = merge(
    input.targets.flatMap((t) =>
      t.kind === 'fixed' ? [{ itemId: t.itemId, ratePerMin: t.ratePerMin }] : [],
    ),
  )
  fixed.forEach((f) => row(f.itemId))
  const byPriority = new Map<number, { itemId: string; share: number }[]>()
  for (const t of input.targets) {
    if (t.kind === 'share') byPriority.set(t.priority, [...(byPriority.get(t.priority) ?? []), t])
  }
  const groups = [...byPriority].sort(([a], [b]) => a - b).map(([, g]) => g)
  // a group column is its total output rate, split by share
  const groupCols = groups.map((g) => {
    const total = g.reduce((s, t) => s + t.share, 0)
    return column(g.map((t): [string, number] => [t.itemId, -t.share / total]))
  })

  const items = [...rows.keys()]
  // raw materials, and items the recipes can't make from them, can be supplied from outside
  const supplyCols = items
    .filter((id) => (raw.has(id) || !makeable.has(id)) && !never(id) && !listed.has(id))
    .map((id): [string, number] => [id, column([[id, 1]])])
  const surplusCols = items.map((id) => column([[id, -1]]))

  const n = columns.length
  const INF = highs.infinity
  const zeros = () => new Array<number>(n).fill(0)
  const fixedRate = new Map(fixed.map((f) => [f.itemId, f.ratePerMin]))
  const rhsFixed = items.map((id) => fixedRate.get(id) ?? 0)
  const rhsZero = items.map(() => 0)

  // infeasible only when limits or counts on recipes clash with what must be made, or
  // when it takes an item that is never to be supplied, or more of one than the user has
  const failed = (step: string, status: number) => {
    const banned = pack.items
      .filter((i) => never(i.id) || listed.has(i.id))
      .map((i) => (listed.has(i.id) ? `more ${i.name}` : i.name))
    const limited =
      Object.keys({ ...limits, ...counts }).length > 0 || embeds.some((e) => e.embed.copies)
    if (status !== INFEASIBLE || !(banned.length || limited))
      return new Error(`Planner: ${step} failed (HiGHS status ${status})`)
    const without = `No way to make what is asked without ${banned.join(', ')}`
    const cards = 'The limits on cards leave no way to make what is asked: loosen or remove one'
    return new Error(
      banned.length ? (limited ? `${without}, within the limits on cards` : without) : cards,
    )
  }

  type Cap = { coefs: Map<number, number>; upper: number }
  const lpOf = (lower: number[], upper: number[], rhs: number[], caps: Cap[]): Lp =>
    caps.reduce((lp, cap) => capped(lp, cap.coefs, cap.upper), {
      columns,
      lower,
      upper,
      rowLower: rhs,
      rowUpper: rhs,
    })
  const solve = (
    lower: number[],
    upper: number[],
    cost: number[],
    maximize: boolean,
    rhs: number[],
    caps: Cap[],
  ) => solveLp(highs, lpOf(lower, upper, rhs, caps), cost, maximize)
  /** Minimizes each objective in turn, keeping the earlier ones at their optimum. */
  const lexMin = (
    lower: number[],
    upper: number[],
    rhs: number[],
    caps: Cap[],
    objectives: number[][],
    step: string,
  ) => {
    const r = lexMinLp(highs, lpOf(lower, upper, rhs, caps), objectives)
    if (r.status !== OPTIMAL) throw failed(step, r.status)
    return r
  }

  const lowerBase = zeros()
  const upperBase = new Array<number>(n).fill(INF)
  useCols.forEach((c, j) => (upperBase[c] = resources[j]?.ratePerMin ?? 0))
  groupCols.forEach((c) => (upperBase[c] = 0))
  // a limit on a port bounds its recipe's machines, and so does a building count
  runCols.forEach((c, i) => {
    const r = recipes[i]
    if (!r) return
    const limit = limits[r.id]
    const port = limit && [...r.outputs, ...r.inputs].find((f) => f.itemId === limit.itemId)
    if (limit && port?.ratePerMin) {
      const bound = limit.ratePerMin / port.ratePerMin
      if (limit.kind !== 'max') lowerBase[c] = bound
      if (limit.kind !== 'min') upperBase[c] = bound
    }
    const count = counts[r.id]
    if (count)
      upperBase[c] = Math.min(upperBase[c] ?? INF, count * clockOf(machineOf(r), clockFor(r)))
  })
  embedCols.forEach((c, i) => {
    const copies = embeds[i]?.embed.copies
    if (copies) lowerBase[c] = upperBase[c] = copies
  })
  // Supply levels: first avoid supplying anything but raw materials (items locked at
  // this tier, or made only by buildings the export has no rates for, like Steam from
  // boilers), then supply as little raw as possible. Each unit weighs what it holds,
  // times its importance: a plentiful item weighs nothing.
  const levels = [false, true].map((isRaw) => {
    const cost = zeros()
    supplyCols.forEach(([id, c]) => (cost[c] = raw.has(id) === isRaw ? weight(id) : 0))
    return cost
  })

  // 1. Supply the fixed targets alone need.
  const supplyBase = lexMin(lowerBase, upperBase, rhsFixed, [], levels, 'fixed targets').values

  // 2. Per priority: the least supply per unit of the group, then scale it up
  //    until the resources run out. Supply may only grow at that rate, so a
  //    route made purely of supplied materials can't stand in for the resources.
  const budgets = levels.map(sparse)
  const budgetCaps = () => budgets.map((coefs, l) => ({ coefs, upper: loosen(supplyBase[l] ?? 0) }))
  const scale: number[] = []
  const fixScale = (lower: number[], upper: number[]) =>
    scale.forEach((s, j) => {
      const c = groupCols[j] ?? -1
      lower[c] = s * (1 - 1e-6)
      upper[c] = s
    })
  groups.forEach((group, k) => {
    const c = groupCols[k] ?? -1
    const upper = upperBase.map((u, i) => (useCols.includes(i) ? INF : u))
    // without the limits' lower bounds: what they force is in the base supply already
    const lower = zeros()
    lower[c] = upper[c] = 1
    const perUnit = lexMin(lower, upper, rhsZero, [], levels, 'supply ratio').values
    // loosened per unit, so the per-unit route's tolerance grows with the output
    budgets.forEach((coefs, l) => coefs.set(c, -loosen(perUnit[l] ?? 0)))

    const lo = lowerBase.slice()
    const up = upperBase.slice()
    fixScale(lo, up)
    up[c] = INF
    const cost = zeros()
    cost[c] = 1
    const most = solve(lo, up, cost, true, rhsFixed, budgetCaps())
    if (UNBOUNDED.includes(most.status)) {
      const names = group.map((t) => pack.items.find((i) => i.id === t.itemId)?.name ?? t.itemId)
      throw new Error(
        `Nothing limits ${names.join(', ')}: add a resource they use, or give them a fixed rate`,
      )
    }
    if (most.status !== OPTIMAL) throw failed('share targets', most.status)
    scale.push(most.value)
  })

  // 3. With the outputs fixed: least supply of what isn't raw, then the cheapest route by
  //    the plan's weights (by default: least raw supply), then least of the resources,
  //    then least of what is plentiful (or the chain would take more of it than it
  //    needs), then fewest machines.
  const lower = lowerBase.slice()
  const upper = upperBase.slice()
  fixScale(lower, upper)
  const useCost = zeros()
  const plentyCost = zeros()
  useCols.forEach((c, j) => {
    const { itemId = '', ratePerMin: limit = 0 } = resources[j] ?? {}
    if (limit <= 0) return
    useCost[c] = importance(itemId) / limit
    if (!importance(itemId)) plentyCost[c] = 1 / limit
  })
  supplyCols.forEach(([id, c]) => {
    if (!importance(id)) plentyCost[c] = held(id)
  })
  const runCost = zeros()
  runCols.forEach((c) => (runCost[c] = 1))
  embedCols.forEach((c, i) => (runCost[c] = machinesIn(embeds[i]?.plan)))
  const routeCost = (levels[1] ?? zeros()).map((v) => v * weights.materials)
  runCols.forEach((c, i) => {
    const r = recipes[i]
    if (!r) return
    const m = machineOf(r)
    const n = input.sloops?.[r.id] ?? 0
    const drawMW = Math.max(0, m?.powerMW ?? 0) * boost(m, n) ** (m?.amplifier?.powerExponent ?? 1)
    routeCost[c] = weights.buildings * complexityOf(r) + weights.power * drawMW
  })
  embedCols.forEach((c, i) => {
    const plan = embeds[i]?.plan
    routeCost[c] = weights.buildings * complexityIn(plan) + weights.power * drawIn(plan)
  })
  items.forEach((id, i) => {
    if (id !== POWER) routeCost[surplusCols[i] ?? -1] = weights.byproducts
  })
  // a route that takes more raw supply for fewer buildings must be allowed to: the raw
  // budget goes, the outputs are fixed already
  const trades = weights.buildings > 0 || weights.power > 0 || weights.byproducts > 0
  const { x } = lexMin(
    lower,
    upper,
    rhsFixed,
    budgetCaps().slice(0, trades ? 1 : 2),
    // weighed buildings need no tie-break: it would spend the route's tolerance on a mix.
    // An all-zero objective goes too: its solve returns any point within that tolerance
    [
      levels[0] ?? zeros(),
      routeCost,
      useCost,
      plentyCost,
      ...(weights.buildings ? [] : [runCost]),
    ].filter((cost) => cost.some(Boolean)),
    'final plan',
  )

  const value = (c: number) => Math.round((x[c] ?? 0) * 1e9) / 1e9
  const flows = (cols: [string, number][]) =>
    cols
      .map(([itemId, c]) => ({ itemId, ratePerMin: value(c) }))
      .filter((f) => f.ratePerMin > SHOWN)
  return {
    runs: recipes
      .map((recipe, i) => ({ key: recipe.id, recipe, machines: value(runCols[i] ?? -1) }))
      .filter((r) => r.machines > SHOWN)
      .map((r) => ({
        ...r,
        build: buildOf(
          r.machines,
          machineOf(r.recipe),
          clockFor(r.recipe),
          input.sloops?.[r.recipe.id] ?? 0,
          counts[r.recipe.id],
        ),
      })),
    products: merge([
      ...fixed,
      ...groups.flatMap((g, k) => {
        const total = g.reduce((s, t) => s + t.share, 0)
        return g.map((t) => ({ itemId: t.itemId, ratePerMin: ((scale[k] ?? 0) * t.share) / total }))
      }),
    ]),
    supply: flows(supplyCols),
    used: flows(resources.map((f, j) => [f.itemId, useCols[j] ?? -1])),
    byproducts: flows(items.map((id, i) => [id, surplusCols[i] ?? -1])),
    embeds: embeds
      .map((e, i) => ({ ...e, key: e.embed.planId, copies: value(embedCols[i] ?? -1) }))
      .filter((e) => e.copies > SHOWN),
  }
}

/** An embedded plan solved alone: what one copy takes in and puts out, net, power included. */
export type EmbedSolved = Omit<EmbedRun, 'key' | 'copies'>

/**
 * Solves each of `embeds` alone; a copy of one then enters a chain like a recipe run.
 * Throws when one fails, naming it. `depth`: how deep the plan that holds them is embedded.
 */
export function solveEmbeds(
  highs: Highs,
  pack: DataPack,
  embeds: Embed[],
  depth = 0,
): EmbedSolved[] {
  const known = new Set(pack.items.map((i) => i.id))
  return embeds.map((embed) => {
    let plan: Plan
    try {
      if (depth >= MAX_NESTING) throw new Error(`plans nest more than ${MAX_NESTING} deep`)
      const lacking = [...embed.input.targets, ...embed.input.resources].filter(
        (f) => !known.has(f.itemId),
      ).length
      if (lacking)
        throw new Error(`${lacking} of its products or resources are not in this game data`)
      plan = planChain(highs, pack, embed.input, depth + 1)
    } catch (e) {
      throw new Error(
        `In "${embed.name}", used as a building: ${e instanceof Error ? e.message : e}`,
      )
    }
    const negative = (f: Flow) => ({ itemId: f.itemId, ratePerMin: -f.ratePerMin })
    const net = merge([
      ...plan.products,
      ...plan.byproducts,
      ...[...plan.used, ...plan.supply].map(negative),
    ])
    return {
      embed,
      plan,
      inputs: net.filter((f) => f.ratePerMin < -SHOWN).map(negative),
      outputs: net.filter((f) => f.ratePerMin > SHOWN),
    }
  })
}

/** Machines at 100 % clock in a solved chain, its embedded plans' included. */
export const machinesIn = (plan: Plan | undefined): number =>
  (plan?.runs.reduce((sum, r) => sum + r.machines, 0) ?? 0) +
  (plan?.embeds.reduce((sum, e) => sum + e.copies * machinesIn(e.plan), 0) ?? 0)

/**
 * What one building of a recipe adds to a design, in buildings with one input and one
 * output: half its ports, Power aside. An Air Collector (one output) counts 0.5, a
 * Manufacturer with four inputs 2.5.
 */
export const complexityOf = (recipe: Ports) =>
  [...recipe.inputs, ...recipe.outputs].filter((f) => f.itemId !== POWER).length / 2

/** `complexityOf` over a solved chain's machines (at 100 % clock, fractional), its embedded plans' included. */
export const complexityIn = (plan: Plan | undefined): number =>
  (plan?.runs.reduce((sum, r) => sum + r.machines * complexityOf(r.recipe), 0) ?? 0) +
  (plan?.embeds.reduce((sum, e) => sum + e.copies * complexityIn(e.plan), 0) ?? 0)

/** Power a solved chain draws as built, MW, its embedded plans' included. */
const drawIn = (plan: Plan | undefined): number =>
  (plan?.runs.reduce((sum, r) => sum + r.build.powerMW, 0) ?? 0) +
  (plan?.embeds.reduce((sum, e) => sum + e.copies * drawIn(e.plan), 0) ?? 0)

/**
 * Loop recipes, which don't count as a first source of anything: one that needs
 * its own output (Coolant in, less Coolant out), or one that undoes another
 * (Unpackage Steam needs Packaged Steam, which needs Steam). Embedded plans count
 * like recipes.
 */
function loopsOf(recipes: Ports[]): Set<Ports> {
  const makers = new Map<string, Ports[]>()
  for (const r of recipes) {
    for (const f of r.outputs) makers.set(f.itemId, [...(makers.get(f.itemId) ?? []), r])
  }
  const loop = (r: Ports) => {
    const outs = new Set(r.outputs.map((f) => f.itemId))
    return r.inputs.some(
      (i) =>
        outs.has(i.itemId) ||
        (makers.get(i.itemId) ?? []).some((s) => s.inputs.some((f) => outs.has(f.itemId))),
    )
  }
  return new Set(recipes.filter(loop))
}

/**
 * Items the source recipes (no loops) can make from raw materials and from items
 * nothing makes. So at a tier without boilers, Steam is a material to supply, and
 * Steel made with it is still makeable.
 */
function reachable(sources: Ports[], raw: Set<string>): Set<string> {
  const outputs = new Set(sources.flatMap((r) => r.outputs.map((f) => f.itemId)))
  const made = new Set<string>()
  const have = (id: string) => raw.has(id) || !outputs.has(id) || made.has(id)
  let pending = sources
  for (let before = -1; made.size !== before;) {
    before = made.size
    pending = pending.filter((r) => {
      if (!r.inputs.every((f) => have(f.itemId))) return true
      r.outputs.forEach((f) => made.add(f.itemId))
      return false
    })
  }
  return made
}

/**
 * What one unit of an item weighs as supply: 1, except an item a loop recipe takes
 * apart on its own (Unpackage Steam: Packaged Steam → 2 Steam + Empty Fluid Tank),
 * which weighs what it gives (3), so a packed form never costs less than its contents.
 */
function supplyWeight(loops: Set<Ports>): (id: string) => number {
  const parts = new Map<string, Flow[]>()
  for (const r of loops) {
    const [input, ...more] = r.inputs
    if (!input || more.length || r.outputs.some((f) => f.itemId === input.itemId)) continue
    const per = (f: Flow) => ({ itemId: f.itemId, ratePerMin: f.ratePerMin / input.ratePerMin })
    parts.set(input.itemId, r.outputs.map(per))
  }
  const weight = (id: string, path: string[]): number => {
    const of = parts.get(id)
    if (!of || path.includes(id)) return 1
    return of.reduce((sum, f) => sum + f.ratePerMin * weight(f.itemId, [...path, id]), 0)
  }
  return (id) => weight(id, [])
}

/** The recipe with its first output at `rate` per building, the other flows in proportion. */
export function withRate(recipe: Recipe, rate: number | undefined): Recipe {
  const base = recipe.outputs[0]?.ratePerMin
  if (rate === undefined || !base || rate === base) return recipe
  const scale = (flows: Flow[]) =>
    flows.map((f) => ({ itemId: f.itemId, ratePerMin: (f.ratePerMin * rate) / base }))
  return { ...recipe, inputs: scale(recipe.inputs), outputs: scale(recipe.outputs) }
}

/** Somersloops multiply what a building puts out; what it takes in stays the same. */
export function amplify(recipe: Recipe, multiplier: number): Recipe {
  if (multiplier === 1) return recipe
  const outputs = recipe.outputs.map((f) => ({ ...f, ratePerMin: f.ratePerMin * multiplier }))
  return { ...recipe, outputs }
}

/** Flows of the same item added up. */
export function merge(flows: Flow[]): Flow[] {
  const sum = new Map<string, number>()
  for (const f of flows) sum.set(f.itemId, (sum.get(f.itemId) ?? 0) + f.ratePerMin)
  return [...sum].map(([itemId, ratePerMin]) => ({ itemId, ratePerMin }))
}
