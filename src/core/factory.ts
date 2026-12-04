/**
 * The factory floor: the chain's rows placed together stage by stage, with the belts and
 * pipes between them routed in lanes around the rows. Rules in docs/floor-plan.md.
 */
import { layoutGraph, type ChainEdge, type ChainGraph, type ChainNode } from './graph'
import { FOUNDATION, type Row, type RowLine } from './layout'

export type Point = { x: number; y: number }
/**
 * Where a part was moved by hand: its column (a stage, counted from 0 as laid out) and its
 * rank there. Parts not moved rank by their order in the stage: 0, 1, 2 …
 */
export type Place = { column: number; rank: number }
/** The parts moved by hand, by node id. */
export type Floor = Record<string, Place>
/**
 * A node of the chain on the floor, top left in cm on the foundation grid: a row, its top
 * left at its bounds' (`x0`, `y0`), or a one-foundation marker for anything else.
 */
export type Part = Place & {
  node: ChainNode
  row: Row | null
  x: number
  y: number
  width: number
  height: number
}
/** A connection between parts, as the points it runs through, cm. */
export type Belt = { edge: ChainEdge; points: Point[] }
/** Where two belts cross: one has to go over the other, here the one running across. */
export type Crossing = Point & { over: ChainEdge; under: ChainEdge }
/** A splitter (or a pipe junction) on a line's trunk where a belt turns off, or a merger. */
export type Joint = Point & { itemId: string; split: boolean }
export type Factory = {
  parts: Part[]
  /** The columns that hold parts, left to right, cm. */
  columns: { column: number; x: number; width: number }[]
  belts: Belt[]
  joints: Joint[]
  crossings: Crossing[]
  width: number
  height: number
}

/** Belts and pipes run in lanes this far apart, cm. */
export const LANE = 200
/** Half a splitter's or merger's 4 m box, cm: the lanes beside one stay clear this far from it. */
const JOINT = 200

const up = (n: number) => Math.ceil(n / FOUNDATION - 1e-9) * FOUNDATION
/** Whole foundations holding `n` lanes with a lane's room on either side, at least `least`. */
const room = (n: number, least: number) => Math.max(least, n ? up(LANE * (n + 1)) : 0)

/** Each span's lane, packed greedily from the lowest start; spans that touch don't share one. */
function packLanes(spans: { lo: number; hi: number }[]) {
  const ends: number[] = []
  const lane: number[] = []
  const order = spans.map((s, i) => ({ ...s, i })).sort((a, b) => a.lo - b.lo)
  for (const s of order) {
    const k = ends.findIndex((e) => e < s.lo)
    if (k < 0) lane[s.i] = ends.push(s.hi) - 1
    else {
      lane[s.i] = k
      ends[k] = s.hi
    }
  }
  return { lane, count: ends.length }
}

/**
 * Lanes across a channel for runs that come in from its left at `from` and leave to its
 * right at `to`. Two going the same way whose spans overlap cross twice, once or not at all
 * by which is left: going down, the one starting lower goes left (from the same start, the
 * one ending lower); going up, the one starting higher (or ending higher). One down and one
 * up cross once either way. A run with a splitter or merger at `joints` keeps the lanes
 * beside it free of runs that come near it.
 */
function channelLanes(runs: { from: number; to: number; joints: number[] }[]) {
  type Span = { lo: number; hi: number; joints: number[] }
  const near = (s: Span, t: Span) => s.joints.some((y) => t.lo - JOINT < y && y < t.hi + JOINT)
  const lane: number[] = []
  const placed: (Span & { lane: number })[] = []
  const order = runs
    .map((r, i) => {
      const down = r.to > r.from
      const [lo, hi] = down ? [r.from, r.to] : [r.to, r.from]
      const [a, b] = down ? [-r.from, -r.to] : [r.from, r.to]
      return { i, lo, hi, joints: r.joints, up: down ? 0 : 1, a, b }
    })
    .sort((p, q) => p.up - q.up || p.a - q.a || p.b - q.b)
  for (const r of order) {
    const gap = (q: Span) => (near(r, q) || near(q, r) ? 2 : q.lo <= r.hi && r.lo <= q.hi ? 1 : 0)
    const k = Math.max(0, ...placed.map((q) => (gap(q) ? q.lane + gap(q) : 0)))
    lane[r.i] = k
    placed.push({ ...r, lane: k })
  }
  return { lane, count: Math.max(-1, ...lane) + 1 }
}

/** A node's size on the floor: its row's foundations, or one for a marker. */
const sizeIn = (rows: Map<string, Row>) => (n: ChainNode) => {
  const r = rows.get(n.id)
  return {
    width: (r?.foundations.x ?? 1) * FOUNDATION,
    height: (r?.foundations.y ?? 1) * FOUNDATION,
  }
}

/** The chain's stages left to right, each in its order top to bottom, as dagre ranks it. */
export function floorStages(graph: ChainGraph, rows: Map<string, Row>): ChainNode[][] {
  const size = sizeIn(rows)
  // dagre picks each node's stage (one centre x per stage) and its order in the stage
  const at = layoutGraph(graph, size)
  const centre = (n: ChainNode) => {
    const p = at.get(n.id) ?? { x: 0, y: 0 }
    return { x: Math.round(p.x + size(n).width / 2), y: p.y + size(n).height / 2 }
  }
  const xs = [...new Set(graph.nodes.map((n) => centre(n).x))].sort((a, b) => a - b)
  return xs.map((x) =>
    graph.nodes.filter((n) => centre(n).x === x).sort((a, b) => centre(a).y - centre(b).y),
  )
}

export type FloorOptions = {
  /** Where a line is drawn across its row, for the belts to meet it. */
  lineY?: (line: RowLine) => number
  /** The parts moved by hand. */
  floor?: Floor | null
  /** `floorStages` of the same graph and rows, when already worked out. */
  stages?: ChainNode[][]
  /** Without the search for fewer crossings: for a preview while a part is dragged. */
  quick?: boolean
}

/**
 * The chain's rows on one floor. A column per stage, its parts left-aligned and stacked in
 * dagre's order a foundation apart, and channels between the columns. A connection leaves
 * its row's line to the right and enters its target's line at the column's left edge, along
 * a lane in the channel between; one passing columns climbs or drops to lanes over or under
 * them all, one running back to a band above everything. `rows` by node id; nodes without
 * one get a marker. A part moved by hand goes in its column (the last, if there are fewer
 * now) by its rank; ids not in the chain are passed over.
 */
export function factoryLayout(
  graph: ChainGraph,
  rows: Map<string, Row>,
  {
    lineY = (line) => line.y,
    floor = null,
    stages = floorStages(graph, rows),
    quick = false,
  }: FloorOptions = {},
): Factory {
  const size = sizeIn(rows)
  const last = stages.length - 1
  const places = new Map(
    stages.flatMap((stage, c) =>
      stage.map((n, j): [string, Place] => {
        const moved = floor?.[n.id]
        const column = moved ? Math.min(last, Math.max(0, Math.round(moved.column))) : c
        return [n.id, moved ? { column, rank: moved.rank } : { column, rank: j }]
      }),
    ),
  )
  const place = (n: ChainNode) => places.get(n.id) ?? { column: 0, rank: 0 }
  // the columns that hold parts, after the moves
  const columns = stages
    .map((_, c) =>
      graph.nodes
        .filter((n) => place(n).column === c)
        .sort((a, b) => place(a).rank - place(b).rank),
    )
    .filter((col) => col.length)
  const where = new Map<string, { c: number; j: number }>()
  columns.forEach((col, c) => col.forEach((n, j) => where.set(n.id, { c, j })))

  // where an item leaves or enters a part, from its top left: a row's line, or a marker's
  // side, its items spread down it
  const end = (node: ChainNode, itemId: string, direction: 'in' | 'out') => {
    const row = rows.get(node.id)
    const line = row?.lines.find((l) => l.itemId === itemId && l.direction === direction)
    const flows = direction === 'in' ? node.inputs : node.outputs
    const i = Math.max(
      0,
      flows.findIndex((f) => f.itemId === itemId),
    )
    return {
      dx: direction === 'in' ? 0 : (row?.bounds.x1 ?? FOUNDATION),
      dy: row && line ? lineY(line) - row.bounds.y0 : (FOUNDATION * (i + 1)) / (flows.length + 1),
    }
  }
  // connections leaving one line share a trunk out of it, those entering one share a trunk in
  const count = (keys: string[]) => {
    const n = new Map<string, number>()
    for (const k of keys) n.set(k, (n.get(k) ?? 0) + 1)
    return (k: string) => n.get(k) ?? 0
  }
  const outs = count(graph.edges.map((e) => `${e.source}|${e.itemId}`))
  const ins = count(graph.edges.map((e) => `${e.target}|${e.itemId}`))
  const nodes = new Map(graph.nodes.map((n) => [n.id, n]))
  const routes = graph.edges.flatMap((edge) => {
    const s = where.get(edge.source)
    const t = where.get(edge.target)
    const source = nodes.get(edge.source)
    const target = nodes.get(edge.target)
    if (!s || !t || !source || !target) return []
    const out = end(source, edge.itemId, 'out')
    const into = end(target, edge.itemId, 'in')
    const split = outs(`${edge.source}|${edge.itemId}`) > 1
    const merge = ins(`${edge.target}|${edge.itemId}`) > 1
    // over or under the columns passed, if any, and its lane there
    return [
      { edge, s, t, out, into, split, merge, back: t.c <= s.c, under: false, lane: 0 as number },
    ]
  })

  // each column's parts stacked down from `top`, `gap(c, j)` above part j
  const stack = (gap: (c: number, j: number) => number, top: number) =>
    columns.map((col, c) => {
      const parts: number[] = []
      let y = top
      col.forEach((n, j) => {
        y += gap(c, j)
        parts.push(y)
        y += size(n).height
      })
      return { parts, bottom: y }
    })

  // connections passing columns run over or under them all, at first on the side nearer
  // their ends on a draft
  const draft = stack(() => FOUNDATION, 0)
  const deep = Math.max(0, ...draft.map((col) => col.bottom))
  const passing = routes
    .filter((r) => !r.back && r.t.c - r.s.c > 1)
    .sort((a, b) => b.t.c - b.s.c - (a.t.c - a.s.c))
  for (const r of passing) {
    const from = (draft[r.s.c]?.parts[r.s.j] ?? 0) + r.out.dy
    const to = (draft[r.t.c]?.parts[r.t.j] ?? 0) + r.into.dy
    r.under = from + to > deep
  }
  const passes = new Set(passing)

  // connections running back share a band above all columns, in lanes by the channels
  // they come up and go down in
  const backs = routes.filter((r) => r.back)
  const band = packLanes(backs.map((r) => ({ lo: r.t.c, hi: r.s.c + 1 })))
  const bandHeight = room(band.count, 0)
  backs.forEach((r, i) => (r.lane = band.lane[i] ?? 0))

  /** The floor with each passing connection on the side it has now. */
  function build(): Factory {
    // lanes over or under, the longest outermost: none climbs through the lane of one it
    // lies inside. Lanes are taken by the channels they cross.
    const taken = () => Array.from({ length: columns.length + 1 }, () => new Set<number>())
    const sides = { over: taken(), under: taken() }
    for (const r of passing) {
      const crossed = sides[r.under ? 'under' : 'over'].slice(r.s.c + 1, r.t.c + 1)
      let lane = 0
      while (crossed.some((lanes) => lanes.has(lane))) lane++
      for (const lanes of crossed) lanes.add(lane)
      r.lane = lane
    }
    const lanes = (rs: typeof passing) => Math.max(0, ...rs.map((r) => r.lane + 1))
    const over = (c: number) => lanes(passing.filter((r) => !r.under && r.s.c < c && c < r.t.c))
    const below = room(lanes(passing.filter((r) => r.under)), 0)
    // above each column's first part room for the lanes over it; between parts a foundation
    const placed = stack((c, j) => (j ? FOUNDATION : room(over(c), 0)), bandHeight)
    const bottom = Math.max(bandHeight, ...placed.map((col) => col.bottom))
    const partY = (p: { c: number; j: number }) => placed[p.c]?.parts[p.j] ?? 0

    // each route's runs along channel lanes, channel k lying before column k; one level
    // with where it goes runs straight across. A run turning off a trunk starts at a
    // splitter, one joining a trunk ends at a merger.
    const runs = routes.map((r) => {
      const from = partY(r.s) + r.out.dy
      const to = partY(r.t) + r.into.dy
      const y = r.back
        ? bandHeight - LANE * (r.lane + 1)
        : !passes.has(r)
          ? null
          : r.under
            ? bottom + below - LANE * (r.lane + 1)
            : bandHeight + LANE * (r.lane + 1)
      const legs = (
        y === null
          ? [{ k: r.s.c + 1, from, to }]
          : [
              { k: r.s.c + 1, from, to: y },
              { k: r.t.c, from: y, to },
            ]
      ).filter((run) => run.from !== run.to)
      return legs.map((run, i) => ({
        ...run,
        joints: [
          ...(r.split && i === 0 ? [run.from] : []),
          ...(r.merge && i === legs.length - 1 ? [run.to] : []),
        ],
      }))
    })
    const channels = Array.from({ length: columns.length + 1 }, (_, k) => {
      const here = runs.flatMap((rs) => rs.filter((run) => run.k === k))
      const packed = channelLanes(here)
      const lane = new Map(here.map((run, i) => [run, packed.lane[i] ?? 0]))
      const inner = k > 0 && k < columns.length
      return { lane, width: room(packed.count, inner ? 2 * FOUNDATION : 0) }
    })

    const channelX: number[] = []
    const columnX: number[] = []
    let width = 0
    channels.forEach((ch, k) => {
      channelX.push(width)
      width += ch.width
      const col = columns[k]
      if (col) {
        columnX.push(width)
        width += Math.max(0, ...col.map((n) => size(n).width))
      }
    })

    const parts = columns.flatMap((col, c) =>
      col.map((node, j): Part => ({
        node,
        row: rows.get(node.id) ?? null,
        ...place(node),
        x: columnX[c] ?? 0,
        y: placed[c]?.parts[j] ?? 0,
        ...size(node),
      })),
    )
    const shown = columns.map((col, c) => ({
      column: col[0] ? place(col[0]).column : c,
      x: columnX[c] ?? 0,
      width: Math.max(0, ...col.map((n) => size(n).width)),
    }))
    const belts = routes.map((r, i): Belt => {
      const points = [{ x: (columnX[r.s.c] ?? 0) + r.out.dx, y: partY(r.s) + r.out.dy }]
      for (const run of runs[i] ?? []) {
        const x = (channelX[run.k] ?? 0) + LANE * ((channels[run.k]?.lane.get(run) ?? 0) + 1)
        points.push({ x, y: run.from }, { x, y: run.to })
      }
      points.push({ x: (columnX[r.t.c] ?? 0) + r.into.dx, y: partY(r.t) + r.into.dy })
      return { edge: r.edge, points }
    })
    return {
      parts,
      columns: shown,
      belts,
      joints: joints(belts),
      crossings: crossings(belts),
      width,
      height: bottom + below,
    }
  }
  // then each passing connection, the longest first, tries the other side, kept where it
  // means fewer crossings
  // ponytail: one flip at a time, at most 3 sweeps; lane order is not searched
  let best = build()
  for (let sweep = 0; sweep < (quick ? 0 : 3); sweep++) {
    let fewer = false
    for (const r of passing) {
      r.under = !r.under
      const tried = build()
      if (tried.crossings.length < best.crossings.length) {
        best = tried
        fewer = true
      } else r.under = !r.under
    }
    if (!fewer) break
  }
  return best
}

type Column = Factory['columns'][number]

/**
 * Where part `id` goes dropped with its centre at `at`: into the column under it (else the
 * nearest), above the first part there whose centre is lower. Null where it already is.
 */
export function placeAt(f: Factory, id: string, at: Point): Place | null {
  const part = f.parts.find((p) => p.node.id === id)
  const away = (c: Column) => Math.max(c.x - at.x, at.x - c.x - c.width, 0)
  const column = f.columns.reduce<Column | undefined>(
    (best, c) => (!best || away(c) < away(best) ? c : best),
    undefined,
  )
  if (!part || !column) return null
  const here = f.parts.filter((p) => p.column === column.column).sort((a, b) => a.rank - b.rank)
  const others = here.filter((p) => p !== part)
  const i = others.filter((p) => p.y + p.height / 2 < at.y).length
  if (column.column === part.column && here[i] === part) return null
  const above = others[i - 1]
  const below = others[i]
  const rank =
    above && below
      ? (above.rank + below.rank) / 2
      : above
        ? above.rank + 1
        : below
          ? below.rank - 1
          : 0
  return { column: column.column, rank }
}

/** Where part `id` goes a step `way`: past the next part in its column, or into the next column at its height. */
export function nudge(f: Factory, id: string, way: 'up' | 'down' | 'left' | 'right'): Place | null {
  const part = f.parts.find((p) => p.node.id === id)
  if (!part) return null
  const mid = (p: Part) => p.y + p.height / 2
  if (way === 'up' || way === 'down') {
    const here = f.parts.filter((p) => p.column === part.column).sort((a, b) => a.rank - b.rank)
    const next = here[here.indexOf(part) + (way === 'up' ? -1 : 1)]
    return next ? placeAt(f, id, { x: part.x, y: mid(next) + (way === 'up' ? -1 : 1) }) : null
  }
  const next =
    f.columns[f.columns.findIndex((c) => c.column === part.column) + (way === 'left' ? -1 : 1)]
  return next ? placeAt(f, id, { x: next.x + next.width / 2, y: mid(part) }) : null
}

/**
 * The splitters and mergers on the trunks: belts leaving one line for the same item turn
 * off its trunk at their lanes, a splitter at each but the farthest, where the trunk
 * itself turns; belts entering one line join its trunk, a merger at each but the first.
 */
function joints(belts: Belt[]): Joint[] {
  const trunks = new Map<string, { itemId: string; split: boolean; at: Point[] }>()
  const add = (key: string, itemId: string, split: boolean, at: Point | undefined) => {
    const trunk = trunks.get(key) ?? { itemId, split, at: [] }
    if (at) trunk.at.push(at)
    trunks.set(key, trunk)
  }
  for (const { edge, points } of belts) {
    add(`out|${edge.source}|${edge.itemId}`, edge.itemId, true, points[1])
    add(`in|${edge.target}|${edge.itemId}`, edge.itemId, false, points.at(-2))
  }
  return [...trunks.values()].flatMap(({ itemId, split, at }) => {
    if (at.length < 2) return []
    const xs = at.map((p) => p.x)
    const end = split ? Math.max(...xs) : Math.min(...xs)
    return at.filter((p) => p.x !== end).map((p) => ({ ...p, itemId, split }))
  })
}

/**
 * Where a belt running across passes another's lane: strictly inside both stretches. Belts
 * sharing a trunk cross a lane there once.
 */
function crossings(belts: Belt[]): Crossing[] {
  const stretches = belts.flatMap((b) =>
    b.points.flatMap((q, i) => {
      const p = b.points[i - 1]
      return p && (p.x !== q.x || p.y !== q.y) ? [{ edge: b.edge, p, q }] : []
    }),
  )
  const across = stretches.filter((s) => s.p.y === s.q.y)
  const along = stretches.filter((s) => s.p.x === s.q.x)
  const inside = (v: number, a: number, b: number) => Math.min(a, b) < v && v < Math.max(a, b)
  const found = new Map<string, Crossing>()
  for (const h of across) {
    for (const v of along) {
      if (h.edge === v.edge || !inside(v.p.x, h.p.x, h.q.x) || !inside(h.p.y, v.p.y, v.q.y)) {
        continue
      }
      const key = `${v.p.x},${h.p.y}`
      if (!found.has(key)) found.set(key, { x: v.p.x, y: h.p.y, over: h.edge, under: v.edge })
    }
  }
  return [...found.values()]
}
