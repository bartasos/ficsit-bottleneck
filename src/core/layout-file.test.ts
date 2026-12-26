import { describe, expect, it } from 'vitest'
import { linesAt } from './graph'
import { canWriteLayouts, rowFile, type Layout, type PathPoint } from './layout-file'
import { rowLayout } from './layout'
import type { Buildable, DataPack, Item, Machine, Port, Recipe, Vec3 } from './pack'

const item = (id: string, form: Item['form'] = 'solid'): Item => ({
  id,
  name: id,
  form,
  icon: null,
  stackSize: 100,
  sinkPoints: 0,
  mod: 'FactoryGame',
})

const port = (
  name: string,
  kind: Port['kind'],
  direction: Port['direction'],
  [x, y, z]: [number, number, number],
  [fx, fy]: [number, number],
): Port => ({ kind, direction, name, position: { x, y, z }, facing: { x: fx, y: fy, z: 0 } })

const fitting = (id: string, ports: Port[]): Buildable => ({
  id: `/Game/${id}`,
  name: id,
  cost: [],
  ports,
})
// made up: the real ones come from the game folder
const SPLITTER = fitting('Build_Splitter', [
  port('In', 'belt', 'in', [-200, 0, 100], [-1, 0]),
  port('Ahead', 'belt', 'out', [200, 0, 100], [1, 0]),
  port('Left', 'belt', 'out', [0, -200, 100], [0, -1]),
  port('Right', 'belt', 'out', [0, 200, 100], [0, 1]),
])
const MERGER = fitting('Build_Merger', [
  port('Out', 'belt', 'out', [0, 200, 100], [0, 1]),
  port('Behind', 'belt', 'in', [0, -200, 100], [0, -1]),
  port('Left', 'belt', 'in', [200, 0, 100], [1, 0]),
  port('Right', 'belt', 'in', [-200, 0, 100], [-1, 0]),
])
const JUNCTION = fitting('Build_Junction', [
  port('A', 'pipe', 'any', [120, 0, 0], [1, 0]),
  port('B', 'pipe', 'any', [0, 120, 0], [0, 1]),
  port('C', 'pipe', 'any', [-120, 0, 0], [-1, 0]),
  port('D', 'pipe', 'any', [0, -120, 0], [0, -1]),
])

const built = (id: string): Buildable => ({ id: `/Game/${id}`, name: id, cost: [] })
const belt = (mk: number, ratePerMin: number) => ({
  kind: 'belt' as const,
  mk,
  ratePerMin,
  unlocks: [],
  built: built(`Build_Belt${mk}`),
  lift: built(`Build_Lift${mk}`),
})
const pack: DataPack = {
  schemaVersion: 5,
  source: { format: 'kdata', formatVersion: 2, dataVersion: 'test-1' },
  mods: ['FactoryGame'],
  items: [item('Ore'), item('Coal'), item('Ingot'), item('Water', 'liquid'), item('Oil', 'liquid')],
  raw: [],
  recipes: [],
  machines: [],
  transports: [
    belt(1, 60),
    belt(2, 1200),
    { kind: 'pipe', mk: 1, ratePerMin: 600, unlocks: [], built: built('Build_Pipe1') },
  ],
  fittings: { splitter: SPLITTER, merger: MERGER, junction: JUNCTION },
}

const machine = (ports: Port[], [x0, x1, y0, y1]: [number, number, number, number]): Machine => ({
  id: '/Game/Build_Test',
  name: 'Test',
  icon: null,
  clockMin: 0.01,
  clockMax: 2.5,
  powerMW: 4,
  powerExponent: 1.32,
  cost: [],
  amplifier: null,
  mod: 'FactoryGame',
  ports,
  footprint: { min: { x: x0, y: y0, z: 0 }, max: { x: x1, y: y1, z: 600 } },
})
const IN = port('Input0', 'belt', 'in', [0, -300, 100], [0, -1])
const OUT = port('Output0', 'belt', 'out', [0, 300, 100], [0, 1])
const constructor = machine([IN, OUT], [-400, 400, -500, 500])

function file(
  m: Machine,
  inputs: string[],
  outputs: string[],
  count: number,
  recipe: Partial<Recipe> = {},
  data = pack,
) {
  const flow = (itemId: string) => ({ itemId, ratePerMin: 30 })
  const run = {
    recipe: {
      id: '/Game/Recipe_Test',
      name: 'Test recipe',
      inputs: inputs.map(flow),
      outputs: outputs.map(flow),
      special: false,
      ...recipe,
    } as Recipe,
    machines: count,
    build: { count, clock: 0.5, shards: 0, sloops: count, powerMW: 0 },
  }
  const items = new Map(pack.items.map((i) => [i.id, i]))
  const row = rowLayout(run, m, items, linesAt(pack, 10))
  if ('reason' in row) throw new Error(row.reason)
  return rowFile(run, m, row, data)
}
function layout(...args: Parameters<typeof file>): Layout {
  const l = file(...args)
  if ('reason' in l) throw new Error(l.reason)
  return l
}
const reason = (...args: Parameters<typeof file>) => {
  const l = file(...args)
  return 'reason' in l ? l.reason : null
}

const CLASSES: Record<string, Port[]> = {
  '/Game/Build_Splitter.Build_Splitter_C': SPLITTER.ports ?? [],
  '/Game/Build_Merger.Build_Merger_C': MERGER.ports ?? [],
  '/Game/Build_Junction.Build_Junction_C': JUNCTION.ports ?? [],
}
/** What a mod would find wrong: from the file and the ports of its classes alone. */
function faults(l: Layout, m: Machine): string[] {
  const out: string[] = []
  const at = (part: string, name: string) => {
    const p = l.parts.find((p) => p.id === part)
    const q = (CLASSES[p?.class ?? ''] ?? m.ports)?.find((q) => q.name === name)
    if (!p || !q) throw new Error(`no ${part} ${name}`)
    const a = (p.rotation.yaw * Math.PI) / 180
    const turn = (v: Vec3) => ({
      x: v.x * Math.cos(a) - v.y * Math.sin(a),
      y: v.x * Math.sin(a) + v.y * Math.cos(a),
      z: v.z,
    })
    const o = turn(q.position)
    const position = { x: p.position.x + o.x, y: p.position.y + o.y, z: p.position.z + o.z }
    return { ...q, position, facing: turn(q.facing) }
  }
  const close = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < 0.02
  const used = new Set<string>()
  const use = (part: string, name: string) => {
    if (used.has(`${part} ${name}`)) out.push(`${part} ${name} used twice`)
    used.add(`${part} ${name}`)
  }
  for (const k of l.links) {
    const [a, b] = [at(k.from.part, k.from.port), at(k.to.part, k.to.port)]
    const [p, q] = [k.path[0], k.path.at(-1)] as [PathPoint, PathPoint]
    const back = { x: -b.facing.x, y: -b.facing.y, z: -b.facing.z }
    if (!close(a.position, p.position) || !close(a.facing, p.direction)) out.push(`${k.id} start`)
    if (!close(b.position, q.position) || !close(back, q.direction)) out.push(`${k.id} end`)
    if (a.direction === 'in' || b.direction === 'out') out.push(`${k.id} runs backwards`)
    use(k.from.part, k.from.port)
    use(k.to.part, k.to.port)
  }
  // splitters, mergers and junctions stand clear of each other
  const fittings = l.parts.filter((p) => p.recipe === undefined)
  const half = (id: string) => (id.startsWith('junction') ? 120 : 200)
  fittings.forEach((a, i) => {
    for (const b of fittings.slice(i + 1)) {
      const room = half(a.id) + half(b.id)
      const [x, y] = [a.position.x - b.position.x, a.position.y - b.position.y].map(Math.abs)
      const z = Math.abs(a.position.z - b.position.z)
      if ((x ?? 0) < room && (y ?? 0) < room && z < 200) out.push(`${a.id} in ${b.id}`)
    }
  })
  for (const e of l.ends) {
    if (!close(at(e.part, e.port).position, e.position)) out.push(`end ${e.part}`)
    use(e.part, e.port)
  }
  // each building's every port is linked: the recipes here use them all
  for (const p of l.parts.filter((p) => p.recipe !== undefined))
    for (const q of m.ports ?? [])
      if (!used.has(`${p.id} ${q.name}`)) out.push(`${p.id} ${q.name} open`)
  // from each end, following the links, everything is reached
  const reached = new Set(l.ends.map((e) => e.part))
  for (const _ of l.parts)
    for (const { from, to } of l.links)
      if (reached.has(from.part) || reached.has(to.part)) reached.add(from.part).add(to.part)
  if (reached.size !== l.parts.length) out.push('not all connected')
  return out
}

describe('rowFile', () => {
  it('places buildings and splitters and links every port', () => {
    const l = layout(constructor, ['Ore'], ['Ingot'], 4)
    expect(faults(l, constructor)).toEqual([])
    expect(l.parts.filter((p) => p.id.startsWith('building')).map((p) => p.position)).toEqual(
      [400, 1200, 2000, 2800].map((x) => ({ x, y: 0, z: 0 })),
    )
    expect(l.parts[0]).toEqual({
      id: 'building-1',
      class: '/Game/Build_Test.Build_Test_C',
      position: { x: 400, y: 0, z: 0 },
      rotation: { pitch: 0, yaw: 0, roll: 0 },
      recipe: '/Game/Recipe_Test.Recipe_Test_C',
      clock: 0.5,
      shards: 0,
      sloops: 1,
    })
    expect(l.ends.map((e) => [e.itemId, e.direction, e.ratePerMin, e.position.x])).toEqual([
      ['Ore', 'in', 120, 200],
      ['Ingot', 'out', 120, 3000],
    ])
    // a merger's own ports face other ways than a splitter's: it is turned to fit
    expect(l.parts.find((p) => p.id.startsWith('merger'))?.rotation.yaw).toBe(270)
  })

  it('carries on each belt what is left of the line, at the tiers the row gives', () => {
    const l = layout(constructor, ['Ore'], ['Ingot'], 4)
    const along = (itemId: string) =>
      l.links
        .filter((k) => k.itemId === itemId && k.class.includes('Belt2'))
        .map((k) => k.ratePerMin)
    expect(along('Ore')).toEqual([90, 60, 30])
    expect(along('Ingot')).toEqual([30, 60, 90])
    expect(l.links.filter((k) => k.class === '/Game/Build_Belt1.Build_Belt1_C')).toHaveLength(8)
  })

  it('feeds both halves of a folded row from the same splitters', () => {
    const l = layout(constructor, ['Ore'], ['Ingot'], 8)
    expect(faults(l, constructor)).toEqual([])
    expect(l.parts.filter((p) => p.id.startsWith('splitter'))).toHaveLength(4)
    expect(l.parts.filter((p) => p.id.startsWith('merger'))).toHaveLength(8)
    // each half's output ends on its own
    expect(l.ends.map((e) => [e.itemId, e.ratePerMin])).toEqual([
      ['Ore', 240],
      ['Ingot', 120],
      ['Ingot', 120],
    ])
  })

  it('feeds a line a level up down by lifts', () => {
    const assembler = machine(
      [
        port('Input0', 'belt', 'in', [200, -600, 100], [0, -1]),
        port('Input1', 'belt', 'in', [-200, -600, 100], [0, -1]),
        port('Output0', 'belt', 'out', [0, 500, 100], [0, 1]),
      ],
      [-450, 450, -850, 750],
    )
    const l = layout(assembler, ['Ore', 'Coal'], ['Ingot'], 3)
    expect(faults(l, assembler)).toEqual([])
    const lifts = l.links.filter((k) => k.kind === 'lift')
    expect(lifts.map((k) => [k.itemId, ...k.path.map((p) => p.position.z)])).toEqual(
      Array(3).fill(['Coal', 500, 100]),
    )
    // folded, the halves' ports face each other with the items swapped: shared splitters
    const long = layout(assembler, ['Ore', 'Coal'], ['Ingot'], 8)
    expect(faults(long, assembler)).toEqual([])
    expect(long.parts.filter((p) => p.id.startsWith('splitter'))).toHaveLength(8)
  })

  it('turns the feeder of a side port to its line', () => {
    const sideways = machine(
      [IN, port('Output0', 'belt', 'out', [300, 300, 100], [1, 0])],
      [-300, 300, -500, 500],
    )
    expect(faults(layout(sideways, ['Ore'], ['Ingot'], 2), sideways)).toEqual([])
    const recessed = machine(
      [IN, port('Output0', 'belt', 'out', [200, 100, 100], [1, 0])],
      [-300, 300, -500, 500],
    )
    const l = layout(recessed, ['Ore'], ['Ingot'], 2)
    expect(faults(l, recessed)).toEqual([])
    const [turned] = l.links.filter((k) => k.path.length > 2)
    expect(turned?.path.map((p) => p.direction)).toEqual([
      { x: 1, y: 0, z: 0 },
      { x: 0, y: 1, z: 0 },
      { x: 0, y: 1, z: 0 },
    ])
  })

  it('runs pipes at their ports’ height, or climbing over what stands there', () => {
    const washer = (z: number) =>
      machine([IN, OUT, port('Pipe', 'pipe', 'in', [0, -380, z], [0, -1])], [-400, 400, -500, 500])
    const l = layout(washer(375), ['Ore', 'Water'], ['Ingot'], 3)
    expect(faults(l, washer(375))).toEqual([])
    expect(l.parts.filter((p) => p.id.startsWith('junction')).map((p) => p.position.z)).toEqual([
      375, 375, 375,
    ])
    // 2 m up over the splitters, in two bends
    const low = layout(washer(175), ['Ore', 'Water'], ['Ingot'], 3)
    expect(faults(low, washer(175))).toEqual([])
    const climbs = low.links.filter((k) => k.path.length > 2)
    expect(climbs.map((k) => k.path.map((p) => p.position.z))).toEqual(
      Array(3).fill([375, 275, 175]),
    )
  })

  it('climbs straight up between the bends of a pipe over two belt lines', () => {
    const mixer = machine(
      [
        port('Input0', 'belt', 'in', [-300, -300, 100], [0, -1]),
        port('Input1', 'belt', 'in', [0, -300, 100], [0, -1]),
        port('Pipe', 'pipe', 'in', [300, -300, 175], [0, -1]),
        OUT,
      ],
      [-500, 500, -500, 500],
    )
    const l = layout(mixer, ['Ore', 'Coal', 'Water'], ['Ingot'], 2)
    expect(faults(l, mixer)).toEqual([])
    const [climb] = l.links.filter((k) => k.path.length > 2)
    expect(climb?.path.map((p) => p.position.z)).toEqual([775, 575, 375, 175])
  })

  it('leaves the recipe out where the game has none', () => {
    const l = layout(constructor, ['Ore'], ['Ingot'], 1, { id: '/Game/Build_Gen:/Game/Desc_Coal' })
    expect(l.parts[0]?.recipe).toBeNull()
    const asset = layout(constructor, ['Ore'], ['Ingot'], 1, { id: '/SF/PDA_SFP_Dirt' })
    expect(asset.parts[0]?.recipe).toBeNull()
    const odd = layout(constructor, ['Ore'], ['Ingot'], 1, { id: '/Mod/MyRecipe' })
    expect(odd.parts[0]?.recipe).toBe('/Mod/MyRecipe.MyRecipe_C')
  })

  it('refuses a port a little off its line’s height', () => {
    const high = machine(
      [port('Input0', 'belt', 'in', [0, -300, 150], [0, -1]), OUT],
      [-400, 400, -500, 500],
    )
    expect(reason(high, ['Ore'], ['Ingot'], 2)).toContain('too near it for a lift')
  })

  it('says why a row can’t be written', () => {
    expect(reason(constructor, ['Ore'], ['Ingot'], 2, { special: true })).toContain('takes more')
    expect(reason(constructor, ['Ore'], ['Ingot'], 60)).toContain('several belts')
    const old = { ...pack, fittings: { ...pack.fittings, merger: { name: 'Merger', cost: [] } } }
    expect(canWriteLayouts(pack)).toBe(true)
    expect(canWriteLayouts(old)).toBe(false)
    expect(reason(constructor, ['Ore'], ['Ingot'], 2, {}, old)).toContain('Import the game folder')
  })
})
