/**
 * The layout file: what the auto-builder mod reads to build a planned row in the game, every
 * part placed in 3D and every port it uses linked. The format and its limits are in
 * docs/layout-file.md; it changes there and here together.
 */
import { climbRun, RADIUS, SHORTEST, tapX, type Row, type RowLine } from './layout'
import type { RecipeRun } from './planner'
import type { Buildable, DataPack, Machine, Port, Vec3 } from './pack'

export const LAYOUT_FORMAT = 'bottleneck-layout'
export const LAYOUT_VERSION = 1

/** Degrees, as the game's `FRotator`: yaw turns x toward y. */
export type Rotation = { pitch: number; yaw: number; roll: number }
/** A port of a part, by the game's component name. */
export type PortRef = { part: string; port: string }

/** Anything placed on its own: a building, splitter, merger or pipe junction. */
export type LayoutPart = {
  id: string
  /** The class to load, `<package>.<name>_C`. */
  class: string
  position: Vec3
  rotation: Rotation
  /** The recipe to set; null when the building has none to set (generators, the Filtrator). */
  recipe?: string | null
  /** 1 = 100 %. */
  clock?: number
  /** Power shards and somersloops in this one building. */
  shards?: number
  sloops?: number
}

/** A point a belt or pipe runs through, and the way it runs there (a unit vector). */
export type PathPoint = { position: Vec3; direction: Vec3 }
/** A belt, pipe or lift from an output to an input; a lift's path is its two ends. */
export type LayoutLink = {
  id: string
  kind: 'belt' | 'pipe' | 'lift'
  class: string
  itemId: string
  ratePerMin: number
  from: PortRef
  to: PortRef
  path: PathPoint[]
}

/** A port left for what is outside the layout to feed (`in`) or take from (`out`). */
export type LayoutEnd = PortRef & {
  kind: 'belt' | 'pipe'
  direction: 'in' | 'out'
  itemId: string
  ratePerMin: number
  position: Vec3
  facing: Vec3
}

export type Layout = {
  format: typeof LAYOUT_FORMAT
  version: typeof LAYOUT_VERSION
  name: string
  /** The game data it was planned with. */
  gameData: { id: string; mods: string[] }
  /** What it covers seen from above, cm. */
  size: { min: { x: number; y: number }; max: { x: number; y: number } }
  parts: LayoutPart[]
  links: LayoutLink[]
  ends: LayoutEnd[]
}

/** How deep a lift stands, cm: the room it needs between a splitter and a port. */
const LIFT = 200
/** The lowest lift the game builds, cm (wiki). */
const RISE = 400

const classOf = (id: string) => `${id}.${id.slice(id.lastIndexOf('/') + 1)}_C`
/**
 * Whether an id is a recipe class: the importer names recipes it makes up `<building>:<fuel>`,
 * and those read from a data asset (Filtrator, Seed Extractor) after the asset, `PDA_…`.
 */
const inGame = (recipeId: string) => !recipeId.includes(':') && !/\/PDA_[^/]*$/.test(recipeId)

const add = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z })
const scale = (v: Vec3, n: number): Vec3 => ({ x: v.x * n, y: v.y * n, z: v.z * n })
const near = (a: Vec3, b: Vec3, by: number) =>
  Math.abs(a.x - b.x) < by && Math.abs(a.y - b.y) < by && Math.abs(a.z - b.z) < by
/** 0.01 cm is far below any use, and keeps the file readable. */
const neat = (v: Vec3): Vec3 => {
  const r = (n: number) => Math.round(n * 100) / 100 || 0
  return { x: r(v.x), y: r(v.y), z: r(v.z) }
}

type Yaw = 0 | 90 | 180 | 270
const YAWS: Yaw[] = [0, 90, 180, 270]
/** Turned about the vertical in whole quarters, without the noise of sines. */
function yawed(v: Vec3, yaw: Yaw): Vec3 {
  if (yaw === 90) return { x: -v.y, y: v.x, z: v.z }
  if (yaw === 180) return { x: -v.x, y: -v.y, z: v.z }
  if (yaw === 270) return { x: v.y, y: -v.x, z: v.z }
  return v
}

/** A port where it stands in the layout. */
type Placed = { ref: PortRef; port: Port; position: Vec3; facing: Vec3 }
/** One building's port on a line, with where along the line its splitter stands. */
type Tap = Placed & { x: number; y: number }
/** The ways a splitter, merger or junction has to have a port, the item going `in` or `out`. */
type Need = { facing: Vec3; direction: 'in' | 'out' }

const X = { x: 1, y: 0, z: 0 }
const Z = { x: 0, y: 0, z: 1 }
const FITTINGS = ['splitter', 'merger', 'junction'] as const

/** Thrown where a row can't be written, and turned into the reason `rowFile` gives. */
class Unbuildable extends Error {}
const refuse = (reason: string): never => {
  throw new Unbuildable(reason)
}

/** Whether the game data holds what a layout file needs besides the buildings. */
export const canWriteLayouts = (pack: DataPack) =>
  FITTINGS.every((f) => pack.fittings?.[f]?.id && pack.fittings[f].ports?.length) &&
  pack.transports.every((t) => t.built?.id && (t.kind === 'pipe' || t.lift?.id))

/**
 * A recipe's row as a layout file, or why it can't be one: x along the row from 0, z 0 the
 * floor it stands on. Its lines start at its left end and leave at its right.
 */
export function rowFile(
  run: Pick<RecipeRun, 'recipe' | 'build'>,
  machine: Machine,
  row: Row,
  pack: DataPack,
): Layout | { reason: string } {
  try {
    return write(run, machine, row, pack)
  } catch (e) {
    if (e instanceof Unbuildable) return { reason: e.message }
    throw e
  }
}

function write(
  { recipe, build }: Pick<RecipeRun, 'recipe' | 'build'>,
  machine: Machine,
  row: Row,
  pack: DataPack,
): Layout {
  if (!canWriteLayouts(pack))
    refuse('Import the game folder again: this game data lacks the classes of belts and splitters.')
  if (recipe.special) refuse(`${machine.name} takes more than the building itself.`)
  const nameOf = (id: string) => pack.items.find((i) => i.id === id)?.name ?? id

  const parts: LayoutPart[] = []
  const links: LayoutLink[] = []
  const ends: LayoutEnd[] = []

  const place = (id: string, cls: string, ports: Port[], position: Vec3, yaw: Yaw) => {
    parts.push({
      id,
      class: classOf(cls),
      position: neat(position),
      rotation: { pitch: 0, yaw, roll: 0 },
    })
    return ports.map((port): Placed => ({
      ref: { part: id, port: port.name },
      port,
      position: add(position, yawed(port.position, yaw)),
      facing: yawed(port.facing, yaw),
    }))
  }

  const transport = (line: RowLine, share: RowLine['lines'], lift = false): string => {
    const t = pack.transports.find((t) => t.kind === line.kind && t.mk === share?.mk)
    const id = (lift ? t?.lift : t?.built)?.id
    return classOf(id ?? refuse(`No ${line.kind} unlocked for ${nameOf(line.itemId)}.`))
  }
  const link = (
    line: RowLine,
    share: RowLine['lines'],
    ratePerMin: number,
    a: Placed,
    b: Placed,
    /** The building's port, on a feeder. */
    port = a,
  ) => {
    const lift = line.kind === 'belt' && Math.abs(a.position.z - b.position.z) > 1
    const drawn = () => {
      if (port === a) return path(line.kind, a, b, nameOf(line.itemId))
      const back = path(line.kind, b, a, nameOf(line.itemId)).reverse()
      return back.map((p) => ({ ...p, direction: scale(p.direction, -1) }))
    }
    links.push({
      id: `link-${links.length + 1}`,
      kind: lift ? 'lift' : line.kind,
      class: transport(line, share, lift),
      itemId: line.itemId,
      ratePerMin,
      from: a.ref,
      to: b.ref,
      path: (lift ? liftPath(a, b) : drawn()).map((p) => ({
        position: neat(p.position),
        direction: neat(p.direction),
      })),
    })
  }

  // the buildings, and the ports each line serves; a folded row's outputs run along each half
  const taps = new Map<string, { line: RowLine; taps: Tap[] }>()
  const halves = [
    { origins: row.origins, ports: row.ports, y: 0, back: false },
    ...(row.fold ? [{ ...row.fold, back: true }] : []),
  ]
  let n = 0
  for (const { origins, ports: used, y, back } of halves) {
    const yaw = YAWS[(row.turn === 90 ? 1 : 0) + (back ? 2 : 0)] ?? 0
    const s = back ? -1 : 1
    for (const x of origins) {
      const ports = place(`building-${++n}`, machine.id, machine.ports ?? [], { x, y, z: 0 }, yaw)
      Object.assign(parts.at(-1) ?? {}, {
        recipe: inGame(recipe.id) ? classOf(recipe.id) : null,
        clock: build.clock,
        shards: build.shards / build.count,
        sloops: build.sloops / build.count,
      })
      for (const p of used) {
        const placed = ports.find((q) => q.port.name === p.name && q.port.kind === p.kind)
        if (!p.line || !placed) continue
        const lineY = y + s * p.line.y
        const key = `${row.lines.indexOf(p.line)}|${lineY}`
        const run = taps.get(key) ?? { line: p.line, taps: [] }
        run.taps.push({ ...placed, x: x + s * tapX(p), y: lineY })
        taps.set(key, run)
      }
    }
  }

  for (const { line, taps: all } of taps.values()) {
    const item = nameOf(line.itemId)
    if (!line.lines || !line.feeder) refuse(`No ${line.kind} unlocked for ${item}.`)
    if ((line.lines?.count ?? 0) > 1 || (line.feeder?.count ?? 0) > 1)
      refuse(`${item} needs several ${line.kind}s along the row.`)
    const into = line.direction === 'in'
    const type = line.kind === 'pipe' ? 'junction' : into ? 'splitter' : 'merger'
    const fitting = pack.fittings?.[type]
    if (!fitting) return refuse(`No ${type} in this game data.`)

    // taps on both sides of a folded row's shared line meet in one splitter
    const stops: Tap[][] = []
    for (const t of [...all].sort((a, b) => a.x - b.x)) {
      const last = stops.at(-1)
      if (last?.[0] && t.x - last[0].x < 1 && last[0].facing.y * t.facing.y <= 0) last.push(t)
      else stops.push([t])
    }

    const share = line.ratePerMin / row.count
    let before: Placed | null = null
    let fed = 0
    for (const stop of stops) {
      const [first] = stop
      if (!first) continue
      // toward each building from the line
      const sides = stop.map((t) => ({ x: 0, y: Math.sign(t.position.y - t.y), z: 0 }))
      const needs: Need[] = [
        { facing: scale(X, -1), direction: 'in' },
        { facing: X, direction: 'out' },
        ...sides.map((facing): Need => ({ facing, direction: into ? 'out' : 'in' })),
      ]
      const { yaw, ports: chosen } = turnedFor(fitting, type, needs)
      const at = { x: first.x, y: first.y, z: line.z - (chosen[0]?.position.z ?? 0) }
      const placed = place(`${type}-${++n}`, fitting.id ?? '', fitting.ports ?? [], at, yaw)
      const [west, east, ...toward] = chosen.map((c) => placed.find((p) => p.port === c))
      if (!west || !east) return refuse(`${fitting.name}: ports not read.`)

      if (before) {
        link(line, line.lines, into ? line.ratePerMin - fed * share : fed * share, before, west)
      } else if (into) ends.push(end(west, line, share * all.length))
      stop.forEach((t, i) => {
        const p = toward[i]
        if (!p) return
        if (into) link(line, line.feeder, share, p, t, t)
        else link(line, line.feeder, share, t, p)
      })
      fed += stop.length
      before = east
    }
    if (before && !into) ends.push(end(before, line, share * all.length))
  }

  const { x0, x1, y0, y1 } = row.bounds
  return {
    format: LAYOUT_FORMAT,
    version: LAYOUT_VERSION,
    name: `${build.count} × ${recipe.name}`,
    gameData: { id: pack.source.dataVersion, mods: pack.mods },
    size: { min: { x: x0, y: y0 }, max: { x: x1, y: y1 } },
    parts,
    links,
    ends,
  }
}

const end = (p: Placed, line: RowLine, ratePerMin: number): LayoutEnd => ({
  ...p.ref,
  kind: line.kind,
  direction: line.direction,
  itemId: line.itemId,
  ratePerMin,
  position: neat(p.position),
  facing: neat(p.facing),
})

/** How a splitter, merger or junction is turned to have a port each way needed, and those ports. */
function turnedFor(fitting: Buildable, type: string, needs: Need[]): { yaw: Yaw; ports: Port[] } {
  for (const yaw of YAWS) {
    const ports = needs.flatMap(
      (n) =>
        (fitting.ports ?? []).find(
          (p) =>
            near(yawed(p.facing, yaw), n.facing, 0.01) &&
            (p.direction === n.direction || p.direction === 'any'),
        ) ?? [],
    )
    if (ports.length === needs.length) return { yaw, ports }
  }
  return refuse(`${fitting.name}: no ${type} ports the ways the row needs them.`)
}

const dot = (u: Vec3, v: Vec3) => u.x * v.x + u.y * v.y + u.z * v.z

/**
 * A belt or pipe from a building's port to its line, or along the line. A side port's turns a
 * quarter to the line first; then a pipe climbs to its line's height; then it runs straight.
 */
function path(kind: 'belt' | 'pipe', from: Placed, to: Placed, item: string): PathPoint[] {
  const way = scale(to.facing, -1)
  const points: PathPoint[] = [{ position: from.position, direction: from.facing }]
  let at = from.position
  const go = (by: Vec3, direction: Vec3) => {
    at = add(at, by)
    points.push({ position: at, direction })
  }
  if (Math.abs(dot(from.facing, way)) < 0.01) {
    const ahead = dot(add(to.position, scale(at, -1)), from.facing)
    if (ahead < RADIUS - 0.01) refuse(`${item}: no room to turn from a side port to its line.`)
    if (ahead > RADIUS + 1) go(scale(from.facing, ahead - RADIUS), from.facing)
    go(add(scale(from.facing, RADIUS), scale(way, RADIUS)), way)
  } else if (dot(from.facing, way) < 0) refuse(`${item}: a port faces away from its line.`)
  const climb = to.position.z - at.z
  if (Math.abs(climb) > 1) {
    if (kind === 'belt' || climb < 0) refuse(`${item}: a port is not at its line's height.`)
    if (climb < 2 * RADIUS) {
      const run = climbRun(climb)
      const up = run / 2 / RADIUS
      const middle = add(scale(way, Math.sqrt(1 - up ** 2)), scale(Z, up))
      go(add(scale(way, run / 2), scale(Z, climb / 2)), middle)
      go(add(scale(way, run / 2), scale(Z, climb / 2)), way)
    } else {
      go(add(scale(way, RADIUS), scale(Z, RADIUS)), Z)
      if (climb > 2 * RADIUS + 1) go(scale(Z, climb - 2 * RADIUS), Z)
      go(add(scale(way, RADIUS), scale(Z, RADIUS)), way)
    }
  }
  const left = add(to.position, scale(at, -1))
  const ahead = dot(left, way)
  if (!near(add(left, scale(way, -ahead)), { x: 0, y: 0, z: 0 }, 1))
    refuse(`${item}: a port is not in line with its line.`)
  if (ahead < (points.length > 1 ? -0.01 : SHORTEST[kind]))
    refuse(`${item}: a port has no room for a belt or pipe to its line.`)
  // the line stands up to a centimetre further than the bends need
  if (ahead <= 1) points.pop()
  points.push({ position: to.position, direction: way })
  return points
}

/** A lift between a splitter or merger on a line up and the port below it. */
function liftPath(a: Placed, b: Placed): PathPoint[] {
  const d = add(b.position, scale(a.position, -1))
  const across = Math.abs(d.x * a.facing.x + d.y * a.facing.y)
  const facing = near(a.facing, scale(b.facing, -1), 0.01)
  if (!facing) refuse('A side port can’t be fed from a line a level up yet.')
  if (Math.abs(d.z) < RISE - 1)
    refuse('A port is not at its line’s height, and too near it for a lift.')
  if (across < LIFT - 0.01) refuse('No room for lifts between a line a level up and its ports.')
  return [
    { position: a.position, direction: a.facing },
    { position: b.position, direction: scale(b.facing, -1) },
  ]
}
