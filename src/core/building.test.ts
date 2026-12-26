import { describe, expect, it } from 'vitest'
import { designBuilding, nextSeed, PALETTES, styleOf, type Piece } from './building'
import { factoryLayout, type Factory } from './factory'
import type { ChainEdge, ChainNode } from './graph'
import { FOUNDATION, rowLayout, type Row } from './layout'
import type { Box, Item, Machine, Port } from './pack'

const port = (name: string, direction: 'in' | 'out', x: number, y: number): Port => ({
  kind: 'belt',
  direction,
  name,
  position: { x, y, z: 100 },
  facing: { x: 0, y: Math.sign(y), z: 0 },
})
/** An Assembler-like building, 10 × 15 m and `high` cm: two belts in, one out. */
const machine = (high: number) =>
  ({
    name: 'Assembler',
    footprint: { min: { x: -500, y: -750, z: 0 }, max: { x: 500, y: 750, z: high } },
    ports: [
      port('Input0', 'in', -200, -750),
      port('Input1', 'in', 200, -750),
      port('Output0', 'out', 0, 750),
    ],
  }) as Machine

const flow = (itemId: string) => ({ itemId, ratePerMin: 60 })
const items = new Map(['Ore', 'A', 'B', 'C'].map((id) => [id, { id, form: 'solid' } as Item]))
const node = (id: string, kind: string, inputs: string[], outputs: string[]) =>
  ({ id, kind, inputs: inputs.map(flow), outputs: outputs.map(flow) }) as ChainNode
const edge = (source: string, target: string, itemId: string): ChainEdge => ({
  ...{ id: `${source}>${target}>${itemId}`, source, target, itemId },
  ...{ ratePerMin: 60, lines: null },
})

/** Ore → a → b → c, a also straight to c; `counts` buildings in each row. */
function floor(counts: [number, number, number], high = 1100): Factory {
  const makes: [string, string[], string[]][] = [
    ['a', ['Ore'], ['A']],
    ['b', ['A'], ['B']],
    ['c', ['B', 'A'], ['C']],
  ]
  const rows = new Map<string, Row>()
  makes.forEach(([id, inputs, outputs], i) => {
    const row = rowLayout(
      {
        recipe: { name: id, inputs: inputs.map(flow), outputs: outputs.map(flow) },
        machines: counts[i],
        build: { count: counts[i] },
      } as Parameters<typeof rowLayout>[0],
      machine(high),
      items,
      () => null,
    )
    if ('reason' in row) throw new Error(row.reason)
    rows.set(id, row)
  })
  const nodes = [
    node('ore', 'resource', [], ['Ore']),
    ...makes.map(([id, i, o]) => node(id, 'recipe', i, o)),
    node('out', 'product', ['C'], []),
  ]
  const edges = [
    edge('ore', 'a', 'Ore'),
    edge('a', 'b', 'A'),
    edge('b', 'c', 'B'),
    edge('a', 'c', 'A'),
    edge('c', 'out', 'C'),
  ]
  return factoryLayout({ nodes, edges }, rows)
}
const FLOORS = { small: floor([1, 1, 1]), uneven: floor([3, 14, 4]), tall: floor([5, 8, 2], 2600) }
const SEEDS = Array.from({ length: 150 }, (_, i) => i * 7919)

/** The space a piece takes, its slope's whole height included. */
function boxOf(p: Piece): Box {
  const [w, d] = p.turn % 180 ? [p.size.y, p.size.x] : [p.size.x, p.size.y]
  return {
    min: { x: p.x - w / 2, y: p.y - d / 2, z: p.z },
    max: { x: p.x + w / 2, y: p.y + d / 2, z: p.z + p.size.z + p.rise },
  }
}
const overlap = (a: Box, b: Box) =>
  (['x', 'y', 'z'] as const).every((k) => a.min[k] < b.max[k] - 0.1 && b.min[k] < a.max[k] - 0.1)

describe('designBuilding', () => {
  it('gives the same building for a seed every time, and others for other seeds', () => {
    const [a, b] = [designBuilding(FLOORS.uneven, 5), designBuilding(FLOORS.uneven, 5)]
    expect(a).toEqual(b)
    const looks = SEEDS.map((s) => JSON.stringify(designBuilding(FLOORS.uneven, s)?.pieces))
    expect(new Set(looks).size).toBe(SEEDS.length)
  })

  it('has nothing to build on an empty floor', () => {
    expect(designBuilding(factoryLayout({ nodes: [], edges: [] }, new Map()), 1)).toBeNull()
  })

  it.each(Object.entries(FLOORS))('keeps clear of all that stands on the %s floor', (_, f) => {
    for (const seed of SEEDS) {
      const b = designBuilding(f, seed)
      const hits = b?.pieces.flatMap((p) => {
        const s = b.solids.find((s) => overlap(boxOf(p), s))
        return s ? [{ seed, p, s }] : []
      })
      expect(hits?.slice(0, 2)).toEqual([])
    }
  })

  it.each(Object.entries(FLOORS))('puts a floor and a roof over all of the %s floor', (_, f) => {
    for (const seed of SEEDS) {
      const b = designBuilding(f, seed)
      const cells = (kinds: Piece['kind'][]) =>
        new Set(
          b?.pieces
            .filter((p) => kinds.includes(p.kind) && p.size.x === FOUNDATION)
            .map((p) => `${Math.floor(p.x / FOUNDATION)},${Math.floor(p.y / FOUNDATION)}`),
        )
      const [ground, roof] = [cells(['foundation']), cells(['roof', 'skylight'])]
      for (const s of b?.solids ?? []) {
        for (const x of [s.min.x, s.max.x - 1])
          for (const y of [s.min.y, s.max.y - 1]) {
            const at = `${Math.floor(x / FOUNDATION)},${Math.floor(y / FOUNDATION)}`
            expect([seed, at, ground.has(at), roof.has(at)]).toEqual([seed, at, true, true])
          }
      }
    }
  })

  it('has one main entrance and a gate for each marker at a wall', () => {
    for (const seed of SEEDS) {
      const gates =
        designBuilding(FLOORS.small, seed)?.pieces.filter((p) => p.kind === 'gate') ?? []
      expect(gates.filter((p) => p.turn === 90)).toHaveLength(2)
      expect([1, 2, 4]).toContain(gates.filter((p) => p.turn === 0).length)
    }
  })
})

describe('nextSeed', () => {
  it('changes the roof and the colours', () => {
    let seed = 1
    for (let i = 0; i < 200; i++) {
      const next = nextSeed(seed)
      expect(styleOf(next).roof).not.toBe(styleOf(seed).roof)
      expect(styleOf(next).palette).not.toBe(styleOf(seed).palette)
      seed = next
    }
  })

  it('reaches every roof and palette', () => {
    const styles = SEEDS.map(styleOf)
    expect(new Set(styles.map((s) => s.roof)).size).toBe(6)
    expect(new Set(styles.map((s) => s.palette)).size).toBe(PALETTES.length)
  })
})
