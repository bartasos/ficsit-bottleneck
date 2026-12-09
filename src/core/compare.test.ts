import loadHighs from 'highs'
import { describe, expect, it } from 'vitest'
import { compareRecipes, scoreOf } from './compare'
import type { DataPack, Recipe, Unlock } from './pack'
import type { PlanInput } from './planner'

const highs = await loadHighs()

const recipe = (
  id: string,
  inputs: [string, number][],
  outputs: [string, number][],
  extra: Partial<Recipe> = {},
): Recipe => ({
  id,
  name: id,
  icon: null,
  alternate: false,
  durationSec: 2,
  inputs: inputs.map(([itemId, ratePerMin]) => ({ itemId, ratePerMin })),
  outputs: outputs.map(([itemId, ratePerMin]) => ({ itemId, ratePerMin })),
  machineIds: ['Machine'],
  unlocks: [],
  special: false,
  note: null,
  rateRange: null,
  mod: 'Test',
  ...extra,
})
const research: Unlock = { kind: 'research', tier: 0, name: 'Plates' }

const pack: DataPack = {
  schemaVersion: 5,
  source: { format: 'kdata', formatVersion: 2, dataVersion: 'test' },
  mods: ['Test'],
  items: ['Ore', 'Water', 'Ingot', 'Plate', 'Slag'].map((id) => ({
    id,
    name: id,
    form: 'solid',
    icon: null,
    stackSize: 100,
    sinkPoints: 0,
    mod: 'Test',
  })),
  raw: ['Ore', 'Water'],
  machines: [],
  transports: [],
  recipes: [
    recipe(
      'Smelt',
      [['Ore', 30]],
      [
        ['Ingot', 30],
        ['Slag', 5],
      ],
    ),
    recipe('Press', [['Ingot', 30]], [['Plate', 20]]),
    recipe(
      'Wet Plate',
      [
        ['Ore', 10],
        ['Water', 20],
      ],
      [['Plate', 10]],
      { alternate: true, unlocks: [research] },
    ),
    recipe('Late Plate', [['Ore', 5]], [['Plate', 10]], {
      alternate: true,
      unlocks: [{ kind: 'alternate', tier: 5, name: 'Late' }],
    }),
  ],
}
const input: PlanInput = {
  resources: [{ itemId: 'Ore', ratePerMin: 5 }],
  targets: [],
  tier: 0,
  research: false,
  alternates: [],
  locked: ['Press'],
}

describe('compareRecipes', () => {
  const options = compareRecipes(highs, pack, input, 'Plate', 20)
  const by = (id: string) => {
    const o = options.find((x) => x.recipe.id === id)
    if (!o || 'error' in o.result) throw new Error(`No chain for ${id}`)
    return { ...o, ...o.result, ...scoreOf(o.result.plan, pack, { inputs: {}, outputs: {} }) }
  }

  it('plans each recipe of the tier as a whole chain, chosen or not', () => {
    expect(options.map((o) => [o.recipe.id, o.chosen])).toEqual([
      ['Press', true],
      ['Wet Plate', false],
    ])
    const press = by('Press')
    expect(press.raw).toEqual([{ itemId: 'Ore', ratePerMin: 30 }])
    expect(press.plan.byproducts).toEqual([{ itemId: 'Slag', ratePerMin: 5 }])
    expect(press.own).toBe(1)
    expect(press.totals.buildings).toEqual([{ machineId: 'Machine', count: 2 }])
    // the plan's own lock and resources don't hold it back
    const wet = by('Wet Plate')
    expect(wet.raw).toEqual([
      { itemId: 'Ore', ratePerMin: 20 },
      { itemId: 'Water', ratePerMin: 40 },
    ])
    expect(wet.own).toBe(2)
  })

  it('weighs inputs and byproducts', () => {
    const plan = (id: string) => {
      const o = options.find((x) => x.recipe.id === id)
      if (!o || 'error' in o.result) throw new Error(`No chain for ${id}`)
      return o.result.plan
    }
    const weights = { inputs: { Water: 0.2 }, outputs: { Slag: 2 } }
    expect(scoreOf(plan('Wet Plate'), pack, weights).score).toBeCloseTo(28)
    expect(scoreOf(plan('Press'), pack, weights).score).toBeCloseTo(20)
    expect(scoreOf(plan('Wet Plate'), pack, { inputs: {}, outputs: {} }).score).toBeCloseTo(60)
  })

  it('lists a later alternate from its tier on', () => {
    const later = compareRecipes(highs, pack, { ...input, tier: 5 }, 'Plate', 20)
    expect(later.map((o) => o.recipe.id)).toContain('Late Plate')
  })
})
