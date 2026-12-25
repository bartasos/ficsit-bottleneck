import loadHighs from 'highs'
import { describe, expect, it } from 'vitest'
import { chainGraph, handGraph, layoutGraph } from './graph'
import {
  balanceHand,
  copyOf,
  freeze,
  linkId,
  nextId,
  pasteInto,
  removeFrom,
  type HandChain,
  type HandLink,
  type HandNode,
  type HandPlan,
} from './hand'
import type { DataPack, Flow, Recipe } from './pack'
import { planChain, type Embed, type PlanInput } from './planner'
import { totals } from './totals'

const highs = await loadHighs()

const recipe = (id: string, inputs: [string, number][], outputs: [string, number][]): Recipe => ({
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
})
const pack: DataPack = {
  schemaVersion: 5,
  source: { format: 'kdata', formatVersion: 2, dataVersion: 'test' },
  mods: ['Test'],
  items: ['Ore', 'Ingot', 'Slag', 'Plate', 'power'].map((id) => ({
    id,
    name: id,
    form: 'solid',
    icon: null,
    stackSize: 100,
    sinkPoints: 1,
    mod: 'Test',
  })),
  raw: ['Ore'],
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
    recipe('Burn', [['Slag', 10]], [['power', 50]]),
  ],
  machines: [],
  transports: [],
}

const node = (id: string, kind: string, ref: string, ratePerMin?: number): HandNode =>
  kind === 'recipe'
    ? { id, x: 0, y: 0, kind: 'recipe', recipeId: ref }
    : ({
        id,
        x: 0,
        y: 0,
        kind,
        itemId: ref,
        ...(ratePerMin === undefined ? {} : { ratePerMin }),
      } as HandNode)
const link = (from: string, to: string, itemId: string): HandLink => ({ from, to, itemId })
const base: PlanInput = { resources: [], targets: [], tier: 0, research: false }
const balance = (hand: HandChain, input: Partial<PlanInput> = {}) =>
  balanceHand(highs, pack, hand, { ...base, ...input })
const rates = (list: Flow[]) =>
  Object.fromEntries(list.map((f) => [f.itemId, Math.round(f.ratePerMin * 1000) / 1000]))
const machines = (plan: HandPlan) => Object.fromEntries(plan.runs.map((r) => [r.key, r.machines]))
const flow = (plan: HandPlan, l: HandLink) => plan.links.get(linkId(l))

describe('balanceHand', () => {
  const line: HandChain = {
    nodes: [
      node('ore', 'supply', 'Ore'),
      node('smelt', 'recipe', 'Smelt'),
      node('press', 'recipe', 'Press'),
      node('plate', 'product', 'Plate', 20),
    ],
    links: [
      link('ore', 'smelt', 'Ore'),
      link('smelt', 'press', 'Ingot'),
      link('press', 'plate', 'Plate'),
    ],
  }

  it('balances a line: machines, flow per link, supply, byproducts', () => {
    const plan = balance(line)
    expect(machines(plan)).toEqual({ smelt: 1, press: 1 })
    expect(flow(plan, link('smelt', 'press', 'Ingot'))).toBe(30)
    expect(rates(plan.supply)).toEqual({ Ore: 30 })
    expect(rates(plan.products)).toEqual({ Plate: 20 })
    // an output with nowhere to go
    expect(rates(plan.byproducts)).toEqual({ Slag: 5 })
    expect(plan.short.size).toBe(0)
  })

  it('splits by what each side needs', () => {
    const plan = balance({
      nodes: [
        node('ingot', 'supply', 'Ingot'),
        node('split', 'splitter', 'Ingot'),
        node('a', 'recipe', 'Press'),
        node('b', 'recipe', 'Press'),
        node('pa', 'product', 'Plate', 20),
        node('pb', 'product', 'Plate', 10),
      ],
      links: [
        link('ingot', 'split', 'Ingot'),
        link('split', 'a', 'Ingot'),
        link('split', 'b', 'Ingot'),
        link('a', 'pa', 'Plate'),
        link('b', 'pb', 'Plate'),
      ],
    })
    expect(machines(plan)).toEqual({ a: 1, b: 0.5 })
    expect(flow(plan, link('split', 'a', 'Ingot'))).toBe(30)
    expect(flow(plan, link('split', 'b', 'Ingot'))).toBe(15)
    expect(plan.through.get('split')).toBe(45)
  })

  it('merges, using a capped supply before an open one', () => {
    const plan = balance({
      nodes: [
        node('have', 'supply', 'Ingot', 10),
        node('buy', 'supply', 'Ingot'),
        node('merge', 'merger', 'Ingot'),
        node('press', 'recipe', 'Press'),
        node('plate', 'product', 'Plate', 20),
      ],
      links: [
        link('have', 'merge', 'Ingot'),
        link('buy', 'merge', 'Ingot'),
        link('merge', 'press', 'Ingot'),
        link('press', 'plate', 'Plate'),
      ],
    })
    expect(rates(plan.used)).toEqual({ Ingot: 10 })
    expect(rates(plan.supply)).toEqual({ Ingot: 20 })
    expect(plan.through.get('merge')).toBe(30)
  })

  it('sinks what reaches a sink', () => {
    const plan = balance({
      nodes: [...line.nodes, node('sink', 'sink', 'Slag')],
      links: [...line.links, link('smelt', 'sink', 'Slag')],
    })
    expect(rates(plan.sunk)).toEqual({ Slag: 5 })
    expect(plan.byproducts).toEqual([])
    expect(flow(plan, link('smelt', 'sink', 'Slag'))).toBeCloseTo(5, 5)
  })

  it('meets a product target and says which input is short', () => {
    // 15 Ingot to have, no more: the Press needs 30
    const plan = balance({
      nodes: [
        node('have', 'supply', 'Ingot', 15),
        node('press', 'recipe', 'Press'),
        node('plate', 'product', 'Plate', 20),
      ],
      links: [link('have', 'press', 'Ingot'), link('press', 'plate', 'Plate')],
    })
    expect(rates(plan.products)).toEqual({ Plate: 20 })
    expect(plan.short.get('press')).toEqual([{ itemId: 'Ingot', ratePerMin: 15 }])
  })

  it('says how far a product falls short when nothing feeds it', () => {
    const plan = balance({ nodes: [node('plate', 'product', 'Plate', 20)], links: [] })
    expect(plan.short.get('plate')).toEqual([{ itemId: 'Plate', ratePerMin: 20 }])
    expect(plan.products).toEqual([])
  })

  it('keys settings by node: two nodes of one recipe, each its own limit and clock', () => {
    const plan = balance(
      {
        nodes: [
          node('ingot', 'supply', 'Ingot'),
          node('a', 'recipe', 'Press'),
          node('b', 'recipe', 'Press'),
          node('m', 'merger', 'Plate'),
          node('plate', 'product', 'Plate', 50),
        ],
        links: [
          link('ingot', 'a', 'Ingot'),
          link('ingot', 'b', 'Ingot'),
          link('a', 'm', 'Plate'),
          link('b', 'm', 'Plate'),
          link('m', 'plate', 'Plate'),
        ],
      },
      {
        limits: { a: { itemId: 'Plate', kind: 'exactly', ratePerMin: 20 } },
        clocks: { b: 0.5 },
      },
    )
    expect(machines(plan)).toEqual({ a: 1, b: 1.5 })
    expect(plan.runs.find((r) => r.key === 'a')?.build).toMatchObject({ count: 1, clock: 1 })
    expect(plan.runs.find((r) => r.key === 'b')?.build).toMatchObject({ count: 3, clock: 0.5 })
  })

  it('leaves out nodes not in the game data, and their links', () => {
    const plan = balance({
      nodes: [...line.nodes, node('gone', 'recipe', 'Desc_Modded')],
      links: [...line.links, link('smelt', 'gone', 'Slag')],
    })
    expect(plan.lost).toBe(1)
    expect(plan.links.has(linkId(link('smelt', 'gone', 'Slag')))).toBe(false)
    expect(handGraph(plan, line, pack, 0).nodes.map((n) => n.id)).toEqual([
      'supply:ore',
      'recipe:smelt',
      'recipe:press',
      'product:plate',
    ])
  })

  it('reproduces the rates of the solved chain it was frozen from', () => {
    const input: PlanInput = {
      ...base,
      resources: [{ itemId: 'Ore', ratePerMin: 100 }],
      targets: [{ itemId: 'Plate', kind: 'fixed', ratePerMin: 40 }],
      counts: { Press: 2 },
    }
    const solved = planChain(highs, pack, input)
    const graph = chainGraph(solved, pack, 0)
    const { hand, settings } = freeze(
      graph,
      layoutGraph(graph, () => ({ width: 100, height: 50 })),
      input,
    )
    expect(hand.nodes.map((n) => n.kind)).toEqual([
      'supply',
      'recipe',
      'recipe',
      'product',
      'product',
    ])
    // the resource is a supply capped at what the plan has
    expect(hand.nodes[0]).toMatchObject({ kind: 'supply', itemId: 'Ore', ratePerMin: 100 })
    expect(settings.counts).toEqual({ Press: 2, n3: 2 })
    const plan = balance(hand, settings)
    const byRecipe = Object.fromEntries(plan.runs.map((r) => [r.recipe.id, r.machines]))
    expect(byRecipe).toEqual(Object.fromEntries(solved.runs.map((r) => [r.recipe.id, r.machines])))
    for (const key of ['products', 'supply', 'used', 'byproducts'] as const) {
      expect(rates(plan[key])).toEqual(rates(solved[key]))
    }
    expect(plan.short.size).toBe(0)
  })
})

describe('plans used as buildings in a hand-drawn chain', () => {
  /** One copy: 30 Ore in; 30 Ingot and 5 Slag out. */
  const ingots: Embed = {
    planId: 'p1',
    name: 'Ingots',
    input: { ...base, targets: [{ itemId: 'Ingot', kind: 'fixed', ratePerMin: 30 }] },
  }
  /** One copy: 10 Slag in, 50 MW out. */
  const plant: Embed = {
    planId: 'p2',
    name: 'Plant',
    input: {
      ...base,
      resources: [{ itemId: 'Slag', ratePerMin: 10 }],
      targets: [{ itemId: 'power', kind: 'fixed', ratePerMin: 50 }],
    },
  }
  const frozen = (input: PlanInput) => {
    const solved = planChain(highs, pack, input)
    const graph = chainGraph(solved, pack, 0)
    const at = layoutGraph(graph, () => ({ width: 100, height: 50 }))
    return { solved, ...freeze(graph, at, input) }
  }
  const copies = (plan: HandPlan) => Object.fromEntries(plan.embeds.map((e) => [e.key, e.copies]))
  const input: PlanInput = {
    ...base,
    resources: [{ itemId: 'Ore', ratePerMin: 100 }],
    targets: [{ itemId: 'Plate', kind: 'fixed', ratePerMin: 50 }],
    embeds: [ingots],
  }

  it('reproduces the solved chain it was frozen from', () => {
    const { solved, hand, settings } = frozen(input)
    expect(solved.embeds[0]?.copies).toBe(2.5)
    const drawn = hand.nodes.find((n) => n.kind === 'plan')
    expect(drawn).toMatchObject({ planId: 'p1' })
    expect(drawn).not.toHaveProperty('copies')

    const plan = balance(hand, { ...input, ...settings })
    expect(copies(plan)).toEqual({ [drawn?.id ?? '']: 2.5 })
    for (const key of ['products', 'supply', 'used', 'byproducts'] as const) {
      expect(rates(plan[key])).toEqual(rates(solved[key]))
    }
    expect(plan.short.size).toBe(0)
    expect(plan.lost).toBe(0)
    expect(totals(plan, pack, base)).toEqual(totals(solved, pack, base))
    const card = handGraph(plan, hand, pack, 0).nodes.find((n) => n.kind === 'plan')
    expect(card?.id).toBe(`plan:${drawn?.id}`)
    expect(rates(card?.inputs ?? [])).toEqual({ Ore: 75 })
    expect(rates(card?.outputs ?? [])).toEqual({ Ingot: 75, Slag: 12.5 })
  })

  it('keeps a number of copies fixed in the solved chain', () => {
    const three = { ...input, embeds: [{ ...ingots, copies: 3 }] }
    const { solved, hand, settings } = frozen(three)
    const drawn = hand.nodes.find((n) => n.kind === 'plan')
    expect(drawn).toMatchObject({ copies: 3 })
    const plan = balance(hand, { ...three, ...settings })
    expect(copies(plan)).toEqual({ [drawn?.id ?? '']: 3 })
    expect(rates(plan.byproducts)).toEqual(rates(solved.byproducts))
    expect(copyOf(hand, three, [drawn?.id ?? '']).embeds).toEqual([ingots])
  })

  it('stays balanced as the drawing is edited', () => {
    const { hand, settings } = frozen(input)
    const all = { ...input, ...settings }
    const id = hand.nodes.find((n) => n.kind === 'plan')?.id ?? ''
    const plate = hand.nodes.find((n) => n.kind === 'product' && n.itemId === 'Plate')
    // a new target
    const less = {
      ...hand,
      nodes: hand.nodes.map((n) => (n === plate ? { ...plate, ratePerMin: 20 } : n)),
    }
    expect(copies(balance(less, all))).toEqual({ [id]: 1 })
    // a link cut: the plan has nowhere to send its Ingot, the Press misses it
    const press = hand.nodes.find((n) => n.kind === 'recipe')?.id ?? ''
    const cut = removeFrom(hand, all, [], [linkId(link(id, press, 'Ingot'))])
    const without = balance(cut.hand, all)
    expect(copies(without)).toEqual({ [id]: 0 })
    expect(without.short.get(press)).toEqual([{ itemId: 'Ingot', ratePerMin: 75 }])
    // the plan's buildings and unlocks go with its copies
    expect(totals(without, pack, base).buildings).toEqual(
      totals({ ...without, embeds: [] }, pack, base).buildings,
    )
  })

  it('says which inputs of a plan are short, and what a fixed number of copies leaves over', () => {
    const hand: HandChain = {
      nodes: [
        node('ore', 'supply', 'Ore', 40),
        { id: 'b', x: 0, y: 0, kind: 'plan', planId: 'p1', copies: 2 },
      ],
      links: [link('ore', 'b', 'Ore')],
    }
    const plan = balance(hand, { embeds: [ingots] })
    expect(copies(plan)).toEqual({ b: 2 })
    expect(plan.short.get('b')).toEqual([{ itemId: 'Ore', ratePerMin: 20 }])
    expect(rates(plan.byproducts)).toEqual({ Ingot: 60, Slag: 10 })
    expect(handGraph(plan, hand, pack, 0).nodes.at(-1)).toMatchObject({ kind: 'plan', fixed: 2 })
  })

  it('keeps what makes a Power product running, though no link pulls it', () => {
    const power = (ratePerMin: number): PlanInput => ({
      ...base,
      targets: [{ itemId: 'power', kind: 'fixed', ratePerMin }],
    })
    const plants = { ...power(125), embeds: [plant] }
    const byPlan = frozen(plants)
    const drawn = byPlan.hand.nodes.find((n) => n.kind === 'plan')
    expect(drawn).toMatchObject({ planId: 'p2', copies: 2.5 })
    expect(copies(balance(byPlan.hand, { ...plants, ...byPlan.settings }))).toEqual({
      [drawn?.id ?? '']: 2.5,
    })
    const byRecipe = frozen(power(125))
    const burn = balance(byRecipe.hand, byRecipe.settings).runs.find((r) => r.recipe.id === 'Burn')
    expect(burn?.machines).toBe(2.5)
  })

  it('leaves out a plan that is not among the embedded ones, and names one that fails', () => {
    const hand: HandChain = {
      nodes: [{ id: 'b', x: 0, y: 0, kind: 'plan', planId: 'p1' }],
      links: [],
    }
    expect(balance(hand).lost).toBe(1)
    const gone: Embed = {
      ...ingots,
      input: { ...base, targets: [{ itemId: 'Desc_Modded', kind: 'fixed', ratePerMin: 1 }] },
    }
    expect(() => balance(hand, { embeds: [gone] })).toThrow('In "Ingots", used as a building')
    // one not drawn is not solved
    expect(balance({ nodes: [], links: [] }, { embeds: [gone] }).embeds).toEqual([])
  })

  it('copies a plan node with the plan it uses', () => {
    const hand: HandChain = {
      nodes: [{ id: 'n1', x: 0, y: 0, kind: 'plan', planId: 'p1', copies: 2 }],
      links: [],
    }
    const clip = copyOf(hand, { embeds: [ingots, plant] }, ['n1'])
    expect(clip.embeds).toEqual([ingots])
    const out = pasteInto(hand, {}, clip, 40)
    expect(out.hand.nodes[1]).toEqual({
      id: 'n2',
      x: 40,
      y: 40,
      kind: 'plan',
      planId: 'p1',
      copies: 2,
    })
    const twice = balance(out.hand, { embeds: [ingots] })
    expect(copies(twice)).toEqual({ n1: 2, n2: 2 })
  })
})

describe('editing a hand-drawn chain', () => {
  const hand: HandChain = {
    nodes: [
      { id: 'n1', x: 0, y: 0, kind: 'supply', itemId: 'Ingot' },
      { id: 'n2', x: 100, y: 0, kind: 'recipe', recipeId: 'Press' },
      { id: 'n3', x: 200, y: 0, kind: 'product', itemId: 'Plate', ratePerMin: 20 },
    ],
    links: [link('n1', 'n2', 'Ingot'), link('n2', 'n3', 'Plate')],
  }
  const settings = { clocks: { n2: 0.5, Press: 2 } }

  it('removes nodes with their links and settings, and single links', () => {
    const out = removeFrom(hand, settings, ['n2'], [])
    expect(out.hand.nodes.map((n) => n.id)).toEqual(['n1', 'n3'])
    expect(out.hand.links).toEqual([])
    expect(out.settings.clocks).toEqual({ Press: 2 })
    expect(removeFrom(hand, settings, [], ['n1>n2>Ingot']).hand.links).toEqual([
      link('n2', 'n3', 'Plate'),
    ])
  })

  it('pastes a copy of nodes, the links among them and their settings, under new ids', () => {
    const clip = copyOf(hand, settings, ['n1', 'n2'])
    expect(clip.links).toEqual([link('n1', 'n2', 'Ingot')])
    const out = pasteInto(hand, settings, clip, 40)
    expect(out.ids).toEqual(['n4', 'n5'])
    expect(out.hand.nodes.at(-1)).toMatchObject({ id: 'n5', x: 140, y: 40, recipeId: 'Press' })
    expect(out.hand.links.at(-1)).toEqual(link('n4', 'n5', 'Ingot'))
    expect(out.settings.clocks).toEqual({ n2: 0.5, Press: 2, n5: 0.5 })
    expect(nextId(out.hand)).toBe('n6')
  })
})
