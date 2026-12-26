/**
 * The floor plan's rows: one recipe card as a row of its buildings, side by side, fed and
 * emptied by one line per item along the row (a manifold). The floor that places them
 * together is factory.ts. Rules in docs/floor-plan.md.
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
  /** Its place among the lines on its side, from the floor up: belts first, pipes over them. */
  level: number
  /** How high it runs, cm from the floor to its middle: `CARRY` for a belt on the floor. */
  z: number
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
  /**
   * A long row folded in two: the rest of its buildings, each turned 180° about its
   * origin, the origins at `origins` along the line `y`, so their shared lines fall on
   * the first half's. `ports` as the row's, before that turn: an item may take another port
   * there, to face its port in the first half. Null when the row doesn't fold.
   */
  fold: { y: number; origins: number[]; ports: RowPort[] } | null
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
/** How high a belt runs on the floor: where the ports of buildings, splitters and mergers are. */
export const CARRY = 100
/** What a lift takes along its feeder; also the step pipes stack in, a support's. */
const STEP = 200
/** The tightest turn of a belt or pipe, cm (wiki). */
export const RADIUS = 200
/** Half a pipe's width, a little more than drawn in the game. */
const PIPE = 65
/** Room for one belt's lift: line ends this far apart don't stand in one another's way, cm. */
const APART = 200

/** How high belts go at a line's end: from the lowest to the highest, cm, as `RowLine.z`. */
export type Climb = { low: number; high: number }
/**
 * Where belts meet each line at its row's end, across the row. Lines on a side run over one
 * another, so there some jog outward until all stand apart: the innermost first, one whose
 * `climbs` keep clear of the lines that have to pass its spot; the upper one when even.
 */
export function endsOf(
  row: Pick<Row, 'lines'>,
  climbs: (line: RowLine) => Climb = ({ z }) => ({ low: z, high: z }),
): Map<RowLine, number> {
  const ends = new Map<RowLine, number>()
  for (const s of [1, -1]) {
    const left = row.lines.filter((l) => (l.y < 0 ? -1 : 1) === s).sort((a, b) => b.z - a.z)
    const spots: number[] = []
    const hits = (l: RowLine) => {
      const { low, high } = climbs(l)
      const passes = (o: RowLine) => o.direction === l.direction && s * o.y < s * l.y + APART
      return left.filter((o) => o !== l && passes(o) && low <= o.z && o.z <= high).length
    }
    while (left.length) {
      const next = left.reduce((best, l) => (hits(l) < hits(best) ? l : best))
      let y = s * next.y
      for (const spot of spots.sort((a, b) => a - b))
        if (Math.abs(spot - y) < APART) y = spot + APART
      spots.push(y)
      ends.set(next, s * y)
      left.splice(left.indexOf(next), 1)
    }
  }
  return ends
}

/** The shortest belt and pipe the game builds, cm (wiki). */
export const SHORTEST = { belt: 50, pipe: 100 }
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
/** A box turned 90° with its building, as `Row.turn` says. */
export const turnedBox = (b: Box): Box => ({
  min: { x: -b.max.y, y: b.min.x, z: b.min.z },
  max: { x: -b.min.y, y: b.max.x, z: b.max.z },
})

/** How far along a pipe runs to climb `h` in two bends, with a stretch straight up from 4 m. */
export const climbRun = (h: number) =>
  h < 2 * RADIUS ? 2 * Math.sqrt(RADIUS ** 2 - (RADIUS - h / 2) ** 2) : 2 * RADIUS
/** How far from where it starts a pipe climbing `h` has its underside `up` above its middle there. */
function climbedPast(h: number, up: number): number {
  if (up <= -PIPE) return 0
  const first = Math.sqrt((RADIUS + PIPE) ** 2 - Math.max(0, RADIUS - up) ** 2)
  return h < 2 * RADIUS ? Math.min(first, climbRun(h)) : first
}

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
  if (!machine?.footprint) return { reason: `No footprint read for ${name}.` }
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
      // and its belt or pipe has to have room to turn there
      const turns = d * x + RADIUS - COLUMN / 2
      let start = Math.max(d * exit, turns, reached.get(d) ?? -Infinity)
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

    // a second line on a side goes a level up: belts first, so pipes stack over them, the
    // lower ports' first, so no feeder climbs through another's
    const stacked = new Map<Port, Pick<RowLine, 'level' | 'z' | 'y'>>()
    for (const s of [1, -1] as const) {
      const here = placed.filter(({ original }) => routes.get(original)?.side === s)
      const pipe = (p: Port) => Number(p.kind === 'pipe')
      here.sort(
        ({ port: a }, { port: b }) => pipe(a) - pipe(b) || (pipe(a) && a.position.z - b.position.z),
      )
      const spots = stackedOn(
        s * edgeY(s),
        here.map(({ original, port }) => ({
          kind: port.kind,
          x: routes.get(original)?.bend ?? port.position.x,
          z: Math.round(port.position.z),
          out: s * port.position.y + (routes.get(original)?.bend == null ? 0 : RADIUS),
        })),
      )
      here.forEach(({ original }, level) => {
        const spot = spots[level]
        if (spot) stacked.set(original, { level, z: spot.z, y: s * spot.y })
      })
    }

    const lines: RowLine[] = []
    const ports = placed.map(({ original, port }): RowPort => {
      const use = used.get(original)
      const route = routes.get(original)
      const spot = stacked.get(original)
      if (!use || !route || !spot) return { ...port, itemId: null, line: null, bend: null }
      const line: RowLine = {
        itemId: use.itemId,
        kind: port.kind,
        direction: use.direction,
        ...spot,
        ratePerMin: use.ratePerMin,
        lines: linesOf(use.itemId, use.ratePerMin),
        feeder: linesOf(use.itemId, use.ratePerMin / count),
      }
      lines.push(line)
      return { ...port, itemId: use.itemId, line, bend: route.bend }
    })

    const bounds = {
      x0: 0,
      x1: count * pitch,
      y0: -reachOfEnds(footprint, lines, -1),
      y1: reachOfEnds(footprint, lines, 1),
    }
    return {
      count,
      turn,
      footprint,
      outline,
      ports,
      pitch,
      origins,
      fold: null,
      lines,
      bounds,
      foundations: inFoundations(bounds),
    }
  }
  // both ways round; the row that takes less room wins, then the one with fewer belts
  // squeezed between buildings (pipes bend easier), then the unturned one
  const area = (r: Row) =>
    r.bounds.x1 * (reach(r.footprint, r.lines, 1) + reach(r.footprint, r.lines, -1))
  const squeezed = (r: Row) => r.ports.filter((p) => p.bend !== null && p.kind === 'belt').length
  const [plain, sideways] = [place(0), place(90)]
  const better = area(sideways) - area(plain) || squeezed(sideways) - squeezed(plain)
  return folded(better < 0 ? sideways : plain)
}

/**
 * Where the lines on one side of a building run, from the lowest up: how high, and how far
 * out. `feeds` are the ports they serve in that order; `out` is where a feeder is on its way
 * straight to its line, as `edge` measured outward. Each line leaves its own feeders the
 * room to climb, and those of the lines over it the room to pass its splitters.
 */
function stackedOn(
  edge: number,
  feeds: { kind: Port['kind']; x: number; z: number; out: number }[],
): { z: number; y: number }[] {
  const lines: { z: number; top: number; near: number }[] = []
  for (const f of feeds) {
    const below = lines.at(-1)?.top ?? 0
    const half = STEP / 2
    // a pipe leaves its port's height only for what stands there, by whole supports
    let z =
      f.kind === 'belt'
        ? lines.length * LEVEL + CARRY
        : f.z + Math.max(0, Math.ceil((below + half - f.z) / STEP)) * STEP
    // straight over another (the Chemical Reactor's), two climbs of 2 m would touch
    // ponytail: two of 4 m and more would meet; no building has such ports over two belts
    if (
      f.kind === 'pipe' &&
      feeds.some((o, i) => {
        const line = lines[i]
        return (
          line &&
          o.kind === 'pipe' &&
          Math.abs(o.x - f.x) < 2 * PIPE &&
          line.z > o.z &&
          line.z - o.z === z - f.z
        )
      })
    )
      z += STEP
    const climb = z - f.z
    const room =
      climb < 1
        ? SHORTEST[f.kind]
        : f.kind === 'belt'
          ? STEP
          : Math.max(SHORTEST.pipe, climbRun(climb))
    for (const l of lines) {
      const past = f.kind === 'belt' ? STEP : climbedPast(climb, l.top - f.z)
      l.near = Math.max(l.near, Math.ceil(f.out + past))
    }
    lines.push({ z, top: z + half, near: Math.max(edge, Math.ceil(f.out + room)) })
  }
  // belts one over another, for lifts and poles straight up
  const belts = Math.max(...lines.filter((_, i) => feeds[i]?.kind === 'belt').map((l) => l.near))
  let y = belts + HALF_ATTACHMENT.belt
  return lines.map(({ z, near }, i) => {
    // never nearer than the line below, so the drawing keeps them in order
    if (feeds[i]?.kind === 'pipe') y = Math.max(y, near + HALF_ATTACHMENT.pipe)
    return { z, y }
  })
}

/** How far a row reaches across to side `s`: its buildings, its lines and their attachments. */
const reach = (footprint: Box, lines: RowLine[], s: 1 | -1) =>
  Math.max(
    s * (s > 0 ? footprint.max.y : footprint.min.y),
    ...lines.map((l) => s * l.y + HALF_ATTACHMENT[l.kind]),
  )
/** `reach`, with room for the lines' ends led apart. */
const reachOfEnds = (footprint: Box, lines: RowLine[], s: 1 | -1) =>
  Math.max(reach(footprint, lines, s), ...[...endsOf({ lines }).values()].map((y) => s * y))
const inFoundations = (b: Row['bounds']) => ({
  x: Math.ceil((b.x1 - b.x0) / FOUNDATION - 1e-9),
  y: Math.ceil((b.y1 - b.y0) / FOUNDATION - 1e-9),
})

/** A row longer than this folds in two, if it can. */
const FOLD = 6 * FOUNDATION

/**
 * A long row folded in two across its input lines: the second half of its buildings
 * turned 180° on the far side of them, so each splitter feeds a building on both sides,
 * as "4Blast furnace all inputs output" does. Only a row with nothing but lines in on one
 * side and lines out on the other folds; each half keeps its own lines out.
 */
function folded(row: Row): Row {
  const on = (s: number) => row.lines.filter((l) => Math.sign(l.y) === s)
  const s = ([1, -1] as const).find(
    (s) =>
      on(s).length &&
      on(s).every((l) => l.direction === 'in') &&
      on(-s).every((l) => l.direction === 'out'),
  )
  if (!s || row.count < 2 || row.bounds.x1 <= FOLD) return row
  // the shared lines all run as far out as the farthest, so they are shared
  const y = s * Math.max(...on(s).map((l) => s * l.y))
  const moved = new Map(on(s).map((l) => [l, { ...l, y }]))
  const lines = row.lines.map((l) => moved.get(l) ?? l)
  const ports = row.ports.map((p) => ({ ...p, line: (p.line && moved.get(p.line)) ?? p.line }))
  const half = Math.ceil(row.count / 2)
  const rest = row.count - half
  // turned, a building's side gaps swap sides
  const before = (row.origins[0] ?? 0) + row.footprint.min.x
  const after = row.pitch - (row.footprint.max.x - row.footprint.min.x) - before
  const start = after + row.footprint.max.x
  const facing = faced({ ...row, ports }, new Set(moved.values()), start, (half - rest) * row.pitch)
  if (!facing) return row
  const [first, second] = [Math.max(0, -facing.shift), Math.max(0, facing.shift)]
  const y0 = -reachOfEnds(row.footprint, lines, -1)
  const y1 = reachOfEnds(row.footprint, lines, 1)
  const bounds = {
    x0: 0,
    x1: Math.max(first + half * row.pitch, second + rest * row.pitch),
    y0: Math.min(y0, 2 * y - y1),
    y1: Math.max(y1, 2 * y - y0),
  }
  return {
    ...row,
    ports,
    origins: row.origins.slice(0, half).map((o) => o + first),
    fold: {
      y: 2 * y,
      origins: Array.from({ length: rest }, (_, i) => i * row.pitch + start + second),
      ports: facing.ports,
    },
    lines,
    bounds,
    foundations: inFoundations(bounds),
  }
}

/** Where along its row, from the building's origin, a port's splitter stands. */
export const tapX = (p: RowPort) => p.bend ?? p.position.x

/**
 * How a folded row's second half stands against the first so that along every shared line
 * the two halves' splitters are one, or clear of each other: which port each item takes there,
 * and how far the half shifts along the row (the first half when negative). The shift that
 * makes the row longer the least wins, then the ports that share the most splitters. `start`
 * is the second half's first origin unshifted, `slack` how much shorter that half is. Null when
 * nothing fits.
 */
function faced(
  row: Row,
  shared: Set<RowLine>,
  start: number,
  slack: number,
): { shift: number; ports: RowPort[] } | null {
  const { pitch, ports } = row
  const feeds = ports.flatMap((port) =>
    port.line && shared.has(port.line) ? [{ port, line: port.line }] : [],
  )
  // the same place across and the same height: the feeders stay as they are
  const alike = (a: RowPort, b: RowPort) =>
    a === b ||
    (a.bend === null &&
      b.bend === null &&
      a.kind === b.kind &&
      a.direction === b.direction &&
      (b.line === null || shared.has(b.line)) &&
      Math.abs(a.position.y - b.position.y) < 1 &&
      Math.abs(a.position.z - b.position.z) < 1 &&
      a.facing.y === b.facing.y)
  let choices: RowPort[][] = [[]]
  for (const { port } of feeds)
    choices = choices.flatMap((taken) =>
      ports.filter((p) => alike(port, p) && !taken.includes(p)).map((p) => [...taken, p]),
    )
  // from the first half's splitter on a line to the second's, unshifted
  const apart = choices.map((taken) =>
    feeds.map(({ port }, i) => start - tapX(taken[i] ?? port) - (row.origins[0] ?? 0) - tapX(port)),
  )
  const wrap = (x: number) => x - pitch * Math.round(x / pitch)
  const longer = (shift: number) => Math.max(0, -shift, shift - slack)
  const steps = Array.from({ length: Math.floor(pitch / 50) }, (_, i) => wrap(i * 50))
  const shifts = [...new Set([...steps, ...apart.flat().map((x) => wrap(-x))])].sort(
    (a, b) => longer(a) - longer(b) || Math.abs(a) - Math.abs(b) || b - a,
  )
  for (const shift of shifts) {
    const fits = choices.flatMap((taken, c) => {
      const off = (apart[c] ?? []).map((x) => Math.abs(wrap(x + shift)))
      const clear = off.every((x, i) => {
        const kind = feeds[i]?.line.kind ?? 'belt'
        return x < 1 || x >= ATTACHMENT[kind] + SHORTEST[kind]
      })
      return clear ? [{ taken, met: off.filter((x) => x < 1).length }] : []
    })
    const [best] = fits.sort((a, b) => b.met - a.met)
    if (!best) continue
    const lineOf = new Map(best.taken.map((p, i) => [p, feeds[i]?.line ?? null]))
    const second = ports.map((p): RowPort => {
      if (!lineOf.has(p) && !(p.line && shared.has(p.line))) return p
      const line = lineOf.get(p) ?? null
      return { ...p, line, itemId: line?.itemId ?? null }
    })
    return { shift, ports: second }
  }
  return null
}
