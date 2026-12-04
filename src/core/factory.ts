/**
 * The factory floor: the chain's rows placed together stage by stage, with the belts and
 * pipes between them routed in lanes around the rows. Rules in docs/floor-plan.md.
 */
import { layoutGraph, type ChainEdge, type ChainGraph, type ChainNode } from './graph'
import { FOUNDATION, type Row, type RowLine } from './layout'

export type Point = { x: number; y: number }
/**
 * A node of the chain on the floor, top left in cm on the foundation grid: a row, its top
 * left at its bounds' (`x0`, `y0`), or a one-foundation marker for anything else.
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
export type Belt = { edge: ChainEdge; points: Point[] }
/** Where two belts cross: one has to go over the other, here the one running across. */
export type Crossing = Point & { over: ChainEdge; under: ChainEdge }
export type Factory = {
  parts: Part[]
  belts: Belt[]
  crossings: Crossing[]
  width: number
  height: number
}

/** Belts and pipes run in lanes this far apart, cm: a lift or a splitter is 2 m across. */
export const LANE = 200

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
 * up cross once either way.
 */
function channelLanes(runs: { from: number; to: number }[]) {
  const lane: number[] = []
  const placed: { lo: number; hi: number; lane: number }[] = []
  const order = runs
    .map((r, i) => {
      const down = r.to > r.from
      const [lo, hi] = down ? [r.from, r.to] : [r.to, r.from]
      return { i, lo, hi, up: down ? 0 : 1, a: down ? -r.from : r.from, b: down ? -r.to : r.to }
    })
    .sort((p, q) => p.up - q.up || p.a - q.a || p.b - q.b)
  for (const r of order) {
    const k =
      1 + Math.max(-1, ...placed.filter((q) => q.lo <= r.hi && r.lo <= q.hi).map((q) => q.lane))
    lane[r.i] = k
    placed.push({ ...r, lane: k })
  }
  return { lane, count: Math.max(-1, ...lane) + 1 }
}

/**
 * The chain's rows on one floor. A column per stage, as dagre ranks the graph, its parts
 * left-aligned and stacked in dagre's order a foundation apart, and channels between the
 * columns. A connection leaves its row's line to the right and enters its target's line at
 * the column's left edge, along a lane in the channel between; one passing columns climbs
 * or drops to lanes over or under them all, one running back to a band above everything.
 * `rows` by node id; nodes without one get a marker. `lineY`: where a line is drawn across
 * its row, for the belts to meet it.
 */
export function factoryLayout(
  graph: ChainGraph,
  rows: Map<string, Row>,
  lineY = (line: RowLine) => line.y,
): Factory {
  const size = (n: ChainNode) => {
    const r = rows.get(n.id)
    return {
      width: (r?.foundations.x ?? 1) * FOUNDATION,
      height: (r?.foundations.y ?? 1) * FOUNDATION,
    }
  }
  // dagre picks each node's stage (one centre x per stage) and its order in the stage
  const at = layoutGraph(graph, size)
  const centre = (n: ChainNode) => {
    const p = at.get(n.id) ?? { x: 0, y: 0 }
    return { x: Math.round(p.x + size(n).width / 2), y: p.y + size(n).height / 2 }
  }
  const xs = [...new Set(graph.nodes.map((n) => centre(n).x))].sort((a, b) => a - b)
  const columns = xs.map((x) =>
    graph.nodes.filter((n) => centre(n).x === x).sort((a, b) => centre(a).y - centre(b).y),
  )
  const where = new Map<string, { c: number; j: number }>()
  columns.forEach((col, c) => col.forEach((n, j) => where.set(n.id, { c, j })))

  // where an item leaves or enters a part, from its top left
  const end = (id: string, itemId: string, direction: 'in' | 'out') => {
    const row = rows.get(id)
    const line = row?.lines.find((l) => l.itemId === itemId && l.direction === direction)
    return {
      dx: direction === 'in' ? 0 : (row?.bounds.x1 ?? FOUNDATION),
      dy: row && line ? lineY(line) - row.bounds.y0 : FOUNDATION / 2,
    }
  }
  const routes = graph.edges.flatMap((edge) => {
    const s = where.get(edge.source)
    const t = where.get(edge.target)
    if (!s || !t) return []
    const out = end(edge.source, edge.itemId, 'out')
    const into = end(edge.target, edge.itemId, 'in')
    // over or under the columns passed, if any, and its lane there
    return [{ edge, s, t, out, into, back: t.c <= s.c, under: false, lane: null as number | null }]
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

  // connections passing columns run over or under them all, whichever is nearer their ends
  // on a draft, in lanes the longest outermost: none climbs through the lane of one it lies
  // inside. Lanes are taken by the channels they cross.
  // ponytail: sides and lanes by these local rules; choosing them together to cut
  // crossings is left for later
  const draft = stack(() => FOUNDATION, 0)
  const deep = Math.max(0, ...draft.map((col) => col.bottom))
  const passing = routes
    .filter((r) => !r.back && r.t.c - r.s.c > 1)
    .sort((a, b) => b.t.c - b.s.c - (a.t.c - a.s.c))
  const taken = (n: number) => Array.from({ length: n }, () => new Set<number>())
  const sides = { over: taken(columns.length + 1), under: taken(columns.length + 1) }
  for (const r of passing) {
    const from = (draft[r.s.c]?.parts[r.s.j] ?? 0) + r.out.dy
    const to = (draft[r.t.c]?.parts[r.t.j] ?? 0) + r.into.dy
    r.under = from + to > deep
    const crossed = sides[r.under ? 'under' : 'over'].slice(r.s.c + 1, r.t.c + 1)
    let lane = 0
    while (crossed.some((lanes) => lanes.has(lane))) lane++
    for (const lanes of crossed) lanes.add(lane)
    r.lane = lane
  }
  const lanes = (rs: typeof passing) => Math.max(0, ...rs.map((r) => (r.lane ?? 0) + 1))
  const over = (c: number) => lanes(passing.filter((r) => !r.under && r.s.c < c && c < r.t.c))
  const below = room(lanes(passing.filter((r) => r.under)), 0)

  // connections running back share a band above all columns, in lanes by the channels
  // they come up and go down in
  const backs = routes.filter((r) => r.back)
  const band = packLanes(backs.map((r) => ({ lo: r.t.c, hi: r.s.c + 1 })))
  const bandHeight = room(band.count, 0)
  // above each column's first part room for the lanes over it; between parts a foundation
  const placed = stack((c, j) => (j ? FOUNDATION : room(over(c), 0)), bandHeight)
  const bottom = Math.max(bandHeight, ...placed.map((col) => col.bottom))
  const partY = (p: { c: number; j: number }) => placed[p.c]?.parts[p.j] ?? 0

  // each route's runs along channel lanes, channel k lying before column k; one level
  // with where it goes runs straight across
  const runs = routes.map((r) => {
    const from = partY(r.s) + r.out.dy
    const to = partY(r.t) + r.into.dy
    const y = r.back
      ? bandHeight - LANE * ((band.lane[backs.indexOf(r)] ?? 0) + 1)
      : r.lane === null
        ? null
        : r.under
          ? bottom + below - LANE * (r.lane + 1)
          : bandHeight + LANE * (r.lane + 1)
    const legs =
      y === null
        ? [{ k: r.s.c + 1, from, to }]
        : [
            { k: r.s.c + 1, from, to: y },
            { k: r.t.c, from: y, to },
          ]
    return legs.filter((run) => run.from !== run.to)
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
      width += Math.max(...col.map((n) => size(n).width))
    }
  })

  const parts = columns.flatMap((col, c) =>
    col.map((node, j): Part => ({
      node,
      row: rows.get(node.id) ?? null,
      x: columnX[c] ?? 0,
      y: placed[c]?.parts[j] ?? 0,
      ...size(node),
    })),
  )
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
    belts,
    crossings: crossings(belts),
    width,
    height: bottom + below,
  }
}

/** Where a belt running across passes another's lane: strictly inside both stretches. */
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
  return across.flatMap((h) =>
    along.flatMap((v) =>
      h.edge !== v.edge && inside(v.p.x, h.p.x, h.q.x) && inside(h.p.y, v.p.y, v.q.y)
        ? [{ x: v.p.x, y: h.p.y, over: h.edge, under: v.edge }]
        : [],
    ),
  )
}
