import { describe, expect, it } from 'vitest'
import { buildOf } from './machines'
import type { DataPack, Machine, Recipe, Unlock } from './pack'
import { totals } from './totals'

const machine = (id: string, powerMW: number, cost: [string, number][]): Machine => ({
  id,
  name: id,
  icon: null,
  clockMin: 0.01,
  clockMax: 2.5,
  powerMW,
  powerExponent: 1,
  cost: cost.map(([itemId, amount]) => ({ itemId, amount })),
  amplifier: null,
  mod: 'Test',
})
const recipe = (id: string, machineId: string, unlocks: Unlock[], power = 0): Recipe => ({
  id,
  name: id,
  icon: null,
  alternate: false,
  durationSec: 1,
  inputs: [],
  outputs: power ? [{ itemId: 'power', ratePerMin: power }] : [{ itemId: id, ratePerMin: 1 }],
  machineIds: [machineId],
  unlocks,
  special: false,
  note: null,
  rateRange: null,
  mod: 'Test',
})
const milestone = (tier: number): Unlock => ({ kind: 'milestone', tier, name: `T${tier}` })
const alt: Unlock = { kind: 'alternate', tier: 0, name: 'Alt Plate' }

const smelter = machine('Smelter', 4, [['Plate', 5]])
const press = machine('Press', 10, [
  ['Plate', 2],
  ['Rotor', 1],
])
const turbine = machine('Turbine', 0, [['Rotor', 10]])
const pack = { machines: [smelter, press, turbine] } as DataPack
const runs: [Recipe, number, Machine][] = [
  [recipe('Ingot', 'Smelter', [milestone(0)]), 2.5, smelter],
  [recipe('Plate', 'Press', [milestone(4), milestone(2), alt]), 1, press],
  [recipe('Alt Rod', 'Press', [alt]), 0.5, press],
  [recipe('Power', 'Turbine', [milestone(3)], 200), 2, turbine],
]
const plan = {
  runs: runs.map(([r, machines, m]) => ({
    key: r.id,
    recipe: r,
    machines,
    build: buildOf(machines, m, 1, 0),
  })),
  products: [],
  supply: [],
  used: [],
  byproducts: [],
  embeds: [],
}

describe('totals', () => {
  const sum = totals(plan, pack, { tier: 4, research: true })

  it('counts buildings and what they cost', () => {
    expect(sum.buildings).toEqual([
      { machineId: 'Smelter', count: 3 },
      { machineId: 'Press', count: 2 },
      { machineId: 'Turbine', count: 2 },
    ])
    expect(sum.cost).toEqual([
      { itemId: 'Rotor', amount: 22 },
      { itemId: 'Plate', amount: 19 },
    ])
  })

  it('adds up power drawn and made', () => {
    expect(sum.drawMW).toBe(4 * 2.5 + 10 * 1.5)
    expect(sum.madeMW).toBe(400)
  })

  it('lists one unlock per recipe, the lowest milestone where one does it, not tier 0', () => {
    expect(sum.unlocks).toEqual([milestone(2), milestone(3), alt])
    expect(totals(plan, pack, { tier: 1, research: true }).unlocks).toEqual([alt])
  })

  it('counts an embedded plan per copy, at its own tier, rounded up to whole buildings', () => {
    const outer = {
      ...plan,
      runs: [],
      embeds: [
        {
          key: 'p',
          embed: {
            planId: 'B',
            name: 'B',
            input: { resources: [], targets: [], tier: 4, research: true },
          },
          copies: 2.5,
          plan,
          inputs: [],
          outputs: [],
        },
      ],
    }
    const sum = totals(outer, pack, { tier: 0, research: false })
    expect(sum.buildings).toEqual([
      { machineId: 'Smelter', count: 8 },
      { machineId: 'Press', count: 5 },
      { machineId: 'Turbine', count: 5 },
    ])
    expect(sum.cost).toEqual([
      { itemId: 'Rotor', amount: 55 },
      { itemId: 'Plate', amount: 50 },
    ])
    expect(sum.drawMW).toBe(2.5 * 25)
    expect(sum.madeMW).toBe(1000)
    expect(sum.unlocks).toEqual([milestone(2), milestone(3), alt])
  })
})
