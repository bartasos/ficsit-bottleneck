/**
 * A finished building around the factory floor: halls that follow the plan's outline, their
 * walls, windows and roofs, an entrance, side buildings and grounds, all drawn from a seed.
 * The floor itself is never changed. Rules in docs/building.md.
 */
import { allLevels, heightOf, type Factory, type Part } from './factory'
import {
  ATTACHMENT,
  CARRY,
  endsOf,
  FOUNDATION,
  tapX,
  turnedBox,
  type Row,
  type RowPort,
} from './layout'
import type { Box } from './pack'
import {
  crown,
  entrance,
  piers,
  rooftop,
  stack,
  towerHead,
  tree,
  visor,
  yardTank,
  type Add,
  type Flat,
  type Run,
} from './ornament'
import type { Split } from './split'
import {
  gable,
  glazed,
  pick,
  random,
  slopesOf,
  STOREY,
  styleOf,
  type Pane,
  type Random,
  type Slope,
  type Style,
  type Tone,
} from './styles'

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
  | 'plant'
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
  /** A window's pattern, or a shape other than a block: a cone or a four-sided spire over its size. */
  form?: Pane | 'round' | 'cone' | 'spire'
  /** Taken away to look inside: the roof and what stands on or over it. */
  overhead: boolean
  /** The top storey of the hall it is part of, 0 for the ground's: a taller hall has more that high. */
  top?: number
}
/** What the floor holds, as a box, cm: the building keeps clear of it. */
export type Solid = { kind: 'machine' | 'belt' | 'pipe' | 'marker'; itemId: string | null } & Box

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

const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): Box => ({
  min: { x: Math.min(x0, x1), y: Math.min(y0, y1), z: Math.min(z0, z1) },
  max: { x: Math.max(x0, x1), y: Math.max(y0, y1), z: Math.max(z0, z1) },
})
/** How far from its port a lift stands, cm, or a pipe that climbs. */
const CLIMB = 100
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
      ports: RowPort[],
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
        for (const p of ports) {
          if (!p.line) continue
          const turn = o + tapX(p)
          const { y, z } = p.line
          const [a, b] = [place(o + p.position.x, p.position.y), place(turn, p.position.y)]
          const c = place(turn, y)
          if (p.bend !== null) run(p.kind, p.line.itemId, a, b, p.position.z)
          // a lift, or a pipe's climb, stands next to the port
          const d = place(turn, p.position.y + Math.sign(y) * CLIMB)
          run(p.kind, p.line.itemId, b, d, p.position.z)
          if (Math.abs(z - p.position.z) > 40) run(p.kind, p.line.itemId, d, d, z, p.position.z)
          run(p.kind, p.line.itemId, d, c, z)
        }
      }
      for (const l of row.lines) {
        const inset = (Math.sign(length) * ATTACHMENT[l.kind]) / 2
        run(l.kind, l.itemId, place(inset, l.y), place(length - inset, l.y), l.z)
        // on to where the floor's belts meet it, in the first half
        if (length < 0) continue
        const [x, to] = [
          l.direction === 'in' ? 0 : length,
          (part.ends ?? endsOf(row)).get(l) ?? l.y,
        ]
        run(
          l.kind,
          l.itemId,
          place(l.direction === 'in' ? inset : x - inset, l.y),
          place(x, l.y),
          l.z,
        )
        if (to !== l.y) run(l.kind, l.itemId, place(x, l.y), place(x, to), l.z)
      }
    }
    const at = (x: number, y: number) => ({ x: part.x + x, y: part.y + y - row.bounds.y0 })
    strand(row.origins, row.ports, row.bounds.x1, at)
    const fold = row.fold
    if (!fold) return
    // the second half: the first turned 180° about the line fold.y
    strand(
      fold.origins.map((o) => -o),
      fold.ports,
      -row.bounds.x1,
      (x, y) => at(-x, fold.y - y),
    )
    for (const l of row.lines.filter((l) => Math.sign(l.y) !== Math.sign(fold.y))) {
      const x = row.bounds.x1 - ATTACHMENT[l.kind] / 2
      run(l.kind, l.itemId, at(x, l.y), at(x, fold.y - l.y), l.z)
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
    const levels = allLevels(b)
    b.points.forEach((p, i) => {
      const [q, level] = [b.points[i + 1], b.levels[i]]
      if (q && level !== undefined) run(kind, b.edge.itemId, p, q, heightOf(level) + CARRY)
      const [was = 0, next = 0] = [levels[i], levels[i + 1]]
      if (was !== next)
        run(kind, b.edge.itemId, p, p, heightOf(was) + CARRY, heightOf(next) + CARRY)
    })
  }
  return solids
}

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
    const roof = busy ? style.ridge : style.roof
    // ridges run the long way; rows of small roofs may run either way
    const long = w >= d ? 'y' : 'x'
    const rows = ['sawtooth', 'gables', 'waves', 'shed'].includes(roof)
    const across = rows ? (flip ? long : long === 'y' ? 'x' : 'y') : long
    const n = across === 'x' ? w : d
    // a lower hall's roof stays under the eaves of a taller one beside it
    const over = halls
      .filter((o) => o.storeys > storeys)
      .filter((o) => o.x0 <= x1 && x0 <= o.x1 && o.y0 <= y1 && y0 <= o.y1)
      .map((o) => (o.storeys - storeys) * STOREY)
    const most = Math.min(storeys * STOREY * 0.8, 1600, ...over)
    let slopes = slopesOf(roof, n, style.pitch, most)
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
  const raised = pick(r, style.pitch === 4 ? [0, 0, 4] : [0, 2, 2, 3])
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
  const add: Add = (kind, tone, [x, y, z], [w, d, h], more) =>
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
      storeys: towerTop - (style.towers === 4 ? 0 : (style.towers - left) * 2),
      floors: [0],
      across: r() < 0.5 ? 'x' : 'y',
      slopes: gable(2, style.tower === 'cabin' && style.roof.startsWith('gable') ? 400 : 0),
    }
    volumes.push(tower)
    cover(tower)
    left--
  }

  for (const v of volumes) {
    const before = pieces.length
    raise(v)
    if (v.role !== 'tower') for (const p of pieces.slice(before)) p.top = v.floors.length - 1
  }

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
        const outer = !other && v.role === 'hall' && n >= 3
        const first = run[0]
        if (!first) continue
        const [ox, oy] = at(first)
        const wall: Run = {
          n,
          eaves,
          at: (along, out) =>
            side.dy
              ? [ox - F / 2 + along, oy + side.dy * out]
              : [ox + side.dx * out, oy - F / 2 + along],
          turn,
          door: (k) => {
            const c = run[k]
            return !!c && doors.has(doorKey(c.x, c.y, side))
          },
          level: !peak(v) || (v.slopes[0]?.b === 0 && v.slopes.at(-1)?.a === 0),
        }
        // whether another part of the building goes on past each end of the run
        const past = (c: { x: number; y: number } | undefined, by: 1 | -1) =>
          !!c && covered.has(side.dy ? key(c.x + by, c.y) : key(c.x, c.y + by))
        const closed: [boolean, boolean] = [past(first, -1), past(run.at(-1), 1)]
        // piers that climb all the way are not cut by bands of another colour
        const band = style.pier === 'fin' ? 'wall' : 'frame'
        const jutting = outer && style.crown === 'visor' && v.storeys >= 3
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
                ? towerGlass(v, s, (k === 0) === side.dx + side.dy > 0)
                : door === 'main' ||
                  (v.role === 'annex'
                    ? s === v.storeys - 1 && k % 4 !== 3
                    : glazed(style.facade, style.bay, k, n, s - base, ceiling - base))
            const kind = isGate ? 'gate' : isGlass && z >= shut ? 'window' : 'wall'
            const striped =
              (style.stripe === 'top' && s === v.storeys - 1) ||
              (style.stripe === 'second' && s === 1 && v.role === 'hall')
            const tone = kind === 'gate' ? 'accent' : s === 0 ? 'base' : striped ? 'accent' : 'wall'
            // a pointed window is as high as its whole bay: only its top storey has the point
            const higher =
              style.pane === 'lancet' &&
              v.role === 'hall' &&
              s + 1 < ceiling &&
              glazed(style.facade, style.bay, k, n, s + 1 - base, ceiling - base)
            const form = door === 'main' ? 'bars' : higher ? 'jambs' : style.pane
            add(kind, tone, [x, y, z], [F, 40, STOREY], {
              turn,
              ...(kind === 'window' && form && { form }),
            })
          }
          // bands over the base and at the eaves
          const [bx, by] = at(c, 25)
          if (!open && v.storeys > 1 && !door)
            add('beam', 'frame', [bx, by, STOREY - 25], [F, 50, 50], { turn })
          if (open < v.storeys) {
            add('beam', 'frame', [bx, by, eaves - 40], [F, 90, 80], { turn })
          }
          for (const f of v.floors) {
            if (f > open) add('beam', band, [bx, by, f * STOREY - 100], [F, 60, 100], { turn })
          }
          // a flat roof hides behind a parapet
          const plain = !outer || style.crown === 'cornice' || style.crown === 'eave'
          if (jutting) visor(add, wall, k, closed)
          else if (open < v.storeys && !peak(v) && (plain || style.crown === 'visor'))
            add('wall', 'wall', [x, y, eaves], [F, 40, 100], { turn, overhead: true })
        })
        // pilasters between bays and at the run's ends, symmetric about its middle
        const from = Math.max(open * STOREY, other?.role === 'annex' ? shut : 0)
        const plain = !outer || style.pier === 'pilaster'
        if (outer) {
          piers(add, style, wall)
          crown(add, style, wall, closed)
        }
        for (let k = 0; k <= n && plain; k++) {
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
    if (v.role === 'tower') towerHead(add, style, (v.x0 + 1) * F, (v.y0 + 1) * F, eaves)
  }

  function towerGlass(v: Volume, s: number, left: boolean) {
    switch (style.tower) {
      case 'cabin':
        return s > 0 && left
      case 'setback':
      case 'shaft':
        return s > 0
      case 'slab':
        return s > 0 && s < v.storeys - 2 && left
      case 'lantern':
        return s >= v.storeys - 2 || (s > 0 && s % 2 === (left ? 0 : 1))
      case 'spire':
        return s === v.storeys - 1 || (s > 0 && s % 3 === 1)
    }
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
    const flats: Flat[] = []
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
        if (inner && !lit && a === b && k > 0 && k < n - 1)
          flats.push({ u: k, w, x, y, z: low + 30 })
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
    if (v.role === 'hall') rooftop(add, style, r, flats, alongX ? 90 : 0)
    // tie beams from wall to wall
    if (v.role !== 'hall') return
    for (let w = from + style.bay; w < to; w += style.bay) {
      for (let k = 0; k < n; k++) {
        const [x, y] = xy(k + 0.5, w)
        add('beam', 'frame', [x, y, eaves - 50], [F, 40, 50], { turn: up, overhead: true })
      }
    }
  }

  const [doorMid, wallY] = [(doorX + doorWidth / 2) * F, (style.front > 0 ? main.y1 : main.y0) * F]
  const portal = doorWidth * F
  const eaves = main.storeys * STOREY
  entrance(add, style, { x: doorMid, y: wallY, out: style.front, wide: portal, eaves })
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
    stack(add, style, (cx + 0.5) * F, (stackY + 0.5) * F, stackTop)
    reserved.add(key(cx, stackY))
    standing++
  }

  // tanks in a row beside a hall that has room for them, a cell away from it
  const tanks: { x: number; y: number }[] = []
  if (style.tanks) {
    const count = 2 + Math.floor(r() * 3)
    const spots = halls.flatMap((v) =>
      [v.x0 - 2, v.x1 + 1].flatMap((x) => {
        const y = Math.floor((v.y0 + v.y1 - count) / 2)
        return isFree(x - 1, x + 2, y - 1, y + count + 1) ? [{ x, y }] : []
      }),
    )
    const spot = spots[Math.floor(r() * spots.length)]
    const h = (2 + Math.floor(r() * 3)) * STOREY
    for (let i = 0; spot && i < count; i++) {
      const at = { x: spot.x, y: spot.y + i }
      yardTank(add, (at.x + 0.5) * F, (at.y + 0.5) * F, h)
      reserved.add(key(at.x, at.y))
      tanks.push(at)
    }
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
  for (const { x, y } of tanks) around(x, y, 1)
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

  // trees around the yard, and in pairs along the path where the style has many
  const planted = (x: number, y: number) => !ground.has(key(x, y)) && isFree(x, x + 1, y, y + 1)
  const wide = [...ground.keys()].map((k) => k.split(',').map(Number))
  const [gx, gy] = [wide.map(([x = 0]) => x), wide.map(([, y = 0]) => y)]
  for (let x = Math.min(...gx) - 4; x <= Math.max(...gx) + 4; x++) {
    for (let y = Math.min(...gy) - 4; y <= Math.max(...gy) + 4; y++) {
      const avenue =
        style.trees > 0.08 &&
        (x === doorX - 1 || x === doorX + doorWidth) &&
        (y - frontY) * style.front >= 0 &&
        (y - frontY) * style.front < 6
      const [chance, dx, dy] = [r(), r() - 0.5, r() - 0.5]
      if (!planted(x, y) || (!avenue && chance > style.trees)) continue
      const loose = avenue ? 0 : 400
      tree(add, r, (x + 0.5) * F + dx * loose, (y + 0.5) * F + dy * loose)
    }
  }

  // the floors over the ground, the columns under them and railings where they end
  const cuts = split ? split.floors.slice(0, -1).map((z) => (z ? z - 100 : 0)) : [0]
  if (split) furnish(split)

  function furnish({ floors, spine, storeys, origin }: Split) {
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
        const slabs = new Set(
          storeys[i]?.slabs.map((c) => key(c.x + origin.x / F, c.y + origin.y / F)),
        )
        const top = (floors[i + 1] ?? v.storeys * STOREY) - (i + 1 < v.floors.length ? 100 : 60)
        for (let x = v.x0; x < v.x1; x++) {
          for (let y = v.y0; y < v.y1; y++) {
            const [x0, y0] = [x * F, y * F]
            if (f && (!v.busy || slabs.has(key(x, y))))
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
  const cut = <T>(
    of: T,
    from: number,
    to: number,
    part: (of: T, z: number, h: number) => T,
    last = cuts.length - 1,
  ) => {
    const at = [from, ...cuts.slice(0, last + 1).filter((z) => z > from && z < to), to]
    return at.slice(1).map((z, i) => part(of, at[i] ?? from, z - (at[i] ?? from)))
  }
  return {
    pieces: pieces.flatMap((p) =>
      p.kind === 'pillar'
        ? cut(p, p.z, p.z + p.size.z, (p, z, h) => ({ ...p, z, size: { ...p.size, z: h } }), p.top)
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
