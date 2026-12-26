/**
 * The chain split over several storeys and halls for a finished building: a floor of its own
 * (factory.ts) for each deck, and a spine hall beside the decks where belts and pipes run
 * between them. Rules in docs/building.md.
 */
import { solidsOf, stretch, type Solid } from './building'
import {
  factoryLayout,
  floorStages,
  laneAt,
  STACK,
  type Belt,
  type Factory,
  type Lift,
  type Part,
  type Point,
} from './factory'
import { random, STOREY, styleOf, type Random } from './styles'
import type { ChainEdge, ChainGraph, ChainNode, Lines } from './graph'
import { FOUNDATION, type Row } from './layout'
import type { Box } from './pack'

/** A rectangle in foundations, `x1` and `y1` not included. */
export type Rect = { x0: number; x1: number; y0: number; y1: number }
/** A recipe's place in the split: which hall, and which storey of it, 0 on the ground. */
export type Seat = { hall: number; storey: number }
/** A lift between storeys, standing in the spine: from storey `from` up to `to`, `height` cm. */
export type Riser = Point & {
  itemId: string
  lines: Lines | null
  from: number
  to: number
  height: number
  /** The level, over either storey's floor, its ends are on. */
  level: number
  /** Whether it carries up; else down. */
  up: boolean
}
/**
 * A storey from above, as a floor plan of all halls and the spine: cm from the building's own
 * corner, the same one on every storey. Belts' levels count from the storey's floor. A belt
 * that goes on to another storey ends at a riser, two levels up.
 */
export type Storey = Factory & {
  /** Its halls' floors, in foundations. */
  halls: Rect[]
  /** The spine's foundations: all of them on the ground, only under belts higher up. */
  slabs: Point[]
  /** How many foundations its floor takes. */
  foundations: number
  /** The risers that start, end or pass here. */
  risers: Riser[]
}
export type Split = {
  solids: Solid[]
  storeys: Storey[]
  /** Where the storeys' corner is among the solids, cm. */
  origin: Point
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
  /**
   * What a storey's belt that ends in the spine, not at a part, comes from and goes to: the
   * chain's nodes, by the id its connection has there.
   */
  through: Map<string, { from: string[]; to: string[] }>
}

type LinesOf = (itemId: string, ratePerMin: number) => Lines | null
/** What enters or leaves the plan has no place on a deck: it is a belt at the spine's back. */
const DOCKED = new Set<ChainNode['kind']>(['resource', 'supply', 'product', 'byproduct'])
/** One belt or pipe from a deck, or the docks (null), to another. */
type Link = {
  id: string
  itemId: string
  lines: Lines | null
  from: number | null
  to: number | null
  /** What each of its makers puts on it, and each user takes. */
  gives: Map<string, number>
  takes: Map<string, number>
}
/**
 * A link's end on a deck: the way on the floor from its recipes to the spine's edge, which it
 * meets at the last point's `y`.
 */
type Port = { link: Link; way: Point[] }
/** A deck laid out, in its own frame: the spine along x = 0, in foundations. */
type Deck = {
  nodes: ChainNode[]
  /** Its floor, without what stands for the links. */
  floor: Factory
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

/** What a link's end goes by in the storeys' connections. */
const endId = (l: Link, way: 'from' | 'to') => `${l.id}|${way}`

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
  return [...groups].flatMap(([key, { from, to, edges }]) => {
    const itemId = edges[0]?.itemId ?? ''
    const rate = total(edges.map((e) => e.ratePerMin))
    const count = Math.max(1, linesOf(itemId, rate)?.count ?? 1)
    const each = rate / count
    const links = Array.from({ length: count }, (_, i): Link => ({
      id: `link ${key}|${i}`,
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
  // outside the deck a marker is several links: each edge to one is then the link's own
  const own = new Map<string, ChainEdge>()
  const linked = (e: ChainEdge, ends: Partial<ChainEdge>) => {
    own.set(e.id, { ...e, ...ends, id: `${e.id}|${ends.source ?? ends.target}` })
    return e
  }
  const edges = [
    ...inner,
    ...into.flatMap((m, i) =>
      m.flatMap((l) =>
        [...l.takes].map(([id, rate]) =>
          linked(edge(`in ${i}`, id, l.itemId, rate), { source: endId(l, 'to') }),
        ),
      ),
    ),
    ...out.flatMap((m, i) =>
      m.flatMap((l) =>
        [...l.gives].map(([id, rate]) =>
          linked(edge(id, `out ${i}`, l.itemId, rate), { target: endId(l, 'from') }),
        ),
      ),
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
  const ownEdge = (e: ChainEdge) => own.get(e.id) ?? e
  const floor: Factory = {
    ...f,
    parts: f.parts.filter((p) => ids.has(p.node.id)),
    belts: f.belts.map((b) => ({ ...b, edge: ownEdge(b.edge) })),
    crossings: f.crossings.map((c) => ({ ...c, over: ownEdge(c.over), under: ownEdge(c.under) })),
    clashes: f.clashes.map((c) => ({ ...c, belt: ownEdge(c.belt) })),
  }
  const solids = solidsOf(floor, boxesOf)
  const ins = ports(into, 'in').map(({ link, y }) => ({ link, way: [{ x: FOUNDATION, y }] }))
  // nested round the last column, the nearest to the aisle innermost: none cross
  let width = f.width
  const outs = ports(out, 'out')
    .sort((a, b) => b.y - a.y)
    .map(({ link, x, y }, k) => {
      const [lane, aisle] = [x + laneAt(k), f.height + laneAt(k)]
      width = Math.max(width, lane + LANE_ROOM)
      return {
        link,
        way: [
          { x, y },
          { x: lane, y },
          { x: lane, y: aisle },
        ],
      }
    })
  const depth = f.height + Math.ceil(outs.length / 3) * FOUNDATION
  return {
    nodes,
    floor,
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
/**
 * In the spine, the level belts run along it on, and the one belts from the halls on its right
 * cross on: a lift is 4 m high at least, two levels.
 */
const RUN = 2
const CROSS = 4
/** Walls in a storey at least: room for the level belts cross on. */
const LEAST = 3

/** Where a link meets the spine: a deck's edge, or its back end (`side` 0). */
type End = { storey: number; y: number; side: 1 | -1 | 0; way: Point[] }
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
  const high = (d: Deck) => Math.max(LEAST, Math.ceil((d.top + SLAB + AIR) / STOREY)) * STOREY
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
  /** From a deck's frame to the building's; `wide`: the spine's width, once known. */
  const spot = (hall: (typeof placed)[number], p: Point, wide = 0): Point => ({
    x: hall.side > 0 ? wide * FOUNDATION + p.x : -p.x,
    y: along(hall, p.y),
  })
  const endOf = (link: Link, way: 'from' | 'to'): End => {
    const seat = at.get(link[way] ?? -1)
    if (!seat) return { storey: 0, y: dockY, side: 0, way: [] }
    const port = seat.deck[way === 'from' ? 'outs' : 'ins'].find((p) => p.link === link)
    const y = along(seat.hall, port?.way.at(-1)?.y ?? 0)
    return { storey: seat.storey, y, side: seat.hall.side, way: port?.way ?? [] }
  }

  // Each link has a lane of its own along the spine, shared only where they don't meet. On
  // every storey belts from the left cross to their lane on the floor, all run along the spine
  // two levels up and belts from the right cross two higher; between storeys they rise where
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
  const between: Solid[] = []
  const passing: { storey: number; belt: Belt; lifts: Lift[] }[] = []
  const risers: Riser[] = []
  const zOf = (storey: number, level: number) => (floors[storey] ?? 0) + level * STACK + CARRY
  for (const { link, a, b, rise, lane } of runs) {
    const { itemId, lines } = link
    const kind = lines?.kind ?? 'belt'
    const x = laneAt(lane)
    /** From a deck's floor, or a dock's, to the link's lane. */
    const toLane = (e: End, seat: number | null) => {
      const hall = at.get(seat ?? -1)?.hall
      const lanePoint = { x, y: e.y }
      if (!hall) {
        docks.add(Math.floor(x / FOUNDATION))
        between.push({
          ...{ kind: 'marker', itemId },
          min: { x: x - 80, y: dockY - 200, z: 0 },
          max: { x: x + 80, y: dockY + 200, z: 320 },
        })
        return { points: [lanePoint], levels: [] }
      }
      const way = e.way.map((p) => spot(hall, p, wide))
      const flat = way.slice(1).map(() => 0)
      return e.side > 0
        ? {
            points: [...way, { x: wide * FOUNDATION + EDGE, y: e.y }, lanePoint],
            levels: [...flat, 0, CROSS],
          }
        : { points: [...way, lanePoint], levels: [...flat, 0] }
    }
    const [start, end] = [toLane(a, link.from), toLane(b, link.to)]
    const edge: ChainEdge = {
      ...{ id: link.id, source: endId(link, 'from'), target: endId(link, 'to'), itemId, lines },
      ratePerMin: total([...link.gives.values()]),
    }
    /** `open`: which end goes on to another storey, not down to this one's floor. */
    const lay = (storey: number, points: Point[], levels: number[], open?: 'start' | 'end') => {
      const lifts: Lift[] = []
      const heights = [open === 'start' ? RUN : 0, ...levels, open === 'end' ? RUN : 0]
      points.forEach((p, i) => {
        const [l = 0, m = 0] = [heights[i], heights[i + 1]]
        if (l !== m) lifts.push({ ...p, itemId, lines, low: Math.min(l, m), high: Math.max(l, m) })
        const q = points[i + 1]
        if (q) between.push(stretch(kind, itemId, p, q, zOf(storey, m)))
      })
      for (const l of lifts)
        between.push(stretch(kind, itemId, l, l, zOf(storey, l.low), zOf(storey, l.high)))
      passing.push({ storey, belt: { edge, line: 0, points, levels }, lifts })
    }
    const [back, backLevels] = [end.points.toReversed(), end.levels.toReversed()]
    if (a.storey === b.storey) {
      const straight = a.y === b.y
      const points = [...start.points, ...(straight ? back.slice(1) : back)]
      lay(a.storey, points, [...start.levels, ...(straight ? [] : [RUN]), ...backLevels])
      continue
    }
    const turn = { x, y: rise }
    lay(a.storey, [...start.points, turn], [...start.levels, RUN], 'end')
    lay(b.storey, [turn, ...back], [RUN, ...backLevels], 'start')
    between.push(stretch(kind, itemId, turn, turn, zOf(a.storey, RUN), zOf(b.storey, RUN)))
    risers.push({
      ...{ ...turn, itemId, lines },
      from: Math.min(a.storey, b.storey),
      to: Math.max(a.storey, b.storey),
      height: Math.abs(zOf(b.storey, RUN) - zOf(a.storey, RUN)),
      level: RUN,
      up: b.storey > a.storey,
    })
  }
  solids.push(...between)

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
  // the spine's floor: under belts, open where a lift goes through
  const cellsOf = (z0: number, z1: number) => {
    const cells = new Map<string, Point>()
    for (const { min, max } of between) {
      if (max.z <= z0 || z1 <= min.z) continue
      const [x0, x1] = [
        Math.max(0, Math.floor(min.x / FOUNDATION)),
        Math.min(wide, max.x / FOUNDATION),
      ]
      for (let x = x0; x < x1; x++)
        for (let y = Math.floor(min.y / FOUNDATION); y < max.y / FOUNDATION; y++)
          cells.set(`${x},${y}`, { x, y })
    }
    return cells
  }
  const slabsOf = (z: number): Point[] => {
    if (!z) {
      const width = Array.from({ length: wide }, (_, x) => x)
      const length = Array.from({ length: spine.y1 - spine.y0 }, (_, i) => spine.y0 + i)
      return width.flatMap((x) => length.map((y) => ({ x, y })))
    }
    const through = cellsOf(z - SLAB, z)
    return [...cellsOf(z, z + LEAST * STOREY)].flatMap(([k, c]) => (through.has(k) ? [] : [c]))
  }

  // each storey from above, moved to count from the building's corner
  const corner = {
    x: Math.min(0, ...stretches.map((h) => h.x0)),
    y: Math.min(spine.y0, ...stretches.map((h) => h.y0)),
  }
  const origin = { x: corner.x * FOUNDATION, y: corner.y * FOUNDATION }
  const width = Math.max(wide, ...stretches.map((h) => h.x1)) - corner.x
  const height = Math.max(spine.y1, ...stretches.map((h) => h.y1)) - corner.y
  const moved = <P extends Point>(p: P): P => ({ ...p, x: p.x - origin.x, y: p.y - origin.y })
  const storeys = floors.slice(0, -1).map((z, storey): Storey => {
    const here = [...at.values()].filter((s) => s.storey === storey)
    const own = passing.filter((p) => p.storey === storey)
    const each = <T>(of: (deck: Factory, put: <P extends Point>(p: P) => P) => T[]) =>
      here.flatMap(({ hall, deck }) =>
        of(deck.floor, (p) => moved({ ...p, ...spot(hall, p, wide) })),
      )
    const slabs = slabsOf(z).map(({ x, y }) => ({ x: x - corner.x, y: y - corner.y }))
    // a hall's stretches this high as one: they adjoin
    const halls = placed.flatMap(({ hall }) => {
      const own = stretches.filter((h) => h.hall === hall && h.storeys > storey)
      const [first] = own
      if (!first) return []
      return {
        x0: Math.min(...own.map((h) => h.x0)) - corner.x,
        x1: Math.max(...own.map((h) => h.x1)) - corner.x,
        y0: first.y0 - corner.y,
        y1: first.y1 - corner.y,
      }
    })
    return {
      parts: here.flatMap(({ hall, deck }) =>
        deck.floor.parts.map((p): Part => {
          // turned, a part's far corner comes first
          const turned = hall.side < 0
          const first = turned ? { x: p.x + p.width, y: p.y + p.height } : p
          return { ...p, ...moved(spot(hall, first, wide)), turned }
        }),
      ),
      columns: [],
      belts: [
        ...each((f, put) => f.belts.map((b) => ({ ...b, points: b.points.map(put) }))),
        ...own.map(({ belt }) => ({ ...belt, points: belt.points.map(moved) })),
      ],
      lifts: [...each((f, put) => f.lifts.map(put)), ...own.flatMap((p) => p.lifts.map(moved))],
      joints: each((f, put) => f.joints.map(put)),
      stacks: each((f, put) => f.stacks.map(put)),
      crossings: each((f, put) => f.crossings.map(put)),
      clashes: each((f, put) => f.clashes.map(put)),
      width: width * FOUNDATION,
      height: height * FOUNDATION,
      halls,
      slabs,
      foundations: slabs.length + total(halls.map((h) => (h.x1 - h.x0) * (h.y1 - h.y0))),
      risers: risers.filter((r) => r.from <= storey && storey <= r.to).map(moved),
    }
  })
  return {
    solids,
    storeys,
    origin,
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
    through: new Map(
      links.flatMap((l) => {
        const ends = { from: [...l.gives.keys()], to: [...l.takes.keys()] }
        return [[endId(l, 'from'), ends] as const, [endId(l, 'to'), ends] as const]
      }),
    ),
  }
}
