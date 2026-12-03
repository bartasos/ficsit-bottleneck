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
  /** The share link's key while the plan is shared. Kept by this browser: never in a file. */
  room?: string
}

/** Recipe id → its name and a hash of its rates and buildings. */
export type Stamp = Record<string, { name: string; hash: string }>

export const blankPlan = (id: string, name: string): PlanDoc => ({
  id,
  name,
  input: {
    resources: [],
    targets: [],
    tier: 4,
    research: false,
    rates: {},
    clock: 1,
    locked: [],
    clocks: {},
    sloops: {},
    limits: {},
    counts: {},
  },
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
const Input = v.object({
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
  clock: v.optional(v.pipe(Num, v.minValue(1)), 1),
  locked: v.optional(v.array(v.string()), []),
  clocks: v.optional(v.record(v.string(), v.pipe(Num, v.minValue(0.01), v.maxValue(2.5))), {}),
  sloops: v.optional(v.record(v.string(), v.pipe(Num, v.integer(), v.minValue(0))), {}),
  limits: v.optional(
    v.record(
      v.string(),
      v.object({
        itemId: v.string(),
        kind: v.picklist(['exactly', 'max', 'min']),
        ratePerMin: v.pipe(Num, v.minValue(0)),
      }),
    ),
    {},
  ),
  counts: v.optional(v.record(v.string(), v.pipe(Num, v.integer(), v.minValue(1))), {}),
})
const Modules = v.nullish(
  v.array(v.object({ id: v.string(), name: v.string(), nodeIds: v.array(v.string()) })),
  null,
)
const SavedPlan = v.object({
  name: v.string(),
  input: Input,
  modules: Modules,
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

/** Which game data a shared plan was made with, so someone whose game data differs is told. */
export type MadeWith = { mods: string[]; hash: string }

export const madeWith = (pack: DataPack): MadeWith => ({
  mods: pack.mods,
  hash: hash(
    pack.recipes
      .map((r) => `${r.id}:${hashOf(r)}`)
      .sort()
      .join('|'),
  ),
})

/** What everyone in a shared plan edits: one field per key, so edits to different fields merge. */
export type Shared = Required<PlanInput> &
  Pick<PlanDoc, 'name' | 'modules'> & { madeWith?: MadeWith }

export const sharedOf = ({ name, input, modules }: PlanDoc): Shared => ({
  name,
  ...input,
  rates: input.rates ?? {},
  clock: input.clock ?? 1,
  locked: input.locked ?? [],
  clocks: input.clocks ?? {},
  sloops: input.sloops ?? {},
  limits: input.limits ?? {},
  counts: input.counts ?? {},
  modules,
})

const SharedFields = v.object({
  name: v.string(),
  ...Input.entries,
  modules: Modules,
  madeWith: v.optional(v.object({ mods: v.array(v.string()), hash: v.string() })),
})

/** Checks the shared fields as they came from the others; unknown fields are dropped. */
export function readShared(value: unknown): Shared {
  const shared = v.safeParse(SharedFields, value)
  if (shared.success) return shared.output
  const [first, ...rest] = shared.issues
  throw new Error(`Not a valid shared plan:\n${v.summarize([first, ...rest.slice(0, 4)])}`)
}

/** Whether two JSON values are equal, whatever the order of their keys. */
export const same = (a: unknown, b: unknown) => canonical(a) === canonical(b)

const canonical = (value: unknown) =>
  JSON.stringify(value, (_, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v,
  )

/**
 * What changed between two versions of the shared fields, as keys the UI lights up:
 * `name`, `progress`, `resources` / `targets` (a row went) and `resources:<i>` /
 * `targets:<i>` per row, `node:recipe:<id>` and `node:module:<id>` per card.
 */
export function changedKeys(was: Shared, now: Shared): Set<string> {
  const keys = new Set<string>()
  if (was.name !== now.name) keys.add('name')
  if (was.tier !== now.tier || was.research !== now.research || was.clock !== now.clock) {
    keys.add('progress')
  }
  for (const list of ['resources', 'targets'] as const) {
    if (now[list].length < was[list].length) keys.add(list)
    for (const [i, row] of now[list].entries()) {
      if (!same(row, was[list][i])) keys.add(`${list}:${i}`)
    }
  }
  const toggled = (a: string[], b: string[]) => a.filter((id) => !b.includes(id))
  const differ = (a: Record<string, unknown>, b: Record<string, unknown>) =>
    [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((id) => !same(a[id], b[id]))
  const recipes = [
    ...differ(now.rates, was.rates),
    ...differ(now.clocks, was.clocks),
    ...differ(now.sloops, was.sloops),
    ...differ(now.limits, was.limits),
    ...differ(now.counts, was.counts),
    ...toggled(now.locked, was.locked),
    ...toggled(was.locked, now.locked),
  ]
  for (const id of recipes) keys.add(`node:recipe:${id}`)
  const before = new Map((was.modules ?? []).map((m) => [m.id, m]))
  for (const m of now.modules ?? []) {
    if (!same(m, before.get(m.id))) keys.add(`node:module:${m.id}`)
  }
  return keys
}

/** One edit of the shared fields: the keys it changed, as they were and as they became. */
export type Edit = { before: Partial<Shared>; after: Partial<Shared> }

/** The edit from `was` to `now`; null when nothing changed. */
export function editOf(was: Shared, now: Shared): Edit | null {
  const keys = (Object.keys(now) as (keyof Shared)[]).filter((k) => !same(was[k], now[k]))
  if (!keys.length) return null
  const pick = (from: Shared) => Object.fromEntries(keys.map((k) => [k, from[k]]))
  return { before: pick(was), after: pick(now) }
}

/**
 * What undoing an edit sets (`back` = 'before'; redoing: 'after'): only the keys still
 * as the edit left them, so a change someone made since is never undone.
 */
export function undoOf(now: Shared, edit: Edit, back: keyof Edit): Partial<Shared> {
  const forth = edit[back === 'before' ? 'after' : 'before']
  return Object.fromEntries(
    Object.entries(edit[back]).filter(([k]) =>
      same(now[k as keyof Shared], forth[k as keyof Shared]),
    ),
  )
}
