import loadHighs from 'highs'
import { describe, expect, it } from 'vitest'
import type { DataPack, Flow, Item, Machine, Recipe } from './pack'
import { planChain, type Embed, type PlanInput, type Target } from './planner'

const highs = await loadHighs()

const item = (id: string): Item => ({
  id,
  name: id,
  form: 'solid',
  icon: null,
  stackSize: 100,
  sinkPoints: 0,
  mod: 'Test',
})
const flows = (list: [string, number][]): Flow[] =>
  list.map(([itemId, ratePerMin]) => ({ itemId, ratePerMin }))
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
  inputs: flows(inputs),
  outputs: flows(outputs),
  machineIds: ['Machine'],
  unlocks: [],
  special: false,
  note: null,
  rateRange: null,
  mod: 'Test',
  ...extra,
})

const pack: DataPack = {
  schemaVersion: 4,
  source: { format: 'kdata', formatVersion: 2, dataVersion: 'test' },
  mods: ['Test'],
  items: [
    'Iron Ore',
    'Copper Ore',
    'Ingot',
    'Slag',
    'Plate',
    'Wire',
    'Motor',
    'Coolant',
    'Heat',
    'Oil',
    'Canister',
    'Packaged Oil',
    'Plastic',
    'Steam',
    'Packaged Steam',
    'power',
  ].map(item),
  raw: ['Iron Ore', 'Copper Ore', 'Oil'],
  machines: [],
  transports: [],
  recipes: [
    recipe(
      'Package Oil',
      [
        ['Oil', 60],
        ['Canister', 60],
      ],
      [['Packaged Oil', 60]],
    ),
    recipe(
      'Unpackage Oil',
      [['Packaged Oil', 60]],
      [
        ['Oil', 60],
        ['Canister', 60],
      ],
    ),
    recipe(
      'Package Steam',
      [
        ['Steam', 40],
        ['Canister', 20],
      ],
      [['Packaged Steam', 20]],
    ),
    recipe(
      'Unpackage Steam',
      [['Packaged Steam', 20]],
      [
        ['Steam', 40],
        ['Canister', 20],
      ],
    ),
    recipe('Refine', [['Oil', 30]], [['Plastic', 20]]),
    recipe(
      'Smelt',
      [['Iron Ore', 30]],
      [
        ['Ingot', 30],
        ['Slag', 5],
      ],
    ),
    recipe('Press', [['Ingot', 30]], [['Plate', 20]]),
    recipe(
      'Cool',
      [['Coolant', 10]],
      [
        ['Coolant', 8],
        ['Heat', 5],
      ],
    ),
    recipe('Draw', [['Copper Ore', 15]], [['Wire', 30]]),
    recipe(
      'Assemble',
      [
        ['Ingot', 10],
        ['Wire', 20],
      ],
      [['Motor', 5]],
    ),
    recipe('Copper Motor', [['Wire', 40]], [['Motor', 5]], {
      alternate: true,
      unlocks: [{ kind: 'alternate', tier: 0, name: 'Alt' }],
    }),
    recipe('Direct Press', [['Iron Ore', 10]], [['Plate', 10]], {
      unlocks: [{ kind: 'milestone', tier: 5, name: 'T5' }],
    }),
    recipe(
      'Wet Press',
      [
        ['Iron Ore', 10],
        ['Oil', 20],
      ],
      [['Plate', 15]],
      { unlocks: [{ kind: 'milestone', tier: 7, name: 'T7' }] },
    ),
    recipe('Cast', [['Iron Ore', 50]], [['Plate', 30]], {
      unlocks: [{ kind: 'milestone', tier: 8, name: 'T8' }],
    }),
    recipe('Wire Farm', [], [['Wire', 100]], {
      special: true,
      rateRange: { min: 50, max: 200 },
      unlocks: [{ kind: 'milestone', tier: 9, name: 'T9' }],
    }),
    recipe('Turbine', [['Steam', 40]], [['power', 200]], { special: true }),
  ],
}

const fixed = (itemId: string, ratePerMin: number): Target => ({
  itemId,
  kind: 'fixed',
  ratePerMin,
})
const share = (itemId: string, value = 1, priority = 1): Target => ({
  itemId,
  kind: 'share',
  share: value,
  priority,
})
const run = (input: Partial<PlanInput>) =>
  planChain(highs, pack, { resources: [], targets: [], tier: 0, research: false, ...input })
const rates = (list: Flow[]) =>
  Object.fromEntries(list.map((f) => [f.itemId, Math.round(f.ratePerMin * 1000) / 1000]))

describe('planChain', () => {
  it('meets a fixed target and lists what to supply', () => {
    const plan = run({ targets: [fixed('Plate', 20)] })
    expect(rates(plan.products)).toEqual({ Plate: 20 })
    expect(rates(plan.supply)).toEqual({ 'Iron Ore': 30 })
    expect(plan.runs.map((r) => [r.recipe.id, r.machines])).toEqual([
      ['Smelt', 1],
      ['Press', 1],
    ])
    expect(rates(plan.byproducts)).toEqual({ Slag: 5 })
  })

  it('makes as much as the resources allow', () => {
    const plan = run({ resources: flows([['Iron Ore', 60]]), targets: [share('Plate')] })
    expect(rates(plan.products)).toEqual({ Plate: 40 })
    expect(rates(plan.used)).toEqual({ 'Iron Ore': 60 })
    expect(plan.supply).toEqual([])
  })

  it('splits by share within a priority', () => {
    const plan = run({
      resources: flows([['Iron Ore', 90]]),
      targets: [share('Plate', 70), share('Ingot', 30)],
    })
    // 1.5 ingot per plate: 1.5 * 0.7T + 0.3T = 90
    expect(rates(plan.products)).toEqual({ Plate: 46.667, Ingot: 20 })
  })

  it('serves priority 1 before priority 2', () => {
    const plan = run({
      resources: flows([['Iron Ore', 90]]),
      targets: [share('Ingot', 1, 2), share('Plate', 1, 1)],
    })
    expect(rates(plan.products)).toEqual({ Plate: 60, Ingot: 0 })
  })

  it('supplies only what the resources cannot replace', () => {
    // the alternate needs copper only; it must not stand in for the iron
    const plan = run({
      resources: flows([['Iron Ore', 30]]),
      targets: [share('Motor')],
      research: true,
    })
    expect(rates(plan.products)).toEqual({ Motor: 15 })
    expect(rates(plan.supply)).toEqual({ 'Copper Ore': 30 })
  })

  it('takes no more of an item than the resources list', () => {
    const plate = (ore: number, tier = 0) =>
      run({ resources: flows([['Iron Ore', ore]]), targets: [fixed('Plate', 20)], tier })
    expect(() => plate(10)).toThrow('No way to make what is asked without more Iron Ore')
    // 0 keeps the item out: Wet Press would take 13.3 Ore, nothing else makes Plate
    expect(() => plate(0, 7)).toThrow('without more Iron Ore')
    const plan = plate(40)
    expect(rates(plan.used)).toEqual({ 'Iron Ore': 30 })
    expect(plan.supply).toEqual([])
  })

  it('uses only recipes unlocked at the tier', () => {
    expect(rates(run({ targets: [fixed('Plate', 10)] }).supply)).toEqual({ 'Iron Ore': 15 })
    expect(rates(run({ targets: [fixed('Plate', 10)], tier: 5 }).supply)).toEqual({
      'Iron Ore': 10,
    })
  })

  it('uses only the alternates chosen, research or not', () => {
    const motor = (input: Partial<PlanInput>) =>
      run({ targets: [fixed('Motor', 5)], locked: ['Copper Motor'], ...input }).runs.map(
        (r) => r.recipe.id,
      )
    // locking an alternate the plan doesn't have does nothing
    expect(motor({ research: true, alternates: [] })).toContain('Assemble')
    expect(motor({ alternates: ['Copper Motor'] })).toEqual(['Draw', 'Copper Motor'])
    expect(motor({ alternates: 'all' })).toEqual(['Draw', 'Copper Motor'])
    // plans saved before alternates were chosen: research brings them all
    expect(motor({ research: true })).toEqual(['Draw', 'Copper Motor'])
    expect(motor({})).toContain('Assemble')
  })

  it('supplies raw materials that a recipe also outputs, not what they make', () => {
    expect(rates(run({ targets: [fixed('Plastic', 20)] }).supply)).toEqual({ Oil: 30 })
  })

  it('supplies a material, not its packed form, when both can be supplied', () => {
    // a Packaged Steam holds 2 Steam: fewer units, but not less material
    const plan = run({ targets: [fixed('Steam', 40)] })
    expect(rates(plan.supply)).toEqual({ Steam: 40 })
    expect(plan.runs).toEqual([])
  })

  it('supplies an item only a catalyst loop makes', () => {
    expect(rates(run({ targets: [fixed('Heat', 5)] }).supply)).toEqual({ Coolant: 2 })
  })

  it('uses special-building recipes at the rate set per building', () => {
    const farm = (plan: ReturnType<typeof run>) =>
      plan.runs.find((r) => r.recipe.id === 'Wire Farm')
    expect(farm(run({ targets: [fixed('Wire', 300)], tier: 9 }))?.machines).toBe(3)
    const plan = run({ targets: [fixed('Wire', 300)], tier: 9, rates: { 'Wire Farm': 150 } })
    expect(farm(plan)?.machines).toBe(2)
    expect(farm(plan)?.recipe.outputs).toEqual([{ itemId: 'Wire', ratePerMin: 150 }])
    expect(plan.supply).toEqual([])
  })

  it('plans power like an item, supplying the fuel', () => {
    const plan = run({ targets: [fixed('power', 500)] })
    expect(plan.runs.map((r) => [r.recipe.id, r.machines])).toEqual([['Turbine', 2.5]])
    expect(rates(plan.supply)).toEqual({ Steam: 100 })
  })

  it('fills somersloop slots: more output from the same input, more power', () => {
    const machine: Machine = {
      id: 'Machine',
      name: 'Machine',
      icon: null,
      clockMin: 0.01,
      clockMax: 2.5,
      powerMW: 4,
      powerExponent: 1.3,
      cost: [],
      amplifier: { slots: 2, multiplier: 2, powerExponent: 2 },
      mod: 'Test',
    }
    const input = { resources: [], targets: [fixed('Plate', 40)], tier: 0, research: false }
    const withSloops = (sloops: number) =>
      planChain(highs, { ...pack, machines: [machine] }, { ...input, sloops: { Press: sloops } })
    const plan = withSloops(2)
    expect(rates(plan.supply)).toEqual({ 'Iron Ore': 30 }) // not 60
    const press = plan.runs.find((r) => r.recipe.id === 'Press')
    expect(press?.build).toEqual({ count: 1, clock: 1, shards: 0, sloops: 2, powerMW: 16 })
    // one of two slots: 1.5× output
    expect(rates(withSloops(1).supply)).toEqual({ 'Iron Ore': 40 })
  })

  it('makes a locked recipe’s main output with it alone', () => {
    const plates = { targets: [fixed('Plate', 10)], tier: 5 }
    expect(rates(run(plates).supply)).toEqual({ 'Iron Ore': 10 }) // Direct Press
    const plan = run({ ...plates, locked: ['Press'] })
    expect(plan.runs.map((r) => r.recipe.id)).toEqual(['Smelt', 'Press'])
    expect(rates(plan.supply)).toEqual({ 'Iron Ore': 15 })
  })

  it('keeps a recipe within the limit on one of its ports', () => {
    const plates = { targets: [fixed('Plate', 20)], tier: 5 }
    const limit = (kind: 'min' | 'max' | 'exactly', itemId: string, ratePerMin: number) =>
      run({ ...plates, limits: { Press: { itemId, kind, ratePerMin } } })
    // at least 10 Plate from Press, the rest from Direct Press: 15 + 10 ore
    expect(rates(limit('min', 'Plate', 10).supply)).toEqual({ 'Iron Ore': 25 })
    // exactly 15 Ingot in: half a Press, 10 Plate
    const press = limit('exactly', 'Ingot', 15).runs.find((r) => r.recipe.id === 'Press')
    expect(press?.machines).toBe(0.5)
    // a share target stops where the limit does
    const shared = run({
      resources: flows([['Iron Ore', 60]]),
      targets: [share('Plate')],
      limits: { Press: { itemId: 'Plate', kind: 'max', ratePerMin: 20 } },
    })
    expect(rates(shared.products)).toEqual({ Plate: 20 })
  })

  it('says so when limits leave no way to make a fixed target', () => {
    expect(() =>
      run({
        targets: [fixed('Plate', 20)],
        limits: { Press: { itemId: 'Plate', kind: 'max', ratePerMin: 10 } },
      }),
    ).toThrow('The limits on cards leave no way')
  })

  it('keeps a recipe within its building count, clocked down as needed', () => {
    const motors = (ratePerMin: number, input: Partial<PlanInput>) =>
      run({ resources: flows([['Iron Ore', 30]]), targets: [fixed('Motor', ratePerMin)], ...input })
    const runs = (plan: ReturnType<typeof run>) =>
      Object.fromEntries(plan.runs.map((r) => [r.recipe.id, r]))
    // 2 Assemblers make 10 Motor, the alternate the other 5, from more copper
    const plan = motors(15, { research: true, counts: { Assemble: 2 } })
    const capped = runs(plan)
    expect(capped.Assemble?.build).toMatchObject({ count: 2, clock: expect.closeTo(1, 5) })
    expect(capped['Copper Motor']?.machines).toBeCloseTo(1, 5)
    expect(capped['Copper Motor']?.build.count).toBe(1)
    expect(rates(plan.supply)).toEqual({ 'Copper Ore': 40 })
    // the tighter of a count and a limit
    const limited = motors(15, {
      research: true,
      counts: { Assemble: 2 },
      limits: { Assemble: { itemId: 'Motor', kind: 'max', ratePerMin: 7.5 } },
    })
    expect(runs(limited).Assemble?.machines).toBeCloseTo(1.5, 5)
    // more buildings than needed run slower
    expect(runs(motors(10, { counts: { Assemble: 3 } })).Assemble?.build).toMatchObject({
      count: 3,
      clock: 2 / 3,
    })
    expect(() => run({ targets: [fixed('Plate', 30)], counts: { Press: 1 } })).toThrow(
      'The limits on cards leave no way',
    )
    expect(() => run({ counts: { Press: 1.5 } })).toThrow('Invalid building count 1.5')
  })

  it('overclocks up to the max clock, with power shards', () => {
    const plan = run({ targets: [fixed('Plate', 50)], clock: 2.5 })
    const press = plan.runs.find((r) => r.recipe.id === 'Press')
    // no machine data: a building without a known range stays at 100 %
    expect(press?.build).toMatchObject({ count: 3, shards: 0 })
    expect(() => run({ clock: 0.5 })).toThrow('Invalid max clock 0.5')
    // a card's own clock, below 100 %
    const slow = run({ targets: [fixed('Plate', 50)], clocks: { Press: 0.5 } })
    expect(slow.runs.find((r) => r.recipe.id === 'Press')?.build).toMatchObject({
      count: 5,
      clock: 0.5,
    })
  })

  it('weighs supply by importance: plentiful never counts, scarce counts more', () => {
    const motor = (importance: PlanInput['importance']) =>
      rates(run({ targets: [fixed('Motor', 5)], research: true, importance }).supply)
    // only as much of the plentiful as the chain needs
    expect(motor({ 'Copper Ore': 'plentiful' })).toEqual({ 'Copper Ore': 20 })
    expect(motor({ 'Copper Ore': 'scarce' })).toEqual({ 'Iron Ore': 10, 'Copper Ore': 10 })
  })

  it('spends what is plentiful to make more of the resources', () => {
    const plate = (importance: PlanInput['importance']) =>
      run({ resources: flows([['Iron Ore', 30]]), targets: [share('Plate')], tier: 7, importance })
    expect(rates(plate({}).products)).toEqual({ Plate: 30 })
    const wet = plate({ Oil: 'plentiful' })
    expect(rates(wet.products)).toEqual({ Plate: 45 })
    expect(rates(wet.supply)).toEqual({ Oil: 60 })
    // a listed resource can be plentiful too: the others are saved first
    const both = run({
      resources: flows([
        ['Iron Ore', 30],
        ['Oil', 100],
      ]),
      targets: [fixed('Plate', 15)],
      tier: 7,
      importance: { Oil: 'plentiful' },
    })
    expect(rates(both.used)).toEqual({ 'Iron Ore': 10, Oil: 20 })
  })

  it('trades materials for buildings by the weights', () => {
    // Direct Press: 30 ore in 3 machines; Cast: 50 ore in 1
    const plate = (weights: PlanInput['weights']) =>
      rates(run({ targets: [fixed('Plate', 30)], tier: 8, weights }).supply)
    expect(plate({})).toEqual({ 'Iron Ore': 30 })
    expect(plate({ buildings: 5 })).toEqual({ 'Iron Ore': 30 })
    expect(plate({ buildings: 20 })).toEqual({ 'Iron Ore': 50 })
    expect(() => plate({ buildings: -1 })).toThrow('Invalid weight -1')
  })

  it('weighs a building by its ports', () => {
    // 20 supplied either way. Assemble (3 ports) with Smelt and Draw: 2 machines, 2.67 by
    // ports; Copper Motor (2 ports) with more Draw: 2.33 machines, 2.33 by ports
    const motor = (weights: PlanInput['weights']) =>
      rates(run({ targets: [fixed('Motor', 5)], research: true, weights }).supply)
    expect(motor({})).toEqual({ 'Iron Ore': 10, 'Copper Ore': 10 })
    expect(motor({ buildings: 1 })).toEqual({ 'Copper Ore': 20 })
  })

  it('never supplies an item set to Never', () => {
    const motor = (importance: PlanInput['importance'], resources: Flow[] = []) =>
      rates(run({ resources, targets: [fixed('Motor', 5)], research: true, importance }).supply)
    expect(motor({ 'Iron Ore': 'never' })).toEqual({ 'Copper Ore': 20 })
    // what the user has of it is still used
    expect(motor({ 'Copper Ore': 'never' }, flows([['Copper Ore', 10]]))).toEqual({
      'Iron Ore': 10,
    })
    expect(() => motor({ 'Iron Ore': 'never', 'Copper Ore': 'never' })).toThrow(
      'No way to make what is asked without Iron Ore, Copper Ore',
    )
  })

  it('refuses share targets nothing limits', () => {
    expect(() => run({ targets: [share('Plate')] })).toThrow('Nothing limits Plate')
  })

  it('rejects invalid input', () => {
    expect(() => run({ targets: [fixed('Plate', 0)] })).toThrow('Invalid target value 0')
    expect(() => run({ resources: flows([['Iron Ore', -1]]) })).toThrow('Invalid resource rate')
    expect(() => run({ rates: { 'Wire Farm': 0 } })).toThrow('Invalid building rate 0')
  })
})

describe('embedded plans', () => {
  const embed = (name: string, input: Partial<PlanInput>): Embed => ({
    planId: name,
    name,
    input: { resources: [], targets: [], tier: 0, research: false, ...input },
  })
  const none = { itemId: 'Wire', kind: 'max' as const, ratePerMin: 0 }
  const plates = embed('Plates', { targets: [fixed('Plate', 20)] })

  it('uses copies of a plan like recipe runs, its byproducts carried through', () => {
    const plan = run({ targets: [fixed('Plate', 50)], embeds: [plates] })
    expect(plan.runs).toEqual([])
    const [copy] = plan.embeds
    expect(copy?.copies).toBe(2.5)
    expect(rates(copy?.inputs ?? [])).toEqual({ 'Iron Ore': 30 })
    expect(rates(copy?.outputs ?? [])).toEqual({ Plate: 20, Slag: 5 })
    expect(rates(plan.supply)).toEqual({ 'Iron Ore': 75 })
    expect(rates(plan.byproducts)).toEqual({ Slag: 12.5 })
  })

  it('carries the power a plan makes, and solves it at its own tier', () => {
    const plant = embed('Plant', { targets: [fixed('power', 200)] })
    const plan = run({ targets: [fixed('power', 400)], embeds: [plant] })
    expect(plan.embeds.map((e) => [e.embed.name, e.copies])).toEqual([['Plant', 2]])
    expect(rates(plan.supply)).toEqual({ Steam: 80 })
    // Direct Press at tier 5 needs less ore, so the chain at tier 0 still takes it
    const direct = embed('Direct', { targets: [fixed('Plate', 10)], tier: 5 })
    const both = run({ targets: [fixed('Plate', 20)], embeds: [plates, direct] })
    expect(both.embeds.map((e) => [e.embed.name, e.copies])).toEqual([['Direct', 2]])
  })

  it('makes a plan’s products with it alone, as if locked', () => {
    // Direct Press at tier 5 needs less ore, but the plan makes Plate here
    const plan = run({ targets: [fixed('Plate', 40)], tier: 5, embeds: [plates] })
    expect(plan.runs).toEqual([])
    expect(plan.embeds[0]?.copies).toBe(2)
    expect(rates(plan.supply)).toEqual({ 'Iron Ore': 60 })
  })

  it('leaves a plan out when nothing needs it', () => {
    expect(run({ targets: [fixed('Wire', 30)], embeds: [plates] }).embeds).toEqual([])
  })

  it('runs exactly the copies set by hand, what is over left as a byproduct', () => {
    const plan = run({ targets: [fixed('Plate', 50)], embeds: [{ ...plates, copies: 3 }] })
    expect(plan.runs).toEqual([])
    expect(plan.embeds[0]?.copies).toBe(3)
    expect(rates(plan.products)).toEqual({ Plate: 50 })
    expect(rates(plan.byproducts)).toEqual({ Plate: 10, Slag: 15 })
    expect(rates(plan.supply)).toEqual({ 'Iron Ore': 90 })
    const idle = run({ targets: [fixed('Wire', 30)], embeds: [{ ...plates, copies: 1 }] })
    expect(idle.embeds[0]?.copies).toBe(1)
    expect(rates(idle.byproducts)).toEqual({ Plate: 20, Slag: 5 })
  })

  it('makes with recipes what a fixed number of copies does not', () => {
    const embeds = [{ ...plates, copies: 2 }]
    const plan = run({ targets: [fixed('Plate', 50)], embeds })
    expect(plan.embeds[0]?.copies).toBe(2)
    expect(plan.runs.find((r) => r.recipe.id === 'Press')?.machines).toBeCloseTo(0.5)
    expect(rates(plan.supply)).toEqual({ 'Iron Ore': 75 })
    // a share takes the copies' output and what the rest of the resources makes
    const most = run({
      targets: [share('Plate')],
      resources: [{ itemId: 'Iron Ore', ratePerMin: 150 }],
      embeds,
    })
    expect(most.embeds[0]?.copies).toBe(2)
    expect(most.products[0]?.ratePerMin).toBeCloseTo(100, 3)
  })

  it('says so when a fixed number of copies cannot make a target or be fed', () => {
    // the plan makes Wire at its own tier; here the only recipe for it is kept at 0
    const farm = embed('Farm', { targets: [fixed('Wire', 100)], tier: 9 })
    const targets = [fixed('Wire', 150)]
    const only = { targets, limits: { Draw: none }, embeds: [farm] }
    expect(run(only).embeds[0]?.copies).toBe(1.5)
    expect(() => run({ ...only, embeds: [{ ...farm, copies: 1 }] })).toThrow(
      'The limits on cards leave no way to make what is asked',
    )
    const ore = [{ itemId: 'Iron Ore', ratePerMin: 50 }]
    expect(() =>
      run({
        targets: [fixed('Plate', 20)],
        resources: ore,
        embeds: [{ ...plates, copies: 2 }],
      }),
    ).toThrow('without more Iron Ore, within the limits on cards')
  })

  it('refuses an invalid number of copies, and keeps to one set inside a plan', () => {
    for (const copies of [0, 1.5, -1, NaN])
      expect(() => run({ embeds: [{ ...plates, copies }] })).toThrow('Invalid number of copies')
    const outer = embed('Outer', {
      targets: [fixed('Plate', 20)],
      embeds: [{ ...plates, copies: 2 }],
    })
    const plan = run({ targets: [fixed('Plate', 40)], embeds: [outer] })
    // one copy of Outer: 2 of Plates, so 40 Plate
    expect(plan.embeds[0]?.copies).toBe(1)
    expect(plan.embeds[0]?.plan.embeds[0]?.copies).toBe(2)
  })

  it('names the plan that fails', () => {
    const open = embed('Open', { targets: [share('Plate')] })
    expect(() => run({ targets: [fixed('Plate', 20)], embeds: [open] })).toThrow(
      'In "Open", used as a building: Nothing limits Plate',
    )
    const other = embed('Other', { targets: [fixed('Desc_Modded', 1)] })
    expect(() => run({ targets: [fixed('Plate', 20)], embeds: [other] })).toThrow(
      'In "Other", used as a building: 1 of its products or resources are not in this game data',
    )
  })

  it('solves plans in plans, up to a depth', () => {
    const nest = (levels: number): Embed =>
      levels === 1
        ? plates
        : embed(`L${levels}`, { targets: [fixed('Plate', 20)], embeds: [nest(levels - 1)] })
    const plan = run({ targets: [fixed('Plate', 40)], embeds: [nest(4)] })
    expect(plan.embeds[0]?.copies).toBe(2)
    expect(plan.embeds[0]?.plan.embeds[0]?.plan.embeds[0]?.copies).toBe(1)
    expect(() => run({ targets: [fixed('Plate', 40)], embeds: [nest(5)] })).toThrow(
      'plans nest more than 4 deep',
    )
  })
})
