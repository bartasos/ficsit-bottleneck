import * as v from 'valibot'
import type { Floor } from './factory'
import type { HandChain } from './hand'
import type { Module } from './modules'
import type { DataPack, Recipe } from './pack'
import { MAX_NESTING, type Embed, type Plan, type PlanInput } from './planner'

/** A saved plan: what was asked for and how it is grouped. The chain itself is solved again on open. */
export type PlanDoc = {
  id: string
  name: string
  input: PlanInput
  /** The hand-made grouping; null = automatic. */
  modules: Module[] | null
  /** The chain as drawn by hand; null (or missing in plans saved before) = solved from the input. */
  hand?: HandChain | null
  /** The parts moved by hand on the floor plan; null (or missing in plans saved before) = none. */
  floor?: Floor | null
  /** The floor plan's build list entries ticked as built, by key; missing in plans saved before = none. */
  built?: string[]
  /** The seed its finished building is drawn from; null (or missing in plans saved before) = the first one. */
  design?: number | null
  /** Its finished building keeps the floor plan's one floor; missing in plans saved before = no: it is split. */
  oneFloor?: boolean
  /** The chain's recipes as last seen, so new game data that changes them is flagged. */
  stamp: Stamp
  /** The share link's key while the plan is shared. Kept by this browser: never in a file. */
  room?: string
}

/** Recipe id → its name and a hash of its rates and buildings. */
export type Stamp = Record<string, { name: string; hash: string }>

/** How far the user has come in the game: what a plan may use. */
export type Progress = Pick<PlanInput, 'tier' | 'research' | 'researched' | 'alternates'>

export const progressOf = ({ tier, research, researched, alternates }: Progress): Progress => ({
  tier,
  research,
  researched,
  alternates,
})

/** A new plan, at `progress` when given. */
export const blankPlan = (id: string, name: string, progress?: Progress): PlanDoc => ({
  id,
  name,
  input: {
    resources: [],
    targets: [],
    tier: 4,
    research: false,
    researched: [],
    alternates: [],
    ...progress,
    rates: {},
    clock: 1,
    locked: [],
    clocks: {},
    sloops: {},
    limits: {},
    counts: {},
    embeds: [],
    importance: {},
    weights: {},
  },
  modules: null,
  hand: null,
  floor: null,
  built: [],
  design: null,
  oneFloor: false,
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

export const planFile = ({
  name,
  input,
  modules,
  hand,
  floor,
  built,
  design,
  oneFloor,
  stamp,
}: PlanDoc) =>
  JSON.stringify(
    {
      format: FORMAT,
      version: VERSION,
      plan: {
        name,
        input,
        modules,
        hand: hand ?? null,
        floor: floor ?? null,
        built: built ?? [],
        design: design ?? null,
        oneFloor: oneFloor ?? false,
        stamp,
      },
    },
    null,
    2,
  )

const Num = v.pipe(v.number(), v.finite())
const Weight = v.pipe(Num, v.minValue(0))
const base = {
  resources: v.array(v.object({ itemId: v.string(), ratePerMin: Num })),
  targets: v.array(
    v.variant('kind', [
      v.object({ itemId: v.string(), kind: v.literal('fixed'), ratePerMin: Num }),
      v.object({ itemId: v.string(), kind: v.literal('share'), share: Num, priority: Num }),
    ]),
  ),
  tier: Num,
  research: v.boolean(),
  researched: v.optional(v.union([v.literal('all'), v.array(v.string())])),
  alternates: v.optional(v.union([v.literal('all'), v.array(v.string())])),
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
  importance: v.optional(
    v.record(v.string(), v.picklist(['plentiful', 'normal', 'scarce', 'never'])),
    {},
  ),
  weights: v.optional(
    v.partial(
      v.object({ materials: Weight, buildings: Weight, power: Weight, byproducts: Weight }),
    ),
    {},
  ),
}
/** Each plan solves every plan it holds, so the whole tree is kept small. */
const MAX_EMBEDS = 32
/** Every embedded plan in `embeds`, however deep. */
const tree = (embeds: Embed[]): Embed[] => embeds.flatMap((e) => [e, ...tree(e.input.embeds ?? [])])
/** Embedded plans that hold embedded plans themselves at most `levels - 1` deep. */
const embedsOf = (levels: number): v.GenericSchema<unknown, Embed[]> =>
  levels > 0
    ? v.array(
        v.object({
          planId: v.string(),
          name: v.string(),
          input: v.object({ ...base, embeds: v.optional(embedsOf(levels - 1), []) }),
          copies: v.optional(v.pipe(Num, v.integer(), v.minValue(1))),
        }),
      )
    : v.pipe(
        v.array(v.unknown()),
        v.maxLength(0, `Plans used as buildings nest more than ${MAX_NESTING} deep`),
        v.transform((): Embed[] => []),
      )
const ProgressFields = v.object({
  tier: base.tier,
  research: base.research,
  researched: base.researched,
  alternates: base.alternates,
})

/** Progress as kept in this browser, checked; null when unreadable. */
export function readProgress(value: unknown): Progress | null {
  const progress = v.safeParse(ProgressFields, value)
  return progress.success ? progress.output : null
}

const Input = v.object({
  ...base,
  embeds: v.optional(
    v.pipe(
      embedsOf(MAX_NESTING),
      v.check(
        (embeds) => tree(embeds).length <= MAX_EMBEDS,
        `More than ${MAX_EMBEDS} plans used as buildings, nested ones included`,
      ),
    ),
    [],
  ),
})
const Modules = v.nullish(
  v.array(v.object({ id: v.string(), name: v.string(), nodeIds: v.array(v.string()) })),
  null,
)
const Place = { id: v.string(), x: Num, y: Num }
const Hand = v.nullish(
  v.object({
    nodes: v.array(
      v.variant('kind', [
        v.object({ ...Place, kind: v.literal('recipe'), recipeId: v.string() }),
        v.object({
          ...Place,
          kind: v.literal('plan'),
          planId: v.string(),
          copies: v.optional(v.pipe(Num, v.gtValue(0))),
        }),
        v.object({
          ...Place,
          kind: v.picklist(['splitter', 'merger', 'sink', 'supply', 'product']),
          itemId: v.string(),
          ratePerMin: v.optional(v.pipe(Num, v.minValue(0))),
        }),
      ]),
    ),
    links: v.array(v.object({ from: v.string(), to: v.string(), itemId: v.string() })),
  }),
  null,
)
const FloorPlaces = v.nullish(
  v.record(v.string(), v.object({ column: v.pipe(Num, v.integer(), v.minValue(0)), rank: Num })),
  null,
)
const Built = v.optional(v.array(v.string()), [])
const Design = v.nullish(v.pipe(Num, v.integer(), v.minValue(0), v.maxValue(2 ** 32 - 1)), null)
const OneFloor = v.optional(v.boolean(), false)
const SavedPlan = v.object({
  name: v.string(),
  input: Input,
  modules: Modules,
  hand: Hand,
  floor: FloorPlaces,
  built: Built,
  design: Design,
  oneFloor: OneFloor,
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

/**
 * The embedded plans of `into` with a fresh copy of `doc` added, or in place of its
 * old copy, whose fixed number of copies stays. Throws, saying why, when `doc` holds `into` (a copy of it, however deep),
 * or the plans would nest too deep or be too many.
 */
export function withEmbed(into: PlanDoc, doc: PlanDoc): Embed[] {
  const input = v.safeParse(Input, doc.input) // defaults filled in, as a peer would get it
  if (!input.success) throw new Error(`"${doc.name}" can't be used: ${input.issues[0].message}`)
  return put(into.id, into.input.embeds ?? [], {
    planId: doc.id,
    name: doc.name,
    input: input.output,
  })
}

/**
 * The embedded plans of `into` with those of `embeds` it doesn't have yet, as pasted nodes
 * need them; a copy it has stays as it is. Throws like `withEmbed`.
 */
export const withEmbeds = (into: PlanDoc, embeds: Embed[]): Embed[] =>
  embeds.reduce(
    (list, e) => (list.some((x) => x.planId === e.planId) ? list : put(into.id, list, e)),
    into.input.embeds ?? [],
  )

/** `list`, the embedded plans of plan `intoId`, with `embed` added or in place of its old copy. */
function put(intoId: string, list: Embed[], embed: Embed): Embed[] {
  if (tree([embed]).some((e) => e.planId === intoId)) {
    throw new Error(`"${embed.name}" holds this plan already, so it can't be used in it`)
  }
  const embeds = list.some((e) => e.planId === embed.planId)
    ? list.map((e) => (e.planId === embed.planId ? { ...e, ...embed } : e))
    : [...list, embed]
  const fits = v.safeParse(Input.entries.embeds, embeds)
  if (!fits.success) throw new Error(`"${embed.name}" can't be used: ${fits.issues[0].message}`)
  return embeds
}

/** Whether `doc`, the saved plan `embed` was copied from, has changed since. */
export function outdated(embed: Embed, doc: PlanDoc): boolean {
  const input = v.safeParse(Input, doc.input)
  return doc.name !== embed.name || !same(input.success ? input.output : doc.input, embed.input)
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
export type Shared = Required<Omit<PlanInput, 'alternates' | 'researched'>> &
  Pick<PlanInput, 'alternates' | 'researched'> &
  Pick<PlanDoc, 'name' | 'modules'> & {
    hand: HandChain | null
    floor: Floor | null
    built: string[]
    design: number | null
    oneFloor: boolean
    madeWith?: MadeWith
  }

export const sharedOf = ({
  name,
  input,
  modules,
  hand,
  floor,
  built,
  design,
  oneFloor,
}: PlanDoc): Shared => ({
  name,
  ...input,
  rates: input.rates ?? {},
  clock: input.clock ?? 1,
  locked: input.locked ?? [],
  clocks: input.clocks ?? {},
  sloops: input.sloops ?? {},
  limits: input.limits ?? {},
  counts: input.counts ?? {},
  embeds: input.embeds ?? [],
  importance: input.importance ?? {},
  weights: input.weights ?? {},
  modules,
  hand: hand ?? null,
  floor: floor ?? null,
  built: built ?? [],
  design: design ?? null,
  oneFloor: oneFloor ?? false,
})

const SharedFields = v.object({
  name: v.string(),
  ...Input.entries,
  modules: Modules,
  hand: Hand,
  floor: FloorPlaces,
  built: Built,
  design: Design,
  oneFloor: OneFloor,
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
 * `targets:<i>` per row, `node:recipe:<id>`, `node:module:<id>` and `node:plan:<id>`
 * per card, `embeds` (an embedded plan went), `node:<kind>:<id>` per hand-drawn node.
 */
export function changedKeys(was: Shared, now: Shared): Set<string> {
  const keys = new Set<string>()
  if (was.name !== now.name) keys.add('name')
  if (
    was.tier !== now.tier ||
    was.research !== now.research ||
    !same(was.researched, now.researched) ||
    !same(was.alternates, now.alternates) ||
    was.clock !== now.clock
  ) {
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
  if (!same(was.importance, now.importance)) keys.add('importance')
  if (!same(was.weights, now.weights)) keys.add('weights')
  if (now.embeds.length < was.embeds.length) keys.add('embeds')
  const drawn = new Map((was.hand?.nodes ?? []).map((n) => [n.id, n]))
  for (const n of now.hand?.nodes ?? []) {
    if (!same(n, drawn.get(n.id))) keys.add(`node:${n.kind}:${n.id}`)
  }
  const copied = new Map(was.embeds.map((e) => [e.planId, e]))
  for (const e of now.embeds) {
    if (same(e, copied.get(e.planId))) continue
    keys.add(`node:plan:${e.planId}`)
    // the cards drawn by hand that use it
    for (const n of now.hand?.nodes ?? []) {
      if (n.kind === 'plan' && n.planId === e.planId) keys.add(`node:plan:${n.id}`)
    }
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
