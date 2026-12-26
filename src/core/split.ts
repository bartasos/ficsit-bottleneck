/**
 * The chain split over several storeys and halls for a finished building: a floor of its own
 * (factory.ts) for each deck, and a spine hall beside the decks where belts and pipes run
 * between them. Rules in docs/building.md.
 */
import { random, solidsOf, STOREY, stretch, styleOf, type Random, type Solid } from './building'
import { factoryLayout, floorStages, laneAt, STACK, type Factory, type Part } from './factory'
import type { ChainEdge, ChainGraph, ChainNode, Lines } from './graph'
import { FOUNDATION, type Row } from './layout'
import type { Box } from './pack'

/** A rectangle in foundations, `x1` and `y1` not included. */
export type Rect = { x0: number; x1: number; y0: number; y1: number }
/** A recipe's place in the split: which hall, and which storey of it, 0 on the ground. */
export type Seat = { hall: number; storey: number }
export type Split = {
  solids: Solid[]
  /** Each storey's floor, cm from the ground, the last one's ceiling after them. */
  floors: number[]
  spine: Rect
  /** The halls, each in stretches of one height from the spine out: `storeys` high. */
  halls: (Rect & { hall: number; storeys: number })[]
  /** Foundations along the spine's back end where items come in or leave. */
  docks: number[]
  seats: Map<string, Seat>
  /** Belts and pipes that run through the spine. */
  links: number
}

type LinesOf = (itemId: string, ratePerMin: number) => Lines | null
/** What enters or leaves the plan has no place on a deck: it is a belt at the spine's back. */
const DOCKED = new Set<ChainNode['kind']>(['resource', 'supply', 'product', 'byproduct'])
/** One belt or pipe from a deck, or the docks (null), to another. */
type Link = {
  itemId: string
  lines: Lines | null
  from: number | null
  to: number | null
  /** What each of its makers puts on it, and each user takes. */
  gives: Map<string, number>
  takes: Map<string, number>
}
/** A link's end at a deck's spine edge, cm across the deck. */
type Port = { link: Link; y: number }
/** A deck laid out, in its own frame: the spine along x = 0, in foundations. */
type Deck = {
  nodes: ChainNode[]
  solids: Solid[]
  ins: Port[]
  outs: Port[]
  width: number
  depth: number
  top: number
}

/** The first `n` cm inside a deck, where its links change level at the spine's edge. */
const EDGE = 100
/** Links per marker on a deck: 2 m apart, as lanes are. */
const PER_MARKER = 3
/** A deck's floor and the air over what stands on the one below, cm. */
const SLAB = 100
const AIR = 100

const total = (ns: number[]) => ns.reduce((a, b) => a + b, 0)
const add = (m: Map<string, number>, k: string, n: number) => m.set(k, (m.get(k) ?? 0) + n)

/** The nodes shared out over `count` decks, connected ones together, about even in area. */
function shareOut(
  graph: ChainGraph,
  nodes: ChainNode[],
  count: number,
  areaOf: (n: ChainNode) => number,
  r: Random,
): ChainNode[][] {
  const makers = new Map(nodes.map((n) => [n.id, new Set<string>()]))
  const near = new Map(nodes.map((n) => [n.id, new Set<string>()]))
  const users = new Map(nodes.map((n) => [n.id, 0]))
  for (const e of graph.edges) {
    if (e.source === e.target || !near.has(e.source) || !near.has(e.target)) continue
    makers.get(e.target)?.add(e.source)
    near.get(e.source)?.add(e.target)
    near.get(e.target)?.add(e.source)
    add(users, e.source, 1)
  }
  const byId = new Map(nodes.map((n) => [n.id, n]))
  // makers right before what uses them: a branch of the chain stays in one piece
  const order: ChainNode[] = []
  const seen = new Set<string>()
  const visit = (id: string) => {
    if (seen.has(id)) return
    seen.add(id)
    for (const m of makers.get(id) ?? []) visit(m)
    const n = byId.get(id)
    if (n) order.push(n)
  }
  const shuffled = nodes.map((n) => ({ n, at: r() })).sort((a, b) => a.at - b.at)
  const lasts = shuffled.sort((a, b) => (users.get(a.n.id) ?? 0) - (users.get(b.n.id) ?? 0))
  for (const { n } of lasts) visit(n.id)

  const share = total(nodes.map(areaOf)) / count
  const deckOf = new Map<string, number>()
  const load = Array.from({ length: count }, () => 0)
  const held = Array.from({ length: count }, () => 0)
  let deck = 0
  order.forEach((n, i) => {
    const full = (load[deck] ?? 0) + areaOf(n) / 2 > share
    const needed = order.length - i <= count - 1 - deck
    if (held[deck] && deck < count - 1 && (full || needed)) deck++
    deckOf.set(n.id, deck)
    load[deck] = (load[deck] ?? 0) + areaOf(n)
    held[deck] = (held[deck] ?? 0) + 1
  })
  // then each to the deck it has most connections to, where there is room
  for (let pass = 0, moved = true; moved && pass < 8; pass++) {
    moved = false
    for (const n of order) {
      const here = deckOf.get(n.id) ?? 0
      if ((held[here] ?? 0) < 2) continue
      const ties = Array.from({ length: count }, () => 0)
      for (const id of near.get(n.id) ?? []) {
        const d = deckOf.get(id) ?? 0
        ties[d] = (ties[d] ?? 0) + 1
      }
      const best = ties.reduce(
        (b, t, d) =>
          t > (ties[b] ?? 0) && (load[d] ?? 0) + areaOf(n) <= Math.max(share * 1.25, areaOf(n))
            ? d
            : b,
        here,
      )
      if (best === here) continue
      deckOf.set(n.id, best)
      load[here] = (load[here] ?? 0) - areaOf(n)
      load[best] = (load[best] ?? 0) + areaOf(n)
      held[here] = (held[here] ?? 0) - 1
      held[best] = (held[best] ?? 0) + 1
      moved = true
    }
  }
  return load.map((_, d) => order.filter((n) => deckOf.get(n.id) === d)).filter((d) => d.length)
}

/**
 * The belts and pipes between decks: all of an item from one deck to another together, on as
 * many as carry it, each filled in turn.
 */
function linksOf(graph: ChainGraph, deckOf: Map<string, number>, linesOf: LinesOf): Link[] {
  const groups = new Map<string, { from: number | null; to: number | null; edges: ChainEdge[] }>()
  for (const e of graph.edges) {
    const [from, to] = [deckOf.get(e.source) ?? null, deckOf.get(e.target) ?? null]
    if (from === to) continue
    const key = `${from}|${to}|${e.itemId}`
    const group = groups.get(key)
    if (group) group.edges.push(e)
    else groups.set(key, { from, to, edges: [e] })
  }
  return [...groups.values()].flatMap(({ from, to, edges }) => {
    const itemId = edges[0]?.itemId ?? ''
    const rate = total(edges.map((e) => e.ratePerMin))
    const count = Math.max(1, linesOf(itemId, rate)?.count ?? 1)
    const each = rate / count
    const links = Array.from({ length: count }, (): Link => ({
      ...{ itemId, lines: linesOf(itemId, each), from, to, gives: new Map(), takes: new Map() },
    }))
    let [k, room] = [0, each]
    for (const e of edges) {
      for (let left = e.ratePerMin; left > 1e-6;) {
        if (room <= 1e-6 && k < count - 1) [k, room] = [k + 1, each]
        const some = k < count - 1 ? Math.min(left, room) : left
        const link = links[k]
        if (link) {
          add(link.gives, e.source, some)
          add(link.takes, e.target, some)
        }
        left -= some
        room -= some
      }
    }
    return links
  })
}

/** Links in threes, never one item twice in a marker: it has one port for each item. */
function inMarkers(links: Link[]): Link[][] {
  const markers: Link[][] = []
  for (const l of links) {
    const free = markers.find((m) => m.length < PER_MARKER && m.every((o) => o.itemId !== l.itemId))
    if (free) free.push(l)
    else markers.push([l])
  }
  return markers
}

/**
 * A deck: its recipes as a floor of their own, what comes from the spine entering at its near
 * edge; what leaves for the spine runs back along an aisle beyond the rows.
 */
function deckLayout(
  graph: ChainGraph,
  rows: Map<string, Row>,
  nodes: ChainNode[],
  links: { into: Link[]; out: Link[] },
  linesOf: LinesOf,
  boxesOf: (part: Part) => Box[] | undefined,
): Deck {
  const ids = new Set(nodes.map((n) => n.id))
  const inner = graph.edges.filter((e) => ids.has(e.source) && ids.has(e.target))
  // in the order of the rows they go to, so few of them cross on the way
  const drawn = floorStages({ nodes, edges: inner }, rows)
  const rank = new Map(
    drawn.flatMap((stage) => stage.map((n, i) => [n.id, (i + 0.5) / stage.length] as const)),
  )
  const middle = (at: Map<string, number>) =>
    total([...at.keys()].map((id) => rank.get(id) ?? 0)) / Math.max(1, at.size)
  const into = inMarkers([...links.into].sort((a, b) => middle(a.takes) - middle(b.takes)))
  const out = inMarkers([...links.out].sort((a, b) => middle(a.gives) - middle(b.gives)))
  const flow = (l: Link, at: Map<string, number>) => ({
    itemId: l.itemId,
    ratePerMin: total([...at.values()]),
  })
  const starts = into.map((m, i): ChainNode => ({
    ...{ id: `in ${i}`, kind: 'in', inputs: [], outputs: m.map((l) => flow(l, l.takes)) },
  }))
  const ends = out.map((m, i): ChainNode => ({
    ...{ id: `out ${i}`, kind: 'out', inputs: m.map((l) => flow(l, l.gives)), outputs: [] },
  }))
  const edge = (source: string, target: string, itemId: string, ratePerMin: number) => ({
    ...{ id: `${source}>${target}>${itemId}`, source, target, itemId, ratePerMin },
    lines: linesOf(itemId, ratePerMin),
  })
  const edges = [
    ...inner,
    ...into.flatMap((m, i) =>
      m.flatMap((l) => [...l.takes].map(([id, rate]) => edge(`in ${i}`, id, l.itemId, rate))),
    ),
    ...out.flatMap((m, i) =>
      m.flatMap((l) => [...l.gives].map(([id, rate]) => edge(id, `out ${i}`, l.itemId, rate))),
    ),
  ]
  const stages = [starts, ...drawn, ends].filter((s) => s.length)
  const f: Factory = factoryLayout({ nodes: [...starts, ...nodes, ...ends], edges }, rows, {
    stages,
  })
  const ports = (markers: Link[][], name: string) =>
    markers.flatMap((m, i) => {
      const part = f.parts.find((p) => p.node.id === `${name} ${i}`)
      return m.map((link, k) => ({
        link,
        x: part?.x ?? 0,
        y: (part?.y ?? 0) + (FOUNDATION * (k + 1)) / (m.length + 1),
      }))
    })
  const solids = solidsOf({ ...f, parts: f.parts.filter((p) => ids.has(p.node.id)) }, boxesOf)
  const run = (l: Link, a: [number, number], b: [number, number]) =>
    solids.push(
      stretch(l.lines?.kind ?? 'belt', l.itemId, { x: a[0], y: a[1] }, { x: b[0], y: b[1] }, CARRY),
    )
  const ins = ports(into, 'in')
  for (const p of ins) run(p.link, [EDGE, p.y], [FOUNDATION, p.y])
  // nested round the last column, the nearest to the aisle innermost: none cross
  let width = f.width
  const outs = ports(out, 'out')
    .sort((a, b) => b.y - a.y)
    .map(({ link, x, y }, k) => {
      const [lane, aisle] = [x + laneAt(k), f.height + laneAt(k)]
      run(link, [x, y], [lane, y])
      run(link, [lane, y], [lane, aisle])
      run(link, [lane, aisle], [EDGE, aisle])
      width = Math.max(width, lane + LANE_ROOM)
      return { link, y: aisle }
    })
  const depth = f.height + Math.ceil(outs.length / 3) * FOUNDATION
  return {
    nodes,
    solids,
    ins,
    outs,
    width: Math.ceil(width / FOUNDATION),
    depth: Math.ceil(depth / FOUNDATION),
    top: Math.max(0, ...solids.map((s) => s.max.z)),
  }
}
/** Belts and pipes run this high over their level, cm, as `solidsOf` draws them. */
const CARRY = 100
const LANE_ROOM = 100

/** Where a link meets the spine: a deck's edge, or its back end (`side` 0). */
type End = { storey: number; y: number; side: 1 | -1 | 0 }
/** The room a link takes in its lane: storeys `s0` to `s1`, `y0` to `y1` along the spine. */
type Room = { s0: number; s1: number; y0: number; y1: number }

/** What a building is split into: how many halls, how many storeys each at most. */
function countsFor(n: number, r: Random) {
  const storeys = Math.min(n, 2 + Math.floor(r() * (n > 60 ? 4 : n > 5 ? 3 : 2)))
  const perDeck = 2 + r() * 3
  const halls = Math.max(1, Math.min(10, Math.round(n / (storeys * perDeck))))
  return { storeys, halls, decks: Math.min(n, halls * storeys) }
}

type Count = ReturnType<typeof countsFor>
/** Ways to share the recipes out that a seed tries: the one that covers least is kept. */
const TRIES = 4

/**
 * The chain on several storeys in several halls along a spine, as the seed gives it, or null
 * when it has fewer than two recipes. The same chain and seed always give the same split.
 */
export function splitFactory(
  graph: ChainGraph,
  rows: Map<string, Row>,
  seed: number,
  linesOf: LinesOf,
  boxesOf: (part: Part) => Box[] | undefined = () => undefined,
): Split | null {
  const kinds = new Map(graph.nodes.map((n) => [n.id, n.kind]))
  const docked = (id: string) => DOCKED.has(kinds.get(id) ?? 'recipe')
  // what goes from the docks straight back to them is left on a deck
  const through = new Set(
    graph.edges.filter((e) => docked(e.source) && docked(e.target)).map((e) => e.target),
  )
  const nodes = graph.nodes.filter((n) => !docked(n.id) || through.has(n.id))
  if (nodes.length < 2) return null
  const r = random(seed ^ 0x5bd1e995)
  const { front } = styleOf(seed)
  const count = countsFor(nodes.length, r)
  const area = (b: Rect) => (b.x1 - b.x0) * (b.y1 - b.y0)
  const covers = (s: Split) => total([s.spine, ...s.halls].map(area))
  return Array.from({ length: TRIES }, () =>
    splitOnce({ graph, rows, nodes, linesOf, boxesOf }, front, count, r),
  ).reduce((a, b) => (covers(b) < covers(a) ? b : a))
}

type Chain = {
  graph: ChainGraph
  rows: Map<string, Row>
  /** What stands on the decks. */
  nodes: ChainNode[]
  linesOf: LinesOf
  boxesOf: (part: Part) => Box[] | undefined
}
function splitOnce(
  { graph, rows, nodes, linesOf, boxesOf }: Chain,
  front: 1 | -1,
  wanted: Count,
  r: Random,
): Split {
  const areaOf = (n: ChainNode) => {
    const size = rows.get(n.id)?.foundations ?? { x: 1, y: 1 }
    return (size.x + 2) * (size.y + 1)
  }
  const shares = shareOut(graph, nodes, wanted.decks, areaOf, r)
  const deckOf = new Map(shares.flatMap((ns, d) => ns.map((n) => [n.id, d] as const)))
  const links = linksOf(graph, deckOf, linesOf)
  const decks = shares.map((ns, d) =>
    deckLayout(
      graph,
      rows,
      ns,
      { into: links.filter((l) => l.to === d), out: links.filter((l) => l.from === d) },
      linesOf,
      boxesOf,
    ),
  )

  // the highest decks share the ground, the next the storey over it; in each storey the
  // longest go in the first halls, so decks over one another are about as long
  const high = (d: Deck) => Math.max(2, Math.ceil((d.top + SLAB + AIR) / STOREY)) * STOREY
  const byHeight = decks
    .map((deck, d) => ({ deck, d }))
    .sort((a, b) => high(b.deck) - high(a.deck) || b.deck.width - a.deck.width || a.d - b.d)
  const halls: (Deck & { d: number })[][] = Array.from({ length: wanted.halls }, () => [])
  const floors = [0]
  for (let s = 0; s * wanted.halls < byHeight.length; s++) {
    const level = byHeight.slice(s * wanted.halls, (s + 1) * wanted.halls)
    level.sort((a, b) => b.deck.width - a.deck.width || a.d - b.d)
    level.forEach(({ deck, d }, i) => halls[i]?.push({ ...deck, d }))
    floors.push((floors[s] ?? 0) + Math.max(...level.map(({ deck }) => high(deck))))
  }

  // the halls down both sides of the spine, or all down one, with yards between
  const both = halls.length > 1 && (halls.length > 4 || r() < 0.65)
  const yard = 2 + Math.floor(r() * 2)
  const reach: Record<1 | -1, number> = { 1: 0, [-1]: both ? Math.floor(r() * 4) : 0 }
  const placed = halls
    .map((decks) => ({ decks, at: r() }))
    .sort((a, b) => a.at - b.at)
    .map(({ decks }, hall) => {
      const side: 1 | -1 = both && reach[-1] < reach[1] ? -1 : 1
      const depth = Math.max(...decks.map((d) => d.depth)) + 2
      const y0 = reach[side]
      reach[side] = y0 + depth + yard
      return { decks, side, y0, y1: y0 + depth, hall }
    })
  const back = -front
  const ends = {
    y0: Math.min(...placed.map((h) => h.y0)),
    y1: Math.max(...placed.map((h) => h.y1)),
  }
  // past the halls: the docks at the back, the entrance at the front
  const spineY =
    back > 0 ? { y0: ends.y0 - 1, y1: ends.y1 + 2 } : { y0: ends.y0 - 2, y1: ends.y1 + 1 }
  const dockY = (back > 0 ? spineY.y1 - 0.5 : spineY.y0 + 0.5) * FOUNDATION

  const at = new Map<number, { hall: (typeof placed)[number]; storey: number; deck: Deck }>()
  for (const hall of placed)
    hall.decks.forEach((deck, storey) => at.set(deck.d, { hall, storey, deck }))
  /** Across a deck to along the spine: halls on the left are turned 180°. */
  const along = (hall: (typeof placed)[number], y: number) =>
    hall.side > 0 ? (hall.y0 + 1) * FOUNDATION + y : (hall.y1 - 1) * FOUNDATION - y
  const endOf = (link: Link, way: 'from' | 'to'): End => {
    const seat = at.get(link[way] ?? -1)
    if (!seat) return { storey: 0, y: dockY, side: 0 }
    const y = seat.deck[way === 'from' ? 'outs' : 'ins'].find((p) => p.link === link)?.y ?? 0
    return { storey: seat.storey, y: along(seat.hall, y), side: seat.hall.side }
  }

  // Each link has a lane of its own along the spine, shared only where they don't meet. On
  // every storey belts from the left cross to their lane on level 0, all run along the spine
  // on level 1 and belts from the right cross on level 2; between storeys they rise where
  // foundations meet, which no belt crossing the spine comes near. So none run into another.
  const PAD = 200
  const lanes: Room[][] = []
  const runs = links
    .map((link) => ({ link, a: endOf(link, 'from'), b: endOf(link, 'to') }))
    .sort((p, q) => Math.min(p.a.y, p.b.y) - Math.min(q.a.y, q.b.y))
    .map(({ link, a, b }) => {
      const edges = [a, b].flatMap((e) =>
        [Math.floor, Math.ceil]
          .map((f) => f(e.y / FOUNDATION))
          .filter((c) => c > spineY.y0 && c < spineY.y1)
          .map((c) => c * FOUNDATION),
      )
      const length = (c: number) => Math.abs(c - a.y) + Math.abs(c - b.y)
      const rises = a.storey === b.storey ? [b.y] : edges.sort((c, d) => length(c) - length(d))
      const roomAt = (c: number): Room[] => [
        { s0: a.storey, s1: a.storey, y0: Math.min(a.y, c), y1: Math.max(a.y, c) },
        { s0: Math.min(a.storey, b.storey), s1: Math.max(a.storey, b.storey), y0: c, y1: c },
        { s0: b.storey, s1: b.storey, y0: Math.min(c, b.y), y1: Math.max(c, b.y) },
      ]
      const free = (lane: Room[], room: Room[]) =>
        room.every((p) =>
          lane.every((q) => p.s1 < q.s0 || q.s1 < p.s0 || p.y1 + PAD <= q.y0 || q.y1 + PAD <= p.y0),
        )
      for (let k = 0; ; k++) {
        const lane = (lanes[k] ??= [])
        const rise = rises.find((c) => free(lane, roomAt(c)))
        if (rise === undefined) continue
        lane.push(...roomAt(rise))
        return { link, a, b, rise, lane: k }
      }
    })
  const wide = Math.max(2, Math.ceil(lanes.length / 3))
  const spine: Rect = { x0: 0, x1: wide, ...spineY }

  const solids: Solid[] = []
  for (const { decks, ...hall } of placed) {
    decks.forEach((deck, storey) => {
      const z = floors[storey] ?? 0
      const x = (n: number) => (hall.side > 0 ? wide * FOUNDATION + n : -n)
      const y = (n: number) => along({ decks, ...hall }, n)
      for (const { min, max, ...s } of deck.solids) {
        const [xs, ys] = [
          [x(min.x), x(max.x)],
          [y(min.y), y(max.y)],
        ]
        solids.push({
          ...s,
          min: { x: Math.min(...xs), y: Math.min(...ys), z: min.z + z },
          max: { x: Math.max(...xs), y: Math.max(...ys), z: max.z + z },
        })
      }
    })
  }
  const docks = new Set<number>()
  for (const { link, a, b, rise, lane } of runs) {
    const kind = link.lines?.kind ?? 'belt'
    const x = laneAt(lane)
    const z = (storey: number, level: number) => (floors[storey] ?? 0) + level * STACK + CARRY
    const go = (p: [number, number], q: [number, number], from: number, to = from) => {
      if (p[0] === q[0] && p[1] === q[1] && from === to) return
      const [u, v] = [
        { x: p[0], y: p[1] },
        { x: q[0], y: q[1] },
      ]
      solids.push(stretch(kind, link.itemId, u, v, from, to))
    }
    for (const e of [a, b]) {
      if (!e.side) {
        docks.add(Math.floor(x / FOUNDATION))
        solids.push({
          ...{ kind: 'marker', itemId: link.itemId },
          min: { x: x - 80, y: dockY - 200, z: 0 },
          max: { x: x + 80, y: dockY + 200, z: 320 },
        })
        continue
      }
      const level = e.side > 0 ? 2 : 0
      const edge = e.side > 0 ? wide * FOUNDATION + EDGE : -EDGE
      if (level) go([edge, e.y], [edge, e.y], z(e.storey, 0), z(e.storey, level))
      go([edge, e.y], [x, e.y], z(e.storey, level))
      go([x, e.y], [x, e.y], z(e.storey, level), z(e.storey, 1))
    }
    go([x, a.y], [x, rise], z(a.storey, 1))
    go([x, rise], [x, rise], z(a.storey, 1), z(b.storey, 1))
    go([x, rise], [x, b.y], z(b.storey, 1))
  }

  const stretches = placed.flatMap(({ decks, side, y0, y1, hall }) => {
    // a storey reaches as far as any over it; steps too short to be a terrace are evened out
    const far: number[] = []
    for (let s = decks.length - 1; s >= 0; s--) {
      far[s] = Math.max((decks[s]?.width ?? 0) + 1, far[s + 1] ?? 0)
    }
    far.forEach((w, s) => {
      const below = far[s - 1]
      if (below !== undefined && below - w < 3) far[s] = below
    })
    const out: Split['halls'] = []
    let from = 0
    for (let s = decks.length - 1; s >= 0; s--) {
      const to = far[s] ?? 0
      if (to <= from) continue
      const [x0, x1] = side > 0 ? [wide + from, wide + to] : [-to, -from]
      out.push({ x0, x1, y0, y1, hall, storeys: s + 1 })
      from = to
    }
    return out
  })
  return {
    solids,
    floors,
    spine,
    halls: stretches,
    docks: [...docks].sort((a, b) => a - b),
    seats: new Map(
      [...at.values()].flatMap(({ hall, storey, deck }) =>
        deck.nodes.map((n) => [n.id, { hall: hall.hall, storey }] as const),
      ),
    ),
    links: links.length,
  }
}
