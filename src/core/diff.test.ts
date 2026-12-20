import { describe, expect, it } from 'vitest'
import { deltas, moved, resultDeltas, type Shot } from './diff'

const shot = (supply: [string, number][], buildings: [string, number][], drawMW = 0): Shot => ({
  plan: {
    products: [],
    supply: supply.map(([itemId, ratePerMin]) => ({ itemId, ratePerMin })),
    used: [],
    byproducts: [],
  },
  sum: {
    buildings: buildings.map(([machineId, count]) => ({ machineId, count })),
    cost: [],
    drawMW,
    madeMW: 0,
    shards: 0,
    sloops: 0,
    unlocks: [],
  },
})

describe('deltas', () => {
  it('pairs rows with what they were, new ones from 0, gone ones last', () => {
    const rows = deltas(
      [
        ['a', 5],
        ['b', 2],
      ] as [string, number][],
      [
        ['c', 7],
        ['a', 3],
      ] as [string, number][],
      (r) => r[0],
      (r) => r[1],
    )
    expect(rows.map((d) => [d.row[0], d.now, d.was])).toEqual([
      ['a', 5, 3],
      ['b', 2, 0],
      ['c', 0, 7],
    ])
  })

  it('takes solver tolerance for no change', () => {
    expect(moved({ now: 30.0004, was: 30 })).toBe(false)
    expect(moved({ now: 30.01, was: 30 })).toBe(true)
  })
})

describe('resultDeltas', () => {
  it('says whether anything changed, and sums buildings and supply', () => {
    const was = shot([['Ore', 30]], [['Smelter', 3]], 12)
    expect(resultDeltas(was, shot([['Ore', 30]], [['Smelter', 3]], 12)).any).toBe(false)
    const d = resultDeltas(
      shot(
        [
          ['Ore', 20],
          ['Oil', 40],
        ],
        [['Smelter', 2]],
        8,
      ),
      was,
    )
    expect(d.any).toBe(true)
    expect(d.count).toEqual({ now: 2, was: 3 })
    expect(d.supplied).toEqual({ now: 60, was: 30 })
    expect(d.drawMW).toEqual({ now: 8, was: 12 })
  })
})
