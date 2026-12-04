import { describe, expect, it } from 'vitest'
import type { Lines } from './graph'
import { rowLayout, type Row } from './layout'
import type { Item, Machine, Port, Recipe } from './pack'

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
  [item('Ore'), item('Coal'), item('Ingot'), item('Water', 'liquid')].map((i) => [i.id, i]),
)

const port = (name: string, kind: Port['kind'], direction: Port['direction'], at: number[]) => {
  const [x = 0, y = 0, fx = 0, fy = 0] = at
  return { kind, direction, name, position: { x, y, z: 100 }, facing: { x: fx, y: fy, z: 0 } }
}

const machine = (ports: Port[], footprint?: Machine['footprint']): Machine => ({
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
})

const box = (x0: number, x1: number, y0: number, y1: number) => ({
  min: { x: x0, y: y0, z: 0 },
  max: { x: x1, y: y1, z: 600 },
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
    expect(r.notes).toEqual([])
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

  it('leaves a port facing along the row to the user', () => {
    const odd = machine(
      [...(constructor.ports ?? []), port('Input1', 'belt', 'in', [400, 0, 1, 0])],
      constructor.footprint,
    )
    const r = row(run(['Ore', 'Coal'], ['Ingot']), odd, items, linesOf)
    expect(r.turn).toBe(0)
    expect(r.lines.map((l) => l.itemId)).toEqual(['Ore', 'Ingot'])
    expect(r.ports.find((p) => p.name === 'Input1')?.itemId).toBe('Coal')
    expect(r.notes).toEqual([expect.stringContaining('Input1 (Coal) faces along the row')])
  })

  it('says why a card is not laid out', () => {
    const reason = (m: Machine, inputs = ['Ore']) =>
      rowLayout(run(inputs, ['Ingot']), m, items, linesOf)
    expect(reason(machine(constructor.ports ?? []))).toEqual({
      reason: 'The export has no footprint for Test.',
    })
    expect(reason(machine([], constructor.footprint))).toEqual({
      reason: 'No belt or pipe ports read for Test.',
    })
    expect(reason(constructor, ['Ore', 'Coal'])).toEqual({
      reason: 'Test has too few belt inputs for Test recipe.',
    })
  })
})
