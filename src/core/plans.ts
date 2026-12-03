import * as v from 'valibot'
import type { Module } from './modules'
import type { DataPack, Recipe } from './pack'
import type { Plan, PlanInput } from './planner'

/** A saved plan: what was asked for and how it is grouped. The chain itself is solved again on open. */
export type PlanDoc = {
  id: string
  name: string
  input: PlanInput
  /** The hand-made grouping; null = automatic. */
  modules: Module[] | null
  /** The chain's recipes as last seen, so new game data that changes them is flagged. */
  stamp: Stamp
}

/** Recipe id → its name and a hash of its rates and buildings. */
export type Stamp = Record<string, { name: string; hash: string }>

export const blankPlan = (id: string, name: string): PlanDoc => ({
  id,
  name,
  input: { resources: [], targets: [], tier: 4, research: false, rates: {} },
  modules: null,
  stamp: {},
})

/** djb2: short, stable, enough to notice a change. */
function hash(text: string): string {
  let h = 5381
  for (let i = 0; i < text.length; i++) h = (h * 33) ^ text.charCodeAt(i)
  return (h >>> 0).toString(36)
}

const hashOf = (r: Recipe) => hash(JSON.stringify([r.inputs, r.outputs, r.machineIds]))

/** The stamp of a solved chain, taken from the pack's recipes (a run's rates may be the user's). */
export function stampOf(plan: Plan, pack: DataPack): Stamp {
  const used = new Set(plan.runs.map((r) => r.recipe.id))
  return Object.fromEntries(
    pack.recipes
      .filter((r) => used.has(r.id))
      .map((r) => [r.id, { name: r.name, hash: hashOf(r) }]),
  )
}

/** What `pack` changed of the stamped recipes: ids of those changed, names of those gone. */
export function changes(stamp: Stamp, pack: DataPack): { changed: string[]; gone: string[] } {
  const now = new Map(pack.recipes.map((r) => [r.id, r]))
  const changed: string[] = []
  const gone: string[] = []
  for (const [id, seen] of Object.entries(stamp)) {
    const recipe = now.get(id)
    if (!recipe) gone.push(seen.name)
    else if (hashOf(recipe) !== seen.hash) changed.push(id)
  }
  return { changed, gone }
}

const FORMAT = 'bottleneck-plan'
const VERSION = 1

export const planFile = ({ name, input, modules, stamp }: PlanDoc) =>
  JSON.stringify(
    { format: FORMAT, version: VERSION, plan: { name, input, modules, stamp } },
    null,
    2,
  )

const Num = v.pipe(v.number(), v.finite())
const SavedPlan = v.object({
  name: v.string(),
  input: v.object({
    resources: v.array(v.object({ itemId: v.string(), ratePerMin: Num })),
    targets: v.array(
      v.variant('kind', [
        v.object({ itemId: v.string(), kind: v.literal('fixed'), ratePerMin: Num }),
        v.object({ itemId: v.string(), kind: v.literal('share'), share: Num, priority: Num }),
      ]),
    ),
    tier: Num,
    research: v.boolean(),
    rates: v.optional(v.record(v.string(), Num), {}),
  }),
  modules: v.nullish(
    v.array(v.object({ id: v.string(), name: v.string(), nodeIds: v.array(v.string()) })),
    null,
  ),
  stamp: v.optional(v.record(v.string(), v.object({ name: v.string(), hash: v.string() })), {}),
})
const PlanFile = v.object({ format: v.literal(FORMAT), version: v.number(), plan: v.unknown() })

/** Reads an exported plan file as a new plan with id `id`; throws naming what is wrong and where. */
export function readPlanFile(text: string, id: string): PlanDoc {
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    throw new Error('Not a plan file: it is not JSON')
  }
  const file = v.safeParse(PlanFile, json)
  if (!file.success) throw new Error('Not a plan file: format is not "bottleneck-plan"')
  if (file.output.version !== VERSION) {
    throw new Error(
      `Plan file version ${file.output.version} is not supported (expected ${VERSION})`,
    )
  }
  return { ...readPlan(file.output.plan), id }
}

/** Checks a plan from untrusted data (a file, later a peer); unknown fields are dropped. */
export function readPlan(value: unknown): Omit<PlanDoc, 'id'> {
  const plan = v.safeParse(SavedPlan, value)
  if (plan.success) return plan.output
  const [first, ...rest] = plan.issues
  throw new Error(`Not a valid plan:\n${v.summarize([first, ...rest.slice(0, 4)])}`)
}
