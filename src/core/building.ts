/**
 * A finished building around the factory floor: halls that follow the plan's outline, their
 * walls, windows and roofs, an entrance, side buildings and grounds, all drawn from a seed.
 * The floor itself is never changed. Rules in docs/building.md.
 */
import { STACK, type Factory, type Part } from './factory'
import { ATTACHMENT, FOUNDATION, LEVEL, turnedBox, type Row } from './layout'
import type { Box } from './pack'
import type { Split } from './split'

/** A wall's height, cm: buildings are as many of these high. */
export const STOREY = 400

/** What a piece is made of; each design gives every tone a colour. */
export type Tone =
  'base' | 'wall' | 'accent' | 'frame' | 'roof' | 'glass' | 'floor' | 'apron' | 'path' | 'light'
export type PieceKind =
  | 'foundation'
  | 'wall'
  | 'window'
  | 'gate'
  | 'roof'
  | 'skylight'
  | 'pillar'
  | 'beam'
  | 'walkway'
  | 'railing'
  | 'lamp'
/**
 * One piece, in cm in the floor's frame, z up. `x`, `y`, `z`: the middle of its bottom.
 * `size` is before the turn (degrees from x toward y). `rise`: how much higher its top is at
 * its far end along its own x than at the near one (a roof's slope, a ramp wall).
 */
export type Piece = {
  kind: PieceKind
  tone: Tone
  x: number
  y: number
  z: number
  turn: 0 | 90 | 180 | 270
  size: { x: number; y: number; z: number }
  rise: number
  /** Taken away to look inside: the roof and what stands on or over it. */
  overhead: boolean
}
/** What the floor holds, as a box, cm: the building keeps clear of it. */
export type Solid = { kind: 'machine' | 'belt' | 'pipe' | 'marker'; itemId: string | null } & Box

const ROOFS = ['gable', 'gables', 'sawtooth', 'monitor', 'stepped', 'flat'] as const
export type RoofShape = (typeof ROOFS)[number]
const FACADES = ['tall', 'ribbon', 'glazed', 'high'] as const
type Facade = (typeof FACADES)[number]
type Colours = Record<Tone, string>
export type Palette = { name: string; texture: 'brick' | 'concrete' | 'metal'; colours: Colours }

const palette = (
  name: string,
  texture: Palette['texture'],
  [base, wall, accent, frame, roof]: [string, string, string, string, string],
): Palette => ({
  name,
  texture,
  colours: {
    base,
    wall,
    accent,
    frame,
    roof,
    glass: '#9cc4d4',
    floor: '#8b8d90',
    apron: '#777a7d',
    path: '#a9a59b',
    light: '#ffe2a8',
  },
})
export const PALETTES: Palette[] = [
  palette('red brick', 'brick', ['#4a4441', '#a4513b', '#d9c7a3', '#2c3034', '#474d54']),
  palette('pale brick', 'brick', ['#6b5d50', '#cbb08a', '#8c3f2e', '#33383b', '#7b4334']),
  palette('dark brick', 'brick', ['#2f2c2d', '#5e4540', '#e08a2c', '#1f2225', '#33373c']),
  palette('concrete and orange', 'concrete', [
    '#55585b',
    '#b4b3ae',
    '#e8842a',
    '#2b2f33',
    '#50565c',
  ]),
  palette('white and blue', 'concrete', ['#59616a', '#dcdcd6', '#2f6690', '#2d3a47', '#3e5468']),
  palette('green steel', 'metal', ['#4d504c', '#4f6f5c', '#e3d3a4', '#26302b', '#2f3f37']),
  palette('navy steel', 'metal', ['#4b4f55', '#38506b', '#d9a441', '#20262d', '#8c9298']),
  palette('sand and teal', 'concrete', ['#6e6559', '#d6c19b', '#2b7a78', '#3a3a38', '#2f5d5c']),
]

export type Style = {
  roof: RoofShape
  facade: Facade
  palette: Palette
  /** Cells between pilasters. */
  bay: number
  /** Metres a roof climbs per foundation. */
  pitch: 1 | 2 | 4
  /** How many halls the floor may be cut into. */
  halls: number
  /** Which storey is in the accent tone. */
  stripe: 'none' | 'top' | 'second'
  /** The side of the main entrance: 1 toward +y, -1 toward -y. */
  front: 1 | -1
  annex: boolean
  towers: 0 | 1 | 2
  stacks: 0 | 1 | 2 | 3
}
export type Building = {
  pieces: Piece[]
  solids: Solid[]
  style: Style
  halls: number
  /** The most storeys with a floor of their own in any hall. */
  storeys: number
  /** Where each storey is cut off from the one below to look inside, cm: 0 for the ground. */
  cuts: number[]
  /** The foundations it covers, the grounds left out. */
  covers: number
  /** What it covers, the grounds left out, and how high it reaches, cm. */
  bounds: Box
}

/** Numbers from 0 to 1 from a seed (mulberry32): the same ones every time. */
export function random(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
export type Random = () => number
const pick = <T>(r: Random, from: readonly [T, ...T[]]): T =>
  from[Math.floor(r() * from.length)] ?? from[0]

/** The choices a seed stands for, whatever the floor. */
export function styleOf(seed: number): Style {
  const r = random(seed)
  const roof = pick(r, ROOFS)
  return {
    roof,
    facade: pick(r, FACADES),
    palette: pick(r, PALETTES as [Palette, ...Palette[]]),
    bay: pick(r, [2, 2, 3, 3, 4]),
    pitch: roof === 'gable' || roof === 'gables' ? pick(r, [1, 2, 2, 4]) : pick(r, [1, 2]),
    halls: pick(r, [1, 2, 2, 3, 3, 4]),
    stripe: pick(r, ['none', 'none', 'top', 'second']),
    front: pick(r, [1, -1]),
    annex: r() < 0.65,
    towers: pick(r, [0, 1, 1, 2]),
    stacks: pick(r, [0, 0, 1, 2, 3]),
  }
}

/** A seed for another design: another roof and other colours than `seed`'s. */
export function nextSeed(seed: number, r: Random = Math.random): number {
  const was = styleOf(seed)
  for (;;) {
    const next = Math.floor(r() * 2 ** 32)
    const style = styleOf(next)
    if (style.roof !== was.roof && style.palette !== was.palette) return next
  }
}

const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Box => ({
  min: { x: Math.min(x0, x1), y: Math.min(y0, y1), z: Math.min(z0, z1) },
  max: { x: Math.max(x0, x1), y: Math.max(y0, y1), z: Math.max(z0, z1) },
})
/** Belts and pipes run this high over their level, cm. */
const CARRY = 100
/** Half a belt's width, cm; a pipe is drawn as thick. */
const HALF = 60

type Spot = { x: number; y: number }
/** A straight piece of belt or pipe, or a lift where `to` is another height, cm. */
export const stretch = (
  kind: 'belt' | 'pipe',
  itemId: string,
  a: Spot,
  b: Spot,
  z: number,
  to = z,
): Solid => ({
  kind,
  itemId,
  ...box(
    Math.min(a.x, b.x) - HALF,
    Math.max(a.x, b.x) + HALF,
    Math.min(a.y, b.y) - HALF,
    Math.max(a.y, b.y) + HALF,
    Math.min(z, to) - 20,
    Math.max(z, to) + (kind === 'pipe' ? HALF : 20),
  ),
})

/** Everything on the floor as boxes; `boxesOf` gives a row's building's solid boxes, if read. */
export function solidsOf(factory: Factory, boxesOf: (part: Part) => Box[] | undefined): Solid[] {
  const solids: Solid[] = []
  const run = (...of: Parameters<typeof stretch>) => solids.push(stretch(...of))
  const rowSolids = (part: Part, row: Row) => {
    const read = boxesOf(part)
    const boxes = read ? (row.turn ? read.map(turnedBox) : read) : [row.footprint]
    const strand = (
      origins: number[],
      length: number,
      place: (x: number, y: number) => { x: number; y: number },
    ) => {
      for (const o of origins) {
        for (const b of boxes) {
          const [p, q] = [place(o + b.min.x, b.min.y), place(o + b.max.x, b.max.y)]
          solids.push({
            kind: 'machine',
            itemId: null,
            ...box(p.x, q.x, p.y, q.y, b.min.z, b.max.z),
          })
        }
        for (const p of row.ports) {
          if (!p.line) continue
          const turn = o + (p.bend ?? p.position.x)
          const z = p.line.level * LEVEL + CARRY
          const [a, b] = [place(o + p.position.x, p.position.y), place(turn, p.position.y)]
          const c = place(turn, p.line.y)
          if (p.bend !== null) run(p.kind, p.line.itemId, a, b, p.position.z)
          run(p.kind, p.line.itemId, b, c, p.position.z)
          if (Math.abs(z - p.position.z) > 40) run(p.kind, p.line.itemId, c, c, z, p.position.z)
        }
      }
      for (const l of row.lines) {
        const z = l.level * LEVEL + CARRY
        const inset = (Math.sign(length) * ATTACHMENT[l.kind]) / 2
        run(l.kind, l.itemId, place(inset, l.y), place(length - inset, l.y), z)
      }
    }
    const at = (x: number, y: number) => ({ x: part.x + x, y: part.y + y - row.bounds.y0 })
    strand(row.origins, row.bounds.x1, at)
    const fold = row.fold
    if (!fold) return
    // the second half: the first turned 180° about the line fold.y
    strand(
      fold.origins.map((o) => -o),
      -row.bounds.x1,
      (x, y) => at(-x, fold.y - y),
    )
    for (const l of row.lines.filter((l) => Math.sign(l.y) !== Math.sign(fold.y))) {
      const x = row.bounds.x1 - ATTACHMENT[l.kind] / 2
      run(l.kind, l.itemId, at(x, l.y), at(x, fold.y - l.y), l.level * LEVEL + CARRY)
    }
  }
  for (const part of factory.parts) {
    if (part.row) rowSolids(part, part.row)
    else {
      const [x, y] = [part.x + part.width / 2, part.y + part.height / 2]
      const itemId = (part.node.outputs[0] ?? part.node.inputs[0])?.itemId ?? null
      solids.push({ kind: 'marker', itemId, ...box(x - 300, x + 300, y - 300, y + 300, 0, 300) })
    }
  }
  for (const b of factory.belts) {
    const kind = b.edge.lines?.kind ?? 'belt'
    b.points.forEach((p, i) => {
      const [q, level] = [b.points[i + 1], b.levels[i]]
      if (q && level !== undefined) run(kind, b.edge.itemId, p, q, level * STACK + CARRY)
      const [was, next] = [b.levels[i - 1] ?? 0, level ?? 0]
      if (was !== next) run(kind, b.edge.itemId, p, p, was * STACK + CARRY, next * STACK + CARRY)
    })
  }
  return solids
}

/** One foundation of a roof across its span: how high its two edges stand over the eaves, cm. */
type Slope = { a: number; b: number; glass?: boolean }
/**
 * A part of the building, in foundations: `x0` up to but not including `x1`. Its roof's
 * `slopes` run along `across`; at right angles to that the roof stays the same.
 */
type Volume = {
  role: 'hall' | 'annex' | 'tower'
  x0: number
  x1: number
  y0: number
  y1: number
  /** Walls' heights, as `floors`: where each floor inside it is, the ground's 0 first. */
  storeys: number
  floors: number[]
  /** Kept clear inside: belts run along its walls. */
  busy?: boolean
  across: 'x' | 'y'
  slopes: Slope[]
}
const cell = (n: number) => Math.floor(n / FOUNDATION + 1e-9)
const cellEnd = (n: number) => Math.ceil(n / FOUNDATION - 1e-9)
const peak = (v: Volume) => Math.max(0, ...v.slopes.flatMap((s) => [s.a, s.b]))

/** `n` cells in groups as near `size` as they come, wider ones first in the middle's favour. */
function groups(n: number, size: number): number[] {
  const k = Math.max(1, Math.round(n / size))
  const sizes = Array.from({ length: k }, () => Math.floor(n / k))
  let left = n - Math.floor(n / k) * k
  // the spare cells from the middle out, in pairs, so the row stays symmetric where it can
  for (let d = 0; left > 0 && d < k; d++) {
    for (const i of new Set([Math.floor((k - 1) / 2) - d, Math.ceil((k - 1) / 2) + d])) {
      if (left > 0 && sizes[i] !== undefined) {
        sizes[i] += 1
        left--
      }
    }
  }
  return sizes
}
const gable = (n: number, pitch: number, from = 0): Slope[] =>
  Array.from({ length: n }, (_, k) => {
    const top = (i: number) => from + Math.min(i, n - i) * pitch
    // an odd span has a flat strip of glass for its ridge
    const flat = n % 2 === 1 && k === (n - 1) / 2
    return flat ? { a: top(k), b: top(k), glass: true } : { a: top(k), b: top(k + 1) }
  })

/** A roof over `n` foundations, at most about `most` cm high. */
function slopesOf(shape: RoofShape, n: number, pitchM: number, most: number): Slope[] {
  const steepest = (span: number) =>
    [4, 2, 1].map((m) => m * 100).find((p) => p <= pitchM * 100 && p * span <= most) ?? 100
  if (shape === 'gable' && n >= 2) return gable(n, steepest(Math.floor(n / 2)))
  if (shape === 'gables' && n >= 4) {
    const spans = groups(n, n >= 12 ? 4 : n >= 6 ? 3 : 2)
    return spans.flatMap((s) => gable(s, steepest(1)))
  }
  if (shape === 'sawtooth' && n >= 2) {
    return groups(n, 2).flatMap((s) => {
      const up = 400 / s >= 200 ? 200 : 100
      return Array.from({ length: s }, (_, k) => ({ a: k * up, b: (k + 1) * up }))
    })
  }
  if (shape === 'monitor' && n >= 3) {
    const middle = Math.max(1, Math.round(n / 3 / 2) * 2 - (n % 2))
    const side = (n - middle) / 2
    const up = side * 100 <= most ? 100 : 0
    const wing = Array.from({ length: side }, (_, k) => ({
      a: k * up,
      b: (k + 1) * up,
    }))
    const lantern = gable(middle, 100, side * up + STOREY).map((s) => ({
      ...s,
      glass: false,
    }))
    return [...wing, ...lantern, ...wing.map(({ a, b }) => ({ a: b, b: a })).reverse()]
  }
  if (shape === 'stepped' && n >= 5) {
    const tread = Math.max(1, Math.round(n / 6))
    const steps = Math.min(2, Math.floor(most / STOREY))
    return Array.from({ length: n }, (_, k) => {
      const z = Math.min(steps, Math.floor(Math.min(k, n - 1 - k) / tread)) * STOREY
      return { a: z, b: z }
    })
  }
  // flat, and spans too narrow for the shape: strips of glass, never at an edge
  return Array.from({ length: n }, (_, k) => {
    const m = Math.min(k, n - 1 - k)
    return { a: 0, b: 0, glass: m > 0 && m % 3 === 1 }
  })
}

/** Whether a wall cell is a window: cell `k` of a run of `n`, storey `s` of `storeys`. */
function glazed(facade: Facade, bay: number, k: number, n: number, s: number, storeys: number) {
  const m = Math.min(k, n - 1 - k)
  const top = storeys >= 4 ? storeys - 2 : storeys - 1
  if (s < 1) return false
  if (n < 3) return s <= top
  switch (facade) {
    case 'tall':
      return s <= top && m % bay !== 0
    case 'ribbon':
      return m >= 1 && s % 2 === 1
    case 'glazed':
      return s <= top && (m >= 1 || n < 5)
    case 'high':
      return m >= 1 && s >= storeys - 2
  }
}

/** The floor cut into halls, each a rectangle around what stands in its stretch of it. */
function hallsOf(factory: Factory, solids: Solid[], style: Style, r: Random): Volume[] {
  const inX = (x0: number, x1: number) => {
    const here = solids.filter((s) => s.min.x < x1 * FOUNDATION && s.max.x > x0 * FOUNDATION)
    return {
      y0: Math.min(...here.map((s) => cell(s.min.y))) - 1,
      y1: Math.max(...here.map((s) => cellEnd(s.max.y))) + 1,
      top: Math.max(...here.map((s) => s.max.z)),
    }
  }
  const x0 = Math.min(...solids.map((s) => cell(s.min.x))) - 1
  const x1 = Math.max(...solids.map((s) => cellEnd(s.max.x))) + 1
  // cuts run down the middle of a channel, where it saves most of the floor from being
  // walled in for nothing; the seed shifts which of the good ones it takes
  const candidates = factory.columns
    .slice(1)
    .map((c, i) => {
      const before = factory.columns[i]
      return Math.round(((before ? before.x + before.width : c.x) + c.x) / 2 / FOUNDATION)
    })
    .filter((x) => x - x0 >= 4 && x1 - x >= 4)
  let cuts: number[] = []
  const area = (at: number[]) =>
    [x0, ...at].reduce((sum, a, i) => {
      const b = at[i] ?? x1
      const { y0, y1 } = inX(a, b)
      return sum + (b - a) * (y1 - y0)
    }, 0)
  while (cuts.length < style.halls - 1) {
    const options = candidates
      .filter((x) => cuts.every((c) => Math.abs(c - x) >= 4))
      .map((x) => {
        const at = [...cuts, x].sort((a, b) => a - b)
        return { at, score: area(at) * (0.85 + 0.3 * r()) }
      })
      .sort((a, b) => a.score - b.score)
    const best = options[0]
    if (!best) break
    cuts = best.at
  }
  const halls = [x0, ...cuts].map((a, i) => ({
    x0: a,
    x1: cuts[i] ?? x1,
    ...inX(a, cuts[i] ?? x1),
  }))
  // edges a step or two apart look like a mistake: the further one counts for both
  for (let pass = 0; pass < halls.length; pass++) {
    halls.forEach((h, i) => {
      const next = halls[i + 1]
      if (!next) return
      if (Math.abs(h.y0 - next.y0) <= 2) h.y0 = next.y0 = Math.min(h.y0, next.y0)
      if (Math.abs(h.y1 - next.y1) <= 2) h.y1 = next.y1 = Math.max(h.y1, next.y1)
    })
  }
  const size = (h: { x0: number; x1: number; y0: number; y1: number }) =>
    (h.x1 - h.x0) * (h.y1 - h.y0)
  const largest = halls.reduce((a, b) => (size(b) > size(a) ? b : a))
  const raised = halls.length > 1 ? 1 + Math.floor(r() * 2) : 0
  const eaves = halls.map((h) => {
    const span = Math.min(h.x1 - h.x0, h.y1 - h.y0)
    // a metre of air over the tallest thing, and no wide hall so low it looks like a slab
    const least = Math.max(2, Math.ceil((h.top + 100) / STOREY))
    return Math.max(least, Math.min(5, Math.round(span * 0.35))) + (h === largest ? raised : 0)
  })
  // neighbours one storey apart leave no room for the lower one's roof: level them
  for (let pass = 0; pass < halls.length; pass++) {
    eaves.forEach((s, i) => {
      const next = eaves[i + 1]
      if (next !== undefined && Math.abs(s - next) === 1)
        eaves[i] = eaves[i + 1] = Math.max(s, next)
    })
  }
  return roofed(
    halls.map((h, i) => ({ ...h, storeys: eaves[i] ?? 2, floors: [0] })),
    style,
    r,
  )
}

type Walls = Pick<Volume, 'x0' | 'x1' | 'y0' | 'y1' | 'storeys' | 'floors' | 'busy'>
/** Halls with a roof each. */
function roofed(halls: Walls[], style: Style, r: Random): Volume[] {
  const flip = r() < 0.3
  return halls.map(({ x0, x1, y0, y1, storeys, floors, busy = false }) => {
    const [w, d] = [x1 - x0, y1 - y0]
    // ridges run the long way; rows of small roofs may run either way
    const long = w >= d ? 'y' : 'x'
    const rows = style.roof === 'sawtooth' || style.roof === 'gables'
    const across = rows ? (flip ? long : long === 'y' ? 'x' : 'y') : long
    const n = across === 'x' ? w : d
    // a lower hall's roof stays under the eaves of a taller one beside it
    const over = halls
      .filter((o) => o.storeys > storeys)
      .filter((o) => o.x0 <= x1 && x0 <= o.x1 && o.y0 <= y1 && y0 <= o.y1)
      .map((o) => (o.storeys - storeys) * STOREY)
    const most = Math.min(storeys * STOREY * 0.8, 1600, ...over)
    let slopes = slopesOf(style.roof, n, style.pitch, most)
    if (Math.max(...slopes.flatMap((s) => [s.a, s.b])) > Math.min(Infinity, ...over)) {
      slopes = slopesOf('flat', n, 1, most)
    }
    return { role: 'hall', x0, x1, y0, y1, storeys, floors, busy, across, slopes }
  })
}

type Side = { dx: 0 | 1 | -1; dy: 0 | 1 | -1 }
const SIDES: Side[] = [
  { dx: 0, dy: 1 },
  { dx: 0, dy: -1 },
  { dx: 1, dy: 0 },
  { dx: -1, dy: 0 },
]
const key = (x: number, y: number) => `${x},${y}`
/** The cells of a volume along one of its sides, in order. */
const edgeCells = (v: Volume, { dx, dy }: Side) =>
  dy
    ? Array.from({ length: v.x1 - v.x0 }, (_, i) => ({ x: v.x0 + i, y: dy > 0 ? v.y1 - 1 : v.y0 }))
    : Array.from({ length: v.y1 - v.y0 }, (_, i) => ({ x: dx > 0 ? v.x1 - 1 : v.x0, y: v.y0 + i }))

/** The spine and the halls of a split chain, the spine first. */
function splitHalls(split: Split, style: Style, r: Random): Volume[] {
  const at = (n: number) => (split.floors[n] ?? 0) / STOREY
  const tallest = Math.max(...split.halls.map((h) => h.storeys))
  // as high as the halls or well over them: one wall's step leaves no room for their roofs
  const raised = pick(r, [0, 2, 2, 3])
  const walls = split.halls.map(({ storeys, ...h }) => ({
    ...h,
    storeys: at(storeys),
    floors: split.floors.slice(0, storeys).map((z) => z / STOREY),
  }))
  const floors = split.floors.slice(0, tallest).map((z) => z / STOREY)
  const spine = { ...split.spine, storeys: at(tallest) + raised, floors, busy: true }
  return roofed([spine, ...walls], style, r)
}

/**
 * The building a seed gives for a floor, or for a chain split over halls and storeys, or null
 * when nothing stands on it. The same floor and seed always give the same building.
 */
export function designBuilding(
  site: Factory | Split,
  seed: number,
  boxesOf: (part: Part) => Box[] | undefined = () => undefined,
): Building | null {
  const split = 'spine' in site ? site : null
  const solids = 'spine' in site ? site.solids : solidsOf(site, boxesOf)
  if (!solids.length) return null
  const style = styleOf(seed)
  const r = random(seed ^ 0x9e3779b9)
  const F = FOUNDATION
  const pieces: Piece[] = []
  const add = (
    kind: PieceKind,
    tone: Tone,
    [x, y, z]: [number, number, number],
    [w, d, h]: [number, number, number],
    more: Partial<Pick<Piece, 'turn' | 'rise' | 'overhead'>> = {},
  ) =>
    pieces.push({
      kind,
      tone,
      x,
      y,
      z,
      turn: 0,
      size: { x: w, y: d, z: h },
      rise: 0,
      overhead: false,
      ...more,
    })

  const halls = 'spine' in site ? splitHalls(site, style, r) : hallsOf(site, solids, style, r)
  const volumes = [...halls]
  const covered = new Map<string, Volume>()
  const cover = (v: Volume) => {
    for (let x = v.x0; x < v.x1; x++) for (let y = v.y0; y < v.y1; y++) covered.set(key(x, y), v)
  }
  halls.forEach(cover)
  const reserved = new Set<string>()
  const isFree = (x0: number, x1: number, y0: number, y1: number) => {
    for (let x = x0; x < x1; x++)
      for (let y = y0; y < y1; y++)
        if (covered.has(key(x, y)) || reserved.has(key(x, y))) return false
    return true
  }
  /** Wall cells with something else in them: by cell and side. */
  const doors = new Map<string, 'main' | 'dock'>()
  const doorKey = (x: number, y: number, s: Side) => `${key(x, y)}|${s.dx},${s.dy}`

  // docks: where items come in and leave, a gate beside each marker that has a wall there
  for (const p of 'spine' in site ? [] : site.parts) {
    if (p.row) continue
    const [x, y] = [cell(p.x), cell(p.y)]
    for (const dx of [-1, 1] as const) {
      const wall = x + dx
      if (!covered.has(key(wall, y)) || covered.has(key(wall + dx, y))) continue
      doors.set(doorKey(wall, y, { dx, dy: 0 }), 'dock')
      for (let k = 1; k <= 3; k++) reserved.add(key(wall + k * dx, y))
    }
  }

  if (split) {
    const dy = style.front > 0 ? -1 : 1
    const y = dy > 0 ? split.spine.y1 - 1 : split.spine.y0
    for (const x of split.docks) {
      doors.set(doorKey(x, y, { dx: 0, dy }), 'dock')
      for (let k = 1; k <= 3; k++) reserved.add(key(x, y + k * dy))
    }
  }

  // the main entrance: in the middle of the largest hall's front, or the spine's
  const main = halls.reduce((a, b) =>
    !split && (b.x1 - b.x0) * b.storeys > (a.x1 - a.x0) * a.storeys ? b : a,
  )
  const longest = halls.reduce((a, b) => (b.x1 - b.x0 > a.x1 - a.x0 ? b : a))
  const front: Side = { dx: 0, dy: style.front }
  const frontY = style.front > 0 ? main.y1 : main.y0 - 1
  const doorWidth = (main.x1 - main.x0) % 2 ? 1 : 2
  const doorX = Math.floor((main.x0 + main.x1 - doorWidth) / 2)
  for (let x = doorX; x < doorX + doorWidth; x++) {
    doors.set(doorKey(x, frontY - style.front, front), 'main')
    for (let k = 0; k < 6; k++) reserved.add(key(x, frontY + k * style.front))
  }

  if (style.annex) {
    // a low wing along the back, leaning on the longest wall there
    const back = -style.front
    const host = longest
    const depth = 1 + Math.floor(r() * 2)
    const length = Math.max(3, Math.round((host.x1 - host.x0) * (0.4 + 0.6 * r())))
    const spare = host.x1 - host.x0 - length
    const x0 = host.x0 + pick(r, [0, Math.floor(spare / 2), spare])
    const y0 = back > 0 ? host.y1 : host.y0 - depth
    const up = Array.from({ length: depth }, (_, k) => ({ a: k * 100, b: (k + 1) * 100 }))
    if (host.storeys >= 2 && spare >= 0 && isFree(x0, x0 + length, y0, y0 + depth)) {
      const annex: Volume = {
        role: 'annex',
        x0,
        x1: x0 + length,
        y0,
        y1: y0 + depth,
        storeys: Math.max(1, Math.min(2, host.storeys - 2)),
        floors: [0],
        across: 'y',
        slopes: back > 0 ? up.map(({ a, b }) => ({ a: b, b: a })).reverse() : up,
      }
      volumes.push(annex)
      cover(annex)
    }
  }
  const highest = Math.max(...halls.map((h) => h.storeys * STOREY + peak(h)))
  const towerTop = Math.ceil(highest / STOREY) + 1 + Math.floor(r() * 3)
  const corners = halls.flatMap((h) =>
    [h.x0, h.x1 - 2].flatMap((x) => [
      { x, y: h.y1 },
      { x, y: h.y0 - 2 },
    ]),
  )
  for (let left = style.towers; left > 0 && corners.length;) {
    // the front's corners first: a tower is there to be seen
    const seen = corners.filter((c) => c.y >= 0 === style.front > 0)
    const from = seen.length ? seen : corners
    const at = from[Math.floor(r() * from.length)]
    if (!at) break
    corners.splice(corners.indexOf(at), 1)
    if (!isFree(at.x - 1, at.x + 3, at.y, at.y + 2)) continue
    const tower: Volume = {
      role: 'tower',
      x0: at.x,
      x1: at.x + 2,
      y0: at.y,
      y1: at.y + 2,
      storeys: towerTop - (style.towers - left) * 2,
      floors: [0],
      across: r() < 0.5 ? 'x' : 'y',
      slopes: style.roof === 'gable' || style.roof === 'gables' ? gable(2, 400) : gable(2, 0),
    }
    volumes.push(tower)
    cover(tower)
    left--
  }

  for (const v of volumes) raise(v)

  function raise(v: Volume) {
    const eaves = v.storeys * STOREY
    for (const side of SIDES) {
      const cells = edgeCells(v, side)
      const beyond = (c: { x: number; y: number }) => covered.get(key(c.x + side.dx, c.y + side.dy))
      const turn = side.dy ? 0 : 90
      const at = (c: { x: number; y: number }, out = 0): [number, number] => [
        (c.x + 0.5 + side.dx / 2) * F + side.dx * out,
        (c.y + 0.5 + side.dy / 2) * F + side.dy * out,
      ]
      // runs of cells with the same thing beyond them: each is composed on its own
      const runs: { cells: typeof cells; other: Volume | undefined }[] = []
      for (const c of cells) {
        const last = runs.at(-1)
        const other = beyond(c)
        if (last && last.other === other) last.cells.push(c)
        else runs.push({ cells: [c], other })
      }
      for (const { cells: run, other } of runs) {
        const n = run.length
        // below this the other volume stands against the wall, or its roof does
        const shut = other ? other.storeys * STOREY + peak(other) : 0
        const open = other && (v.role !== 'hall' || other.role === 'hall') ? other.storeys : 0
        run.forEach((c, k) => {
          const door = doors.get(doorKey(c.x, c.y, side))
          const [x, y] = at(c)
          for (let s = open; s < v.storeys; s++) {
            const z = s * STOREY
            // each floor's windows are composed on their own, as if it were the ground's
            const base = v.floors.findLast((f) => f <= s) ?? 0
            const ceiling = v.floors.find((f) => f > s) ?? v.storeys
            const isGate =
              (door === 'dock' && s === 0) || (door === 'main' && s < 2 && s < v.storeys - 1)
            const isGlass =
              v.role === 'tower'
                ? s > 0 && (k === 0) === side.dx + side.dy > 0
                : door === 'main' ||
                  (v.role === 'annex'
                    ? s === v.storeys - 1 && k % 4 !== 3
                    : glazed(style.facade, style.bay, k, n, s - base, ceiling - base))
            const kind = isGate ? 'gate' : isGlass && z >= shut ? 'window' : 'wall'
            const striped =
              (style.stripe === 'top' && s === v.storeys - 1) ||
              (style.stripe === 'second' && s === 1 && v.role === 'hall')
            const tone = kind === 'gate' ? 'accent' : s === 0 ? 'base' : striped ? 'accent' : 'wall'
            add(kind, tone, [x, y, z], [F, 40, STOREY], { turn })
          }
          // bands over the base and at the eaves
          const [bx, by] = at(c, 25)
          if (!open && v.storeys > 1 && !door)
            add('beam', 'frame', [bx, by, STOREY - 25], [F, 50, 50], { turn })
          if (open < v.storeys) {
            add('beam', 'frame', [bx, by, eaves - 40], [F, 90, 80], { turn })
          }
          for (const f of v.floors) {
            if (f > open) add('beam', 'frame', [bx, by, f * STOREY - 100], [F, 60, 100], { turn })
          }
          // a flat roof hides behind a parapet
          if (open < v.storeys && !peak(v))
            add('wall', 'wall', [x, y, eaves], [F, 40, 100], { turn, overhead: true })
        })
        // pilasters between bays and at the run's ends, symmetric about its middle
        const from = Math.max(open * STOREY, other?.role === 'annex' ? shut : 0)
        for (let k = 0; k <= n; k++) {
          const c = run[Math.min(k, n - 1)]
          const end = k === 0 || k === n
          if (!c || from >= eaves || (v.role !== 'hall' && !end)) continue
          const m = Math.min(k, n - k)
          if (!end && (m % style.bay || (style.facade === 'ribbon' && m % (2 * style.bay))))
            continue
          const [x, y] = at(c, 30)
          const along = (k === n ? 0.5 : -0.5) * F
          const wide = end ? 140 : 90
          add(
            'pillar',
            'frame',
            [x + (side.dy ? along : 0), y + (side.dx ? along : 0), from],
            [wide, wide, eaves - from],
          )
        }
        // a walkway along the inside of the long walls, a storey up, clear of doors
        if (v.role === 'hall' && !v.busy && side.dy && !open && (v.floors[1] ?? v.storeys) > 2) {
          for (const c of run) {
            if (doors.has(doorKey(c.x, c.y, side))) continue
            const [x, y] = at(c, -130)
            const [rx, ry] = at(c, -220)
            add('walkway', 'frame', [x, y, STOREY], [F, 200, 20], { turn })
            add('railing', 'accent', [rx, ry, STOREY + 20], [F, 10, 110], { turn })
          }
        }
      }
    }
    cap(v)
  }

  /** The roof, the walls that fill its ends and the glass where it steps. */
  function cap(v: Volume) {
    const eaves = v.storeys * STOREY
    const alongX = v.across === 'x'
    const [from, to] = alongX ? [v.y0, v.y1] : [v.x0, v.x1]
    const start = alongX ? v.x0 : v.y0
    const xy = (u: number, w: number): [number, number] =>
      alongX ? [(start + u) * F, w * F] : [w * F, (start + u) * F]
    const up = alongX ? 0 : 90
    const down = alongX ? 180 : 270
    const n = v.slopes.length
    const pane = Math.floor(n / 4)
    v.slopes.forEach(({ a, b, glass }, k) => {
      const low = eaves + Math.min(a, b)
      const rise = Math.abs(b - a)
      const turn = b >= a ? up : down
      for (let w = from; w < to; w++) {
        // glass stops short of the ends, and a beam's width apart every few cells
        const inner = w > from && w < to - 1
        // and a wide sloping roof gets a row of single panes up each side
        const row =
          v.role === 'hall' &&
          n >= 6 &&
          k !== 0 &&
          k !== n - 1 &&
          (k === pane || k === n - 1 - pane)
        const lit = inner && (glass ? (w - from) % 4 !== 0 : row && (w - from) % 3 === 1)
        const [x, y] = xy(k + 0.5, w + 0.5)
        add(lit ? 'skylight' : 'roof', lit ? 'glass' : 'roof', [x, y, low], [F, F, 30], {
          turn,
          rise,
          overhead: true,
        })
      }
      for (const end of [from, to]) {
        // half a wall in, so roofs that meet over open halls don't share a plane
        const [x, y] = xy(k + 0.5, end)
        const inward = end === from ? 30 : -30
        const place = (z: number): [number, number, number] =>
          alongX ? [x, y + inward, z] : [x + inward, y, z]
        const centred = Math.abs(k + 0.5 - n / 2) < n / 4
        for (let z = eaves; z < low; z += STOREY) {
          const h = Math.min(STOREY, low - z)
          const window = h === STOREY && centred
          add(window ? 'window' : 'wall', 'wall', place(z), [F, 40, h], {
            turn: up,
            overhead: true,
          })
        }
        if (rise) add('wall', 'wall', place(low), [F, 40, 0], { turn, rise, overhead: true })
      }
    })
    for (let k = 0; k <= n; k++) {
      const [a, b] = [v.slopes[k - 1]?.b ?? 0, v.slopes[k]?.a ?? 0]
      if (a === b) continue
      const [low, high] = [eaves + Math.min(a, b), eaves + Math.max(a, b)]
      for (let w = from; w < to; w++) {
        const [x, y] = xy(k, w + 0.5)
        for (let z = low; z < high; z += STOREY) {
          const h = Math.min(STOREY, high - z)
          add(h >= 300 ? 'window' : 'wall', 'wall', [x, y, z], [F, 40, h], {
            turn: alongX ? 90 : 0,
            overhead: true,
          })
        }
        add('beam', 'frame', [x, y, high - 10], [F, 90, 50], {
          turn: alongX ? 90 : 0,
          overhead: true,
        })
      }
    }
    // tie beams from wall to wall
    if (v.role !== 'hall') return
    for (let w = from + style.bay; w < to; w += style.bay) {
      for (let k = 0; k < n; k++) {
        const [x, y] = xy(k + 0.5, w)
        add('beam', 'frame', [x, y, eaves - 50], [F, 40, 50], { turn: up, overhead: true })
      }
    }
  }

  // over the entrance: a canopy on two posts, a sign, taller pillars either side
  const [doorMid, wallY] = [(doorX + doorWidth / 2) * F, (style.front > 0 ? main.y1 : main.y0) * F]
  const out = style.front
  const portal = doorWidth * F
  const canopyZ = main.storeys > 2 ? 2 * STOREY : STOREY
  add('roof', 'accent', [doorMid, wallY + out * 300, canopyZ], [portal + 200, 600, 40])
  add('beam', 'accent', [doorMid, wallY + out * 60, canopyZ + 100], [portal * 0.7, 40, 180])
  for (const s of [-1, 1]) {
    const x = doorMid + s * (portal / 2)
    add('pillar', 'frame', [x, wallY + out * 60, 0], [200, 200, main.storeys * STOREY + 200])
    add('pillar', 'frame', [x, wallY + out * 540, 0], [60, 60, canopyZ])
    add('lamp', 'light', [x, wallY + out * 200, STOREY * 0.75], [40, 40, 80])
  }
  for (const v of halls) {
    for (const side of SIDES) {
      for (const c of edgeCells(v, side)) {
        if (doors.get(doorKey(c.x, c.y, side)) !== 'dock') continue
        const [x, y] = [(c.x + 0.5 + side.dx / 2) * F, (c.y + 0.5 + side.dy / 2) * F]
        const turn = side.dx ? 0 : 90
        add('roof', 'accent', [x + side.dx * 170, y + side.dy * 170, STOREY], [340, F, 30], {
          turn,
        })
      }
    }
  }

  // chimney stacks behind the main hall, evenly spaced, banded near the top
  const back = -style.front
  const stackTop = Math.ceil((highest * 1.25) / STOREY) * STOREY + STOREY
  const stackY =
    back > 0 ? Math.max(...volumes.map((v) => v.y1)) : Math.min(...volumes.map((v) => v.y0)) - 1
  const rear = split ? longest : main
  const stackX = rear.x0 + 1 + Math.floor(r() * Math.max(1, rear.x1 - rear.x0 - 2 * style.stacks))
  let standing = 0
  for (let i = 0; i < style.stacks; i++) {
    const cx = stackX + 2 * i
    if (cx >= rear.x1 || !isFree(cx, cx + 1, stackY, stackY + 1)) continue
    const [x, y] = [(cx + 0.5) * F, (stackY + 0.5) * F]
    add('pillar', 'base', [x, y, 0], [600, 600, STOREY])
    add('pillar', 'wall', [x, y, STOREY], [400, 400, stackTop - STOREY])
    add('beam', 'accent', [x, y, stackTop - 2 * STOREY], [440, 440, 200])
    add('beam', 'frame', [x, y, stackTop - 60], [460, 460, 60])
    reserved.add(key(cx, stackY))
    standing++
  }

  // grounds: the floor inside, an apron around everything, a path to the door
  const ground = new Map<string, Tone>()
  const around = (x: number, y: number, by: number) => {
    for (let i = x - by; i <= x + by; i++)
      for (let j = y - by; j <= y + by; j++)
        if (!ground.has(key(i, j))) ground.set(key(i, j), 'apron')
  }
  for (const k of covered.keys()) {
    const [x = 0, y = 0] = k.split(',').map(Number)
    around(x, y, 1)
  }
  if (standing)
    for (const k of reserved) if (Number(k.split(',')[1]) === stackY) ground.set(k, 'apron')
  for (const k of covered.keys()) ground.set(k, 'floor')
  for (let x = doorX; x < doorX + doorWidth; x++)
    for (let k = 0; k < 6; k++) ground.set(key(x, frontY + k * style.front), 'path')
  for (const [k, tone] of ground) {
    const [x = 0, y = 0] = k.split(',').map(Number)
    add('foundation', tone, [(x + 0.5) * F, (y + 0.5) * F, -100], [F, F, 100])
  }
  for (let k = 1; k < 6; k += 2) {
    for (const s of [-1, 1]) {
      const [x, y] = [doorMid + s * (portal / 2 - 60), (frontY + 0.5 + k * style.front) * F]
      add('pillar', 'frame', [x, y, 0], [25, 25, 450])
      add('lamp', 'light', [x, y, 450], [70, 70, 50])
    }
  }

  // the floors over the ground, the columns under them and railings where they end
  const cuts = split ? split.floors.slice(0, -1).map((z) => (z ? z - 100 : 0)) : [0]
  if (split) furnish(split)

  function furnish({ floors, spine }: Split) {
    // by foundation: what stands in it, to look up what a piece would run into
    const here = new Map<string, Solid[]>()
    for (const s of solids) {
      for (let x = cell(s.min.x); x < cellEnd(s.max.x); x++) {
        for (let y = cell(s.min.y); y < cellEnd(s.max.y); y++) {
          const list = here.get(key(x, y))
          if (list) list.push(s)
          else here.set(key(x, y), [s])
        }
      }
    }
    const meets = (b: Box) => {
      for (let x = cell(b.min.x); x < cellEnd(b.max.x); x++) {
        for (let y = cell(b.min.y); y < cellEnd(b.max.y); y++) {
          const hit = here
            .get(key(x, y))
            ?.some((s) =>
              (['x', 'y', 'z'] as const).every((k) => s.min[k] < b.max[k] && b.min[k] < s.max[k]),
            )
          if (hit) return true
        }
      }
      return false
    }
    for (const v of halls) {
      v.floors.forEach((f, i) => {
        const z = f * STOREY
        const top = (floors[i + 1] ?? v.storeys * STOREY) - (i + 1 < v.floors.length ? 100 : 60)
        for (let x = v.x0; x < v.x1; x++) {
          for (let y = v.y0; y < v.y1; y++) {
            const [x0, y0] = [x * F, y * F]
            // the spine's floors are where belts run on them, open where one rises through
            const [through, over] = [
              box(x0, x0 + F, y0, y0 + F, z - 100, z),
              box(x0, x0 + F, y0, y0 + F, z, z + 800),
            ]
            if (f && (!v.busy || (meets(over) && !meets(through))))
              add('foundation', 'floor', [x0 + F / 2, y0 + F / 2, z - 100], [F, F, 100])
            if (v.busy || x === v.x0 || y === v.y0 || (x - v.x0) % 3 || (y - v.y0) % 3) continue
            if (i + 1 < v.floors.length && !meets(box(x0 - 35, x0 + 35, y0 - 35, y0 + 35, z, top)))
              add('pillar', 'frame', [x0, y0, z], [60, 60, top - z])
          }
        }
        if (!f || (v.x0 !== spine.x1 && v.x1 !== spine.x0)) return
        const x = v.x0 === spine.x1 ? v.x0 * F + 20 : v.x1 * F - 20
        for (let y = v.y0; y < v.y1; y++) {
          if (!meets(box(x - 10, x + 10, y * F, (y + 1) * F, z, z + 110)))
            add('railing', 'accent', [x, (y + 0.5) * F, z], [F, 10, 110], { turn: 90 })
        }
      })
    }
  }

  const X = volumes.flatMap((v) => [v.x0 * F, v.x1 * F])
  const Y = volumes.flatMap((v) => [v.y0 * F, v.y1 * F])
  const top = Math.max(...pieces.map((p) => p.z + p.size.z + p.rise))
  /** Cut where each storey ends, so that a storey can be looked into from above. */
  const cut = <T>(of: T, from: number, to: number, part: (of: T, z: number, h: number) => T) => {
    const at = [from, ...cuts.filter((z) => z > from && z < to), to]
    return at.slice(1).map((z, i) => part(of, at[i] ?? from, z - (at[i] ?? from)))
  }
  return {
    pieces: pieces.flatMap((p) =>
      p.kind === 'pillar'
        ? cut(p, p.z, p.z + p.size.z, (p, z, h) => ({ ...p, z, size: { ...p.size, z: h } }))
        : [p],
    ),
    solids: solids.flatMap((s) =>
      cut(s, s.min.z, s.max.z, (s, z, h) => ({
        ...s,
        min: { ...s.min, z },
        max: { ...s.max, z: z + h },
      })),
    ),
    style,
    halls: split ? new Set(split.halls.map((h) => h.hall)).size : halls.length,
    storeys: cuts.length,
    cuts,
    covers: covered.size,
    bounds: box(Math.min(...X), Math.max(...X), Math.min(...Y), Math.max(...Y), 0, top),
  }
}
