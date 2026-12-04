/**
 * The floor plan: one recipe card as a row of its buildings, side by side, fed and
 * emptied by one line per item along the row (a manifold); and the rows of a chain placed
 * together on one floor. Rules in docs/floor-plan.md.
 */
import { layoutGraph, type ChainEdge, type ChainGraph, type ChainNode, type Lines } from './graph'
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

/**
 * A port as placed in the row (after the turn), with the item it carries, if any.
 * `bend`: for a port facing along the row, the x where its feeder turns toward its line.
 */
export type RowPort = Port & { itemId: string | null; line: RowLine | null; bend: number | null }

export type Row = {
  count: number
  /** Every building turned by this, about the vertical, whichever way the row takes less room. */
  turn: 0 | 90
  /** The building's footprint, its boxes at belt height and its ports after the turn, in its own frame. */
  footprint: Box
  outline: Box[]
  ports: RowPort[]
  /** From one building to the next: the footprint's width and any gap for side feeders. */
  pitch: number
  /** Along the row, where each building's origin stands; the row starts at 0. */
  origins: number[]
  lines: RowLine[]
  /** The buildings, the lines and their splitters: x from 0, y as the lines. */
  bounds: { x0: number; x1: number; y0: number; y1: number }
  /** The bounds in 8 m foundations, rounded up. */
  foundations: { x: number; y: number }
}

export const FOUNDATION = 800
/** A lift's rise between levels, cm; boxes starting this high leave room for belts under them. */
export const LEVEL = 400
/** The clearance box of a splitter or merger, and of a pipe junction, cm a side. */
export const ATTACHMENT = { belt: 400, pipe: 240 }
// a line half a box out lets its splitters touch the building
const HALF_ATTACHMENT = { belt: ATTACHMENT.belt / 2, pipe: ATTACHMENT.pipe / 2 }
// ponytail: one 2 m column per side feeder; "4Blast furnace all inputs output" feeds two
// mirrored neighbours from one column, which needs mirrored rows
/** The room a feeder takes beside a building, where it runs from a side port to its line. */
const COLUMN = 200

const across = (p: Port) => Math.abs(p.facing.y) > Math.abs(p.facing.x)
const turned = (p: Port): Port => ({
  ...p,
  position: { x: -p.position.y, y: p.position.x, z: p.position.z },
  facing: { x: -p.facing.y, y: p.facing.x, z: p.facing.z },
})
const turnedBox = (b: Box): Box => ({
  min: { x: -b.max.y, y: b.min.x, z: b.min.z },
  max: { x: -b.min.y, y: b.max.x, z: b.max.z },
})

type Rect = { x0: number; x1: number; y0: number; y1: number }
// touching edges don't overlap
const overlaps = (r: Rect, b: Box) =>
  r.x0 < b.max.x && b.min.x < r.x1 && r.y0 < b.max.y && b.min.y < r.y1
/** Whether a box holds the point and goes on from it in direction `d` along x. */
const holds = (b: Box, x: number, y: number, d: number) =>
  b.min.y <= y &&
  y <= b.max.y &&
  (d > 0 ? b.min.x <= x && x < b.max.x : b.min.x < x && x <= b.max.x)

/**
 * Lays out a recipe card as one row, or says why it can't. `items` tells belts from
 * pipes; `linesOf` picks the belts or pipes for a rate (`linesAt` in graph.ts).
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

  const box = machine.footprint
  const low = machine.boxes?.filter((b) => b.min.z < LEVEL) ?? [box]
  const place = (turn: 0 | 90): Row => {
    const footprint = turn === 0 ? box : turnedBox(box)
    const outline = turn === 0 ? low : low.map(turnedBox)
    const edgeY = (side: number) => (side > 0 ? footprint.max.y : footprint.min.y)
    const edgeX = (d: number) => (d > 0 ? footprint.max.x : footprint.min.x)

    // which side of the row each used port's line runs on; a port facing along the row
    // runs out to a column beside the building first, then turns
    const placed = free.map((original) => ({
      original,
      port: turn === 0 ? original : turned(original),
    }))
    const routes = new Map<Port, { side: 1 | -1; bend: number | null }>()
    for (const { original, port } of placed) {
      if (used.has(original) && across(port))
        routes.set(original, { side: port.facing.y > 0 ? 1 : -1, bend: null })
    }
    const taken = (side: number) => [...routes.values()].filter((r) => r.side === side).length
    // how far out the columns on each end of a building reach so far, times the end's sign
    const reached = new Map<number, number>()
    for (const { original, port } of placed) {
      if (!used.has(original) || across(port)) continue
      const d = port.facing.x > 0 ? 1 : -1
      const { x, y } = port.position
      let exit = x
      for (;;) {
        const b = outline.find((o) => holds(o, exit, y, d))
        if (!b) break
        exit = d > 0 ? b.max.x : b.min.x
      }
      // a column in a notch of the building (the Reformer's) costs no room; else a gap
      let start = Math.max(d * exit, reached.get(d) ?? -Infinity)
      const open = (side: 1 | -1) => {
        const [a, b] = [d * start, d * (start + COLUMN)]
        const column = {
          x0: Math.min(a, b),
          x1: Math.max(a, b),
          y0: Math.min(y, edgeY(side)),
          y1: Math.max(y, edgeY(side)),
        }
        return !outline.some((o) => overlaps(column, o))
      }
      let sides = ([1, -1] as const).filter(open)
      if (!sides.length) {
        start = Math.max(start, d * edgeX(d))
        sides = [1, -1]
      }
      const side =
        [...sides].sort(
          (a, b) => Math.abs(edgeY(a) - y) - Math.abs(edgeY(b) - y) || taken(a) - taken(b) || b - a,
        )[0] ?? 1
      reached.set(d, start + COLUMN)
      routes.set(original, { side, bend: d * (start + COLUMN / 2) })
    }
    const gap = (d: number) => Math.max(0, (reached.get(d) ?? -Infinity) - d * edgeX(d))
    const pitch = gap(-1) + footprint.max.x - footprint.min.x + gap(1)
    const origins = Array.from({ length: count }, (_, i) => i * pitch + gap(-1) - footprint.min.x)

    // a second line on a side goes a level up: belts first, so pipes stack over them
    const levels = new Map<Port, number>()
    for (const s of [1, -1]) {
      const here = [...routes].filter(([, r]) => r.side === s).map(([p]) => p)
      here.sort((a, b) => Number(a.kind === 'pipe') - Number(b.kind === 'pipe'))
      here.forEach((p, i) => levels.set(p, i))
    }

    const lines: RowLine[] = []
    const ports = placed.map(({ original, port }): RowPort => {
      const use = used.get(original)
      const route = routes.get(original)
      if (!use || !route) return { ...port, itemId: null, line: null, bend: null }
      const line: RowLine = {
        itemId: use.itemId,
        kind: port.kind,
        direction: use.direction,
        y: edgeY(route.side) + route.side * HALF_ATTACHMENT[port.kind],
        level: levels.get(original) ?? 0,
        ratePerMin: use.ratePerMin,
        lines: linesOf(use.itemId, use.ratePerMin),
        feeder: linesOf(use.itemId, use.ratePerMin / count),
      }
      lines.push(line)
      return { ...port, itemId: use.itemId, line, bend: route.bend }
    })

    const reach = (side: 1 | -1) =>
      Math.max(side * edgeY(side), ...lines.map((l) => side * l.y + HALF_ATTACHMENT[l.kind]))
    const bounds = { x0: 0, x1: count * pitch, y0: -reach(-1), y1: reach(1) }
    return {
      count,
      turn,
      footprint,
      outline,
      ports,
      pitch,
      origins,
      lines,
      bounds,
      foundations: {
        x: Math.ceil(bounds.x1 / FOUNDATION - 1e-9),
        y: Math.ceil((bounds.y1 - bounds.y0) / FOUNDATION - 1e-9),
      },
    }
  }
  // both ways round; the row that takes less room wins, then the one with fewer belts
  // squeezed between buildings (pipes bend easier), then the unturned one
  const area = (r: Row) => (r.bounds.x1 - r.bounds.x0) * (r.bounds.y1 - r.bounds.y0)
  const squeezed = (r: Row) => r.ports.filter((p) => p.bend !== null && p.kind === 'belt').length
  const [plain, sideways] = [place(0), place(90)]
  const better = area(sideways) - area(plain) || squeezed(sideways) - squeezed(plain)
  return better < 0 ? sideways : plain
}

/**
 * A node of the chain on the factory floor, top left in cm on the foundation grid: a row,
 * its top left at its bounds' (`x0`, `y0`), or a one-foundation marker for anything else.
 */
export type Part = {
  node: ChainNode
  row: Row | null
  x: number
  y: number
  width: number
  height: number
}
/** A connection between parts, as the points it runs through, cm. */
export type Belt = { edge: ChainEdge; points: { x: number; y: number }[] }
export type Factory = { parts: Part[]; belts: Belt[]; width: number; height: number }

/**
 * The chain's rows placed on one floor, stages left to right in chain order like the
 * graph's, rows running left to right: lines in enter at a row's left end, lines out
 * leave at its right end. `rows` by node id; nodes without one get a marker. `lineY`:
 * where a line is drawn across its row, for the belts to meet it.
 */
export function factoryLayout(
  graph: ChainGraph,
  rows: Map<string, Row>,
  lineY = (line: RowLine) => line.y,
): Factory {
  const size = (n: ChainNode) => {
    const r = rows.get(n.id)
    const [x, y] = r ? [r.foundations.x, r.foundations.y] : [1, 1]
    return { width: x * FOUNDATION, height: y * FOUNDATION }
  }
  // a foundation between rows, two between stages
  const at = layoutGraph(graph, size, { node: FOUNDATION, rank: 2 * FOUNDATION })
  const snap = (n: number) => Math.round(n / FOUNDATION) * FOUNDATION
  const parts: Part[] = graph.nodes.map((node) => ({
    node,
    row: rows.get(node.id) ?? null,
    x: snap(at.get(node.id)?.x ?? 0),
    y: snap(at.get(node.id)?.y ?? 0),
    ...size(node),
  }))
  const x0 = Math.min(...parts.map((p) => p.x))
  const y0 = Math.min(...parts.map((p) => p.y))
  for (const p of parts) {
    p.x -= x0
    p.y -= y0
  }

  const byId = new Map(parts.map((p) => [p.node.id, p]))
  const end = (p: Part, itemId: string, direction: 'in' | 'out') => {
    const line = p.row?.lines.find((l) => l.itemId === itemId && l.direction === direction)
    const x = p.x + (direction === 'in' ? 0 : (p.row?.bounds.x1 ?? p.width))
    const y = p.row && line ? p.y + lineY(line) - p.row.bounds.y0 : p.y + p.height / 2
    return { x, y }
  }
  // ponytail: straight Z paths through whatever stands between; routing around rows, with
  // lifts where belts cross, comes later
  const belts = graph.edges.flatMap((edge): Belt[] => {
    const from = byId.get(edge.source)
    const to = byId.get(edge.target)
    if (!from || !to) return []
    const a = end(from, edge.itemId, 'out')
    const b = end(to, edge.itemId, 'in')
    const mid = (a.x + b.x) / 2
    return [{ edge, points: [a, { x: mid, y: a.y }, { x: mid, y: b.y }, b] }]
  })
  return {
    parts,
    belts,
    width: Math.max(0, ...parts.map((p) => p.x + p.width)),
    height: Math.max(0, ...parts.map((p) => p.y + p.height)),
  }
}
