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
/**
 * A connection between parts, as the points it runs through, cm, and the level of each
 * stretch between them (`levels[i]` from `points[i]` to `points[i + 1]`): 0 on the floor,
 * each one `STACK` higher.
 */
export type Belt = { edge: ChainEdge; points: Point[]; levels: number[] }
/** Where two belts on one level cross: one has to go over the other, here the one running across. */
export type Crossing = Point & { over: ChainEdge; under: ChainEdge }
/** A splitter (or a pipe junction) on a trunk where a belt turns off, or a merger, on the trunk's level. */
export type Joint = Point & { itemId: string; split: boolean; level: number }
/** A lift: at a row's edge, or where a belt turns onto a band over the columns or off it. */
export type Lift = Point & { itemId: string; low: number; high: number }
export type Factory = {
  parts: Part[]
  /** The columns that hold parts, left to right, cm. */
  columns: { column: number; x: number; width: number }[]
  belts: Belt[]
  joints: Joint[]
  lifts: Lift[]
  crossings: Crossing[]
  width: number
  height: number
}

/** Belts and pipes run in lanes this far apart, cm: three to a foundation, 2, 4 and 6 m into it. */
export const LANE = 200
/** Levels are this far apart, cm: a stackable pole's or pipeline support's step. */
export const STACK = 200
/** Levels 0 to 4, tried in this order: belts stack 3 high where they can, 5 at most. */
const LEVELS = [0, 1, 2, 3, 4]
/** Half a splitter's or merger's 4 m box, cm: the lanes beside one stay clear this far from it. */
const JOINT = 200
/** Rounds of choosing levels again with the crossings the last left. */
const ROUNDS = 6

/** A connection's parts: from its row edge to a band over or under columns, the band, from it on. */
type Part3 = 0 | 1 | 2
/** A straight stretch of belt on one level, `by` the part of a connection it belongs to. */
type Stretch<T> = { edge: ChainEdge; level: number; by: T; p: Point; q: Point }

/** Lane `k`'s distance from the edge of its channel or band. */
const laneAt = (k: number) => Math.floor(k / 3) * FOUNDATION + ((k % 3) + 1) * LANE
/** Whole foundations holding `n` lanes, at least `least`. */
const room = (n: number, least: number) => Math.max(least, Math.ceil(n / 3) * FOUNDATION)
/** Whether `a` comes before `b`, compared value by value. */
const less = (a: number[], b: number[]) => {
  const i = a.findIndex((v, k) => v !== b[k])
  return i >= 0 && (a[i] ?? 0) < (b[i] ?? 0)
}

/**
 * A level for each of `crossed`'s keys, given which others it would cross on one level. One
 * at a time, the one whose placed neighbours already take the most levels (then the most
 * crossed) takes the level where it crosses fewest of them (DSatur, capped at the 5 levels).
 * When even: up to 2 before 3 and 4; the level of one placed that it goes `with` (saving a
 * lift); the lowest.
 */
export function chooseLevels<T>(
  crossed: Map<T, Set<T>>,
  withs: (t: T) => T[] = () => [],
): Map<T, number> {
  const level = new Map<T, number>()
  const placed = (ts: Iterable<T>) => [...ts].filter((q) => level.has(q))
  const left = new Set(crossed.keys())
  while (left.size) {
    let next: T | undefined
    let most = [-1, -1]
    for (const r of left) {
      const near = placed(crossed.get(r) ?? [])
      const key = [new Set(near.map((q) => level.get(q))).size, crossed.get(r)?.size ?? 0]
      if (less(most, key)) [next, most] = [r, key]
    }
    if (next === undefined) break
    const t = next
    const near = placed(crossed.get(t) ?? [])
    const mates = placed(withs(t)).map((q) => level.get(q))
    const key = (l: number) => [
      near.filter((q) => level.get(q) === l).length,
      l > 2 ? 1 : 0,
      mates.length && !mates.includes(l) ? 1 : 0,
      l,
    ]
    level.set(
      t,
      LEVELS.reduce((best, l) => (less(key(l), key(best)) ? l : best)),
    )
    left.delete(t)
  }
  return level
}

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
  /** Levels chosen once, not again for the crossings left: for a preview while a part is dragged. */
  quick?: boolean
}

/**
 * The chain's rows on one floor. A column per stage, its parts left-aligned and stacked in
 * dagre's order a foundation apart, and channels between the columns. A connection leaves
 * its row's line to the right and enters its target's line at the column's left edge, along
 * a lane in the channel between; one passing columns climbs or drops to lanes over or under
 * them all, one running back to a band above everything. Each connection keeps one level
 * between its row edges, chosen so that belts on one level don't cross; lanes are packed
 * level by level. `rows` by node id; nodes without one get a marker. A part moved by hand
 * goes in its column (the last, if there are fewer now) by its rank; ids not in the chain
 * are passed over.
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
    // over or under the columns passed, if any, its lane there, and its parts' levels
    const back = t.c <= s.c
    const levels: [number, number, number] = [0, 0, 0]
    return [{ edge, s, t, out, into, split, merge, back, under: false, lane: 0, levels }]
  })
  type Route = (typeof routes)[number]
  /** `xs` by their `level`, from 0. */
  const byLevel = <T>(xs: T[], level: (x: T) => number) =>
    LEVELS.map((l) => xs.filter((x) => level(x) === l))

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
  const backs = routes.filter((r) => r.back)
  // a connection over or under columns, or running back, has three parts that each keep a
  // level: from its row edge up the first channel, the band, and down the last channel to
  // its row edge. Any other has one.
  const banded = (r: Route) => r.back || passes.has(r)
  const level = (r: Route, part: Part3) => r.levels[banded(r) ? part : 0]
  type Piece = { r: Route; part: Part3 }
  const pieces = new Map(
    routes.map((r) => {
      const ps = ([0, 1, 2] as const).map((part): Piece => ({ r, part }))
      return [r, ps] as const
    }),
  )
  const piece = (r: Route, part: Part3) => pieces.get(r)?.[banded(r) ? part : 0] ?? { r, part }
  // where belts cross on one level: the pieces they cross in, from the last floor built
  let pairs: [Piece, Piece][] = []

  /** The floor with each part of each connection on the level it has now. */
  function build(): Factory {
    // connections running back share a band above all columns, in lanes by the channels
    // they come up and go down in
    let backLanes = 0
    for (const on of byLevel(backs, (r) => level(r, 1))) {
      const band = packLanes(on.map((r) => ({ lo: r.t.c, hi: r.s.c + 1 })))
      on.forEach((r, i) => (r.lane = band.lane[i] ?? 0))
      backLanes = Math.max(backLanes, band.count)
    }
    const bandHeight = room(backLanes, 0)
    // lanes over or under, the longest outermost: none climbs through the lane of one it
    // lies inside. Lanes are taken by the channels they cross, on each level.
    const taken = () => Array.from({ length: columns.length + 1 }, () => new Set<number>())
    const sides = LEVELS.map(() => ({ over: taken(), under: taken() }))
    for (const r of passing) {
      const side = sides[level(r, 1)]?.[r.under ? 'under' : 'over']
      const crossed = side?.slice(r.s.c + 1, r.t.c + 1) ?? []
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
        ? bandHeight - laneAt(r.lane)
        : !passes.has(r)
          ? null
          : r.under
            ? bottom + below - laneAt(r.lane)
            : bandHeight + laneAt(r.lane)
      const legs = (
        y === null
          ? [{ k: r.s.c + 1, from, to, part: 0 as Part3 }]
          : [
              { k: r.s.c + 1, from, to: y, part: 0 as Part3 },
              { k: r.t.c, from: y, to, part: 2 as Part3 },
            ]
      ).filter((run) => run.from !== run.to)
      return legs.map((run, i) => ({
        ...run,
        level: level(r, run.part),
        joints: [
          ...(r.split && i === 0 ? [run.from] : []),
          ...(r.merge && i === legs.length - 1 ? [run.to] : []),
        ],
      }))
    })
    // each level's runs in a channel take its lanes from the left: runs on other levels
    // stack over or under them
    const channels = Array.from({ length: columns.length + 1 }, (_, k) => {
      const lane = new Map<(typeof runs)[number][number], number>()
      let count = 0
      const here = runs.flatMap((rs) => rs.filter((run) => run.k === k))
      for (const on of byLevel(here, (run) => run.level)) {
        const packed = channelLanes(on)
        on.forEach((run, i) => lane.set(run, packed.lane[i] ?? 0))
        count = Math.max(count, packed.count)
      }
      const inner = k > 0 && k < columns.length
      return { lane, width: room(count, inner ? 2 * FOUNDATION : 0) }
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
    // the stretch to a run's lane is the band's after the first run; each lane on its run's part
    const stretches: Stretch<Piece>[] = []
    const belts = routes.map((r, i): Belt => {
      const points = [{ x: (columnX[r.s.c] ?? 0) + r.out.dx, y: partY(r.s) + r.out.dy }]
      const levels: number[] = []
      const to = (q: Point, part: Part3) => {
        const p = points.at(-1)
        if (p) stretches.push({ edge: r.edge, level: level(r, part), by: piece(r, part), p, q })
        points.push(q)
        levels.push(level(r, part))
      }
      const legs = runs[i] ?? []
      legs.forEach((run, j) => {
        const x = (channelX[run.k] ?? 0) + laneAt(channels[run.k]?.lane.get(run) ?? 0)
        to({ x, y: run.from }, j ? 1 : 0)
        to({ x, y: run.to }, run.part)
      })
      to(
        { x: (columnX[r.t.c] ?? 0) + r.into.dx, y: partY(r.t) + r.into.dy },
        legs.at(-1)?.part ?? 0,
      )
      return { edge: r.edge, points, levels }
    })
    const found = crossings(stretches)
    pairs = found.map((c) => [c.a, c.b])
    return {
      parts,
      columns: shown,
      belts,
      joints: joints(belts),
      lifts: lifts(belts),
      crossings: [...new Map(found.map((c) => [`${c.x},${c.y},${c.level}`, c])).values()].map(
        ({ x, y, over, under }) => ({ x, y, over, under }),
      ),
      width,
      height: bottom + below,
    }
  }

  // every connection on the floor first: where they cross gives each part its level. Lanes
  // packed level by level cross differently, so the crossings left are added and levels
  // chosen again, a few rounds. Kept: the floor with fewest crossings, then the lowest
  // stacks, the smallest floor, the fewest lifts.
  // ponytail: levels spread to balance lanes made the floor no smaller (2026-12-04)
  const used = (r: Route) => (pieces.get(r) ?? []).slice(0, banded(r) ? 3 : 1)
  const crossed = new Map(routes.flatMap(used).map((p) => [p, new Set<Piece>()]))
  const highest = (f: Factory) => Math.max(0, ...f.belts.flatMap((b) => b.levels))
  const score = (f: Factory) => [f.crossings.length, highest(f), f.width * f.height, f.lifts.length]
  let best: Factory | null = null
  const rounds = quick ? 1 : ROUNDS
  for (let round = 0; round <= rounds; round++) {
    const f = build()
    if (!best || less(score(f), score(best))) best = f
    if (!f.crossings.length || round === rounds) break
    for (const [a, b] of pairs) {
      crossed.get(a)?.add(b)
      crossed.get(b)?.add(a)
    }
    for (const [p, l] of chooseLevels(crossed, (q) => used(q.r))) p.r.levels[p.part] = l
  }
  return best ?? build()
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
 * The splitters and mergers on the trunks: belts leaving one line for the same item on one
 * level turn off its trunk there at their lanes, a splitter at each but the farthest, where
 * the trunk itself turns; belts entering one line join its trunk, a merger at each but the
 * first. A line with trunks on several levels splits (or merges) at its row edge, on the
 * floor, a splitter for each level but one.
 */
function joints(belts: Belt[]): Joint[] {
  type Trunk = { itemId: string; split: boolean; level: number; at: Point[] }
  const trunks = new Map<string, Trunk>()
  const ends = new Map<string, Omit<Joint, 'level'> & { levels: Set<number> }>()
  const add = (key: string, trunk: Omit<Trunk, 'at'>, at: Point | undefined, end: Point) => {
    const got = trunks.get(`${key}|${trunk.level}`) ?? { ...trunk, at: [] }
    if (at) got.at.push(at)
    trunks.set(`${key}|${trunk.level}`, got)
    const line = ends.get(key) ?? {
      ...end,
      itemId: trunk.itemId,
      split: trunk.split,
      levels: new Set(),
    }
    line.levels.add(trunk.level)
    ends.set(key, line)
  }
  for (const { edge, points, levels } of belts) {
    const { itemId } = edge
    const [first, last] = [points[0], points.at(-1)]
    if (!first || !last) continue
    const [out, into] = [levels[0] ?? 0, levels.at(-1) ?? 0]
    add(`out|${edge.source}|${itemId}`, { itemId, split: true, level: out }, points[1], first)
    add(`in|${edge.target}|${itemId}`, { itemId, split: false, level: into }, points.at(-2), last)
  }
  const onTrunks = [...trunks.values()].flatMap(({ at, ...trunk }) => {
    if (at.length < 2) return []
    const xs = at.map((p) => p.x)
    const end = trunk.split ? Math.max(...xs) : Math.min(...xs)
    return at.filter((p) => p.x !== end).map((p) => ({ ...p, ...trunk }))
  })
  const atEdges = [...ends.values()].flatMap(({ levels, ...joint }) =>
    Array.from({ length: levels.size - 1 }, () => ({ ...joint, level: 0 })),
  )
  return [...onTrunks, ...atEdges]
}

/**
 * The lifts: at a row edge where a belt starts or ends above the floor, and where it changes
 * level, turning onto a band or off it. Belts sharing a trunk share its lift.
 */
function lifts(belts: Belt[]): Lift[] {
  const found = new Map<string, Lift>()
  for (const { edge, points, levels } of belts) {
    const at = [0, ...levels, 0]
    points.forEach((p, i) => {
      const [a = 0, b = 0] = [at[i], at[i + 1]]
      const [low, high] = [Math.min(a, b), Math.max(a, b)]
      if (low !== high)
        found.set(`${p.x},${p.y},${low},${high}`, { ...p, itemId: edge.itemId, low, high })
    })
  }
  return [...found.values()]
}

/**
 * Where a belt running across passes another's lane on its level: strictly inside both
 * stretches, `a` the one across and `b` the other. Two running along one height on one
 * level, but for a trunk's, lie on top of each other: found halfway along. Belts sharing a
 * trunk are found crossing a lane there once each.
 */
function crossings<T>(stretches: Stretch<T>[]) {
  type Found = Crossing & { level: number; a: T; b: T }
  const across = stretches.filter((s) => s.p.y === s.q.y && s.p.x !== s.q.x)
  const along = stretches.filter((s) => s.p.x === s.q.x && s.p.y !== s.q.y)
  const inside = (v: number, a: number, b: number) => Math.min(a, b) < v && v < Math.max(a, b)
  const found: Found[] = []
  for (const h of across) {
    for (const v of along) {
      if (
        h.edge === v.edge ||
        h.level !== v.level ||
        !inside(v.p.x, h.p.x, h.q.x) ||
        !inside(h.p.y, v.p.y, v.q.y)
      ) {
        continue
      }
      found.push({
        x: v.p.x,
        y: h.p.y,
        level: h.level,
        over: h.edge,
        under: v.edge,
        a: h.by,
        b: v.by,
      })
    }
  }
  const heights = new Map<string, typeof across>()
  for (const h of across) {
    const key = `${h.p.y},${h.level}`
    heights.set(key, [...(heights.get(key) ?? []), h])
  }
  const trunk = (a: ChainEdge, b: ChainEdge) =>
    a.itemId === b.itemId && (a.source === b.source || a.target === b.target)
  for (const along of heights.values()) {
    along.forEach((h, i) => {
      for (const g of along.slice(i + 1)) {
        const lo = Math.max(Math.min(h.p.x, h.q.x), Math.min(g.p.x, g.q.x))
        const hi = Math.min(Math.max(h.p.x, h.q.x), Math.max(g.p.x, g.q.x))
        if (lo >= hi || h.edge === g.edge || trunk(h.edge, g.edge)) continue
        const [x, y] = [(lo + hi) / 2, h.p.y]
        found.push({ x, y, level: h.level, over: h.edge, under: g.edge, a: h.by, b: g.by })
      }
    })
  }
  return found
}
