import { POWER, unlocked, type DataPack, type Unlock } from './pack'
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

/** Adds up a solved chain: buildings and their cost, power, shards, somersloops, unlocks. */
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
  for (const { recipe, machines: runs, build } of plan.runs) {
    const id = recipe.machineIds[0] ?? ''
    buildings.set(id, (buildings.get(id) ?? 0) + build.count)
    for (const c of machines.get(id)?.cost ?? []) {
      cost.set(c.itemId, (cost.get(c.itemId) ?? 0) + c.amount * build.count)
    }
    out.drawMW += build.powerMW
    out.madeMW +=
      recipe.outputs.reduce((s, f) => s + (f.itemId === POWER ? f.ratePerMin : 0), 0) * runs
    out.shards += build.shards
    out.sloops += build.sloops
    // a milestone if one does it, the lowest; else the first research or alternate
    const usable = recipe.unlocks
      .filter((u) => unlocked(u, input.tier, input.research))
      .sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || a.tier - b.tier)
    const u = usable[0]
    if (u && !(u.kind === 'milestone' && u.tier === 0)) unlocks.set(`${u.kind} ${u.name}`, u)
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
