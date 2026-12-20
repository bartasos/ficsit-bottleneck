import type { Highs } from 'highs'
import { allowedIn, alternateTiers, chosenOf } from './alternates'
import { POWER, type DataPack, type Flow, type Recipe } from './pack'
import {
  complexityIn,
  DEFAULT_ROUTE_WEIGHTS,
  planChain,
  type Plan,
  type PlanInput,
  type RouteWeights,
} from './planner'
import { totals, type Totals } from './totals'

/**
 * How much one unit of an item counts in a recipe comparison's score, by item id.
 * `inputs`: what goes in from outside the chain (raw materials and imports); missing = 1.
 * `outputs`: what a byproduct is worth; missing = 0.
 */
export type Weights = { inputs: Record<string, number>; outputs: Record<string, number> }

const WATER = '/Game/FactoryGame/Resource/RawResources/Water/Desc_Water'

/** Water is the most plentiful resource: it counts a fifth of an ore. */
export const DEFAULT_WEIGHTS: Weights = { inputs: { [WATER]: 0.2 }, outputs: {} }

/** One way to make the item: the whole chain from raw materials with this recipe making it. */
export type RecipeOption = {
  recipe: Recipe
  /** Whether the plan may use it: false for an alternate it has not chosen. */
  chosen: boolean
  /** Buildings of this recipe itself, rounded up as built. */
  own: number
  result: { plan: Plan; totals: Totals } | { error: string }
}

/**
 * What a chain takes in from outside, raw materials apart from the rest (imports), and its
 * score: the inputs weighed, less the byproducts weighed, and what the plan's own weights
 * (`route`) make of its materials, buildings, power and byproducts. Lower is better.
 */
export function scoreOf(
  plan: Plan,
  pack: DataPack,
  weights: Weights,
  route: RouteWeights = DEFAULT_ROUTE_WEIGHTS,
  drawMW = 0,
) {
  const raw = new Set(pack.raw)
  const sum = new Map<string, number>()
  for (const f of [...plan.used, ...plan.supply])
    sum.set(f.itemId, (sum.get(f.itemId) ?? 0) + f.ratePerMin)
  const inflow = [...sum].map(([itemId, ratePerMin]) => ({ itemId, ratePerMin }))
  const left = (f: Flow) => (f.itemId === POWER ? 0 : route.byproducts)
  const score =
    route.materials *
      inflow.reduce((s, f) => s + f.ratePerMin * (weights.inputs[f.itemId] ?? 1), 0) +
    route.buildings * complexityIn(plan) +
    route.power * drawMW +
    plan.byproducts.reduce(
      (s, f) => s + f.ratePerMin * (left(f) - (weights.outputs[f.itemId] ?? 0)),
      0,
    )
  return {
    raw: inflow.filter((f) => raw.has(f.itemId)),
    imports: inflow.filter((f) => !raw.has(f.itemId)),
    score,
  }
}

/**
 * Every recipe whose main output is `itemId` and that the plan's tier allows (alternates
 * too, chosen or not), each planned as a whole chain making `ratePerMin` of it from raw
 * materials (docs/planner.md#comparing-recipes). The rest of each chain follows the plan:
 * tier, research, chosen alternates, clocks and somersloops; its resources, limits,
 * building counts and plans as buildings are left out, as they belong to the plan's own chain.
 */
export function compareRecipes(
  highs: Highs,
  pack: DataPack,
  input: PlanInput,
  itemId: string,
  ratePerMin: number,
): RecipeOption[] {
  const tiers = alternateTiers(pack)
  const candidates = pack.recipes.filter(
    (r) =>
      r.machineIds.length > 0 &&
      r.outputs[0]?.itemId === itemId &&
      (r.alternate ? (tiers.get(r.id) ?? Infinity) <= input.tier : allowedIn(r, input, pack)),
  )
  const main = (id: string) => pack.recipes.find((r) => r.id === id)?.outputs[0]?.itemId
  return candidates.map((recipe) => {
    const chosen = allowedIn(recipe, input, pack)
    const alternates = chosenOf(input)
    const each: PlanInput = {
      ...input,
      resources: [],
      targets: [{ itemId, kind: 'fixed', ratePerMin }],
      locked: [...(input.locked ?? []).filter((id) => main(id) !== itemId), recipe.id],
      alternates:
        alternates === 'all' || !recipe.alternate ? alternates : [...alternates, recipe.id],
      limits: {},
      counts: {},
      embeds: [],
    }
    try {
      const plan = planChain(highs, pack, each)
      const run = plan.runs.find((r) => r.recipe.id === recipe.id)
      return {
        recipe,
        chosen,
        own: run?.build.count ?? 0,
        result: { plan, totals: totals(plan, pack, each) },
      }
    } catch (e) {
      return {
        recipe,
        chosen,
        own: 0,
        result: { error: e instanceof Error ? e.message : String(e) },
      }
    }
  })
}
