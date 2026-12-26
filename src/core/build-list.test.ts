import { describe, expect, it } from 'vitest'
import { buildList, joinLists, shellLists } from './build-list'
import type { Piece } from './building'
import type { ChainEdge, Lines } from './graph'
import type { Row } from './layout'
import type { DataPack, Item } from './pack'

const item = (id: string, form: Item['form']): Item => ({
  id,
  name: id,
  form,
  icon: null,
  stackSize: 100,
  sinkPoints: 0,
  mod: 'FactoryGame',
})
const items = new Map([item('Ore', 'solid'), item('Gas', 'gas')].map((i) => [i.id, i]))

const pack: DataPack = {
  schemaVersion: 5,
  source: { format: 'kdata', formatVersion: 2, dataVersion: 'test' },
  mods: [],
  items: [...items.values()],
  raw: [],
  recipes: [],
  machines: [],
  transports: [
    {
      kind: 'belt',
      mk: 1,
      ratePerMin: 60,
      unlocks: [],
      built: { name: 'Conveyor Belt Mk.1', cost: [{ itemId: 'Plate', amount: 1 }] },
      lift: { name: 'Conveyor Lift Mk.1', cost: [{ itemId: 'Plate', amount: 2 }] },
    },
    {
      kind: 'pipe',
      mk: 1,
      ratePerMin: 300,
      unlocks: [],
      built: { name: 'Pipeline Mk.1', cost: [{ itemId: 'Sheet', amount: 1 }] },
    },
  ],
  fittings: {
    splitter: { name: 'Conveyor Splitter', cost: [{ itemId: 'Sheet', amount: 5 }] },
    pole: { name: 'Stackable Conveyor Pole', cost: [{ itemId: 'Concrete', amount: 2 }] },
    foundation: { name: 'Foundation (1 m)', cost: [{ itemId: 'Concrete', amount: 1 }] },
  },
}

const belt = { kind: 'belt' as const, mk: 1, count: 1 }
const linesOf = (_: string, rate: number): Lines => ({ ...belt, mk: rate > 60 ? 2 : 1 })
const edge = (itemId: string, lines: ChainEdge['lines']): ChainEdge => ({
  id: itemId,
  source: 'a',
  target: 'b',
  itemId,
  ratePerMin: 30,
  lines,
})

/** Two buildings 8 m apart, fed from one belt along the row, each port 1 m past its splitter. */
const row: Row = {
  count: 2,
  turn: 0,
  footprint: { min: { x: 0, y: -300, z: 0 }, max: { x: 800, y: 300, z: 400 } },
  outline: [],
  ports: [
    {
      kind: 'belt',
      direction: 'in',
      name: 'Input0',
      position: { x: 400, y: 300, z: 100 },
      facing: { x: 0, y: 1, z: 0 },
      itemId: 'Ore',
      line: null,
      bend: null,
    },
  ],
  pitch: 800,
  origins: [0, 800],
  fold: null,
  lines: [
    {
      itemId: 'Ore',
      kind: 'belt',
      direction: 'in',
      y: 600,
      level: 0,
      z: 100,
      ratePerMin: 30,
      lines: belt,
      feeder: belt,
    },
  ],
  bounds: { x0: 0, x1: 1600, y0: -300, y1: 800 },
  foundations: { x: 2, y: 2 },
}
const [port] = row.ports
if (port) port.line = row.lines[0] ?? null

describe('buildList', () => {
  const ore = edge('Ore', belt)
  const list = buildList(
    {
      width: 1600,
      height: 800,
      parts: [{ row }, { row: null }],
      // up to level 1, 4 m, at the row edge, 10 m along, a turn, 6 m on, down again
      belts: [
        {
          edge: ore,
          line: 0,
          points: [
            { x: 0, y: 0 },
            { x: 1000, y: 0 },
            { x: 1000, y: 600 },
          ],
          levels: [1, 1],
        },
        {
          edge: edge('Gas', null),
          line: 0,
          points: [
            { x: 0, y: 200 },
            { x: 100, y: 200 },
          ],
          levels: [0],
        },
      ],
      lifts: [
        { x: 0, y: 0, itemId: 'Ore', low: 0, high: 1, lines: belt },
        { x: 1000, y: 600, itemId: 'Ore', low: 0, high: 1, lines: belt },
      ],
      joints: [{ x: 1000, y: 0, itemId: 'Ore', split: true, level: 0 }],
    },
    pack,
    items,
    linesOf,
  )
  const entry = (key: string) => list.entries.find((e) => e.key === key)

  it('prices belts per 2 m, rounded up per belt: the floor’s, the row’s line and feeders', () => {
    // 16 m on the floor, the row's 16 m line, two feeders of 1 m
    expect(entry('belt 1')).toMatchObject({ length: 1600 + 1600 + 200 })
    expect(entry('belt 1')?.cost).toEqual([{ itemId: 'Plate', amount: 8 + 8 + 2 }])
    expect(entry('pipe 1')).toMatchObject({ length: 100, cost: [{ itemId: 'Sheet', amount: 1 }] })
  })

  it('prices lifts per 2 m of height', () => {
    expect(entry('lift 1')).toMatchObject({ count: 2, length: 800 })
    expect(entry('lift 1')?.cost).toEqual([{ itemId: 'Plate', amount: 8 }])
  })

  it('counts splitters on trunks and rows, poles where belts turn, the floor’s foundations', () => {
    expect(entry('splitter')).toMatchObject({ count: 3 })
    // the turn on level 1: a stack of three poles; the pipe runs on the floor without a turn
    expect(entry('pole')).toMatchObject({ count: 3 })
    expect(entry('support')).toBeUndefined()
    expect(entry('foundation')).toMatchObject({ count: 2 })
    expect(list.entries.map((e) => e.key)).toEqual([
      'foundation',
      'belt 1',
      'lift 1',
      'pipe 1',
      'splitter',
      'pole',
    ])
  })

  it('adds up the cost, most first', () => {
    expect(list.priced).toBe(true)
    expect(list.cost).toEqual([
      { itemId: 'Plate', amount: 26 },
      { itemId: 'Sheet', amount: 16 },
      { itemId: 'Concrete', amount: 8 },
    ])
  })

  it('counts a trunk belts share once, at the Mk of what is still on it', () => {
    // 30 and 40/min split off one line: together to 4 m, the 40 on alone to 8 m, both 6 m down
    const off = (id: string, ratePerMin: number, x: number) => ({
      edge: { ...edge('Ore', belt), id, target: id, ratePerMin },
      line: 0,
      points: [
        { x: 0, y: 0 },
        { x, y: 0 },
        { x, y: 600 },
      ],
      levels: [0, 0],
    })
    const floor = { width: 0, height: 0, parts: [], lifts: [], joints: [] }
    const split = buildList(
      { ...floor, belts: [off('b', 30, 400), off('c', 40, 800)] },
      pack,
      items,
      linesOf,
    )
    const of = (key: string) => split.entries.find((e) => e.key === key)?.length
    expect([of('belt 2'), of('belt 1')]).toEqual([400, 400 + 600 + 600])
  })

  it('counts a storey’s own foundations and its lifts to others, chained every 48 m', () => {
    const floor = { width: 1600, height: 1600, parts: [], belts: [], lifts: [], joints: [] }
    const risers = [
      { itemId: 'Ore', lines: belt, height: 5000 },
      { itemId: 'Gas', lines: null, height: 1200 },
    ]
    const storey = buildList({ ...floor, foundations: 3, risers }, pack, items, linesOf)
    const of = (key: string) => storey.entries.find((e) => e.key === key)
    expect(of('foundation')).toMatchObject({ count: 3 })
    expect(of('lift 1')).toMatchObject({ count: 2, length: 5000 })
    expect(of('lift 1')?.cost).toEqual([{ itemId: 'Plate', amount: 50 }])
    expect(of('pipe 1')).toMatchObject({ length: 1200 })

    const both = joinLists([storey, list])
    const sum = (key: string) => both.entries.find((e) => e.key === key)
    expect(sum('lift 1')).toMatchObject({ count: 4, length: 5800 })
    expect(both.entries.map((e) => e.key)).toEqual(list.entries.map((e) => e.key))
    expect(both.cost).toContainEqual({ itemId: 'Plate', amount: 26 + 50 })
  })

  it('names what game data imported before costs were read lacks, without a cost', () => {
    const bare = buildList(
      { width: 800, height: 800, parts: [], belts: [], lifts: [], joints: [] },
      { ...pack, fittings: undefined },
      items,
      linesOf,
    )
    expect(bare.entries).toEqual([
      { key: 'foundation', name: 'Foundation (1 m)', count: 1, length: 0, cost: [] },
    ])
    expect(bare.priced).toBe(false)
  })
})

describe('shellLists', () => {
  const piece = (kind: Piece['kind'], z: number, more: Partial<Piece> = {}): Piece => ({
    ...{ kind, tone: 'wall', x: 0, y: 0, z, turn: 0, rise: 0, overhead: false },
    size: { x: 800, y: 40, z: 400 },
    ...more,
  })
  const tile = { x: 800, y: 800, z: 30 }
  const column = { x: 60, y: 60, z: 700 }
  const pieces = [
    ...[0, 400, 800].map((z) => piece('wall', z)),
    piece('wall', 1200, { size: { x: 800, y: 40, z: 100 } }),
    piece('wall', 1200, { size: { x: 1200, y: 1200, z: 400 } }),
    piece('window', 800),
    piece('pillar', 0, { size: column }),
    piece('pillar', 700, { size: column }),
    // a low hall's roof, as high as the storey over it
    piece('roof', 800, { size: tile, rise: 200, overhead: true, top: 0 }),
    piece('beam', 760, { size: { x: 800, y: 60, z: 40 }, rise: 600, top: 0 }),
    piece('plant', 0),
    ...[1, 2, 3].map(() => piece('foundation', -100, { size: { ...tile, z: 100 } })),
    piece('foundation', 700, { size: { ...tile, z: 100 } }),
  ]
  const lists = shellLists({ pieces, cuts: [0, 700] }, [2, 1], pack)
  const counts = lists.map((l) => l.entries.map((e) => [e.key, e.count, e.length]))

  it('counts a building’s pieces on their storeys, by kind and size, without the trees', () => {
    expect(counts).toEqual([
      [
        ['yard', 1, 0],
        ['column', 1, 700],
        ['beam', 1, 1000],
        ['wall 1', 2, 0],
        ['roof 200', 1, 0],
      ],
      [
        ['column', 1, 700],
        ['wall 1', 1, 0],
        ['wall 2', 1, 0],
        ['window', 1, 0],
        ['trim', 1, 0],
      ],
    ])
  })

  it('costs only the foundations outside the halls', () => {
    expect(lists.map((l) => l.cost)).toEqual([[{ itemId: 'Concrete', amount: 1 }], []])
    expect(lists.every((l) => l.priced)).toBe(true)
  })
})
