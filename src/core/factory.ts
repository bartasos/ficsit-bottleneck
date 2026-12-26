/**
 * The factory floor: the chain's rows placed together stage by stage, with the belts and
 * pipes between them routed in lanes around the rows. Rules in docs/floor-plan.md.
 */
import { layoutGraph, type ChainEdge, type ChainGraph, type ChainNode, type Lines } from './graph'
import { CARRY, endsOf, FOUNDATION, type Row, type RowLine } from './layout'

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
  /** Turned 180° about its middle, with the hall it stands in (split.ts). */
  turned?: boolean
  /** Where belts meet its row's lines at the row's end (`endsOf`), across the row, cm. */
  ends?: Map<RowLine, number>
}
/**
 * A belt or pipe between parts, as the points it runs through, cm, and the level of each
 * stretch between them (`levels[i]` from `points[i]` to `points[i + 1]`): 0 on the floor,
 * the others as high as `heightOf` says. A connection that needs several (`edge.lines.count`) has one per
 * `line`, 0 up, each a level over the one before. `ends`: the levels of what it starts and
 * ends at, the floor if not given.
 */
export type Belt = {
  edge: ChainEdge
  line: number
  points: Point[]
  levels: number[]
  ends?: [number, number]
}
/** A belt's levels with those of its two ends around them: it has a lift wherever they change. */
export const allLevels = ({ levels, ends: [from, to] = [0, 0] }: Belt) => [from, ...levels, to]
/** The level nearest in height to a row's line: its belts' 0, 4, 8 and 12 m are 0, 1, 3 and 5. */
const levelOf = (line: RowLine | undefined) => {
  const up = (line?.z ?? CARRY) - CARRY
  return up < STACK ? 0 : Math.max(1, Math.round(up / STACK) - 1)
}
/** Where two belts on one level cross: one has to go over the other, here the one running across. */
export type Crossing = Point & { over: ChainEdge; under: ChainEdge; level: number }
/** A splitter (or a pipe junction) on a trunk where a belt turns off, or a merger, on the trunk's level. */
export type Joint = Point & { itemId: string; split: boolean; level: number }
/**
 * A lift: at a row's edge, or where a belt turns onto a band over the columns or off it; the
 * `lines` of the fastest belt through it.
 */
export type Lift = Point & { itemId: string; low: number; high: number; lines: Lines | null }
/** Where another belt runs through a lift, on a level between its ends or at one: `belt` on `level`. */
export type Clash = Lift & { belt: ChainEdge; level: number }
/**
 * Where a line's belts leave it (`split`) or enter it on several levels, one over another, at
 * its row edge: the level the line is `at`, and the `levels` they take there, low to high.
 */
export type Stack = Point & { itemId: string; split: boolean; at: number; levels: number[] }
export type Factory = {
  parts: Part[]
  /** The columns that hold parts, left to right, cm. */
  columns: { column: number; x: number; width: number }[]
  belts: Belt[]
  joints: Joint[]
  lifts: Lift[]
  stacks: Stack[]
  crossings: Crossing[]
  clashes: Clash[]
  width: number
  height: number
}

/** Belts and pipes run in lanes this far apart, cm: three to a foundation, 2, 4 and 6 m into it. */
export const LANE = 200
/** Levels over the first are this far apart, cm: a stackable pole's or support's step. */
export const STACK = 200
/** How high a level is, cm: the first over the floor 4 m, the least the game's lifts rise. */
export const heightOf = (level: number) => (level ? (level + 1) * STACK : 0)
/** Whether a lift from one level to another would be under 4 m, for one of `high` lines. */
const short = (l: number, m: number, high: number) =>
  Math.abs(l - m) === 1 && (high > 1 || Math.min(l, m) > 0)
/**
 * What limits a connection's levels: those of its two ends, if it rises on lifts, not as
 * pipe, and the lowest it may take.
 */
type Limits = { ends: number[]; lifts: boolean; least?: number }
/**
 * The levels `high` lines may stack up from within `limits`: with no lift under 4 m, and 5
 * high at most unless none is left.
 */
const levelsFor = (high: number, { ends, lifts, least = 0 }: Limits) => {
  const fits = (l: number) =>
    !lifts ||
    ends.every((e) => Array.from({ length: high }, (_, i) => l + i).every((m) => !short(e, m, 1)))
  const free = LEVELS.filter((l) => l >= least && l + high <= LEVELS.length && fits(l))
  return free.length ? free : [Math.max(0, ...ends) + 2]
}
/** Levels 0 to 4, tried in this order: belts stack 3 high where they can, 5 at most. */
const LEVELS = [0, 1, 2, 3, 4]
/** Half a splitter's or merger's 4 m box, cm: the lanes beside one stay clear this far from it. */
const JOINT = 200
/** Rounds of choosing levels again with the crossings the last left. */
const ROUNDS = 6

/** A connection's parts: from its row edge to a band over or under columns, the band, from it on. */
type Part3 = 0 | 1 | 2
/**
 * A straight stretch of a connection, its lines on the levels from `level` to `top`; `by` the
 * part of the connection it belongs to.
 */
type Stretch<T> = { edge: ChainEdge; level: number; top: number; by: T; p: Point; q: Point }
/**
 * A stack of a connection as drawn, its lowest line's levels, with the part of it each
 * stretch belongs to; `high` lines stacked, from line `first`.
 */
type Drawn<T> = Omit<Belt, 'line'> & { by: T[]; first: number; high: number }
/** A lift on a connection. */
type Spot = Point & { edge: ChainEdge; low: number; high: number }
/** Whether two connections share a trunk: the same item out of one line or into one. */
const trunk = (a: ChainEdge, b: ChainEdge) =>
  a.itemId === b.itemId && (a.source === b.source || a.target === b.target)
/** Whether levels `a` to `b` and `c` to `d` share one. */
const share = (a: number, b: number, c: number, d: number) => a <= d && c <= b
/**
 * The stacks a connection's lines take, how high each: its belts or pipes, 5 high at most,
 * side by side in as few stacks as that takes, evened out (6 lines: 3 and 3).
 */
export function heights(e: ChainEdge) {
  const n = Math.max(1, e.lines?.count ?? 1)
  const k = Math.ceil(n / LEVELS.length)
  return Array.from({ length: k }, (_, i) => Math.floor(n / k) + (i < n % k ? 1 : 0))
}
const stretchesOf = <T>(d: Drawn<T>): Stretch<T>[] =>
  d.levels.flatMap((level, k) => {
    const [p, q, by] = [d.points[k], d.points[k + 1], d.by[k]]
    const top = level + d.high - 1
    return p && q && by !== undefined ? [{ edge: d.edge, level, top, by, p, q }] : []
  })
/** A belt's lifts: where it changes level, and at a row edge where it is not on its line's. */
const liftsOf = (b: Belt): Spot[] => {
  const at = allLevels(b)
  return b.points.flatMap((p, k) => {
    const [l = 0, m = 0] = [at[k], at[k + 1]]
    return l === m ? [] : [{ ...p, edge: b.edge, low: Math.min(l, m), high: Math.max(l, m) }]
  })
}

/** Lane `k`'s distance from the edge of its channel or band. */
export const laneAt = (k: number) => Math.floor(k / 3) * FOUNDATION + ((k % 3) + 1) * LANE
/** Whole foundations holding `n` lanes, at least `least`. */
const room = (n: number, least: number) => Math.max(least, Math.ceil(n / 3) * FOUNDATION)
/** Whether `a` comes before `b`, compared value by value. */
const less = (a: number[], b: number[]) => {
  const i = a.findIndex((v, k) => v !== b[k])
  return i >= 0 && (a[i] ?? 0) < (b[i] ?? 0)
}

/**
 * Another connection `t` of a line at the same spot of a row edge, and whether the two would
 * stand in each other's way there on these levels, their lowest lines'.
 */
type Rival<T> = { t: T; meet: (own: number, other: number) => boolean }

/**
 * A level for each of `crossed`'s keys, given which others it would cross on one level. One
 * at a time, the one whose placed neighbours already take the most levels (then the most
 * crossed) takes the level where it crosses fewest of them (DSatur, capped at the 5 levels).
 * When even: up to 2 before 3 and 4; the level of one placed that it goes `with` (saving a
 * lift); the lowest. Never one a lift under 4 m from a level of those it goes `with`, or
 * from what it meets at its ends (`limits`; a pipe needs no lifts). One
 * `high` lines takes that many levels from the one it is given. Then
 * all that go `with` one another and took different levels take one, the one where they
 * cross fewest, if they cross no more there: a route on one level needs no lift between its
 * row edges. Standing in a rival's way (`rivals`) counts as a crossing.
 */
export function chooseLevels<T>(
  crossed: Map<T, Set<T>>,
  withs: (t: T) => T[] = () => [],
  high: (t: T) => number = () => 1,
  limits: (t: T) => Limits = () => ({ ends: [], lifts: false }),
  rivals: (t: T) => Rival<T>[] = () => [],
): Map<T, number> {
  const level = new Map<T, number>()
  const placed = (ts: Iterable<T>) => [...ts].filter((q) => level.has(q))
  const top = (q: T) => (level.get(q) ?? 0) + high(q) - 1
  const inWay = (t: T, l: number) =>
    rivals(t).filter((r) => level.has(r.t) && r.meet(l, level.get(r.t) ?? 0)).length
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
    const h = high(t)
    const key = (l: number) => [
      near.filter((q) => share(l, l + h - 1, level.get(q) ?? 0, top(q))).length + inWay(t, l),
      l + h - 1 > 2 ? 1 : 0,
      mates.length && !mates.includes(l) ? 1 : 0,
      l,
    ]
    const fits = levelsFor(h, limits(t)).filter(
      (l) => !limits(t).lifts || !mates.some((m) => m !== undefined && short(l, m, h)),
    )
    level.set(
      t,
      fits.reduce((best, l) => (less(key(l), key(best)) ? l : best), fits[0] ?? 0),
    )
    left.delete(t)
  }
  // then a route whose parts took different levels, all on one where it crosses no more.
  // ponytail: dropped (2026-12-04): a part at a time where all can't (4 lifts fewer, a
  // crossing more); only where it saves a lift on its own (2, 0, 0 to 3 doesn't): 6 more
  for (const t of crossed.keys()) {
    const group = withs(t)
    if (new Set(group.map((q) => level.get(q))).size < 2) continue
    const hits = (q: T, l: number) =>
      inWay(q, l) +
      [...(crossed.get(q) ?? [])].filter(
        (o) => !group.includes(o) && share(l, l + high(q) - 1, level.get(o) ?? 0, top(o)),
      ).length
    const all = (l: number) => group.reduce((n, q) => n + hits(q, l), 0)
    const now = group.reduce((n, q) => n + hits(q, level.get(q) ?? 0), 0)
    const key = (l: number) => [all(l), l + high(t) - 1 > 2 ? 1 : 0, l]
    const [first, ...rest] = levelsFor(high(t), limits(t)).filter((l) =>
      group.every((q) => levelsFor(high(q), limits(q)).includes(l)),
    )
    if (first === undefined) continue
    const best = rest.reduce((b, l) => (less(key(l), key(b)) ? l : b), first)
    if (all(best) <= now) for (const q of group) level.set(q, best)
  }
  return level
}

type Run = { from: number; to: number; joints: number[] }

/**
 * Lanes across a channel for runs that come in from its left at `from` and leave to its
 * right at `to`. Two going the same way whose spans overlap cross twice, once or not at all
 * by which is left: going down, the one starting lower goes left (from the same start, the
 * one ending lower); going up, the one starting higher (or ending higher). One down and one
 * up cross once either way. A run with a splitter or merger at `joints` keeps the lanes
 * beside it free of runs that come near it. `held`: runs already in their `lane`, stacked
 * up from a level below.
 */
function channelLanes(runs: Run[], held: (Run & { lane: number })[] = []) {
  type Span = { lo: number; hi: number; joints: number[] }
  const near = (s: Span, t: Span) => s.joints.some((y) => t.lo - JOINT < y && y < t.hi + JOINT)
  const span = (r: Run) => {
    const down = r.to > r.from
    const [lo, hi] = down ? [r.from, r.to] : [r.to, r.from]
    const [a, b] = down ? [-r.from, -r.to] : [r.from, r.to]
    return { lo, hi, joints: r.joints, up: down ? 0 : 1, a, b }
  }
  const lane: number[] = []
  const placed: (Span & { lane: number })[] = held.map((r) => ({ ...span(r), lane: r.lane }))
  const order = runs
    .map((r, i) => ({ i, ...span(r) }))
    .sort((p, q) => p.up - q.up || p.a - q.a || p.b - q.b)
  for (const r of order) {
    const gap = (q: Span) => (near(r, q) || near(q, r) ? 2 : q.lo <= r.hi && r.lo <= q.hi ? 1 : 0)
    const k = Math.max(0, ...placed.map((q) => (gap(q) ? q.lane + gap(q) : 0)))
    lane[r.i] = k
    placed.push({ ...r, lane: k })
  }
  return { lane, count: Math.max(-1, ...placed.map((q) => q.lane)) + 1 }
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
  { floor = null, stages = floorStages(graph, rows), quick = false }: FloorOptions = {},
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
      dy: row && line ? line.y - row.bounds.y0 : (FOUNDATION * (i + 1)) / (flows.length + 1),
      level: levelOf(line),
      line: line ?? null,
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
    // a route per stack, `high` lines from line `first`: over or under the columns passed,
    // if any, its lane there, and its parts' levels
    const back = t.c <= s.c
    const route = { edge, s, t, out, into, split, merge, back, under: false, lane: 0 }
    const highs = heights(edge)
    // a pipe rises as pipe, by as little as it takes
    const limits: Limits = { ends: [out.level, into.level], lifts: edge.lines?.kind !== 'pipe' }
    return highs.map((high, i) => {
      const [low = 0] = levelsFor(high, limits)
      const levels: [number, number, number] = [low, low, low]
      return { ...route, first: highs.slice(0, i).reduce((n, h) => n + h, 0), high, levels, limits }
    })
  })
  type Route = (typeof routes)[number]
  /** The levels a part of a connection takes, its lines stacked from its own. */
  const stacked = (r: Route, part: Part3) =>
    Array.from({ length: r.high }, (_, i) => level(r, part) + i)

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
  // each line's connections, by the part that meets it
  type User = { r: Route; part: Part3 }
  const users = new Map<RowLine, User[]>()
  for (const r of routes) {
    if (r.out.line) users.set(r.out.line, [...(users.get(r.out.line) ?? []), { r, part: 0 }])
    const part = banded(r) ? 2 : 0
    if (r.into.line) users.set(r.into.line, [...(users.get(r.into.line) ?? []), { r, part }])
  }
  const climbs = (of: User[], { z }: RowLine) => {
    const at = of.flatMap(({ r, part }) => [level(r, part), level(r, part) + r.high - 1])
    const zs = at.map((l) => heightOf(l) + CARRY)
    return { low: Math.min(z, ...zs), high: Math.max(z, ...zs) }
  }
  // two lines at one spot of a row edge get apart (`endsOf`) unless the upper one's belts
  // come down there and the lower one's go up
  const rivals = new Map<Piece, Rival<Piece>[]>()
  // the level of the line a part meets, where it runs over another at that spot
  const least = new Map<Piece, number>()
  for (const { lines } of rows.values())
    for (const low of lines)
      for (const up of lines) {
        if (low.direction !== up.direction || low.z >= up.z) continue
        if (Math.abs(low.y - up.y) >= LANE) continue
        const [a, b] = [levelOf(low), levelOf(up)]
        for (const u of users.get(low) ?? [])
          for (const v of users.get(up) ?? []) {
            const [p, q] = [piece(u.r, u.part), piece(v.r, v.part)]
            const both = (l: number, m: number) => l + u.r.high - 1 > a && m < b
            least.set(q, Math.max(b, least.get(q) ?? 0))
            rivals.set(p, [...(rivals.get(p) ?? []), { t: q, meet: both }])
            rivals.set(q, [...(rivals.get(q) ?? []), { t: p, meet: (m, l) => both(l, m) }])
          }
      }
  // where belts cross on one level: the pieces they cross in, from the last floor built
  let pairs: [Piece, Piece][] = []

  /** The floor with each part of each connection on the level it has now; `slide`: lifts moved. */
  function build(slide: boolean): Factory {
    const rowEnds = new Map(
      [...rows].map(([id, row]) => [id, endsOf(row, (l) => climbs(users.get(l) ?? [], l))]),
    )
    const meet = (node: string, end: Route['out']) => {
      const row = rows.get(node)
      const y = end.line && rowEnds.get(node)?.get(end.line)
      if (row && y !== null && y !== undefined) end.dy = y - row.bounds.y0
    }
    for (const r of routes) {
      meet(r.edge.source, r.out)
      meet(r.edge.target, r.into)
    }
    // 0 to 4, or higher where a stack from a row's upper line finds no room in them
    const highest = Math.max(
      LEVELS.length - 1,
      ...routes.flatMap((r) => r.levels.map((l) => l + r.high - 1)),
    )
    const floors = Array.from({ length: highest + 1 }, (_, l) => l)
    // lanes are taken by the channels a band crosses, on each level its lines take: the
    // first lane free in all of them
    const taken = () => Array.from({ length: columns.length + 2 }, () => new Set<number>())
    const take = (cells: Set<number>[]) => {
      let lane = 0
      while (cells.some((lanes) => lanes.has(lane))) lane++
      for (const lanes of cells) lanes.add(lane)
      return lane
    }
    // connections running back share a band above all columns, in lanes by the channels
    // they come up and go down in, from the leftmost; bands that touch a channel don't
    // share a lane
    const back = floors.map(taken)
    for (const r of [...backs].sort((a, b) => a.t.c - b.t.c)) {
      r.lane = take(stacked(r, 1).flatMap((l) => back[l]?.slice(r.t.c, r.s.c + 2) ?? []))
    }
    const bandHeight = room(Math.max(0, ...backs.map((r) => r.lane + 1)), 0)
    // lanes over or under, the longest outermost: none climbs through the lane of one it
    // lies inside
    const sides = floors.map(() => ({ over: taken(), under: taken() }))
    for (const r of passing) {
      const side = (l: number) => sides[l]?.[r.under ? 'under' : 'over'] ?? []
      r.lane = take(stacked(r, 1).flatMap((l) => side(l).slice(r.s.c + 1, r.t.c + 1)))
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
        top: level(r, run.part) + r.high - 1,
        joints: [
          ...(r.split && i === 0 ? [run.from] : []),
          ...(r.merge && i === legs.length - 1 ? [run.to] : []),
        ],
      }))
    })
    // each level's runs in a channel take its lanes from the left, around the runs held in
    // a lane from a level below, whose lines stack up through this one: runs on other
    // levels stack over or under them
    const channels = Array.from({ length: columns.length + 1 }, (_, k) => {
      const lane = new Map<(typeof runs)[number][number], number>()
      let count = 0
      const here = runs.flatMap((rs) => rs.filter((run) => run.k === k))
      for (const l of floors) {
        const on = here.filter((run) => run.level === l)
        const held = here
          .filter((run) => run.level < l && l <= run.top)
          .map((run) => ({ ...run, lane: lane.get(run) ?? 0 }))
        const packed = channelLanes(on, held)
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
        ends: rowEnds.get(node.id),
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
    const drawn = routes.map((r, i): Drawn<Piece> => {
      const points = [{ x: (columnX[r.s.c] ?? 0) + r.out.dx, y: partY(r.s) + r.out.dy }]
      const levels: number[] = []
      const by: Piece[] = []
      const to = (q: Point, part: Part3) => {
        points.push(q)
        levels.push(level(r, part))
        by.push(piece(r, part))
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
      const ends: [number, number] = [r.out.level, r.into.level]
      return { edge: r.edge, first: r.first, points, levels, by, high: r.high, ends }
    })
    if (slide) slideLifts(drawn)
    // each line of a stack a level over the one before
    const belts = drawn.flatMap(({ edge, first, points, levels, high, ends }) =>
      Array.from({ length: high }, (_, line): Belt => ({
        edge,
        line: first + line,
        points,
        levels: levels.map((l) => l + line),
        ends,
      })),
    )
    const stretches = drawn.flatMap(stretchesOf)
    const found = crossings(stretches)
    const clashed = clashes(belts.flatMap(liftsOf), stretches)
    pairs = found.map((c) => [c.a, c.b])
    return {
      parts,
      columns: shown,
      belts,
      joints: joints(belts),
      lifts: lifts(belts),
      stacks: stacks(belts),
      crossings: [...new Map(found.map((c) => [`${c.x},${c.y},${c.level}`, c])).values()].map(
        ({ x, y, over, under, level }) => ({ x, y, over, under, level }),
      ),
      clashes: [
        ...new Map(clashed.map((c) => [`${c.x},${c.y},${c.belt.id},${c.level}`, c])).values(),
      ].map(({ x, y, edge, low, high, belt, level }) => ({
        x,
        y,
        itemId: edge.itemId,
        low,
        high,
        lines: edge.lines,
        belt,
        level,
      })),
      width,
      height: bottom + below,
    }
  }

  // every connection on the floor first: where they cross gives each part its level. Lanes
  // packed level by level cross differently, so the crossings left are added and levels
  // chosen again, a few rounds. Kept: the levels with fewest crossings and clashes, then the lowest
  // stacks, the smallest floor, the fewest lifts; built once more with lifts moved out of
  // belts' way. Tried first with no belt below its line where another line runs under it at
  // the row edge, then with any level: that crosses less on a big floor. Moving lifts in every round sends the rounds elsewhere, to more of both.
  // ponytail: levels spread to balance lanes made the floor no smaller (2026-12-04)
  const used = (r: Route) => (pieces.get(r) ?? []).slice(0, banded(r) ? 3 : 1)
  const crossed = new Map(routes.flatMap(used).map((p) => [p, new Set<Piece>()]))
  const highest = (f: Factory) => Math.max(0, ...f.belts.flatMap((b) => b.levels))
  const score = (f: Factory) => [
    f.crossings.length + f.clashes.length,
    highest(f),
    f.width * f.height,
    f.lifts.length,
  ]
  let best: { score: number[]; levels: number[][] } | null = null
  const rounds = quick ? 1 : ROUNDS
  const start = routes.map((r) => [...r.levels])
  for (const high of [true, false]) {
    if (best && !best.score[0]) break
    const limits = ({ r, part }: Piece): Limits => ({
      ...r.limits,
      least: (high && least.get(piece(r, part))) || 0,
    })
    routes.forEach((r, i) => r.levels.splice(0, 3, ...(start[i] ?? [])))
    for (const p of routes.flatMap(used)) {
      crossed.get(p)?.clear()
      const [low = 0] = levelsFor(p.r.high, limits(p))
      p.r.levels[p.part] = low
    }
    for (let round = 0; round <= rounds; round++) {
      const f = build(false)
      if (!best || less(score(f), best.score))
        best = { score: score(f), levels: routes.map((r) => [...r.levels]) }
      if (!pairs.length || round === rounds) break
      for (const [a, b] of pairs) {
        crossed.get(a)?.add(b)
        crossed.get(b)?.add(a)
      }
      const levels = chooseLevels(
        crossed,
        (q) => used(q.r),
        (q) => q.r.high,
        limits,
        (q) => rivals.get(q) ?? [],
      )
      for (const [p, l] of levels) p.r.levels[p.part] = l
    }
  }
  routes.forEach((r, i) => r.levels.splice(0, 3, ...(best?.levels[i] ?? r.levels)))
  return build(true)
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

/** The point of the segment from `p` to `q` nearest to `a`. */
function nearest(a: Point, p: Point, q: Point): Point {
  const [dx, dy] = [q.x - p.x, q.y - p.y]
  const t = ((a.x - p.x) * dx + (a.y - p.y) * dy) / (dx * dx + dy * dy || 1)
  const s = Math.max(0, Math.min(1, t))
  return { x: p.x + s * dx, y: p.y + s * dy }
}
const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)

/**
 * The belts of `belt`'s item that run on `level` where `belt` runs nearest to `at`, itself
 * among them: where several merge into a line or split off it, the trunk they share.
 */
export function beltsAt(belts: Belt[], belt: Belt, level: number, at: Point): Belt[] {
  const stretches = (b: Belt) =>
    b.levels.flatMap((l, k) => {
      const [p, q] = [b.points[k], b.points[k + 1]]
      return l === level && p && q ? [[p, q] as const] : []
    })
  const on = stretches(belt)
    .map(([p, q]) => nearest(at, p, q))
    .reduce<Point | null>((best, p) => (!best || gap(at, p) < gap(at, best) ? p : best), null)
  if (!on) return [belt]
  return belts.filter(
    (b) =>
      b.edge.itemId === belt.edge.itemId &&
      stretches(b).some(([p, q]) => gap(on, nearest(on, p, q)) < 1),
  )
}

/**
 * The splitters and mergers on the trunks: belts leaving one line for the same item on one
 * level turn off its trunk there at their lanes, a splitter at each but the farthest, where
 * the trunk itself turns; belts entering one line join its trunk, a merger at each but the
 * first. A line with trunks on several levels splits (or merges) at its row edge, on its own
 * level, a splitter for each level but one. A connection's stacks side by side need none
 * between them: one spot each.
 */
function joints(belts: Belt[]): Joint[] {
  type Trunk = { itemId: string; split: boolean; level: number; at: Point[] }
  const trunks = new Map<string, Trunk>()
  const seen = new Set<string>()
  const add = (key: string, edge: ChainEdge, trunk: Omit<Trunk, 'at'>, at?: Point) => {
    const got = trunks.get(key) ?? { ...trunk, at: [] }
    if (at && !seen.has(`${key}|${edge.id}`)) got.at.push(at)
    seen.add(`${key}|${edge.id}`)
    trunks.set(key, got)
  }
  for (const { edge, points, levels } of belts) {
    const { itemId } = edge
    const [out, into] = [levels[0] ?? 0, levels.at(-1) ?? 0]
    const [o, i] = [`out|${edge.source}|${itemId}|${out}`, `in|${edge.target}|${itemId}|${into}`]
    add(o, edge, { itemId, split: true, level: out }, points[1])
    add(i, edge, { itemId, split: false, level: into }, points.at(-2))
  }
  const onTrunks = [...trunks.values()].flatMap(({ at, ...trunk }) => {
    if (at.length < 2) return []
    const xs = at.map((p) => p.x)
    const end = trunk.split ? Math.max(...xs) : Math.min(...xs)
    return at.filter((p) => p.x !== end).map((p) => ({ ...p, ...trunk }))
  })
  const atEdges = stacks(belts).flatMap(({ levels, at, ...joint }) =>
    Array.from({ length: levels.length - 1 }, () => ({ ...joint, level: at })),
  )
  return [...onTrunks, ...atEdges]
}

/** Each line's belts that leave or enter it on more than one level. */
function stacks(belts: Belt[]): Stack[] {
  const found = new Map<string, Stack>()
  const add = (
    key: string,
    at: Point | undefined,
    level: number,
    stack: Omit<Stack, 'x' | 'y'>,
  ) => {
    if (!at) return
    const got = found.get(key) ?? { ...at, ...stack }
    if (!got.levels.includes(level)) got.levels.push(level)
    found.set(key, got)
  }
  for (const { edge, points, levels, ends: [from, to] = [0, 0] } of belts) {
    const { itemId } = edge
    const [out, into] = [levels[0] ?? 0, levels.at(-1) ?? 0]
    const [leave, enter] = [
      { itemId, split: true, at: from, levels: [] },
      { itemId, split: false, at: to, levels: [] },
    ]
    add(`out|${edge.source}|${itemId}`, points[0], out, leave)
    add(`in|${edge.target}|${itemId}`, points.at(-1), into, enter)
  }
  return [...found.values()]
    .filter((s) => s.levels.length > 1)
    .map((s) => ({ ...s, levels: s.levels.sort((a, b) => a - b) }))
}

/**
 * Where another connection's belt runs through a lift's spot on a level from its bottom to
 * its top: `by` the part of it there. Belts of the lift's own line join it there instead.
 */
function clashes<T>(spots: Spot[], stretches: Stretch<T>[]) {
  const within = (v: number, a: number, b: number) => Math.min(a, b) <= v && v <= Math.max(a, b)
  const through = (s: Stretch<T>, p: Point) =>
    s.p.x === s.q.x
      ? s.p.x === p.x && within(p.y, s.p.y, s.q.y)
      : s.p.y === p.y && within(p.x, s.p.x, s.q.x)
  return spots.flatMap((spot) =>
    stretches
      .filter(
        (s) =>
          share(spot.low, spot.high, s.level, s.top) &&
          s.edge !== spot.edge &&
          !trunk(s.edge, spot.edge) &&
          through(s, spot),
      )
      .map((s) => ({ ...spot, belt: s.edge, level: Math.max(spot.low, s.level), by: s.by })),
  )
}

/**
 * The lifts: at a row edge where a belt is not on its line's level, and where it changes
 * level, turning onto a band or off it. Belts sharing a trunk share its lift; a connection's
 * stacks side by side have one each.
 */
function lifts(belts: Belt[]): Lift[] {
  const found = new Map<string, Lift>()
  const times = new Map<string, number>()
  for (const { x, y, edge, low, high } of belts.flatMap(liftsOf)) {
    const at = `${edge.itemId}|${x},${y},${low},${high}`
    const n = times.get(`${at}|${edge.id}`) ?? 0
    times.set(`${at}|${edge.id}`, n + 1)
    const key = `${at}|${n}`
    const mk = found.get(key)?.lines?.mk ?? 0
    if ((edge.lines?.mk ?? 1) > mk)
      found.set(key, { x, y, itemId: edge.itemId, low, high, lines: edge.lines })
  }
  return [...found.values()]
}

/** Steps a lift at a band's end may move along its belt, cm, tried in turn. */
const SLIDES = [LANE, 2 * LANE, 3 * LANE, 4 * LANE]

/**
 * Lifts at a band's end that another belt runs through move a step or two along their own
 * belt, back or on, to a spot where none does; the stretch between takes the level beyond
 * the lift, and must not meet another belt on it. Never past the first or last turn, where
 * trunks turn off. Belts on different levels share lanes, so a band's end can lie in
 * another belt's lane or band.
 */
export function slideLifts<T>(drawn: Drawn<T>[]) {
  let stretches = drawn.flatMap(stretchesOf)
  // axis-aligned stretches meet where their boxes do
  const meets = (s: Stretch<T>, p: Point, q: Point) =>
    Math.min(s.p.x, s.q.x) <= Math.max(p.x, q.x) &&
    Math.min(p.x, q.x) <= Math.max(s.p.x, s.q.x) &&
    Math.min(s.p.y, s.q.y) <= Math.max(p.y, q.y) &&
    Math.min(p.y, q.y) <= Math.max(s.p.y, s.q.y)
  for (const d of drawn) {
    for (let k = 1; k < d.points.length - 1; k++) {
      const [a, b, at] = [d.levels[k - 1], d.levels[k], d.points[k]]
      if (a === undefined || b === undefined || a === b || !at) continue
      // its lines' lifts side by side stand as one, from the lowest's bottom to the top's top
      const lift = { edge: d.edge, low: Math.min(a, b), high: Math.max(a, b) + d.high - 1 }
      if (!clashes([{ ...at, ...lift }], stretches).length) continue
      for (const step of SLIDES.flatMap((s) => [-s, s])) {
        // back along the stretch before, or on along the one after; i: the new point's index
        const back = step < 0
        const [from, i] = [d.points[back ? k - 1 : k + 1], back ? k : k + 1]
        const [level, by] = back ? [b, d.by[k]] : [a, d.by[k - 1]]
        if (!from || by === undefined || i < 2 || i > d.points.length - 2) continue
        if (Math.abs(step) >= Math.abs(from.x - at.x) + Math.abs(from.y - at.y)) continue
        const m = {
          x: at.x + Math.sign(from.x - at.x) * Math.abs(step),
          y: at.y + Math.sign(from.y - at.y) * Math.abs(step),
        }
        const met = stretches.some(
          (s) =>
            share(level, level + d.high - 1, s.level, s.top) &&
            !trunk(s.edge, d.edge) &&
            meets(s, m, at),
        )
        if (met || clashes([{ ...m, ...lift }], stretches).length) continue
        d.points.splice(i, 0, m)
        d.levels.splice(k, 0, level)
        d.by.splice(k, 0, by)
        stretches = drawn.flatMap(stretchesOf)
        break
      }
    }
  }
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
        !share(h.level, h.top, v.level, v.top) ||
        !inside(v.p.x, h.p.x, h.q.x) ||
        !inside(h.p.y, v.p.y, v.q.y)
      ) {
        continue
      }
      found.push({
        x: v.p.x,
        y: h.p.y,
        level: Math.max(h.level, v.level),
        over: h.edge,
        under: v.edge,
        a: h.by,
        b: v.by,
      })
    }
  }
  const heights = new Map<number, typeof across>()
  for (const h of across) heights.set(h.p.y, [...(heights.get(h.p.y) ?? []), h])
  for (const along of heights.values()) {
    along.forEach((h, i) => {
      for (const g of along.slice(i + 1)) {
        const lo = Math.max(Math.min(h.p.x, h.q.x), Math.min(g.p.x, g.q.x))
        const hi = Math.min(Math.max(h.p.x, h.q.x), Math.max(g.p.x, g.q.x))
        if (lo >= hi || h.edge === g.edge || trunk(h.edge, g.edge)) continue
        if (!share(h.level, h.top, g.level, g.top)) continue
        const [x, y, level] = [(lo + hi) / 2, h.p.y, Math.max(h.level, g.level)]
        found.push({ x, y, level, over: h.edge, under: g.edge, a: h.by, b: g.by })
      }
    })
  }
  return found
}
