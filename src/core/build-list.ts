/**
 * What a floor plan takes to build besides its buildings, and what it all costs. Rules in
 * docs/floor-plan.md#build-list.
 */
import type { Building, Piece } from './building'
import { heightOf, STACK, type Factory, type Point } from './factory'
import type { ChainEdge, Lines } from './graph'
import { ATTACHMENT, CARRY, FOUNDATION, tapX, type Row, type RowLine } from './layout'
import type { Buildable, Cost, DataPack, Fitting, Item } from './pack'
import { STOREY } from './styles'

/**
 * One thing to build: how many, the length of belts and pipes or the height of lifts (cm),
 * and what all of them cost (empty when the game data doesn't say).
 */
export type BuildEntry = { key: string; name: string; count: number; length: number; cost: Cost[] }
/** `priced`: whether the game data says what every entry costs; `cost`: the sum, most first. */
export type BuildList = { entries: BuildEntry[]; cost: Cost[]; priced: boolean }

/** Belts, pipes and lifts cost their price per this much length or height, rounded up. */
const PER = 200
/** One lift reaches this high (the wiki's Conveyor Lifts); a higher one is several, chained. */
const TALLEST = 4800
/** Poles at least this far apart along a straight belt: whole foundations, under a belt's 56 m. */
const SPAN = 6 * FOUNDATION
/** The game's names, for game data that doesn't name them. */
const NAMES: Record<Fitting, string> = {
  foundation: 'Foundation (1 m)',
  splitter: 'Conveyor Splitter',
  merger: 'Conveyor Merger',
  junction: 'Pipeline Junction',
  pole: 'Stackable Conveyor Pole',
  support: 'Stackable Pipeline Support',
}
const ORDER = [
  'foundation',
  'yard',
  'belt',
  'lift',
  'pipe',
  'splitter',
  'merger',
  'junction',
  'pole',
  'support',
  'column',
  'beam',
  'wall',
  'window',
  'gate',
  'roof',
  'skylight',
  'walkway',
  'railing',
  'lamp',
  'trim',
]

type Floor = Pick<Factory, 'belts' | 'lifts' | 'joints' | 'width' | 'height'> & {
  parts: { row: Row | null; ends?: Map<RowLine, number> }[]
  /** How many foundations, where the floor is not its whole rectangle. */
  foundations?: number
  /** Lifts to other floors, `height` cm. */
  risers?: { itemId: string; lines: Lines | null; height: number }[]
}

/**
 * The floor's foundations; its belts, pipes and lifts by Mk, and the rows' lines and feeders;
 * the splitters, mergers and junctions on trunks and rows; a stack of poles wherever a belt
 * turns on one level and every `SPAN` along it, as high as the top belt there. `linesOf`
 * picks the belts or pipes for a rate (`linesAt` in graph.ts), for trunks belts share.
 */
export function buildList(
  floor: Floor,
  pack: DataPack,
  items: Map<string, Item>,
  linesOf: (itemId: string, ratePerMin: number) => Lines | null,
): BuildList {
  type Tally = Omit<BuildEntry, 'cost'> & { units: number; price: Cost[] | null }
  const tally = new Map<string, Tally>()
  const add = (key: string, b: Buildable | undefined, name: string, n: Partial<Tally>) => {
    const t = tally.get(key) ?? {
      key,
      name: b?.name ?? name,
      count: 0,
      length: 0,
      units: 0,
      price: b?.cost ?? null,
    }
    t.count += n.count ?? 0
    t.length += n.length ?? 0
    t.units += n.units ?? 0
    tally.set(key, t)
  }
  const tier = (kind: 'belt' | 'pipe', mk: number) =>
    pack.transports.find((t) => t.kind === kind && t.mk === mk)
  const kindOf = (itemId: string, lines: Lines | null) =>
    lines?.kind ?? (items.get(itemId)?.form === 'solid' ? ('belt' as const) : ('pipe' as const))
  const run = (kind: 'belt' | 'pipe', lines: Lines | null, length: number, count = 1) => {
    const mk = lines?.mk ?? 1
    const name = kind === 'belt' ? `Conveyor Belt Mk.${mk}` : `Pipeline Mk.${mk}`
    const units = Math.ceil(length / PER) * count
    add(`${kind} ${mk}`, tier(kind, mk)?.built, name, { count, length: length * count, units })
  }
  const lift = (lines: Lines | null, height: number, count = 1) => {
    const mk = lines?.mk ?? 1
    const units = Math.ceil(height / PER) * count
    add(`lift ${mk}`, tier('belt', mk)?.lift, `Conveyor Lift Mk.${mk}`, {
      count,
      length: height * count,
      units,
    })
  }
  const fitting = (f: Fitting, count: number) =>
    add(f, pack.fittings?.[f], NAMES[f], { count, units: count })
  const attachment = (kind: 'belt' | 'pipe', split: boolean): Fitting =>
    kind === 'pipe' ? 'junction' : split ? 'splitter' : 'merger'

  fitting(
    'foundation',
    floor.foundations ?? Math.ceil(floor.width / FOUNDATION) * Math.ceil(floor.height / FOUNDATION),
  )

  for (const { row, ends } of floor.parts) {
    if (!row) continue
    const { fold } = row
    const buildings = row.origins.length + (fold?.origins.length ?? 0)
    for (const l of row.lines) {
      // a folded row's line out runs along each half, joined across at the row's end
      const halves = fold && Math.sign(l.y) !== Math.sign(fold.y)
      const length = row.bounds.x1 + (halves ? row.bounds.x1 + Math.abs(fold.y - 2 * l.y) : 0)
      const jog = Math.abs((ends?.get(l) ?? l.y) - l.y)
      run(l.kind, l.lines, length + jog, l.lines?.count ?? 1)
    }
    for (const p of row.ports) {
      const l = p.line
      if (!l) continue
      const along = Math.abs(tapX(p) - p.position.x)
      const across = Math.max(0, Math.abs(l.y - p.position.y) - ATTACHMENT[l.kind] / 2)
      const climb = l.kind === 'pipe' ? l.z - p.position.z : 0
      run(l.kind, l.feeder ?? l.lines, along + across + climb, buildings)
      fitting(attachment(l.kind, l.direction === 'in'), buildings)
      if (l.kind === 'belt' && l.level) lift(l.feeder ?? l.lines, l.z - CARRY, buildings)
    }
  }

  const dist = (p: Point, q: Point) => Math.abs(p.x - q.x) + Math.abs(p.y - q.y)
  const columns = new Map<string, number>()
  const pole = (kind: 'belt' | 'pipe', p: Point, level: number) => {
    const key = `${kind}|${p.x},${p.y}`
    columns.set(key, Math.max(columns.get(key) ?? 0, level))
  }
  // belts out of one line or into one share its trunk: each stretch of it once, at what the
  // belts still on it carry together; `shared`, how much of each belt is trunk
  type Trunk = { end: Point; itemId: string; on: { edge: ChainEdge; at: number }[] }
  const trunks = new Map<string, Trunk>()
  const join = (key: string, edge: ChainEdge, end?: Point, at?: Point) => {
    if (!end || !at) return
    const t = trunks.get(key) ?? { end, itemId: edge.itemId, on: [] }
    t.on.push({ edge, at: dist(end, at) })
    trunks.set(key, t)
  }
  for (const { edge, line, points, levels } of floor.belts) {
    if (line) continue
    join(`out|${edge.source}|${edge.itemId}|${levels[0]}`, edge, points[0], points[1])
    if (points.length > 2)
      join(`in|${edge.target}|${edge.itemId}|${levels.at(-1)}`, edge, points.at(-1), points.at(-2))
  }
  const shared = new Map<string, number>()
  for (const { itemId, on } of trunks.values()) {
    if (on.length < 2) continue
    for (const { edge, at } of on) shared.set(edge.id, (shared.get(edge.id) ?? 0) + at)
    const stops = [...new Set(on.map((o) => o.at))].sort((a, b) => a - b)
    stops.forEach((d, i) => {
      const from = stops[i - 1] ?? 0
      if (d <= from) return
      const rate = on.filter((o) => o.at >= d).reduce((n, o) => n + o.edge.ratePerMin, 0)
      const lines = linesOf(itemId, rate)
      run(kindOf(itemId, lines), lines, d - from, lines?.count ?? 1)
    })
  }

  for (const b of floor.belts) {
    const kind = kindOf(b.edge.itemId, b.edge.lines)
    const length = b.points.reduce((s, p, i) => s + dist(p, b.points[i + 1] ?? p), 0)
    run(kind, b.edge.lines, length - (shared.get(b.edge.id) ?? 0))
    b.levels.forEach((level, k) => {
      const [p, q] = [b.points[k], b.points[k + 1]]
      if (!p || !q) return
      if (k > 0 && b.levels[k - 1] === level) pole(kind, p, level)
      const across = p.x !== q.x
      const [from, to] = across ? [p.x, q.x] : [p.y, q.y]
      const first = (Math.floor(Math.min(from, to) / SPAN) + 1) * SPAN
      for (let v = first; v < Math.max(from, to); v += SPAN)
        pole(kind, across ? { x: v, y: p.y } : { x: p.x, y: v }, level)
    })
  }
  // a pipe rises as pipe, not on a lift
  const rises = floor.lifts.map((l) => ({ ...l, height: heightOf(l.high) - heightOf(l.low) }))
  for (const l of [...rises, ...(floor.risers ?? [])]) {
    const { height } = l
    if (kindOf(l.itemId, l.lines) === 'belt') {
      for (let left = height; left > 0; left -= TALLEST) lift(l.lines, Math.min(left, TALLEST))
    } else run('pipe', l.lines, height)
  }
  for (const j of floor.joints) fitting(attachment(kindOf(j.itemId, null), j.split), 1)
  for (const [key, top] of columns)
    fitting(key.startsWith('belt') ? 'pole' : 'support', heightOf(top) / STACK + 1)

  const entries = [...tally.values()].sort(byKey).map(({ units, price, ...e }) => ({
    ...e,
    cost: (price ?? []).map((c) => ({ itemId: c.itemId, amount: c.amount * units })),
  }))
  return {
    entries,
    cost: sum(entries.flatMap((e) => e.cost)),
    priced: [...tally.values()].every((t) => t.price),
  }
}

/** What a piece of a building counts as: the list's key and name, and its length, cm; null for a plant. */
function shellPart({ kind, size, rise, form }: Piece): [string, string, number?] | null {
  const across = size.x === FOUNDATION
  const pitch = rise ? `${rise / 100} m rise` : 'flat'
  switch (kind) {
    case 'plant':
      return null
    case 'pillar':
      return form === 'cone' || form === 'spire' ? TRIM : ['column', 'Column', size.z]
    case 'beam':
      return ['beam', 'Beam', Math.max(Math.hypot(size.x, rise), size.y, size.z)]
    case 'wall':
      if (!across) return TRIM
      if (rise) return ['wall 3', 'Wall (8 m, sloped top)']
      return size.z < STOREY
        ? ['wall 2', 'Wall (8 m, lower than 4 m)']
        : ['wall 1', 'Wall (8 × 4 m)']
    case 'window':
      return across && size.z === STOREY ? ['window', 'Window (8 × 4 m)'] : TRIM
    case 'gate':
      return ['gate', 'Gate (8 × 4 m)']
    case 'roof':
    case 'skylight': {
      if (!across || size.y !== FOUNDATION) return TRIM
      const name = kind === 'roof' ? 'Roof' : 'Glass roof'
      return [`${kind} ${rise}`, `${name} (8 × 8 m, ${pitch})`]
    }
    case 'walkway':
      return ['walkway', 'Walkway (8 × 2 m)']
    case 'railing':
      return ['railing', 'Railing (8 m)']
    case 'lamp':
      return ['lamp', 'Lamp']
    case 'foundation':
      return ['yard', 'Foundation (1 m), outside the halls']
  }
}
const TRIM: [string, string] = ['trim', 'Trim: canopies, plinths, spires']

/**
 * What a finished building takes on each storey besides its floors: walls, windows, roofs,
 * columns and the like, by size and without a cost, as they stand for no one buildable of the
 * game; and the foundations outside the halls. `floors`: how many foundations each storey's
 * own list counts.
 */
export function shellLists(
  { pieces, cuts }: Pick<Building, 'pieces' | 'cuts'>,
  floors: number[],
  pack: DataPack,
): BuildList[] {
  const lists = cuts.map(() => new Map<string, BuildEntry>())
  for (const p of pieces) {
    const part = shellPart(p)
    // the floors over the ground are the storeys' own
    if (!part || (p.kind === 'foundation' && p.z >= 0)) continue
    const [key, name, length = 0] = part
    const at = cuts.findLastIndex((z) => z <= p.z)
    const storey = Math.max(0, Math.min(at, p.top ?? at))
    const e = lists[storey]?.get(key) ?? { key, name, count: 0, length: 0, cost: [] }
    lists[storey]?.set(key, { ...e, count: e.count + 1, length: e.length + length })
  }
  const foundation = pack.fittings?.foundation
  return lists.map((list, i) => {
    const yard = list.get('yard')
    const count = (yard?.count ?? 0) - (floors[i] ?? 0)
    list.delete('yard')
    if (yard && count > 0) {
      const cost = (foundation?.cost ?? []).map((c) => ({ ...c, amount: c.amount * count }))
      list.set('yard', { ...yard, count, cost })
    }
    const entries = [...list.values()].sort(byKey)
    return { entries, cost: sum(entries.flatMap((e) => e.cost)), priced: !!foundation }
  })
}

/** Entries in the list's order: by kind, then Mk or size. */
function byKey(a: { key: string }, b: { key: string }) {
  const order = (key: string) => ORDER.indexOf(key.split(' ')[0] ?? '')
  const mk = (key: string) => Number(key.split(' ')[1] ?? 0)
  return order(a.key) - order(b.key) || mk(a.key) - mk(b.key)
}

/** Costs added up by item, most first. */
function sum(costs: Cost[]): Cost[] {
  const by = new Map<string, number>()
  for (const c of costs) by.set(c.itemId, (by.get(c.itemId) ?? 0) + c.amount)
  return [...by].sort(([, a], [, b]) => b - a).map(([itemId, amount]) => ({ itemId, amount }))
}

/** Several lists as one. */
export function joinLists(lists: BuildList[]): BuildList {
  const by = new Map<string, BuildEntry>()
  for (const e of lists.flatMap((l) => l.entries)) {
    const was = by.get(e.key)
    by.set(e.key, {
      ...e,
      count: e.count + (was?.count ?? 0),
      length: e.length + (was?.length ?? 0),
      cost: sum([...(was?.cost ?? []), ...e.cost]),
    })
  }
  const entries = [...by.values()].sort(byKey)
  return {
    entries,
    cost: sum(entries.flatMap((e) => e.cost)),
    priced: lists.every((l) => l.priced),
  }
}
