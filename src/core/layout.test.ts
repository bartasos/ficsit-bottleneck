import { describe, expect, it } from 'vitest'
import type { Lines } from './graph'
import { endsOf, rowLayout, type Row } from './layout'
import type { Box, Item, Machine, Port, Recipe } from './pack'

const item = (id: string, form: Item['form'] = 'solid'): Item => ({
  id,
  name: id,
  form,
  icon: null,
  stackSize: 100,
  sinkPoints: 0,
  mod: 'FactoryGame',
})
const items = new Map(
  [
    item('Ore'),
    item('Coal'),
    item('Ingot'),
    item('Water', 'liquid'),
    item('Oil', 'liquid'),
    item('Slag', 'liquid'),
  ].map((i) => [i.id, i]),
)

const port = (name: string, kind: Port['kind'], direction: Port['direction'], at: number[]) => {
  const [x = 0, y = 0, fx = 0, fy = 0] = at
  return { kind, direction, name, position: { x, y, z: 100 }, facing: { x: fx, y: fy, z: 0 } }
}

const machine = (ports: Port[], footprint?: Machine['footprint'], boxes?: Box[]): Machine => ({
  id: 'Build_Test',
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
  ...(footprint && { footprint }),
  ...(boxes && { boxes }),
})

const box = (x0: number, x1: number, y0: number, y1: number, z1 = 600) => ({
  min: { x: x0, y: y0, z: 0 },
  max: { x: x1, y: y1, z: z1 },
})

const run = (inputs: string[], outputs: string[], count = 4) => ({
  recipe: {
    id: 'Recipe_Test',
    name: 'Test recipe',
    inputs: inputs.map((itemId) => ({ itemId, ratePerMin: 30 })),
    outputs: outputs.map((itemId) => ({ itemId, ratePerMin: 30 })),
  } as Recipe,
  machines: count,
  build: { count, clock: 1, shards: 0, sloops: 0, powerMW: 0 },
})

const linesOf = (_: string, rate: number): Lines => ({
  kind: 'belt',
  mk: rate > 60 ? 2 : 1,
  count: 1,
})

function row(...args: Parameters<typeof rowLayout>): Row {
  const r = rowLayout(...args)
  if ('reason' in r) throw new Error(r.reason)
  return r
}

// a Constructor: 8 × 10 m, input 3 m behind its centre facing back, output 3 m ahead
const constructor = machine(
  [port('Input0', 'belt', 'in', [0, -300, 0, -1]), port('Output0', 'belt', 'out', [0, 300, 0, 1])],
  box(-400, 400, -500, 500),
)

describe('rowLayout', () => {
  it('stands buildings side by side, lines 2 m out: the splitters of "4x Constructor row"', () => {
    const r = row(run(['Ore'], ['Ingot']), constructor, items, linesOf)
    expect(r.turn).toBe(0)
    expect(r.origins).toEqual([400, 1200, 2000, 2800])
    expect(r.lines.map((l) => [l.itemId, l.direction, l.y, l.level])).toEqual([
      ['Ore', 'in', -700, 0],
      ['Ingot', 'out', 700, 0],
    ])
    // the whole card's rate on the line, one building's share on its feeder
    expect(r.lines[0]?.ratePerMin).toBe(120)
    expect([r.lines[0]?.lines?.mk, r.lines[0]?.feeder?.mk]).toEqual([2, 1])
    expect(r.bounds).toEqual({ x0: 0, x1: 3200, y0: -900, y1: 900 })
    expect(r.foundations).toEqual({ x: 4, y: 3 })
    expect(r.pitch).toBe(800)
  })

  it('puts a second line on the same side a level up', () => {
    const foundry = machine(
      [
        port('Input0', 'belt', 'in', [-200, -300, 0, -1]),
        port('Input1', 'belt', 'in', [200, -300, 0, -1]),
        port('Output0', 'belt', 'out', [-200, 200, 0, 1]),
      ],
      box(-500, 500, -550, 450),
    )
    const r = row(run(['Ore', 'Coal'], ['Ingot']), foundry, items, linesOf)
    expect(r.lines.map((l) => [l.itemId, l.y, l.level])).toEqual([
      ['Ore', -750, 0],
      ['Coal', -750, 1],
      ['Ingot', 650, 0],
    ])
  })

  it('turns a building whose ports face its sides, and pipes keep 1.2 m', () => {
    const washer = machine(
      [
        port('Input0', 'belt', 'in', [-400, -200, -1, 0]),
        port('Pipe0', 'pipe', 'any', [400, 200, 1, 0]),
      ],
      box(-600, 500, -500, 500),
    )
    const r = row(run(['Ore'], ['Water']), washer, items, linesOf)
    expect(r.turn).toBe(90)
    expect(r.footprint).toEqual({
      min: { x: -500, y: -600, z: 0 },
      max: { x: 500, y: 500, z: 600 },
    })
    expect(r.origins.slice(0, 2)).toEqual([500, 1500])
    expect(r.lines.map((l) => [l.itemId, l.kind, l.y])).toEqual([
      ['Ore', 'belt', -800],
      ['Water', 'pipe', 620],
    ])
  })

  it('runs side ports out to the notches of a T-shaped building: "Full reformers x2"', () => {
    // a 14 m body in front, a 10 m back part with a belt output facing each way out of it
    const body = box(-700, 700, -500, 300)
    const back = box(-500, 500, 300, 1300)
    // high up, over the notch: belts pass under it
    const roof = { min: { x: 500, y: 600, z: 500 }, max: { x: 700, y: 1300, z: 900 } }
    const reformer = machine(
      [
        port('Input0', 'pipe', 'in', [-400, -400, 0, -1]),
        port('Input1', 'belt', 'in', [0, -300, 0, -1]),
        port('Output0', 'pipe', 'out', [0, 1100, 0, 1]),
        port('Output1', 'belt', 'out', [-300, 800, -1, 0]),
        port('Output2', 'belt', 'out', [300, 800, 1, 0]),
      ],
      box(-700, 700, -500, 1300),
      [body, back, roof],
    )
    const r = row(run(['Ore'], ['Water', 'Ingot', 'Coal'], 2), reformer, items, linesOf)
    expect(r.turn).toBe(0)
    expect([r.pitch, r.origins]).toEqual([1400, [700, 2100]])
    expect(r.outline).toEqual([body, back])
    // the side feeders turn in the notches and run back: belts on the floor, the pipe over them
    expect(r.ports.map((p) => [p.name, p.bend])).toEqual([
      ['Input0', null],
      ['Input1', null],
      ['Output0', null],
      ['Output1', -600],
      ['Output2', 600],
    ])
    expect(r.lines.map((l) => [l.itemId, l.y, l.level])).toEqual([
      ['Ore', -700, 0],
      ['Water', 1620, 2],
      ['Ingot', 1565, 0],
      ['Coal', 1565, 1],
    ])
    // most used ports face its sides, yet turned it would take more room
    const fewer = row(run(['Water'], ['Ingot', 'Coal'], 2), reformer, items, linesOf)
    expect([fewer.turn, fewer.pitch]).toEqual([0, 1400])
  })

  it('leaves a gap for side ports where the building has no notch', () => {
    // a Flexible Blast Furnace: pipes in on both faces, the belt in and a pipe out on its sides
    const furnace = machine(
      [
        port('Input0', 'belt', 'in', [-400, 0, -1, 0]),
        port('Input1', 'pipe', 'in', [-300, -340, 0, -1]),
        port('Input2', 'pipe', 'in', [-300, 340, 0, 1]),
        port('PipeOutput0', 'pipe', 'out', [500, -200, 1, 0]),
      ],
      box(-500, 500, -500, 500),
    )
    const r = row(run(['Ore', 'Water', 'Oil'], ['Slag'], 2), furnace, items, linesOf)
    // turned, as in "4Blast furnace all inputs output": the belt in faces across, both
    // pipes in face the next furnaces, each into a 2 m gap
    expect(r.turn).toBe(90)
    expect([r.pitch, r.origins, r.bounds.x1]).toEqual([1400, [700, 2100], 2800])
    expect(r.ports.map((p) => [p.name, p.bend])).toEqual([
      ['Input0', null],
      ['Input1', 600],
      ['Input2', -600],
      ['PipeOutput0', null],
    ])
    // both pipes in turn to the nearer edge, where they stack over the belt
    expect(r.lines.map((l) => [l.itemId, l.y, l.level])).toEqual([
      ['Ore', -946, 0],
      ['Water', -967, 1],
      ['Oil', -1020, 2],
      ['Slag', 720, 0],
    ])
    // room for where the floor's belts meet the three lines, 2 m apart
    const ends = [...endsOf(r).values()]
    expect(Math.min(...ends)).toBeLessThan(-1220)
    expect(r.bounds.y0).toBe(Math.min(...ends))
  })

  it('folds a row longer than 48 m in two across its input line', () => {
    const r = row(run(['Ore'], ['Ingot'], 8), constructor, items, linesOf)
    expect(r.origins).toEqual([400, 1200, 2000, 2800])
    // the other four turned 180° beyond the Ore line, their input on it
    expect(r.fold).toMatchObject({ y: -1400, origins: [400, 1200, 2000, 2800] })
    expect(r.lines.map((l) => [l.itemId, l.y])).toEqual([
      ['Ore', -700],
      ['Ingot', 700],
    ])
    expect(r.bounds).toEqual({ x0: 0, x1: 3200, y0: -2300, y1: 900 })
    expect(r.foundations).toEqual({ x: 4, y: 4 })
    // 6 Constructors are 48 m: one row
    expect(row(run(['Ore'], ['Ingot'], 6), constructor, items, linesOf).fold).toBeNull()
  })

  it('swaps the items of a folded half to face the first half’s ports, or shifts it', () => {
    const inputs = (kind: Port['kind']) =>
      machine(
        [
          port('Input0', 'belt', 'in', [-200, -300, 0, -1]),
          port('Input1', kind, 'in', [200, -300, 0, -1]),
          port('Output0', 'belt', 'out', [0, 300, 0, 1]),
        ],
        box(-500, 500, -500, 500),
      )
    const itemsOf = (p: Row['ports']) => p.map((p) => p.itemId)
    const swapped = row(run(['Ore', 'Coal'], ['Ingot'], 8), inputs('belt'), items, linesOf)
    expect(itemsOf(swapped.ports)).toEqual(['Ore', 'Coal', 'Ingot'])
    expect(itemsOf(swapped.fold?.ports ?? [])).toEqual(['Coal', 'Ore', 'Ingot'])
    expect(swapped.bounds.x1).toBe(4000)
    // a belt and a pipe can't swap: 50 cm further, splitters stand clear of the other half's
    const shifted = row(run(['Ore', 'Water'], ['Ingot'], 8), inputs('pipe'), items, linesOf)
    expect([shifted.origins[0], shifted.fold?.origins[0]]).toEqual([500, 550])
    expect(shifted.bounds.x1).toBe(4050)
  })

  it('raises a pipe over the belts and pipes under it, by whole 2 m', () => {
    const at = (p: Port, z: number) => ({ ...p, position: { ...p.position, z } })
    const reactor = machine(
      [
        port('Input0', 'belt', 'in', [-300, -300, 0, -1]),
        at(port('Pipe0', 'pipe', 'in', [300, -300, 0, -1]), 375),
        at(port('Pipe1', 'pipe', 'in', [300, -300, 0, -1]), 175),
        port('Output0', 'belt', 'out', [0, 300, 0, 1]),
      ],
      box(-600, 600, -600, 600),
    )
    const r = row(run(['Ore', 'Water', 'Oil'], ['Ingot']), reactor, items, linesOf)
    // the lower port's line is the lower one; the other, over it, climbs 4 m
    expect(r.lines.map((l) => [l.itemId, l.level, l.z])).toEqual([
      ['Ore', 0, 100],
      ['Ingot', 0, 100],
      ['Water', 2, 775],
      ['Oil', 1, 375],
    ])
  })

  it('leaves a row with lines in on both sides in one piece', () => {
    const both = machine(
      [
        port('Input0', 'belt', 'in', [0, -300, 0, -1]),
        port('Input1', 'belt', 'in', [-200, 300, 0, 1]),
        port('Output0', 'belt', 'out', [200, 300, 0, 1]),
      ],
      constructor.footprint,
    )
    expect(row(run(['Ore', 'Coal'], ['Ingot'], 8), both, items, linesOf).fold).toBeNull()
  })

  it('lays out turbines, each with the platform it stands on', () => {
    // a Steam Turbine Mk.1 on its Converter Platform, as read from the game folder, rounded
    const turbine = machine(
      [
        port('InputPipeConnection', 'pipe', 'in', [0, 700, 0, 1]),
        port('OutputPipeConnection', 'pipe', 'out', [350, -154, 1, 0]),
      ],
      box(-460, 460, -1518, 748, 632),
      [box(-349, 418, -345, 731, 632), box(-460, 460, -1518, 748, 131)],
    )
    const r = row(run(['Water'], ['Slag', 'power']), turbine, items, linesOf)
    // 9.2 m of platform and a 2 m column for the pipe out of its side
    expect(r.pitch).toBe(1120)
    expect(r.origins).toEqual([460, 1580, 2700, 3820])
    expect(r.lines.map((l) => [l.itemId, l.direction, l.y, l.level])).toEqual([
      ['Water', 'in', 920, 0],
      ['Slag', 'out', 920, 1],
    ])
    expect(r.ports.map((p) => p.bend)).toEqual([null, 560])
    expect(r.foundations).toEqual({ x: 6, y: 4 })
  })

  it('says why a card is not laid out', () => {
    const reason = (m: Machine, inputs = ['Ore']) =>
      rowLayout(run(inputs, ['Ingot']), m, items, linesOf)
    expect(reason(machine(constructor.ports ?? []))).toEqual({
      reason: 'No footprint read for Test.',
    })
    expect(reason(machine([], constructor.footprint))).toEqual({
      reason: 'No belt or pipe ports read for Test.',
    })
    expect(reason(constructor, ['Ore', 'Coal'])).toEqual({
      reason: 'Test has too few belt inputs for Test recipe.',
    })
  })
})
