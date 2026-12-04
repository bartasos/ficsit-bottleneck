import { describe, expect, it } from 'vitest'
import { factoryLayout, type Factory, type Part } from './factory'
import type { ChainEdge, ChainNode } from './graph'
import { FOUNDATION, type Row, type RowLine } from './layout'

const box = { min: { x: -400, y: -500, z: 0 }, max: { x: 400, y: 500, z: 600 } }
const line = (itemId: string, direction: 'in' | 'out', y: number): RowLine => ({
  itemId,
  kind: 'belt',
  direction,
  y,
  level: 0,
  ratePerMin: 60,
  lines: null,
  feeder: null,
})
/** A row of 4 Constructors, 32 × 18 m (4 × 3 foundations): lines in 7 m behind, out 7 m ahead. */
const bar = (inputs: string[], outputs: string[], lines?: RowLine[]): Row => ({
  count: 4,
  turn: 0,
  footprint: box,
  outline: [box],
  ports: [],
  pitch: 800,
  origins: [400, 1200, 2000, 2800],
  fold: null,
  lines: lines ?? [
    ...inputs.map((i) => line(i, 'in', -700)),
    ...outputs.map((o) => line(o, 'out', 700)),
  ],
  bounds: { x0: 0, x1: 3200, y0: -900, y1: 900 },
  foundations: { x: 4, y: 3 },
})

const flow = (itemId: string) => ({ itemId, ratePerMin: 60 })
const recipe = (id: string, row: Row): ChainNode =>
  ({
    id,
    kind: 'recipe',
    inputs: row.lines.filter((l) => l.direction === 'in').map((l) => flow(l.itemId)),
    outputs: row.lines.filter((l) => l.direction === 'out').map((l) => flow(l.itemId)),
  }) as ChainNode
const edge = (source: string, target: string, itemId: string): ChainEdge => ({
  id: `${source}>${target}>${itemId}`,
  source,
  target,
  itemId,
  ratePerMin: 60,
  lines: null,
})
const ore: ChainNode = { id: 'resource:Ore', kind: 'resource', inputs: [], outputs: [flow('Ore')] }

/** The floor of rows `rows` (by id) and markers `markers`, joined by `edges`. */
function floor(rows: Record<string, Row>, edges: ChainEdge[], markers: ChainNode[] = [ore]) {
  const nodes = [...markers, ...Object.entries(rows).map(([id, r]) => recipe(id, r))]
  return factoryLayout({ nodes, edges }, new Map(Object.entries(rows)))
}
function part(f: Factory, id: string): Part {
  const p = f.parts.find((q) => q.node.id === id)
  if (!p) throw new Error(`No part ${id}`)
  return p
}
const stretches = (f: Factory) =>
  f.belts.flatMap((b) =>
    b.points.flatMap((q, i) => {
      const p = b.points[i - 1]
      return p ? [{ edge: b.edge, p, q }] : []
    }),
  )
/** Stretches of belt running through a row or marker: strictly inside what it covers. */
function through(f: Factory) {
  return stretches(f).filter(({ p, q }) =>
    f.parts.some((part) => {
      const w = part.row?.bounds.x1 ?? part.width
      const h = part.row ? part.row.bounds.y1 - part.row.bounds.y0 : part.height
      const [x0, x1] = [Math.min(p.x, q.x), Math.max(p.x, q.x)]
      const [y0, y1] = [Math.min(p.y, q.y), Math.max(p.y, q.y)]
      const inX = x0 === x1 ? part.x < x0 && x0 < part.x + w : x0 < part.x + w && part.x < x1
      const inY = y0 === y1 ? part.y < y0 && y0 < part.y + h : y0 < part.y + h && part.y < y1
      return inX && inY
    }),
  )
}

describe('factoryLayout', () => {
  const chain = {
    a: bar(['Ore'], ['Ingot']),
    b: bar(['Ingot'], ['Coal']),
    c: bar(['Coal'], ['Ore']),
  }
  const links = [edge('resource:Ore', 'a', 'Ore'), edge('a', 'b', 'Ingot'), edge('b', 'c', 'Coal')]

  it('stands rows in a column per stage, left to right, on the foundation grid', () => {
    const f = floor(chain, links)
    for (const p of f.parts) expect([p.x % FOUNDATION, p.y % FOUNDATION]).toEqual([0, 0])
    const [a, b, c] = ['a', 'b', 'c'].map((id) => part(f, id))
    expect([a?.width, a?.height, part(f, 'resource:Ore').width]).toEqual([3200, 2400, 800])
    // a channel of at least two foundations between stages
    expect((b?.x ?? 0) - ((a?.x ?? 0) + 3200)).toBeGreaterThanOrEqual(1600)
    expect((c?.x ?? 0) - ((b?.x ?? 0) + 3200)).toBeGreaterThanOrEqual(1600)
    expect(through(f)).toEqual([])
  })

  it("runs a belt from a row's line out at its right end to the next row's line in", () => {
    const f = floor(chain, links)
    const [a, b] = [part(f, 'a'), part(f, 'b')]
    const belt = f.belts.find((x) => x.edge.itemId === 'Ingot')
    // the Ingot line is 7 m ahead of the buildings, the Ore line 7 m behind; rows reach 9 m each way
    expect(belt?.points.at(0)).toEqual({ x: a.x + 3200, y: a.y + 1600 })
    expect(belt?.points.at(-1)).toEqual({ x: b.x, y: b.y + 200 })
    // from a marker's side, halfway down
    const o = part(f, 'resource:Ore')
    expect(f.belts[0]?.points[0]).toEqual({ x: o.x + 800, y: o.y + 400 })
  })

  it('takes a connection skipping a stage through a corridor of the column between', () => {
    const rows = { ...chain, c: bar(['Coal', 'Ingot'], ['Ore']) }
    const f = floor(rows, [...links, edge('a', 'c', 'Ingot')])
    const b = part(f, 'b')
    const skip = stretches(f).filter((s) => s.edge.target === 'c' && s.edge.itemId === 'Ingot')
    // across b's whole column, above or below b
    expect(
      skip.some(
        ({ p, q }) =>
          p.y === q.y &&
          Math.min(p.x, q.x) < b.x &&
          Math.max(p.x, q.x) > b.x + b.width &&
          (p.y < b.y || p.y > b.y + b.height),
      ),
    ).toBe(true)
    expect(through(f)).toEqual([])
  })

  it('gives each belt in a busy channel its own lane and widens the channel', () => {
    const ids = ['r1', 'r2', 'r3', 'r4', 'r5', 'r6', 'r7', 'r8']
    const rows = Object.fromEntries(ids.map((id) => [id, bar(['Ore'], ['Ingot'])]))
    const f = floor(
      rows,
      ids.map((id) => edge('resource:Ore', id, 'Ore')),
    )
    const lanes = f.belts.map((b) => b.points[1]?.x)
    expect(new Set(lanes).size).toBe(8)
    // eight lanes 2 m apart with 2 m to spare each side: three foundations
    const o = part(f, 'resource:Ore')
    expect(part(f, 'r1').x - (o.x + o.width)).toBe(2400)
    expect(through(f)).toEqual([])
  })

  it('orders the lanes of a row feeding a column so its belts fan out without crossing', () => {
    // a's line out leaves level with t1, above t2 and t3: the belt to t3 takes the left lane
    const ts = ['t1', 't2', 't3']
    const rows = Object.fromEntries(ts.map((id) => [id, bar(['Ingot'], ['Coal'])]))
    const f = floor({ a: bar(['Ore'], ['Ingot']), ...rows }, [
      edge('resource:Ore', 'a', 'Ore'),
      ...ts.map((id) => edge('a', id, 'Ingot')),
    ])
    expect(f.crossings).toEqual([])
    expect(through(f)).toEqual([])
  })

  it('takes a connection running back over a band above all columns', () => {
    const rows = { a: bar(['Ore'], ['Ingot']), b: bar(['Ingot'], ['Ore']) }
    const f = floor(rows, [
      edge('resource:Ore', 'a', 'Ore'),
      edge('a', 'b', 'Ingot'),
      edge('b', 'a', 'Ore'),
    ])
    const back = f.belts.find((b) => b.edge.source === 'b')
    const top = Math.min(...f.parts.map((p) => p.y))
    expect(back?.points.some((p) => p.y < top)).toBe(true)
    expect(through(f)).toEqual([])
  })

  it('counts where belts have to cross', () => {
    // two rows each feeding two rows that take both their items: one crossing at least
    const t = () => bar([], [], [line('Ingot', 'in', -700), line('Coal', 'in', 700)])
    const f = floor({ a: bar(['Ore'], ['Ingot']), b: bar(['Ore'], ['Coal']), t1: t(), t2: t() }, [
      edge('resource:Ore', 'a', 'Ore'),
      edge('resource:Ore', 'b', 'Ore'),
      edge('a', 't1', 'Ingot'),
      edge('a', 't2', 'Ingot'),
      edge('b', 't1', 'Coal'),
      edge('b', 't2', 'Coal'),
    ])
    expect(f.crossings.length).toBeGreaterThan(0)
    const s = stretches(f)
    const on = (e: ChainEdge, x: number, y: number) =>
      s.some(
        ({ edge: se, p, q }) =>
          se === e &&
          Math.min(p.x, q.x) <= x &&
          x <= Math.max(p.x, q.x) &&
          Math.min(p.y, q.y) <= y &&
          y <= Math.max(p.y, q.y),
      )
    for (const c of f.crossings)
      expect([on(c.over, c.x, c.y), on(c.under, c.x, c.y)]).toEqual([true, true])
    expect(through(f)).toEqual([])
  })
})
