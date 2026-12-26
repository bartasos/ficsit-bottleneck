import { describe, expect, it } from 'vitest'
import {
  allLevels,
  beltsAt,
  chooseLevels,
  factoryLayout,
  heightOf,
  nudge,
  placeAt,
  slideLifts,
  type Belt,
  type Factory,
  type Floor,
  type Part,
} from './factory'
import type { ChainEdge, ChainNode } from './graph'
import { endsOf, FOUNDATION, type Row, type RowLine } from './layout'

const box = { min: { x: -400, y: -500, z: 0 }, max: { x: 400, y: 500, z: 600 } }
const line = (itemId: string, direction: 'in' | 'out', y: number): RowLine => ({
  itemId,
  kind: 'belt',
  direction,
  y,
  level: 0,
  z: 100,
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
function floor(
  rows: Record<string, Row>,
  edges: ChainEdge[],
  moved: Floor | null = null,
  markers: ChainNode[] = [ore],
  quick = false,
) {
  const nodes = [...markers, ...Object.entries(rows).map(([id, r]) => recipe(id, r))]
  return factoryLayout({ nodes, edges }, new Map(Object.entries(rows)), { floor: moved, quick })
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
    const lanes = f.belts.map((b) => b.points[1]?.x ?? 0)
    expect(new Set(lanes).size).toBe(8)
    // all off one trunk: a free lane beside each splitter makes 15 lanes, three to a
    // foundation at 2, 4 and 6 m into it: five foundations
    const o = part(f, 'resource:Ore')
    const start = o.x + o.width
    expect(part(f, 'r1').x - start).toBe(4000)
    for (const x of lanes) expect([200, 400, 600]).toContain((x - start) % FOUNDATION)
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
    // the trunk out of a's line: a splitter where each belt turns off, but the farthest
    const a = part(f, 'a')
    const turns = f.belts.filter((b) => b.edge.source === 'a').map((b) => b.points[1]?.x ?? 0)
    const far = Math.max(...turns)
    expect(f.joints).toEqual(
      turns
        .filter((x) => x !== far)
        .map((x) => ({ x, y: a.y + 1600, itemId: 'Ingot', split: true, level: 0 })),
    )
    // 4 m apart at least, so the splitters' boxes fit between the lanes
    const sorted = [...turns].sort((p, q) => p - q)
    for (const [i, x] of sorted.slice(1).entries()) {
      expect(x - (sorted[i] ?? 0)).toBeGreaterThanOrEqual(400)
    }
  })

  it('joins belts entering one line with mergers', () => {
    const ids = ['r1', 'r2', 'r3']
    const rows = Object.fromEntries(ids.map((id) => [id, bar(['Ore'], ['Ingot'])]))
    const f = floor({ ...rows, t: bar(['Ingot'], ['Coal']) }, [
      ...ids.map((id) => edge('resource:Ore', id, 'Ore')),
      ...ids.map((id) => edge(id, 't', 'Ingot')),
    ])
    const t = part(f, 't')
    const merged = f.joints.filter((j) => !j.split)
    expect(merged.map((j) => [j.y, j.itemId])).toEqual([
      [t.y + 200, 'Ingot'],
      [t.y + 200, 'Ingot'],
    ])
    // none where the trunk starts, at the leftmost lane
    const first = Math.min(
      ...f.belts.filter((b) => b.edge.target === 't').map((b) => b.points.at(-2)?.x ?? 0),
    )
    expect(merged.every((j) => j.x > first)).toBe(true)
    expect(f.joints.filter((j) => j.split)).toHaveLength(2)
    expect(through(f)).toEqual([])
  })

  it('runs connections skipping stages under the rows they pass, on levels where they cross', () => {
    // a → c passes b, b → d passes c: both run under, nearer their ends, and cross twice on
    // the floor
    const rows = {
      a: bar(['Ore'], ['Ingot']),
      b: bar([], [], [line('Ingot', 'in', -700), line('Coal', 'out', 700), line('X', 'out', 500)]),
      c: bar(
        [],
        [],
        [line('Coal', 'in', -700), line('Ingot', 'in', -500), line('Water', 'out', 700)],
      ),
      d: bar([], [], [line('Water', 'in', -700), line('X', 'in', -500), line('Oil', 'out', 700)]),
    }
    const edges = [
      edge('resource:Ore', 'a', 'Ore'),
      edge('a', 'b', 'Ingot'),
      edge('a', 'c', 'Ingot'),
      edge('b', 'c', 'Coal'),
      edge('b', 'd', 'X'),
      edge('c', 'd', 'Water'),
    ]
    const f = floor(rows, edges)
    // over or under the one row it passes
    const side = (source: string, target: string, passed: string) => {
      const p = part(f, passed)
      const ys =
        f.belts
          .find((b) => b.edge.source === source && b.edge.target === target)
          ?.points.map((q) => q.y) ?? []
      return ys.some((y) => y < p.y) ? 'over' : ys.some((y) => y > p.y + p.height) ? 'under' : null
    }
    expect([side('a', 'c', 'b'), side('b', 'd', 'c')]).toEqual(['under', 'under'])
    expect(f.crossings).toEqual([])
    expect(new Set(f.belts.flatMap((b) => b.levels)).size).toBeGreaterThan(1)
    // a line whose belts leave on several levels splits at its row edge, on the floor
    for (const line of new Set(f.belts.map((b) => `${b.edge.source}|${b.edge.itemId}`))) {
      const out = f.belts.filter((b) => `${b.edge.source}|${b.edge.itemId}` === line)
      const levels = new Set(out.map((b) => b.levels[0] ?? 0))
      const at = out[0]?.points[0]
      const there = f.joints.filter((j) => j.split && j.x === at?.x && j.y === at.y)
      expect(there).toHaveLength(levels.size - 1)
      // and its belts stand stacked there, one per level
      const stack = f.stacks.filter((s) => s.split && s.x === at?.x && s.y === at.y)
      const sorted = [...levels].sort((p, q) => p - q)
      expect(stack.map((s) => s.levels)).toEqual(levels.size > 1 ? [sorted] : [])
    }
    expect(f.clashes).toEqual([])
    // a lift wherever a belt changes level, its row edges counting as the floor
    for (const { edge, points, levels } of f.belts) {
      const at = [0, ...levels, 0]
      points.forEach((p, i) => {
        const [a = 0, b = 0] = [at[i], at[i + 1]]
        if (a !== b) {
          const lift = { ...p, itemId: edge.itemId, low: Math.min(a, b), high: Math.max(a, b) }
          expect(f.lifts).toContainEqual({ ...lift, lines: edge.lines })
        }
      })
    }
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

  it('takes belts that would cross to another level, stacked in the same lanes', () => {
    // two rows each feeding two rows that take both their items: on one level they cross
    const t = () => bar([], [], [line('Ingot', 'in', -700), line('Coal', 'in', 700)])
    const f = floor({ a: bar(['Ore'], ['Ingot']), b: bar(['Ore'], ['Coal']), t1: t(), t2: t() }, [
      edge('resource:Ore', 'a', 'Ore'),
      edge('resource:Ore', 'b', 'Ore'),
      edge('a', 't1', 'Ingot'),
      edge('a', 't2', 'Ingot'),
      edge('b', 't1', 'Coal'),
      edge('b', 't2', 'Coal'),
    ])
    expect(f.crossings).toEqual([])
    // none passes a column: one level each, from row edge to row edge
    for (const b of f.belts) expect(new Set(b.levels).size).toBe(1)
    const level = (b: Factory['belts'][number]) => b.levels[0] ?? 0
    const up = f.belts.filter((b) => level(b) > 0)
    expect(up.length).toBeGreaterThan(0)
    // each level takes its lanes from the left: a lane holds one belt over another
    const lanes = (l: number) => f.belts.filter((b) => level(b) === l).map((b) => b.points[1]?.x)
    expect(lanes(1).some((x) => lanes(0).includes(x))).toBe(true)
    // a lift at each row edge where a belt leaves or reaches its level
    for (const b of up) {
      for (const p of [b.points[0], b.points.at(-1)]) {
        const lift = { ...p, itemId: b.edge.itemId, low: 0, high: level(b), lines: b.edge.lines }
        expect(f.lifts).toContainEqual(lift)
      }
    }
    expect(f.lifts.every((l) => f.parts.some((p) => l.x === p.x || l.x === p.x + p.width))).toBe(
      true,
    )
    expect(through(f)).toEqual([])
  })

  it('puts more than 5 lines in stacks side by side, evened out, each with its own lifts', () => {
    const rows = { a: bar(['Ore'], ['Gas']), t: bar(['Gas'], ['Coal']) }
    const six = { ...edge('a', 't', 'Gas'), lines: { kind: 'pipe' as const, mk: 3, count: 6 } }
    const f = floor(rows, [edge('resource:Ore', 'a', 'Ore'), six])
    const lines = f.belts.filter((b) => b.edge === six)
    expect(lines.map((b) => b.line)).toEqual([0, 1, 2, 3, 4, 5])
    expect(lines.map((b) => b.levels[0])).toEqual([0, 1, 2, 0, 1, 2])
    // two stacks of 3, each in a lane of its own
    const xs = lines.map((b) => b.points[1]?.x)
    expect([new Set(xs.slice(0, 3)).size, new Set(xs.slice(3)).size]).toEqual([1, 1])
    expect(xs[0]).not.toBe(xs[3])
    // no junction between them where they part; each line up rises at both row edges
    expect(f.joints.filter((j) => xs.includes(j.x))).toEqual([])
    expect(f.lifts.filter((l) => l.itemId === 'Gas')).toHaveLength(8)
  })

  it('stacks the lines of a connection that needs several, one per level, in one lane', () => {
    // a sends Gas in two pipes, b in one, both into t's line; other belts cross them
    const rows = {
      a: bar(['Ore'], ['Gas']),
      b: bar(['Ore'], ['Gas']),
      t: bar(['Gas'], ['Coal']),
      u: bar(['Coal'], ['Ore']),
    }
    const two = { ...edge('a', 't', 'Gas'), lines: { kind: 'pipe' as const, mk: 3, count: 2 } }
    const f = floor(rows, [
      edge('resource:Ore', 'a', 'Ore'),
      edge('resource:Ore', 'b', 'Ore'),
      two,
      edge('b', 't', 'Gas'),
      edge('t', 'u', 'Coal'),
      edge('u', 'a', 'Ore'),
    ])
    const lines = f.belts.filter((b) => b.edge === two)
    expect(lines.map((b) => b.line)).toEqual([0, 1])
    const [low, up] = lines
    expect(up?.points).toEqual(low?.points)
    expect(up?.levels).toEqual(low?.levels.map((l) => l + 1))
    // at t's row edge, every line into the Gas line counts in its stack
    const into = f.belts.filter((b) => b.edge.target === 't' && b.edge.itemId === 'Gas')
    const ends = new Set(into.map((b) => b.levels.at(-1)))
    const end = low?.points.at(-1)
    const stack = f.stacks.find((s) => !s.split && s.x === end?.x && s.y === end.y)
    expect(stack?.levels).toEqual([...ends].sort())
    expect(f.crossings).toEqual([])
    // no two connections run along one lane on one level
    const runs = f.belts.flatMap((b) =>
      b.levels.flatMap((level, i) => {
        const [p, q] = [b.points[i], b.points[i + 1]]
        return p && q && p.x === q.x
          ? [{ b, level, x: p.x, lo: Math.min(p.y, q.y), hi: Math.max(p.y, q.y) }]
          : []
      }),
    )
    for (const r of runs) {
      const shared = runs.filter(
        (s) =>
          s.b.edge !== r.b.edge &&
          s.b.edge.itemId !== r.b.edge.itemId &&
          s.level === r.level &&
          s.x === r.x &&
          s.lo < r.hi &&
          r.lo < s.hi,
      )
      expect(shared).toEqual([])
    }
    expect(through(f)).toEqual([])
  })
})

describe('slideLifts', () => {
  it('moves a lift another belt runs through along its own belt, to a free spot', () => {
    // up from the floor to a band on level 2 at (1000, 0), where a band on level 1 runs
    const up = {
      edge: edge('a', 'c', 'Ingot'),
      points: [
        { x: 0, y: 1000 },
        { x: 1000, y: 1000 },
        { x: 1000, y: 0 },
        { x: 3000, y: 0 },
        { x: 3000, y: 1000 },
        { x: 4000, y: 1000 },
      ],
      levels: [0, 0, 2, 0, 0],
      by: [0, 0, 1, 2, 2],
      first: 0,
      high: 1,
    }
    // two lines, on the floor and level 1
    const across = {
      edge: edge('b', 'd', 'Coal'),
      points: [
        { x: 0, y: 0 },
        { x: 2000, y: 0 },
      ],
      levels: [0],
      by: [3],
      first: 0,
      high: 2,
    }
    slideLifts([up, across])
    // a lane's step back down the channel, the band's level from there
    expect(up.points.slice(1, 4)).toEqual([
      { x: 1000, y: 1000 },
      { x: 1000, y: 200 },
      { x: 1000, y: 0 },
    ])
    expect([up.levels, up.by]).toEqual([
      [0, 0, 2, 2, 0, 0],
      [0, 0, 1, 1, 2, 2],
    ])
    expect(across.points).toHaveLength(2)
  })
})

describe('beltsAt', () => {
  // two belts merging into one line at (0, 0): in from lanes at x 400 and 800, on the floor
  const into = (source: string, x: number, level = 0): Belt => ({
    edge: edge(source, 'c', 'Ingot'),
    line: 0,
    points: [
      { x, y: 1000 },
      { x, y: 0 },
      { x: 0, y: 0 },
    ],
    levels: [level, level],
  })
  const [near, far] = [into('a', 400), into('b', 800)]
  const ids = (bs: Belt[]) => bs.map((b) => b.edge.source)

  it('picks every belt on the trunk they merge into', () => {
    expect(ids(beltsAt([near, far], far, 0, { x: 200, y: 30 }))).toEqual(['a', 'b'])
  })

  it('picks one belt alone where it runs on its own', () => {
    expect(ids(beltsAt([near, far], far, 0, { x: 600, y: 0 }))).toEqual(['b'])
    expect(ids(beltsAt([near, far], far, 0, { x: 800, y: 500 }))).toEqual(['b'])
  })

  it('leaves out other items and other levels', () => {
    const coal = { ...into('d', 800), edge: edge('d', 'c', 'Coal') }
    const up = into('e', 800, 1)
    expect(ids(beltsAt([near, far, coal, up], near, 0, { x: 200, y: 0 }))).toEqual(['a', 'b'])
  })
})

describe('chooseLevels', () => {
  const crossing = (pairs: string[]) => {
    const crossed = new Map<string, Set<string>>()
    const add = (a: string, b: string) => crossed.set(a, (crossed.get(a) ?? new Set()).add(b))
    for (const [a = '', b = ''] of pairs.map((p) => p.split(''))) {
      add(a, b)
      add(b, a)
    }
    return crossed
  }

  it('keeps on the floor what crosses nothing, and stacks what crosses', () => {
    const levels = chooseLevels(crossing(['ab', 'bc']))
    // b crosses most and goes first
    expect([levels.get('b'), levels.get('a'), levels.get('c')]).toEqual([0, 1, 1])
  })

  it('goes to level 3 only when 0 to 2 are taken', () => {
    const three = chooseLevels(crossing(['ab', 'bc', 'ca']))
    expect(Math.max(...three.values())).toBe(2)
    const four = chooseLevels(crossing(['ab', 'ac', 'ad', 'bc', 'bd', 'cd']))
    expect([...four.values()].sort()).toEqual([0, 1, 2, 3])
  })

  it('gives a part of several lines as many levels, clear of what it crosses', () => {
    const two = chooseLevels(crossing(['ab']), undefined, (t) => (t === 'b' ? 2 : 1))
    expect([two.get('a'), two.get('b')]).toEqual([0, 1])
    // three lines from level 1 reach level 3: still the lowest that crosses nothing
    const three = chooseLevels(crossing(['ab']), undefined, (t) => (t === 'b' ? 3 : 1))
    expect(three.get('b')).toBe(1)
    // five fill every level from the floor
    const five = chooseLevels(crossing(['ab']), undefined, (t) => (t === 'b' ? 5 : 1))
    expect(five.get('b')).toBe(0)
  })

  it('puts parts of one connection on one level where it can, saving a lift', () => {
    const crossed = crossing(['ab'])
    crossed.set('c', new Set())
    // c goes with b: on b's level, though the floor is free
    const withs = (t: string) => (t === 'c' ? ['b'] : t === 'b' ? ['c'] : [])
    const levels = chooseLevels(crossed, withs)
    expect([levels.get('a'), levels.get('b'), levels.get('c')]).toEqual([0, 1, 1])
  })

  it('then moves a connection left on several levels to one where it crosses no more', () => {
    // a on the floor, b over it; p crosses a and r crosses b, so p, q and r of one
    // connection, placed one at a time, take 1, 0 and 0: on 2, all three cross nothing
    const crossed = crossing(['pa', 'rb', 'ab'])
    crossed.set('q', new Set())
    const route = ['p', 'q', 'r']
    const levels = chooseLevels(crossed, (t) => (route.includes(t) ? route : []))
    expect(route.map((t) => levels.get(t))).toEqual([2, 2, 2])
    expect([levels.get('a'), levels.get('b')]).toEqual([0, 1])
  })
})

describe('lifts', () => {
  const rise = (a: number, b: number) => Math.abs(heightOf(a) - heightOf(b))

  it('takes belts from a line a level up without a lift under 4 m', () => {
    const upper: RowLine = { ...line('B', 'in', -700), level: 1, z: 500 }
    const rows = {
      a: bar(['Ore'], ['A']),
      b: bar(['Ore'], ['B']),
      c: bar([], ['C'], [line('A', 'in', -700), upper, line('C', 'out', 700)]),
      d: bar(['C', 'A', 'B'], ['D']),
    }
    for (const count of [1, 2, 3, 5]) {
      const edges = [
        ...[edge('a', 'c', 'A'), edge('b', 'c', 'B'), edge('c', 'd', 'C')],
        ...[edge('a', 'd', 'A'), edge('b', 'd', 'B')],
      ].map((e): ChainEdge => ({ ...e, lines: { kind: 'belt', mk: 1, count } }))
      const f = floor(rows, edges)
      const up = f.belts.filter((b) => b.edge.target === 'c' && b.edge.itemId === 'B')
      // both lines end at one spot: each belt has its own lift there
      for (const itemId of ['A', 'B']) {
        const into = f.belts.filter((b) => b.edge.target === 'c' && b.edge.itemId === itemId)
        const end = into[0]?.points.at(-1)
        const needed = into.filter((b) => b.levels.at(-1) !== b.ends?.[1]).length
        const there = f.lifts.filter((l) => l.itemId === itemId && l.x === end?.x && l.y === end.y)
        expect([count, itemId, there.length]).toEqual([count, itemId, needed])
      }
      expect(up.map((b) => b.ends)).toEqual(Array(count).fill([0, 1]))
      for (const l of f.lifts) expect(rise(l.low, l.high)).toBeGreaterThanOrEqual(400)
      for (const b of f.belts)
        allLevels(b).forEach((l, i, at) => expect(rise(l, at[i + 1] ?? l)).not.toBe(200))
    }
  })

  it('leads lines over one another apart at the row edge, so no lift stands in another belt', () => {
    const at = (itemId: string, level: number) => ({
      ...line(itemId, 'in', -700),
      level,
      z: 100 + level * 400,
    })
    const [low, mid, high] = [at('A', 0), at('B', 1), at('E', 2)]
    const c = bar([], ['C'], [low, mid, high, line('C', 'out', 700)])
    const ends = (climbs?: Parameters<typeof endsOf>[1]) => {
      const at = endsOf(c, climbs)
      return [high, mid, low].map((l) => at.get(l))
    }
    // the lowest furthest out, unless what comes down in the upper ones would stand in it
    expect(ends()).toEqual([-700, -900, -1100])
    expect(ends((l) => ({ low: 100, high: l.z }))).toEqual([-1100, -900, -700])
    const rows = {
      a: bar(['Ore'], ['A', 'E']),
      b: bar(['Ore'], ['B']),
      c,
      d: bar([], [], [low, mid]),
    }
    const f = floor(rows, [
      ...[edge('a', 'c', 'A'), edge('b', 'c', 'B'), edge('a', 'c', 'E')],
      ...[edge('a', 'd', 'A'), edge('b', 'd', 'B')],
    ])
    expect(f.clashes).toEqual([])
    expect(f.crossings).toEqual([])
    // the belts end where the row's lines are drawn
    for (const [id, items] of [
      ['c', ['A', 'B', 'E']],
      ['d', ['A', 'B']],
    ] as const) {
      const p = part(f, id)
      const met = [...(p.ends ?? [])]
      const of = (itemId: string) =>
        met.find(([l]) => l.itemId === itemId && l.direction === 'in')?.[1]
      const ys = items.map(
        (i) => f.belts.find((b) => b.edge.target === id && b.edge.itemId === i)?.points.at(-1)?.y,
      )
      expect(ys).toEqual(items.map((i) => p.y + (of(i) ?? NaN) - (p.row?.bounds.y0 ?? 0)))
      expect(new Set(ys).size).toBe(items.length)
    }
  })

  it('meets lines 8 and 12 m up at their height, stacks into them in lanes of their own', () => {
    const at = (itemId: string, level: number) => ({
      ...line(itemId, 'in', -700),
      level,
      z: 100 + level * 400,
    })
    const rows = {
      a: bar(['Ore'], ['A']),
      b: bar(['Ore'], ['B', 'E']),
      c: bar([], ['C'], [at('E', 3), at('A', 2), line('C', 'out', 700)]),
      d: bar([], ['D'], [at('B', 2), line('D', 'out', 700)]),
    }
    const lines = { kind: 'belt' as const, mk: 1, count: 3 }
    const f = floor(
      rows,
      [edge('a', 'c', 'A'), edge('b', 'd', 'B'), edge('b', 'c', 'E')].map((e) => ({ ...e, lines })),
    )
    const top = (id: string) => heightOf(f.belts.find((b) => b.edge.id === id)?.ends?.[1] ?? 0)
    expect([top('a>c>A'), top('b>c>E')]).toEqual([800, 1200])
    for (const l of f.lifts) expect(rise(l.low, l.high)).toBeGreaterThanOrEqual(400)
    const lanes = ['a>c>A', 'b>d>B'].map(
      (id) => f.belts.find((b) => b.edge.id === id)?.points[1]?.x,
    )
    expect(new Set(lanes).size).toBe(2)
  })

  it('keeps a connection off the levels next to its other parts and its ends', () => {
    // t crosses x on the floor and goes with m on level 1: 2 is free, but 2 m from 1
    const crossed = new Map([
      ['x', new Set(['m', 't'])],
      ['m', new Set(['x', 'y'])],
      ['y', new Set(['m', 'x'])],
      ['t', new Set(['x'])],
    ])
    for (const ends of [
      [0, 0],
      [1, 0],
    ]) {
      const levels = chooseLevels(
        crossed,
        (t) => (t === 'm' || t === 't' ? ['m', 't'] : []),
        undefined,
        () => ({ ends, lifts: true }),
      )
      const [m = 0, t = 0] = [levels.get('m'), levels.get('t')]
      for (const [a, b] of [
        [m, t],
        ...ends.flatMap((e) => [
          [e, m],
          [e, t],
        ]),
      ])
        if (a !== b) expect(rise(a ?? 0, b ?? 0)).toBeGreaterThanOrEqual(400)
    }
  })
})

describe('moving parts by hand', () => {
  // stages: Ore 0, a 1, b 2, c 3
  const chain = {
    a: bar(['Ore'], ['Ingot']),
    b: bar(['Ingot'], ['Coal']),
    c: bar(['Coal'], ['Ore']),
  }
  const links = [edge('resource:Ore', 'a', 'Ore'), edge('a', 'b', 'Ingot'), edge('b', 'c', 'Coal')]
  const laid = floor(chain, links)

  it('stands a moved part in its column by its rank', () => {
    const f = floor(chain, links, { c: { column: 1, rank: -1 } })
    const [a, c] = [part(f, 'a'), part(f, 'c')]
    expect([c.x, c.column, c.rank]).toEqual([a.x, 1, -1])
    expect(c.y).toBeLessThan(a.y)
    expect(f.columns.map((col) => col.column)).toEqual([0, 1, 2])
    // c stands before b now: b → c runs back over the band
    const back = f.belts.find((x) => x.edge.source === 'b')
    expect(back?.points.some((p) => p.y < Math.min(...f.parts.map((q) => q.y)))).toBe(true)
    expect(through(f)).toEqual([])
  })

  it('passes over ids not in the chain, and columns past the last', () => {
    expect(floor(chain, links, { gone: { column: 1, rank: 0 } })).toEqual(laid)
    expect(part(floor(chain, links, { a: { column: 9, rank: 5 } }), 'a').column).toBe(3)
  })

  it('finds the slot a part dropped at a point goes to', () => {
    const [a, b] = [part(laid, 'a'), part(laid, 'b')]
    expect(placeAt(laid, 'b', { x: a.x + 100, y: a.y - 100 })).toEqual({ column: 1, rank: -1 })
    expect(placeAt(laid, 'b', { x: a.x + 100, y: a.y + a.height })).toEqual({ column: 1, rank: 1 })
    // where it is: no move
    expect(placeAt(laid, 'b', { x: b.x + 100, y: b.y + 100 })).toBeNull()
    // left of every column: into the first
    expect(placeAt(laid, 'b', { x: -5000, y: 0 })?.column).toBe(0)
  })

  it('moves a part a step past the next one, or into the next column', () => {
    const f = floor({ ...chain, d: bar(['Ingot'], ['Water']) }, [...links, edge('a', 'd', 'Ingot')])
    // b and d share stage 2
    const [upper, lower] = [part(f, 'b'), part(f, 'd')].sort((p, q) => p.y - q.y)
    if (!upper || !lower) throw new Error('No parts')
    expect(nudge(f, lower.node.id, 'up')).toEqual({ column: 2, rank: upper.rank - 1 })
    expect(nudge(f, upper.node.id, 'up')).toBeNull()
    expect(nudge(f, upper.node.id, 'left')?.column).toBe(1)
    expect(nudge(f, 'c', 'right')).toBeNull()
  })
})
