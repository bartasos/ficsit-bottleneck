import { describe, expect, it } from 'vitest'
import type { DataPack, Recipe } from './pack'
import type { Plan } from './planner'
import { blankPlan, changes, planFile, readPlanFile, stampOf } from './plans'

const recipe = (id: string, ratePerMin: number): Recipe => ({
  id,
  name: `${id} recipe`,
  icon: null,
  alternate: false,
  durationSec: 2,
  inputs: [{ itemId: 'Ore', ratePerMin }],
  outputs: [{ itemId: id, ratePerMin }],
  machineIds: ['Machine'],
  unlocks: [],
  special: false,
  note: null,
  rateRange: null,
  mod: 'Test',
})

const pack = (recipes: Recipe[]): DataPack => ({
  schemaVersion: 4,
  source: { format: 'kdata', formatVersion: 2, dataVersion: 'test' },
  mods: ['Test'],
  items: [],
  raw: [],
  recipes,
  machines: [],
  transports: [],
})

const chain = (recipes: Recipe[]): Plan => ({
  runs: recipes.map((recipe) => ({ recipe, machines: 1 })),
  products: [],
  supply: [],
  used: [],
  byproducts: [],
})

describe('plan stamp', () => {
  const ingot = recipe('Ingot', 30)
  const plate = recipe('Plate', 20)
  const stamp = stampOf(chain([ingot, plate]), pack([ingot, plate, recipe('Wire', 15)]))

  it('stamps only the recipes of the chain', () => {
    expect(Object.keys(stamp)).toEqual(['Ingot', 'Plate'])
  })

  it('finds nothing when the game data is the same', () => {
    expect(changes(stamp, pack([ingot, plate]))).toEqual({ changed: [], gone: [] })
  })

  it('names recipes whose rates changed or that are gone', () => {
    expect(changes(stamp, pack([recipe('Ingot', 45)]))).toEqual({
      changed: ['Ingot'],
      gone: ['Plate recipe'],
    })
  })

  it('takes the rates from the game data, not the run, whose rate may be the user’s', () => {
    const own = { ...ingot, outputs: [{ itemId: 'Ingot', ratePerMin: 99 }] }
    expect(stampOf(chain([own]), pack([ingot]))).toEqual({ Ingot: stamp.Ingot })
  })
})

describe('plan file', () => {
  const plan = {
    ...blankPlan('a', 'Motors'),
    input: {
      resources: [{ itemId: 'Ore', ratePerMin: 480 }],
      targets: [
        { itemId: 'Motor', kind: 'share' as const, share: 70, priority: 1 },
        { itemId: 'Plate', kind: 'fixed' as const, ratePerMin: 10 },
      ],
      tier: 5,
      research: true,
      rates: { Air: 30 },
    },
    modules: [{ id: 'm', name: 'Plates', nodeIds: ['r:Plate'] }],
    stamp: { Plate: { name: 'Plate', hash: 'x1' } },
  }

  it('reads back what it wrote, as a new plan', () => {
    expect(readPlanFile(planFile(plan), 'b')).toEqual({ ...plan, id: 'b' })
  })

  it('says what is wrong and where', () => {
    const file = JSON.parse(planFile(plan))
    file.plan.input.targets[1].ratePerMin = 'ten'
    expect(() => readPlanFile(JSON.stringify(file), 'b')).toThrow('at input.targets.1.ratePerMin')
    expect(() => readPlanFile('{"format":"other"}', 'b')).toThrow('Not a plan file')
  })

  it('drops fields it does not know', () => {
    const file = JSON.parse(planFile(plan))
    file.plan.input.targets[0].extra = '<script>'
    expect(readPlanFile(JSON.stringify(file), 'b').input.targets[0]).toEqual(plan.input.targets[0])
  })
})
