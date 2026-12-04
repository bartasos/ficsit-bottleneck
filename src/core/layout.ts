/**
 * The floor plan: one recipe card as a row of its buildings, side by side, fed and
 * emptied by one line per item along the row (a manifold). Rules in docs/floor-plan.md.
 */
import type { Lines } from './graph'
import type { RecipeRun } from './planner'
import type { Box, Item, Machine, Port } from './pack'

/** A belt or pipe along the whole row, carrying one item to or from every building. */
export type RowLine = {
  itemId: string
  kind: 'belt' | 'pipe'
  direction: 'in' | 'out'
  /** Across the row, cm from the buildings' origin line. */
  y: number
  /** 0 on the floor; 1 a lift's height (4 m) up, fed down to its ports; and so on. */
  level: number
  ratePerMin: number
  lines: Lines | null
  /** On the stretch from the line to one building's port: that building's share. */
  feeder: Lines | null
}

/** A port as placed in the row (after the turn), with the item it carries, if any. */
export type RowPort = Port & { itemId: string | null; line: RowLine | null }

export type Row = {
  count: number
  /** Every building turned by this, about the vertical, so most ports face across the row. */
  turn: 0 | 90
  /** The building's footprint and ports after the turn, in its own frame. */
  footprint: Box
  ports: RowPort[]
  /** Along the row, where each building's origin stands; the row starts at 0. */
  origins: number[]
  lines: RowLine[]
  /** The buildings, the lines and their splitters: x from 0, y as the lines. */
  bounds: { x0: number; x1: number; y0: number; y1: number }
  /** The bounds in 8 m foundations, rounded up. */
  foundations: { x: number; y: number }
  notes: string[]
}

export const FOUNDATION = 800
/** A lift's rise between levels, cm. */
export const LEVEL = 400
/** The clearance box of a splitter or merger, and of a pipe junction, cm a side. */
export const ATTACHMENT = { belt: 400, pipe: 240 }
// a line half a box out lets its splitters touch the building
const HALF_ATTACHMENT = { belt: ATTACHMENT.belt / 2, pipe: ATTACHMENT.pipe / 2 }

const across = (p: Port) => Math.abs(p.facing.y) > Math.abs(p.facing.x)
const turned = (p: Port): Port => ({
  ...p,
  position: { x: -p.position.y, y: p.position.x, z: p.position.z },
  facing: { x: -p.facing.y, y: p.facing.x, z: p.facing.z },
})

/**
 * Lays out a recipe card as one row, or says why it can't. `items` names the items in
 * notes; `linesOf` picks the belts or pipes for a rate (`linesAt` in graph.ts).
 */
export function rowLayout(
  run: Pick<RecipeRun, 'recipe' | 'machines' | 'build'>,
  machine: Machine | undefined,
  items: Map<string, Item>,
  linesOf: (itemId: string, ratePerMin: number) => Lines | null,
): Row | { reason: string } {
  const name = machine?.name ?? 'The building'
  if (!machine?.footprint) return { reason: `The export has no footprint for ${name}.` }
  if (!machine.ports?.length) return { reason: `No belt or pipe ports read for ${name}.` }
  const count = run.build.count
  if (count < 1) return { reason: 'No buildings.' }

  // ponytail: ports taken in name order, in-only before either-way ones; choosing them to
  // keep lines from crossing is left for later
  const free = [...machine.ports].sort((a, b) => a.name.localeCompare(b.name))
  const used = new Map<Port, { itemId: string; direction: 'in' | 'out'; ratePerMin: number }>()
  const flows = [
    ...run.recipe.inputs.map((f) => ({ ...f, direction: 'in' as const })),
    ...run.recipe.outputs.map((f) => ({ ...f, direction: 'out' as const })),
  ]
  for (const f of flows) {
    const form = items.get(f.itemId)?.form
    if (!form || form === 'power') continue
    const kind = form === 'solid' ? 'belt' : 'pipe'
    const fits = (p: Port, d: Port['direction']) => p.kind === kind && p.direction === d
    const port =
      free.find((p) => !used.has(p) && fits(p, f.direction)) ??
      free.find((p) => !used.has(p) && fits(p, 'any'))
    if (!port) {
      const what = `${kind} ${f.direction === 'in' ? 'inputs' : 'outputs'}`
      return { reason: `${name} has too few ${what} for ${run.recipe.name}.` }
    }
    used.set(port, {
      itemId: f.itemId,
      direction: f.direction,
      ratePerMin: f.ratePerMin * run.machines,
    })
  }

  const facingAcross = [...used.keys()].filter(across).length
  const turn = facingAcross * 2 >= used.size ? 0 : 90
  const box = machine.footprint
  const footprint =
    turn === 0
      ? box
      : {
          min: { x: -box.max.y, y: box.min.x, z: box.min.z },
          max: { x: -box.min.y, y: box.max.x, z: box.max.z },
        }
  const pitch = footprint.max.x - footprint.min.x
  const origins = Array.from({ length: count }, (_, i) => i * pitch - footprint.min.x)

  const lines: RowLine[] = []
  const notes: string[] = []
  // lines taken so far on each side, by the side's sign
  const levels = new Map<number, number>()
  const ports = free.map((original): RowPort => {
    const port = turn === 0 ? original : turned(original)
    const use = used.get(original)
    if (!use) return { ...port, itemId: null, line: null }
    if (!across(port)) {
      const item = items.get(use.itemId)?.name ?? use.itemId
      notes.push(`${port.name} (${item}) faces along the row: leave room for it by hand.`)
      return { ...port, itemId: use.itemId, line: null }
    }
    const side = port.facing.y > 0 ? 1 : -1
    const edge = side > 0 ? footprint.max.y : footprint.min.y
    const level = levels.get(side) ?? 0
    levels.set(side, level + 1)
    const line: RowLine = {
      itemId: use.itemId,
      kind: port.kind,
      direction: use.direction,
      y: edge + side * HALF_ATTACHMENT[port.kind],
      level,
      ratePerMin: use.ratePerMin,
      lines: linesOf(use.itemId, use.ratePerMin),
      feeder: linesOf(use.itemId, use.ratePerMin / count),
    }
    lines.push(line)
    return { ...port, itemId: use.itemId, line }
  })

  const reach = (side: 1 | -1) =>
    Math.max(
      side * (side > 0 ? footprint.max.y : footprint.min.y),
      ...lines.map((l) => side * l.y + HALF_ATTACHMENT[l.kind]),
    )
  const bounds = { x0: 0, x1: count * pitch, y0: -reach(-1), y1: reach(1) }
  return {
    count,
    turn,
    footprint,
    ports,
    origins,
    lines,
    bounds,
    foundations: {
      x: Math.ceil(bounds.x1 / FOUNDATION - 1e-9),
      y: Math.ceil((bounds.y1 - bounds.y0) / FOUNDATION - 1e-9),
    },
    notes,
  }
}
