import { describe, expect, it } from 'vitest'
import { designBuilding, type Piece } from './building'
import { factoryLayout, type Factory } from './factory'
import { chain } from './chain.fixture'
import { FOUNDATION } from './layout'
import type { Box } from './pack'
import { nextSeed, palettesOf, STYLES, styleOf } from './styles'

/** Ore → a → b → c, a also straight to c; `counts` buildings in each row. */
function floor([a, b, c]: [number, number, number], high = 1100): Factory {
  const { graph, rows } = chain([
    ['A', ['Ore'], a, high],
    ['B', ['A'], b, high],
    ['C', ['B', 'A'], c, high],
  ])
  return factoryLayout(graph, rows)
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
/** Boxes to look up by the foundations along x that another one touches. */
function byColumn<T extends Box>(boxes: T[]) {
  const columns = new Map<number, Set<T>>()
  const of = (b: Box) => {
    const from = Math.floor(b.min.x / FOUNDATION)
    return Array.from({ length: Math.floor(b.max.x / FOUNDATION) - from + 1 }, (_, i) => from + i)
  }
  for (const b of boxes)
    for (const x of of(b)) columns.set(x, (columns.get(x) ?? new Set<T>()).add(b))
  return (b: Box) => of(b).flatMap((x) => [...(columns.get(x) ?? [])])
}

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
      const near = byColumn(b?.solids ?? [])
      const hits = b?.pieces.flatMap((p) => {
        const box = boxOf(p)
        const s = near(box).find((s) => overlap(box, s))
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
  it('changes the style and the roof', () => {
    let seed = 1
    for (let i = 0; i < 200; i++) {
      const next = nextSeed(seed)
      expect(styleOf(next).name).not.toBe(styleOf(seed).name)
      expect(styleOf(next).roof).not.toBe(styleOf(seed).roof)
      seed = next
    }
  })

  it('reaches every style, roof and palette', () => {
    const styles = Array.from({ length: 1000 }, (_, i) => styleOf(i * 7919))
    expect(new Set(styles.map((s) => s.name))).toEqual(new Set(STYLES))
    expect(new Set(styles.map((s) => s.roof)).size).toBe(11)
    expect(new Set(styles.map((s) => s.palette)).size).toBe(STYLES.flatMap(palettesOf).length)
  })
})
