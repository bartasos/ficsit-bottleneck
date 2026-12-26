import { describe, expect, it } from 'vitest'
import { designBuilding, type Piece, type Solid } from './building'
import { chain, type Made } from './chain.fixture'
import type { Point } from './factory'
import type { Lines } from './graph'
import { splitFactory, type Split } from './split'
import type { Box } from './pack'
import { random } from './styles'

/** `n` recipes, each made of ores and of what a few before it make; every sixth one tall. */
function made(n: number, seed: number): Made[] {
  const r = random(seed)
  return Array.from({ length: n }, (_, i): Made => {
    const takes = new Set<string>()
    const count = r() < 0.4 ? 1 : 2
    while (takes.size < count) {
      const from = i - 1 - Math.floor(r() * 6)
      takes.add(from < 0 || r() < 0.12 ? `Ore ${Math.floor(r() * 4)}` : `Part ${from}`)
    }
    const high = i % 6 === 4 ? 2600 : 700 + Math.floor(r() * 700)
    return [`Part ${i}`, [...takes], 1 + Math.floor(r() * r() * 14), high]
  })
}
/** Belts of 60 a minute, or of 25: several to a connection. */
const linesOf =
  (carries: number) =>
  (_: string, rate: number): Lines => ({
    kind: 'belt',
    mk: 1,
    count: Math.ceil(rate / carries - 1e-9),
  })
const CHAINS = { small: chain(made(2, 1)), middle: chain(made(9, 2)), large: chain(made(40, 3)) }
const SEEDS = { small: 60, middle: 20, large: 5 }
const splits = (name: keyof typeof CHAINS, carries = 60) =>
  Array.from({ length: SEEDS[name] }, (_, i) => {
    const { graph, rows } = CHAINS[name]
    const split = splitFactory(graph, rows, i * 7919, linesOf(carries))
    if (!split) throw new Error(`No split for ${name}`)
    return { seed: i * 7919, split }
  })

const overlap = (a: Box, b: Box) =>
  (['x', 'y', 'z'] as const).every((k) => a.min[k] < b.max[k] - 0.1 && b.min[k] < a.max[k] - 0.1)
/** Pairs that overlap, found by the foundations they stand on. */
function meeting<A extends Box, B extends Box>(as: A[], bs: B[]): [A, B][] {
  const cells = ({ min, max }: Box) => {
    const at: string[] = []
    for (let x = Math.floor(min.x / 800); x * 800 < max.x; x++)
      for (let y = Math.floor(min.y / 800); y * 800 < max.y; y++) at.push(`${x},${y}`)
    return at
  }
  const by = new Map<string, B[]>()
  for (const b of bs) for (const c of cells(b)) by.set(c, [...(by.get(c) ?? []), b])
  return as.flatMap((a) =>
    [...new Set(cells(a).flatMap((c) => by.get(c) ?? []))]
      .filter((b) => overlap(a, b))
      .map((b): [A, B] => [a, b]),
  )
}
function boxOf(p: Piece): Box & { p: Piece } {
  const [w, d] = p.turn % 180 ? [p.size.y, p.size.x] : [p.size.x, p.size.y]
  return {
    p,
    min: { x: p.x - w / 2, y: p.y - d / 2, z: p.z },
    max: { x: p.x + w / 2, y: p.y + d / 2, z: p.z + p.size.z + p.rise },
  }
}
const inSpine = ({ spine }: Split, s: Solid) => s.min.x > spine.x0 * 800 && s.max.x < spine.x1 * 800
const NAMES = Object.keys(CHAINS) as (keyof typeof CHAINS)[]

describe('splitFactory', () => {
  it('leaves a chain of one recipe on one floor', () => {
    const { graph, rows } = chain(made(1, 1))
    expect(splitFactory(graph, rows, 1, linesOf(60))).toBeNull()
  })

  it('gives the same split for a seed every time', () => {
    const { graph, rows } = CHAINS.middle
    const [a, b] = [1, 2].map(() => splitFactory(graph, rows, 5, linesOf(60)))
    expect(a).toEqual(b)
  })

  it.each(NAMES)('seats every recipe of the %s chain and uses several storeys', (name) => {
    for (const { split } of splits(name)) {
      expect(new Set(split.seats.keys())).toEqual(new Set(CHAINS[name].rows.keys()))
      expect(split.floors.length).toBeGreaterThan(2)
    }
  })

  it.each(NAMES)('brings every resource in and every product out at the docks: %s', (name) => {
    const { graph } = CHAINS[name]
    const items = graph.nodes
      .filter((n) => n.kind !== 'recipe')
      .flatMap((n) => [...n.inputs, ...n.outputs].map((f) => f.itemId))
    for (const { split } of splits(name)) {
      const docked = split.solids.filter((s) => s.kind === 'marker').map((s) => s.itemId)
      expect(new Set(docked)).toEqual(new Set(items))
    }
  })

  it.each(NAMES)('runs no belt between decks into another item’s: %s', (name) => {
    for (const carries of [60, 25]) {
      for (const { seed, split } of splits(name, carries)) {
        const between = split.solids.filter((s) => inSpine(split, s))
        const hits = meeting(between, split.solids).filter(([a, b]) => a.itemId !== b.itemId)
        expect([seed, hits.slice(0, 1)]).toEqual([seed, []])
      }
    }
  })

  it.each(NAMES)('keeps machines out of one another: %s', (name) => {
    for (const { seed, split } of splits(name)) {
      const machines = split.solids.filter((s) => s.kind === 'machine')
      const hits = meeting(machines, machines).filter(([a, b]) => a !== b)
      expect([seed, hits.slice(0, 1)]).toEqual([seed, []])
    }
  })

  it.each(['small', 'middle'] as const)(
    'leads each item from its maker to all its users: %s',
    (name) => {
      for (const { seed, split } of splits(name)) {
        for (const itemId of CHAINS[name].rows.keys()) {
          const belts = split.solids.filter((s) => s.kind !== 'machine' && s.itemId === itemId)
          // a line stops half a splitter, 2 m, short of its row's end, and may run a level (4 m) up:
          // splitters and the lifts to a row's lines are not drawn
          const near = (a: Box, b: Box) =>
            a.min.z <= b.max.z + 405 &&
            b.min.z <= a.max.z + 405 &&
            (['x', 'y'] as const).every(
              (k) => a.min[k] <= b.max[k] + 205 && b.min[k] <= a.max[k] + 205,
            )
          const reached = new Set(belts.slice(0, 1))
          for (const a of reached) for (const b of belts) if (near(a, b)) reached.add(b)
          expect([seed, itemId, reached.size]).toEqual([seed, itemId, belts.length])
        }
      }
    },
  )

  it.each(NAMES)('draws each recipe of the %s chain on its storey, where it stands', (name) => {
    for (const { seed, split } of splits(name)) {
      const drawn = split.storeys.flatMap((s, i) => s.parts.map((p) => [p.node.id, i] as const))
      const seats = [...split.seats].map(([id, { storey }]) => [id, storey] as const)
      expect(drawn.toSorted()).toEqual(seats.toSorted())
      split.storeys.forEach((s, i) => {
        const slabs = s.slabs.map(({ x, y }) => ({ x0: x, x1: x + 1, y0: y, y1: y + 1 }))
        const cells = [...s.halls, ...slabs].flatMap(({ x0, x1, y0, y1 }) =>
          Array.from(
            { length: (x1 - x0) * (y1 - y0) },
            (_, n) => `${x0 + (n % (x1 - x0))},${y0 + Math.floor(n / (x1 - x0))}`,
          ),
        )
        const floor = new Set(cells)
        expect([seed, i, floor.size, s.foundations]).toEqual([seed, i, cells.length, cells.length])
        for (const p of s.parts) {
          for (let x = p.x; x < p.x + p.width; x += 800)
            for (let y = p.y; y < p.y + p.height; y += 800)
              if (!floor.has(`${Math.floor(x / 800)},${Math.floor(y / 800)}`))
                throw new Error(`${seed}: ${p.node.id} stands off storey ${i + 1}`)
        }
      })
    }
  })

  it.each(NAMES)('draws every belt of the %s chain whole, from end to end', (name) => {
    for (const { seed, split } of splits(name)) {
      split.storeys.forEach((s, i) => {
        const at = `${seed}, storey ${i + 1}`
        const same = (a: Point, b: Point) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) < 1
        const parts = new Set(s.parts.map((p) => p.node.id))
        for (const { edge, points, levels } of s.belts) {
          expect([at, edge.id, levels.length]).toEqual([at, edge.id, points.length - 1])
          for (const id of [edge.source, edge.target])
            expect([at, id, parts.has(id) || split.through.has(id)]).toEqual([at, id, true])
          if (!edge.id.startsWith('link ')) continue
          // a link on several storeys has a lift here at the end that goes on
          const ends = split.through.get(edge.source)
          const seat = (ids = ['']) => split.seats.get(ids[0] ?? '')?.storey ?? 0
          for (const [end, to] of [
            [points[0], seat(ends?.from)],
            [points.at(-1), seat(ends?.to)],
          ] as const) {
            const lifts = s.risers.filter((r) => end && same(r, end) && r.itemId === edge.itemId)
            expect([at, edge.id, lifts.length > 0]).toEqual([at, edge.id, to !== i])
          }
        }
        for (const r of s.risers) expect(r.from <= i && i <= r.to).toBe(true)
        // lifts are two levels, 4 m, at least
        for (const { edge, levels } of s.belts)
          if (edge.id.startsWith('link '))
            levels.forEach((l, k) => expect(Math.abs(l - (levels[k + 1] ?? l))).not.toBe(1))
      })
    }
  })

  it('takes less ground than one floor for each storey', () => {
    for (const { split } of splits('large')) {
      const decks = split.halls.reduce(
        (sum, h) => sum + (h.x1 - h.x0) * (h.y1 - h.y0) * h.storeys,
        0,
      )
      const ground = split.halls.reduce((sum, h) => sum + (h.x1 - h.x0) * (h.y1 - h.y0), 0)
      expect(ground).toBeLessThan(decks * 0.75)
    }
  })
})

describe('designBuilding on a split chain', () => {
  it.each(NAMES)('keeps every piece clear of what stands in the %s one', (name) => {
    for (const { seed, split } of splits(name)) {
      const b = designBuilding(split, seed)
      const hits = meeting(b?.pieces.map(boxOf) ?? [], b?.solids ?? [])
      expect([seed, hits.slice(0, 1)]).toEqual([seed, []])
    }
  })

  it.each(NAMES)('has a floor under and a roof over all machines of the %s one', (name) => {
    for (const { seed, split } of splits(name)) {
      const b = designBuilding(split, seed)
      const cells = (kinds: Piece['kind'][]) =>
        new Set(
          b?.pieces
            .filter((p) => kinds.includes(p.kind) && p.size.x === 800)
            .map(
              (p) => `${Math.floor(p.x / 800)},${Math.floor(p.y / 800)},${p.overhead || p.z + 100}`,
            ),
        )
      const [slabs, roofs] = [cells(['foundation']), cells(['roof', 'skylight'])]
      for (const s of split.solids.filter((s) => s.kind === 'machine')) {
        const at = `${Math.floor(s.min.x / 800)},${Math.floor(s.min.y / 800)}`
        const floor = split.floors.findLast((z) => z <= s.min.z + 1)
        expect([seed, at, slabs.has(`${at},${floor}`), roofs.has(`${at},true`)]).toEqual([
          ...[seed, at, true, true],
        ])
      }
    }
  })
})
