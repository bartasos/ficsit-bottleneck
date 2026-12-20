import type { Flow } from './pack'
import type { Plan } from './planner'
import type { Totals } from './totals'

/** A row of a result beside its value before a change: `was` 0 when new, `now` 0 when gone. */
export type Delta<T> = { row: T; now: number; was: number }

/** Whether a value changed by more than solver tolerance. */
export const moved = ({ now, was }: { now: number; was: number }) =>
  Math.abs(now - was) > Math.max(1e-3, 1e-5 * Math.abs(was))

/** The rows of `now` in order, each with its value in `was`, then the rows only `was` has. */
export function deltas<T>(
  now: T[],
  was: T[],
  idOf: (row: T) => string,
  valueOf: (row: T) => number,
): Delta<T>[] {
  const before = new Map(was.map((row) => [idOf(row), valueOf(row)]))
  const ids = new Set(now.map(idOf))
  return [
    ...now.map((row) => ({ row, now: valueOf(row), was: before.get(idOf(row)) ?? 0 })),
    ...was.filter((row) => !ids.has(idOf(row))).map((row) => ({ row, now: 0, was: valueOf(row) })),
  ]
}

/** A solved chain and its totals: what the summary shows. */
export type Shot = { plan: Pick<Plan, 'products' | 'supply' | 'used' | 'byproducts'>; sum: Totals }

/** What changed between two results, section by section; `any`: whether anything did. */
export function resultDeltas(now: Shot, was: Shot) {
  const flows = (key: keyof Shot['plan']) =>
    deltas<Flow>(
      now.plan[key],
      was.plan[key],
      (f) => f.itemId,
      (f) => f.ratePerMin,
    )
  const count = (s: Shot) => s.sum.buildings.reduce((n, b) => n + b.count, 0)
  const total = (s: Shot) => s.plan.supply.reduce((n, f) => n + f.ratePerMin, 0)
  const out = {
    products: flows('products'),
    supply: flows('supply'),
    used: flows('used'),
    byproducts: flows('byproducts'),
    buildings: deltas(
      now.sum.buildings,
      was.sum.buildings,
      (b) => b.machineId,
      (b) => b.count,
    ),
    cost: deltas(
      now.sum.cost,
      was.sum.cost,
      (c) => c.itemId,
      (c) => c.amount,
    ),
    count: { now: count(now), was: count(was) },
    supplied: { now: total(now), was: total(was) },
    drawMW: { now: now.sum.drawMW, was: was.sum.drawMW },
    madeMW: { now: now.sum.madeMW, was: was.sum.madeMW },
  }
  const lists = [out.products, out.supply, out.used, out.byproducts, out.buildings, out.cost]
  return { ...out, any: lists.some((l) => l.some(moved)) || moved(out.drawMW) || moved(out.madeMW) }
}
