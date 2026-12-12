import { describe, expect, it } from 'vitest'
import {
  allowedIn,
  alternateGroups,
  alternateTiers,
  researchList,
  withAlternates,
  withResearch,
} from './alternates'
import type { DataPack, Machine, Recipe, Unlock } from './pack'

const milestone = (tier: number): Unlock => ({ kind: 'milestone', tier, name: `T${tier}` })
const research = (name: string): Unlock => ({ kind: 'research', tier: 0, name })
const alt = (name: string, tier = 0): Unlock => ({ kind: 'alternate', tier, name })

const recipe = (
  id: string,
  inputs: string[],
  output: string,
  machine: string,
  unlocks: Unlock[],
  alternate = true,
): Recipe => ({
  id,
  name: id,
  icon: null,
  alternate,
  durationSec: 2,
  inputs: inputs.map((itemId) => ({ itemId, ratePerMin: 10 })),
  outputs: [{ itemId: output, ratePerMin: 10 }],
  machineIds: [machine],
  unlocks,
  special: false,
  note: null,
  rateRange: null,
  mod: 'Test',
})
const machine = (id: string, unlocks?: Unlock[]): Machine => ({
  id,
  name: id,
  icon: null,
  clockMin: 0.01,
  clockMax: 2.5,
  powerMW: 4,
  powerExponent: 1.3,
  cost: [],
  amplifier: null,
  mod: 'Test',
  ...(unlocks && { unlocks }),
})
const steel = 'Alternate Recipes: Steel'

const pack: DataPack = {
  schemaVersion: 5,
  source: { format: 'kdata', formatVersion: 2, dataVersion: 'test' },
  mods: ['Test'],
  items: ['Ore', 'Ingot', 'Plate', 'Steel', 'Paint', 'Rod', 'Screw', 'Fuel', 'Packed Fuel'].map(
    (id) => ({
      id,
      name: id,
      form: 'solid',
      icon: null,
      stackSize: 100,
      sinkPoints: 0,
      mod: 'Test',
    }),
  ),
  raw: ['Ore'],
  machines: [machine('Smelter', [milestone(0)]), machine('Foundry', [milestone(3)])],
  transports: [],
  recipes: [
    recipe('Ingot', ['Ore'], 'Ingot', 'Smelter', [], false),
    recipe('Plate', ['Ingot'], 'Plate', 'Smelter', [milestone(0)], false),
    recipe('Steel', ['Ingot'], 'Steel', 'Foundry', [milestone(3)], false),
    recipe('Mam Plate', ['Ingot'], 'Plate', 'Smelter', [research('Plates')], false),
    recipe('Mam Rod', ['Ingot'], 'Rod', 'Smelter', [research('Rods'), milestone(5)], false),
    recipe('Bolted Plate', ['Ingot'], 'Plate', 'Smelter', [alt('Alternate: Bolted Plate')]),
    recipe('Steel Rod', ['Steel'], 'Rod', 'Smelter', [research(steel)]),
    recipe('Steel Screw', ['Ingot'], 'Screw', 'Foundry', [research(steel)]),
    recipe('Painted Plate', ['Plate', 'Paint'], 'Plate', 'Smelter', [research('Paint')]),
    recipe('Late Plate', ['Ingot'], 'Plate', 'Smelter', [alt('Alternate: Late Plate', 5)]),
    recipe('Fuel', ['Ingot'], 'Fuel', 'Smelter', [research('Fuel')]),
    recipe('Fuel Rod', ['Fuel'], 'Rod', 'Foundry', [research('Fuel')]),
    recipe('Pack Fuel', ['Fuel'], 'Packed Fuel', 'Smelter', [milestone(1)], false),
    recipe('Fuel Plate', ['Packed Fuel'], 'Plate', 'Smelter', [research('Fuel')]),
    recipe('Party Plate', ['Ingot'], 'Plate', 'Smelter', [{ kind: 'event', tier: 0, name: 'X' }]),
    { ...recipe('Built Plate', ['Ingot'], 'Plate', 'Smelter', [alt('Built')]), machineIds: [] },
  ],
}
const byId = (id: string) => {
  const r = pack.recipes.find((x) => x.id === id)
  if (!r) throw new Error(`Unknown recipe ${id}`)
  return r
}

describe('alternateTiers', () => {
  it('takes the tier of the unlock, the building and every input', () => {
    expect(Object.fromEntries(alternateTiers(pack))).toEqual({
      'Bolted Plate': 0,
      'Steel Rod': 3, // Steel, from a tier 3 Foundry
      'Steel Screw': 3, // a tier 3 Foundry
      'Painted Plate': 0, // no recipe makes Paint
      'Late Plate': 5, // its alternate schematic's tier
      Fuel: 0,
      'Fuel Rod': 3, // Fuel, made only by an alternate
      'Fuel Plate': 1, // from Fuel, by a standard recipe at tier 1
      'Party Plate': Infinity,
      'Built Plate': 0,
    })
  })

  it('counts a building without unlocks as tier 0', () => {
    const old = { ...pack, machines: pack.machines.map((m) => ({ ...m, unlocks: undefined })) }
    expect(alternateTiers(old).get('Steel Screw')).toBe(0)
    expect(alternateTiers(old).get('Steel Rod')).toBe(3)
  })
})

describe('allowedIn', () => {
  it('takes an alternate only when chosen, its research counted as done', () => {
    const input = { tier: 3, research: false, alternates: ['Steel Rod'] }
    expect(allowedIn(byId('Steel Rod'), input, pack)).toBe(true)
    expect(allowedIn(byId('Steel Screw'), input, pack)).toBe(false)
    expect(allowedIn(byId('Mam Plate'), input, pack)).toBe(false)
    expect(allowedIn(byId('Steel Screw'), { ...input, research: true }, pack)).toBe(false)
    expect(allowedIn(byId('Mam Plate'), { ...input, research: true }, pack)).toBe(true)
  })

  it('keeps an alternate to its tier', () => {
    const all = { research: true, alternates: 'all' as const }
    expect(allowedIn(byId('Steel Rod'), { ...all, tier: 2 }, pack)).toBe(false)
    expect(allowedIn(byId('Late Plate'), { ...all, tier: 4 }, pack)).toBe(false)
    expect(allowedIn(byId('Late Plate'), { ...all, tier: 5 }, pack)).toBe(true)
    expect(allowedIn(byId('Party Plate'), { ...all, tier: 10 }, pack)).toBe(false)
  })

  it('reads a plan saved before the choice: all alternates with research, else none', () => {
    expect(allowedIn(byId('Bolted Plate'), { tier: 0, research: true }, pack)).toBe(true)
    expect(allowedIn(byId('Bolted Plate'), { tier: 0, research: false }, pack)).toBe(false)
  })
})

describe('alternateGroups', () => {
  const groups = (tier: number) =>
    alternateGroups(pack, tier).map((g) => [g.name, g.recipes.map((r) => r.id)])

  it('lists the alternates up to the tier, by what unlocks them', () => {
    expect(groups(0)).toEqual([
      ['Alternate: Bolted Plate', ['Bolted Plate']],
      ['Fuel', ['Fuel']],
      ['Paint', ['Painted Plate']],
    ])
    expect(groups(4)).toEqual([
      ['Alternate Recipes: Steel', ['Steel Rod', 'Steel Screw']],
      ['Alternate: Bolted Plate', ['Bolted Plate']],
      ['Fuel', ['Fuel', 'Fuel Plate', 'Fuel Rod']],
      ['Paint', ['Painted Plate']],
    ])
    expect(groups(10).map(([name]) => name)).toContain('Alternate: Late Plate')
  })
})

describe('withAlternates', () => {
  const input = { tier: 0, research: false }
  it('turns alternates on and off', () => {
    const one = withAlternates(input, pack, ['Steel Rod', 'Steel Screw'], true)
    expect(one).toEqual(['Steel Rod', 'Steel Screw'])
    expect(withAlternates({ ...input, alternates: one }, pack, ['Steel Rod'], false)).toEqual([
      'Steel Screw',
    ])
  })

  it('takes one away from all, and calls every one chosen all', () => {
    const all = { ...input, alternates: 'all' as const }
    const rest = withAlternates(all, pack, ['Steel Rod'], false)
    expect(rest).not.toContain('Steel Rod')
    expect(rest).toHaveLength(8)
    expect(withAlternates({ ...input, alternates: rest }, pack, ['Steel Rod'], true)).toBe('all')
  })
})

describe('research', () => {
  it('lists what unlocks standard recipes besides milestones, with those recipes', () => {
    expect(researchList(pack).map((e) => [e.name, e.recipes.map((r) => r.id)])).toEqual([
      ['Plates', ['Mam Plate']],
      ['Rods', ['Mam Rod']],
    ])
  })

  it('takes a standard recipe by research done, or by its milestone', () => {
    const input = { tier: 3, research: true, researched: ['Plates'] }
    expect(allowedIn(byId('Mam Plate'), input, pack)).toBe(true)
    expect(allowedIn(byId('Mam Rod'), input, pack)).toBe(false)
    expect(allowedIn(byId('Mam Rod'), { ...input, tier: 5 }, pack)).toBe(true)
    expect(allowedIn(byId('Mam Plate'), { ...input, researched: [] }, pack)).toBe(false)
    expect(allowedIn(byId('Mam Rod'), { ...input, researched: 'all' }, pack)).toBe(true)
  })

  it('reads a plan saved before the choice: all research with the switch on, else none', () => {
    expect(allowedIn(byId('Mam Plate'), { tier: 0, research: true }, pack)).toBe(true)
    expect(allowedIn(byId('Mam Plate'), { tier: 0, research: false }, pack)).toBe(false)
  })

  it('turns research on and off, and calls all of it done all', () => {
    const input = { tier: 0, research: false }
    const one = withResearch(input, pack, ['Rods'], true)
    expect(one).toEqual(['Rods'])
    expect(withResearch({ ...input, researched: one }, pack, ['Plates'], true)).toBe('all')
    expect(withResearch({ ...input, researched: 'all' }, pack, ['Rods'], false)).toEqual(['Plates'])
  })
})
