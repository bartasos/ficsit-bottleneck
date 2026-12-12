import type { DataPack, Recipe, Unlock } from './pack'
import type { PlanInput } from './planner'

type Progress = Pick<PlanInput, 'tier' | 'research' | 'researched' | 'alternates'>

/** The alternates a plan has chosen: plans saved before the choice have all of them with research on. */
export const chosenOf = (input: Progress) => input.alternates ?? (input.research ? 'all' : [])

/** The research a plan has done, by name: plans saved before the choice have all of it with research on. */
export const researchedOf = (input: Progress) => input.researched ?? (input.research ? 'all' : [])

/**
 * Whether one unlock of a standard recipe counts for the plan: a milestone up to its tier;
 * research, an alternate schematic or the shop once done (`researched`, by name); an event
 * never.
 */
export function unlockDone(u: Unlock, input: Progress) {
  if (u.kind === 'milestone') return u.tier <= input.tier
  if (u.kind === 'event') return false
  const done = researchedOf(input)
  return done === 'all' || done.includes(u.name)
}

/**
 * Whether the plan may use a recipe. An alternate only when chosen and from its tier on
 * (`alternateTiers`); whatever unlocks it then counts as done, research included (SF+
 * unlocks alternates by research). Other recipes by one unlock that counts (`unlockDone`),
 * or none to count.
 */
export function allowedIn(r: Recipe, input: Progress, pack: DataPack) {
  if (!r.alternate) return r.unlocks.length === 0 || r.unlocks.some((u) => unlockDone(u, input))
  const chosen = chosenOf(input)
  return (
    (chosen === 'all' || chosen.includes(r.id)) &&
    (alternateTiers(pack).get(r.id) ?? Infinity) <= input.tier
  )
}

/** The lowest tier any of `unlocks` counts at: research and shop at 0, events never. */
const tierOf = (unlocks: Unlock[] | undefined) =>
  unlocks?.length
    ? Math.min(
        ...unlocks.map((u) =>
          u.kind === 'event'
            ? Infinity
            : u.kind === 'milestone' || u.kind === 'alternate'
              ? u.tier
              : 0,
        ),
      )
    : 0

const tiers = new WeakMap<DataPack, Map<string, number>>()

/**
 * The tier from which each alternate can run, by recipe id: the tier of its own unlock, of
 * its building and of every input. Research says no tier (SF+ unlocks most alternates by
 * research), so the building and the inputs mostly decide. An item's tier is the lowest
 * one a standard recipe makes it at, from raw materials (tier 0); an item only alternates
 * make takes theirs, and one no recipe makes (slugs, somersloops) counts as tier 0.
 * Infinity: never (an event's). A building without unlocks (data imported before they
 * were read) counts as tier 0.
 */
export function alternateTiers(pack: DataPack): Map<string, number> {
  const known = tiers.get(pack)
  if (known) return known
  const machines = new Map(pack.machines.map((m) => [m.id, tierOf(m.unlocks)]))
  const made = new Set(pack.recipes.flatMap((r) => r.outputs.map((f) => f.itemId)))
  const items = new Map<string, number>(pack.raw.map((id) => [id, 0]))
  for (const i of pack.items) if (!made.has(i.id)) items.set(i.id, 0)
  const recipeTier = (r: Recipe) =>
    Math.max(
      tierOf(r.unlocks),
      machines.get(r.machineIds[0] ?? '') ?? 0,
      ...r.inputs.map((f) => items.get(f.itemId) ?? Infinity),
    )
  // lowest tiers by fixed point: standard recipes first, then alternates too, for the items
  // standard recipes leave without a tier (and what is made from those)
  const spread = (counts: (r: Recipe, itemId: string) => boolean) => {
    for (let changed = true; changed;) {
      changed = false
      for (const r of pack.recipes) {
        const t = recipeTier(r)
        if (t === Infinity) continue
        for (const f of r.outputs) {
          if (counts(r, f.itemId) && t < (items.get(f.itemId) ?? Infinity)) {
            items.set(f.itemId, t)
            changed = true
          }
        }
      }
    }
  }
  spread((r) => !r.alternate)
  const standard = new Set(items.keys())
  spread((r, itemId) => !r.alternate || !standard.has(itemId))
  const out = new Map(pack.recipes.filter((r) => r.alternate).map((r) => [r.id, recipeTier(r)]))
  tiers.set(pack, out)
  return out
}

/** Alternates the planner can run: with a building. */
const alternatesOf = (pack: DataPack) =>
  pack.recipes.filter((r) => r.alternate && r.machineIds.length > 0)

/**
 * The alternates a plan at `tier` can use (`alternateTiers`), by what unlocks them (in SF+
 * one research gives several), named after it; groups and their recipes by name.
 */
export function alternateGroups(pack: DataPack, tier: number) {
  const at = alternateTiers(pack)
  const groups = new Map<string, Recipe[]>()
  for (const r of alternatesOf(pack)) {
    if (!((at.get(r.id) ?? Infinity) <= tier)) continue
    const by = r.unlocks.find((u) => u.kind === 'alternate' || u.kind === 'research')
    const name = by?.name ?? r.name
    groups.set(name, [...(groups.get(name) ?? []), r])
  }
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name)
  return [...groups]
    .map(([name, recipes]) => ({ name, recipes: recipes.toSorted(byName) }))
    .toSorted(byName)
}

/** The plan's chosen alternates with `ids` turned on or off; every one of them chosen is `'all'`. */
export function withAlternates(
  input: Progress,
  pack: DataPack,
  ids: string[],
  on: boolean,
): string[] | 'all' {
  const all = alternatesOf(pack).map((r) => r.id)
  const was = chosenOf(input)
  const rest = (was === 'all' ? all : was).filter((id) => !ids.includes(id))
  const now = on ? [...rest, ...ids] : rest
  return all.every((id) => now.includes(id)) ? 'all' : now
}

/** A research, alternate schematic or shop entry that unlocks standard recipes. */
export type Research = { name: string; kind: Unlock['kind']; recipes: Recipe[] }

const researches = new WeakMap<DataPack, Research[]>()

/**
 * Every unlock besides milestones and events that unlocks a standard recipe the planner can
 * run (one with a building), with those recipes, by name. A recipe that a milestone also
 * unlocks is listed too: it counts from that tier anyway. Alternates are chosen on their own.
 */
export function researchList(pack: DataPack): Research[] {
  const known = researches.get(pack)
  if (known) return known
  const byName = new Map<string, Research>()
  for (const r of pack.recipes) {
    if (r.alternate || r.machineIds.length === 0) continue
    for (const u of r.unlocks) {
      if (u.kind === 'milestone' || u.kind === 'event') continue
      const entry = byName.get(u.name) ?? { name: u.name, kind: u.kind, recipes: [] }
      if (!entry.recipes.includes(r)) entry.recipes.push(r)
      byName.set(u.name, entry)
    }
  }
  const order = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name)
  const out = [...byName.values()]
    .map((e) => ({ ...e, recipes: e.recipes.toSorted(order) }))
    .toSorted(order)
  researches.set(pack, out)
  return out
}

/** The plan's research done with `names` turned on or off; all of it done is `'all'`. */
export function withResearch(
  input: Progress,
  pack: DataPack,
  names: string[],
  on: boolean,
): string[] | 'all' {
  const all = researchList(pack).map((e) => e.name)
  const was = researchedOf(input)
  const rest = (was === 'all' ? all : was).filter((n) => !names.includes(n))
  const now = on ? [...rest, ...names] : rest
  return all.every((n) => now.includes(n)) ? 'all' : now
}
