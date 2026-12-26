import { describe, expect, it } from 'vitest'
import type { HandChain } from './hand'
import type { DataPack, Recipe } from './pack'
import type { Plan } from './planner'
import {
  blankPlan,
  changedKeys,
  changes,
  editOf,
  madeWith,
  planFile,
  readPlanFile,
  readProgress,
  readShared,
  same,
  sharedOf,
  stampOf,
  outdated,
  undoOf,
  withEmbed,
  withEmbeds,
} from './plans'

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

const hand: HandChain = {
  nodes: [
    { id: 'n1', x: 0, y: 0, kind: 'supply', itemId: 'Ore', ratePerMin: 60 },
    { id: 'n2', x: 200, y: 40, kind: 'recipe', recipeId: 'Smelt' },
  ],
  links: [{ from: 'n1', to: 'n2', itemId: 'Ore' }],
}

const chain = (recipes: Recipe[]): Plan => ({
  runs: recipes.map((recipe) => ({
    key: recipe.id,
    recipe,
    machines: 1,
    build: { count: 1, clock: 1, shards: 0, sloops: 0, powerMW: 0 },
  })),
  products: [],
  supply: [],
  used: [],
  byproducts: [],
  embeds: [],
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
      alternates: ['Alt Plate'],
      rates: { Air: 30 },
      clock: 1.5,
      locked: ['Plate'],
      clocks: { Plate: 0.5 },
      sloops: { Plate: 2 },
      limits: { Plate: { itemId: 'Plate', kind: 'max' as const, ratePerMin: 780 } },
      counts: { Plate: 4 },
      embeds: [{ planId: 'p', name: 'Plates', input: blankPlan('p', 'Plates').input }],
      importance: { Ore: 'scarce' as const },
      weights: { buildings: 3 },
    },
    modules: [{ id: 'm', name: 'Plates', nodeIds: ['r:Plate'] }],
    hand,
    floor: { 'r:Plate': { column: 2, rank: 0.5 } },
    built: ['foundation', 'belt 1'],
    design: 4_000_000_000,
    oneFloor: true,
    stamp: { Plate: { name: 'Plate', hash: 'x1' } },
  }

  it('reads back what it wrote, as a new plan', () => {
    expect(readPlanFile(planFile(plan), 'b')).toEqual({ ...plan, id: 'b' })
  })

  it('reads a file saved before parts could be moved as none moved', () => {
    const file = JSON.parse(planFile(plan))
    delete file.plan.floor
    expect(readPlanFile(JSON.stringify(file), 'b').floor).toBeNull()
  })

  it('reads a file saved before the build list had ticks as none built', () => {
    const file = JSON.parse(planFile(plan))
    delete file.plan.built
    expect(readPlanFile(JSON.stringify(file), 'b').built).toEqual([])
  })

  it('reads a file saved before buildings were designed without a design', () => {
    const file = JSON.parse(planFile(plan))
    delete file.plan.design
    expect(readPlanFile(JSON.stringify(file), 'b').design).toBeNull()
  })

  it('reads a file saved before buildings were split as one to split', () => {
    const file = JSON.parse(planFile(plan))
    delete file.plan.oneFloor
    expect(readPlanFile(JSON.stringify(file), 'b').oneFloor).toBe(false)
  })

  it('reads a file saved before alternates were chosen without them, or as all', () => {
    const file = JSON.parse(planFile(plan))
    delete file.plan.input.alternates
    expect(readPlanFile(JSON.stringify(file), 'b').input.alternates).toBeUndefined()
    file.plan.input.alternates = 'all'
    expect(readPlanFile(JSON.stringify(file), 'b').input.alternates).toBe('all')
  })

  it('reads a file saved before research was chosen without it', () => {
    const file = JSON.parse(planFile(plan))
    delete file.plan.input.researched
    expect(readPlanFile(JSON.stringify(file), 'b').input.researched).toBeUndefined()
    file.plan.input.researched = ['Caterium']
    expect(readPlanFile(JSON.stringify(file), 'b').input.researched).toEqual(['Caterium'])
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

describe('shared plan', () => {
  const plan = {
    ...blankPlan('a', 'Motors'),
    input: {
      resources: [{ itemId: 'Ore', ratePerMin: 480 }],
      targets: [{ itemId: 'Motor', kind: 'fixed' as const, ratePerMin: 5 }],
      tier: 5,
      research: false,
    },
    room: '00000000-0000-4000-8000-000000000000',
  }

  it('shares inputs, name and groups, but not the stamp or the room key', () => {
    const shared = sharedOf(plan)
    expect(Object.keys(shared).sort()).toEqual(
      [
        'built',
        'clock',
        'clocks',
        'counts',
        'design',
        'embeds',
        'floor',
        'hand',
        'importance',
        'limits',
        'locked',
        'sloops',
        'weights',
        'modules',
        'name',
        'oneFloor',
        'rates',
        'research',
        'resources',
        'targets',
        'tier',
      ].sort(),
    )
    expect(readShared(JSON.parse(JSON.stringify(shared)))).toEqual(shared)
  })

  it('refuses what someone else sent when it is not a plan', () => {
    expect(() => readShared({ ...sharedOf(plan), tier: 'six' })).toThrow('at tier')
    const belt = { id: 'n3', x: 0, y: 0, kind: 'belt', itemId: 'Ore' }
    expect(() => readShared({ ...sharedOf(plan), hand: { nodes: [belt], links: [] } })).toThrow(
      'at hand.nodes.0',
    )
  })

  it('shares a hand-drawn chain whole, as one field', () => {
    const shared = sharedOf({ ...plan, hand })
    expect(readShared(JSON.parse(JSON.stringify(shared)))).toEqual(shared)
    expect(sharedOf(plan).hand).toBeNull()
  })

  it('shares the parts moved on the floor plan as one field', () => {
    const shared = sharedOf({ ...plan, floor: { 'r:Plate': { column: 1, rank: -1 } } })
    expect(readShared(JSON.parse(JSON.stringify(shared)))).toEqual(shared)
    expect(sharedOf(plan).floor).toBeNull()
    expect(() => readShared({ ...shared, floor: { 'r:Plate': { column: -1, rank: 0 } } })).toThrow(
      'at floor',
    )
  })

  it('shares the build list’s ticks as one field, none from someone on an older app', () => {
    const shared = sharedOf({ ...plan, built: ['pole'] })
    expect(readShared(JSON.parse(JSON.stringify(shared))).built).toEqual(['pole'])
    const { built: _, ...older } = shared
    expect(readShared(older).built).toEqual([])
  })

  it('compares JSON whatever the key order', () => {
    expect(same({ a: 1, b: [{ x: 1, y: 2 }] }, { b: [{ y: 2, x: 1 }], a: 1 })).toBe(true)
    expect(same({ a: 1 }, { a: 2 })).toBe(false)
    expect(same([1, 2], [2, 1])).toBe(false)
  })

  it('tells game data apart by its recipes, not their order', () => {
    const a = recipe('Ingot', 30)
    const b = recipe('Plate', 20)
    expect(madeWith(pack([a, b])).hash).toBe(madeWith(pack([b, a])).hash)
    expect(madeWith(pack([a, recipe('Plate', 25)])).hash).not.toBe(madeWith(pack([a, b])).hash)
  })
})

describe('changedKeys', () => {
  const was = sharedOf({
    ...blankPlan('a', 'Motors'),
    input: {
      resources: [{ itemId: 'Ore', ratePerMin: 480 }],
      targets: [
        { itemId: 'Motor', kind: 'fixed', ratePerMin: 5 },
        { itemId: 'Plate', kind: 'fixed', ratePerMin: 10 },
      ],
      tier: 5,
      research: false,
      rates: { Air: 30 },
      clock: 1,
      locked: ['Press'],
      sloops: { Press: 1 },
    },
    modules: [{ id: 'm', name: 'Plates', nodeIds: ['recipe:Press'] }],
  })

  it('names what changed, down to the row and the card', () => {
    const now = {
      ...was,
      name: 'Engines',
      targets: [
        ...was.targets.slice(0, 1),
        { itemId: 'Plate', kind: 'fixed' as const, ratePerMin: 20 },
      ],
      rates: { Air: 40 },
      locked: ['Smelt'],
      sloops: {},
      clocks: { Wire: 2 },
      limits: { Rod: { itemId: 'Rod', kind: 'min' as const, ratePerMin: 5 } },
      counts: { Screw: 3 },
      modules: [{ id: 'm', name: 'Iron', nodeIds: ['recipe:Press'] }],
    }
    expect([...changedKeys(was, now)].sort()).toEqual(
      [
        'name',
        'targets:1',
        'node:recipe:Air',
        'node:recipe:Smelt',
        'node:recipe:Press',
        'node:recipe:Wire',
        'node:recipe:Rod',
        'node:recipe:Screw',
        'node:module:m',
      ].sort(),
    )
  })

  it('marks an embedded plan copied again, and the list when one went', () => {
    const plates = { planId: 'p', name: 'Plates', input: blankPlan('p', 'Plates').input }
    const with1 = { ...was, embeds: [plates] }
    expect([...changedKeys(was, with1)]).toEqual(['node:plan:p'])
    const renamed = { ...was, embeds: [{ ...plates, name: 'Iron plates' }] }
    expect([...changedKeys(with1, renamed)]).toEqual(['node:plan:p'])
    expect([...changedKeys(with1, was)]).toEqual(['embeds'])
  })

  it('marks the hand-drawn nodes that changed', () => {
    const drawn = { ...was, hand }
    const [ore, smelt] = hand.nodes
    const moved = { ...drawn, hand: { ...hand, nodes: [ore!, { ...smelt!, x: 300 }] } }
    expect([...changedKeys(drawn, moved)]).toEqual(['node:recipe:n2'])
    expect([...changedKeys(was, drawn)].sort()).toEqual(['node:recipe:n2', 'node:supply:n1'])
  })

  it('marks a list whose row went, and the progress settings', () => {
    const now = { ...was, resources: [], clock: 2 }
    expect([...changedKeys(was, now)].sort()).toEqual(['progress', 'resources'])
    expect(changedKeys(was, was).size).toBe(0)
    expect([...changedKeys(was, { ...was, alternates: ['Alt'] })]).toEqual(['progress'])
  })
})

describe('undo', () => {
  const was = sharedOf(blankPlan('a', 'Motors'))

  it('undoes and redoes an edit, key by key', () => {
    const now = { ...was, name: 'Engines', tier: 6 }
    const edit = editOf(was, now)
    expect(edit).toEqual({
      before: { name: 'Motors', tier: 4 },
      after: { name: 'Engines', tier: 6 },
    })
    expect(edit && undoOf(now, edit, 'before')).toEqual({ name: 'Motors', tier: 4 })
    expect(edit && undoOf(was, edit, 'after')).toEqual({ name: 'Engines', tier: 6 })
    expect(editOf(was, was)).toBeNull()
  })

  it('leaves what someone else changed since', () => {
    const edit = editOf(was, { ...was, name: 'Engines', tier: 6 })
    const later = { ...was, name: 'Engines', tier: 7 }
    expect(edit && undoOf(later, edit, 'before')).toEqual({ name: 'Motors' })
  })
})

describe('embedded plans', () => {
  const a = blankPlan('a', 'Frames')
  const b = { ...blankPlan('b', 'Plates'), input: { ...blankPlan('b', '').input, tier: 2 } }

  it('copies a plan in, and again in place of its old copy', () => {
    const embeds = withEmbed(a, b)
    expect(embeds).toEqual([{ planId: 'b', name: 'Plates', input: b.input }])
    const into = { ...a, input: { ...a.input, embeds } }
    const later = { ...b, name: 'Iron plates', input: { ...b.input, tier: 3 } }
    expect(outdated(embeds[0]!, b)).toBe(false)
    expect(outdated(embeds[0]!, later)).toBe(true)
    expect(withEmbed(into, later)).toEqual([
      { planId: 'b', name: 'Iron plates', input: later.input },
    ])
  })

  it('keeps the number of copies set by hand, in a file and when copied again', () => {
    const embeds = withEmbed(a, b).map((e) => ({ ...e, copies: 3 }))
    const into = { ...a, input: { ...a.input, embeds } }
    expect(outdated(embeds[0]!, b)).toBe(false)
    expect(withEmbed(into, { ...b, name: 'Iron plates' })).toMatchObject([
      { name: 'Iron plates', copies: 3 },
    ])
    expect(readPlanFile(planFile(into), 'c').input.embeds).toEqual(embeds)
    const shared = sharedOf(into)
    expect(readShared(JSON.parse(JSON.stringify(shared))).embeds).toEqual(embeds)
    expect([
      ...changedKeys(sharedOf({ ...a, input: { ...a.input, embeds: withEmbed(a, b) } }), shared),
    ]).toEqual(['node:plan:b'])
    const half = { ...shared, embeds: [{ ...embeds[0], copies: 1.5 }] }
    expect(() => readShared(half)).toThrow('Not a valid shared plan')
  })

  it('fills in what an older plan lacks, so it is not taken for changed', () => {
    const { limits: _, embeds: __, ...old } = b.input
    const older = { ...b, input: old }
    const [copy] = withEmbed(a, older)
    expect(copy?.input).toEqual(b.input)
    expect(copy && outdated(copy, older)).toBe(false)
  })

  it('refuses a plan that holds the plan it would go in', () => {
    const holder = { ...b, input: { ...b.input, embeds: withEmbed(b, a) } }
    expect(() => withEmbed(a, holder)).toThrow('"Plates" holds this plan already')
    expect(() => withEmbed(a, a)).toThrow('holds this plan already')
  })

  it('adds the plans pasted nodes need, keeping a copy it has', () => {
    const [copy] = withEmbed(a, b)
    if (!copy) throw new Error('no copy')
    expect(withEmbeds(a, [copy])).toEqual([copy])
    const mine = { ...copy, name: 'My plates' }
    const into = { ...a, input: { ...a.input, embeds: [mine] } }
    expect(withEmbeds(into, [copy])).toEqual([mine])
    expect(() => withEmbeds(b, [copy])).toThrow('holds this plan already')
  })

  it('keeps plan cards of a hand-drawn chain, and marks those whose plan changed', () => {
    const hand = {
      nodes: [{ id: 'n1', x: 0, y: 0, kind: 'plan' as const, planId: 'b', copies: 2 }],
      links: [],
    }
    const embeds = withEmbed(a, b)
    const doc = { ...a, hand, input: { ...a.input, embeds } }
    expect(readPlanFile(planFile(doc), 'x').hand).toEqual(hand)
    const was = sharedOf(doc)
    expect(readShared(JSON.parse(JSON.stringify(was))).hand).toEqual(hand)
    const now = { ...was, embeds: embeds.map((e) => ({ ...e, name: 'Iron plates' })) }
    expect([...changedKeys(was, now)]).toEqual(['node:plan:b', 'node:plan:n1'])
  })

  it('refuses plans nested too deep or too many, also from someone else', () => {
    let deep = blankPlan('p0', 'P0')
    for (let i = 1; i <= 4; i++) {
      const next = blankPlan(`p${i}`, `P${i}`)
      deep = { ...next, input: { ...next.input, embeds: withEmbed(next, deep) } }
    }
    expect(() => withEmbed(a, deep)).toThrow('nest more than 4 deep')
    const deeper = sharedOf({
      ...a,
      input: { ...a.input, embeds: [{ planId: 'x', name: 'X', input: deep.input }] },
    })
    expect(() => readShared(JSON.parse(JSON.stringify(deeper)))).toThrow('nest more than 4 deep')
    const many = Array.from({ length: 33 }, (_, i) => ({
      planId: `${i}`,
      name: `${i}`,
      input: b.input,
    }))
    expect(() => readShared({ ...sharedOf(a), embeds: many })).toThrow('More than 32 plans')
  })
})

describe('progress', () => {
  it('starts a new plan from the progress kept, else at tier 4 with nothing chosen', () => {
    const progress = { tier: 6, research: true, researched: ['Caterium'], alternates: ['Bolted'] }
    expect(blankPlan('a', 'A', progress).input).toMatchObject(progress)
    expect(blankPlan('a', 'A').input).toMatchObject({ tier: 4, researched: [], alternates: [] })
  })

  it('reads progress kept in the browser, and nothing from what is not', () => {
    expect(readProgress({ tier: 2, research: false, researched: 'all' })).toEqual({
      tier: 2,
      research: false,
      researched: 'all',
    })
    expect(readProgress({ tier: 'two' })).toBeNull()
    expect(readProgress(null)).toBeNull()
  })
})
