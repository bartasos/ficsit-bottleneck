import { POWER, unlocked, type DataPack, type Unlock } from './pack'
import { unlockDone } from './alternates'
import type { Plan, PlanInput } from './planner'

export type Totals = {
  /** Buildings of each machine, most first. */
  buildings: { machineId: string; count: number }[]
  /** What the buildings cost to build, most first. */
  cost: { itemId: string; amount: number }[]
  /** What the buildings draw, and what generators make, MW. */
  drawMW: number
  madeMW: number
  shards: number
  sloops: number
  /** One unlock per recipe that needs one, as the plan's tier and research allow it: milestones by tier first. Tier 0 (the HUB tutorial) is left out. */
  unlocks: Unlock[]
}

const ORDER: Unlock['kind'][] = ['milestone', 'research', 'alternate', 'shop', 'event']

/**
 * Adds up a solved chain: buildings and their cost, power, shards, somersloops, unlocks.
 * An embedded plan adds its own totals per copy times its copies, at its own tier;
 * buildings (per type), shards and somersloops rounded up to whole ones.
 */
export function totals(
  plan: Plan,
  pack: DataPack,
  input: Pick<PlanInput, 'tier' | 'research'>,
): Totals {
  const machines = new Map(pack.machines.map((m) => [m.id, m]))
  const buildings = new Map<string, number>()
  const cost = new Map<string, number>()
  const unlocks = new Map<string, Unlock>()
  const out: Totals = {
    buildings: [],
    cost: [],
    drawMW: 0,
    madeMW: 0,
    shards: 0,
    sloops: 0,
    unlocks: [],
  }
  const add = (machineId: string, count: number) => {
    buildings.set(machineId, (buildings.get(machineId) ?? 0) + count)
    for (const c of machines.get(machineId)?.cost ?? []) {
      cost.set(c.itemId, (cost.get(c.itemId) ?? 0) + c.amount * count)
    }
  }
  for (const { recipe, machines: runs, build } of plan.runs) {
    if (!build.count) continue // a hand-drawn node that does nothing
    add(recipe.machineIds[0] ?? '', build.count)
    out.drawMW += build.powerMW
    out.madeMW +=
      recipe.outputs.reduce((s, f) => s + (f.itemId === POWER ? f.ratePerMin : 0), 0) * runs
    out.shards += build.shards
    out.sloops += build.sloops
    // a milestone if one does it, the lowest; else the first research or alternate
    // (a chosen alternate's research counts as done, as in the planner)
    const usable = recipe.unlocks
      .filter((u) => (recipe.alternate ? unlocked(u, input.tier, true) : unlockDone(u, input)))
      .sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || a.tier - b.tier)
    const u = usable[0]
    if (u && !(u.kind === 'milestone' && u.tier === 0)) unlocks.set(`${u.kind} ${u.name}`, u)
  }
  for (const e of plan.embeds) {
    if (!e.copies) continue // a hand-drawn node that does nothing
    const each = totals(e.plan, pack, e.embed.input)
    // the epsilon keeps 2 copies of 3 buildings at 6, solver tolerance or not
    const whole = (n: number) => Math.max(0, Math.ceil(n * e.copies - 1e-6))
    each.buildings.forEach((b) => add(b.machineId, whole(b.count)))
    out.drawMW += each.drawMW * e.copies
    out.madeMW += each.madeMW * e.copies
    out.shards += whole(each.shards)
    out.sloops += whole(each.sloops)
    each.unlocks.forEach((u) => unlocks.set(`${u.kind} ${u.name}`, u))
  }
  const most = <T>(map: Map<string, number>, make: (id: string, n: number) => T) =>
    [...map].sort(([, a], [, b]) => b - a).map(([id, n]) => make(id, n))
  out.buildings = most(buildings, (machineId, count) => ({ machineId, count }))
  out.cost = most(cost, (itemId, amount) => ({ itemId, amount }))
  out.unlocks = [...unlocks.values()].sort(
    (a, b) =>
      ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) ||
      a.tier - b.tier ||
      a.name.localeCompare(b.name),
  )
  return out
}
