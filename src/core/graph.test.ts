import { describe, expect, it } from 'vitest'
import { chainGraph, embedAt, layoutGraph, moduleGraph, planWindowId, traceOf } from './graph'
import { buildOf } from './machines'
import type { DataPack, Machine, Recipe, Transport } from './pack'
import type { EmbedRun, Plan } from './planner'

const recipe = (id: string, input: string, output: string, out: number): Recipe => ({
  id,
  name: id,
  icon: null,
  alternate: false,
  durationSec: 2,
  inputs: [{ itemId: input, ratePerMin: 30 }],
  outputs: [{ itemId: output, ratePerMin: out }],
  machineIds: ['Machine'],
  unlocks: [],
  special: false,
  note: null,
  rateRange: null,
  mod: 'Test',
})
const belt = (mk: number, ratePerMin: number, tier: number): Transport => ({
  kind: 'belt',
  mk,
  ratePerMin,
  unlocks: [{ kind: 'milestone', tier, name: `T${tier}` }],
})

const smelt = recipe('Smelt', 'Ore', 'Ingot', 30)
const press = recipe('Press', 'Ingot', 'Plate', 20)
const pack: DataPack = {
  schemaVersion: 4,
  source: { format: 'kdata', formatVersion: 2, dataVersion: 'test' },
  mods: ['Test'],
  items: ['Ore', 'Ingot', 'Plate'].map((id) => ({
    id,
    name: id,
    form: 'solid',
    icon: null,
    stackSize: 100,
    sinkPoints: 0,
    mod: 'Test',
  })),
  raw: ['Ore'],
  recipes: [smelt, press],
  machines: [],
  transports: [belt(2, 120, 2), belt(1, 60, 0)],
}
const flow = (itemId: string, ratePerMin: number) => ({ itemId, ratePerMin })
const run = (recipe: Recipe, machines: number, machine?: Machine) => ({
  key: recipe.id,
  recipe,
  machines,
  build: buildOf(machines, machine, 1, 0),
})
const plan: Plan = {
  runs: [run(smelt, 4), run(press, 3.5)],
  products: [flow('Plate', 70), flow('Ingot', 15)],
  supply: [flow('Ore', 20)],
  used: [flow('Ore', 100)],
  byproducts: [],
  embeds: [],
}

describe('chainGraph', () => {
  const graph = chainGraph(plan, pack, 0)
  const edge = (source: string, target: string) =>
    graph.edges.find((e) => e.source === source && e.target === target)

  it('makes a node per resource, supply, recipe and product, with actual rates', () => {
    expect(graph.nodes.map((n) => n.id)).toEqual([
      'resource:Ore',
      'supply:Ore',
      'recipe:Smelt',
      'recipe:Press',
      'product:Plate',
      'product:Ingot',
    ])
    expect(graph.nodes[3]?.inputs).toEqual([flow('Ingot', 105)])
  })

  it('splits each item from makers to users', () => {
    expect(
      graph.edges.map((e) => [e.source, e.target, e.itemId, e.ratePerMin, e.lines?.count]),
    ).toEqual([
      ['resource:Ore', 'recipe:Smelt', 'Ore', 100, 2],
      ['supply:Ore', 'recipe:Smelt', 'Ore', 20, 1],
      ['recipe:Smelt', 'recipe:Press', 'Ingot', 105, 2],
      ['recipe:Smelt', 'product:Ingot', 'Ingot', 15, 1],
      ['recipe:Press', 'product:Plate', 'Plate', 70, 2],
    ])
  })

  it('picks the slowest unlocked belt that carries the rate', () => {
    expect(edge('resource:Ore', 'recipe:Smelt')?.lines).toEqual({ kind: 'belt', mk: 1, count: 2 })
    const later = chainGraph(plan, pack, 2)
    expect(later.edges[0]?.lines).toEqual({ kind: 'belt', mk: 2, count: 1 })
    expect(chainGraph(plan, { ...pack, transports: [] }, 0).edges[0]?.lines).toBeNull()
  })

  it('leaves power out of nodes and connections, as net power per recipe', () => {
    const turbine = { ...recipe('Turbine', 'Ore', 'power', 200), machineIds: ['Turbine'] }
    const machine = (id: string, powerMW: number): Machine => ({
      id,
      name: id,
      icon: null,
      clockMin: 0.01,
      clockMax: 2.5,
      powerMW,
      powerExponent: 1,
      cost: [],
      amplifier: null,
      mod: 'Test',
    })
    const runs = [run(turbine, 2, machine('Turbine', 0)), run(smelt, 1.5, machine('Machine', 4))]
    const graph = chainGraph(
      {
        runs,
        products: [flow('power', 400), flow('Ingot', 45)],
        supply: [],
        used: [flow('Ore', 105)],
        byproducts: [],
        embeds: [],
      },
      { ...pack, machines: [machine('Machine', 4), machine('Turbine', 0)] },
      0,
    )
    expect(graph.nodes.map((n) => n.id)).not.toContain('product:power')
    expect(graph.edges.map((e) => e.itemId)).not.toContain('power')
    const power = (id: string) => {
      const n = graph.nodes.find((x) => x.id === id)
      return n && 'powerMW' in n ? n.powerMW : NaN
    }
    expect(power('recipe:Turbine')).toBe(-400) // a surplus
    expect(power('recipe:Smelt')).toBe(6) // 2 machines at 75 %
    const both = chainGraph(
      {
        runs,
        products: [],
        supply: [],
        used: [],
        byproducts: [],
        embeds: [],
      },
      { ...pack, machines: [machine('Machine', 4), machine('Turbine', 0)] },
      0,
      [{ id: 'm', name: 'Both', nodeIds: ['recipe:Turbine', 'recipe:Smelt'] }],
    )
    const box = both.nodes.find((n) => n.id === 'module:m')
    expect(box && 'powerMW' in box ? box.powerMW : NaN).toBe(-394)
  })
})

describe('collapsed modules', () => {
  const both = { id: 'm', name: 'Plates', nodeIds: ['recipe:Smelt', 'recipe:Press'] }
  const graph = chainGraph(plan, pack, 0, [both])

  it('show as one node with their net flows', () => {
    const box = graph.nodes.find((n) => n.id === 'module:m')
    expect(box?.inputs).toEqual([flow('Ore', 120)])
    expect(box?.outputs).toEqual([flow('Ingot', 15), flow('Plate', 70)])
    expect(graph.nodes.some((n) => n.kind === 'recipe')).toBe(false)
  })

  it('connect like any node', () => {
    expect(graph.edges.map((e) => [e.source, e.target, e.ratePerMin])).toEqual([
      ['resource:Ore', 'module:m', 100],
      ['supply:Ore', 'module:m', 20],
      ['module:m', 'product:Ingot', 15],
      ['module:m', 'product:Plate', 70],
    ])
  })
})

describe('embedAt', () => {
  const copy = (planId: string, plan: Plan): EmbedRun => ({
    key: planId,
    embed: {
      planId,
      name: planId,
      input: { resources: [], targets: [], tier: 0, research: false },
    },
    copies: 2,
    plan,
    inputs: [flow('Ore', 20)],
    outputs: [flow('Plate', 10)],
  })
  const holding = (...embeds: EmbedRun[]): Plan => ({ ...plan, embeds })
  const outer = holding(copy('b', holding(copy('c', plan))), copy('c', holding()))

  it('finds the plan a card opens, by its node on each canvas on the way', () => {
    const [b] = chainGraph(outer, pack, 0).nodes.filter((n) => n.kind === 'plan')
    const top = planWindowId('', b?.id ?? '')
    expect(embedAt(outer, top)).toBe(outer.embeds[0])
    const nested = planWindowId(top, 'plan:c')
    expect(embedAt(outer, nested)).toBe(outer.embeds[0]?.plan.embeds[0])
    // the same plan used directly is another card, with a window of its own
    expect(embedAt(outer, 'plan:c')).toBe(outer.embeds[1])
  })

  it('finds nothing for a plan no longer in the chain, or a module', () => {
    expect(embedAt(outer, 'plan:gone')).toBeUndefined()
    expect(embedAt(outer, 'plan:c>plan:b')).toBeUndefined()
    expect(embedAt(outer, 'auto:Plate')).toBeUndefined()
  })
})

describe('moduleGraph', () => {
  const graph = moduleGraph(plan, pack, 0, {
    id: 'm',
    name: 'Plates',
    nodeIds: ['recipe:Smelt', 'recipe:Press'],
  })

  it('shows the recipes with what crosses the module edge', () => {
    expect(graph.nodes.map((n) => n.id)).toEqual([
      'in:Ore',
      'recipe:Smelt',
      'recipe:Press',
      'out:Ingot',
      'out:Plate',
    ])
    expect(graph.edges.map((e) => [e.source, e.target, e.ratePerMin])).toEqual([
      ['in:Ore', 'recipe:Smelt', 120],
      ['recipe:Smelt', 'recipe:Press', 105],
      ['recipe:Smelt', 'out:Ingot', 15],
      ['recipe:Press', 'out:Plate', 70],
    ])
  })
})

describe('traceOf', () => {
  it('follows what feeds a node and what it feeds, however far, and nothing else', () => {
    const edges = [
      { source: 'ore', target: 'smelt' },
      { source: 'smelt', target: 'press' },
      { source: 'press', target: 'plate' },
      { source: 'coal', target: 'steel' },
    ]
    const { up, down } = traceOf(edges, 'smelt')
    expect([...up].sort()).toEqual(['ore', 'smelt'])
    expect([...down].sort()).toEqual(['plate', 'press', 'smelt'])
  })
})

describe('layoutGraph', () => {
  it('places the chain from left to right', () => {
    const graph = chainGraph(plan, pack, 0)
    const at = layoutGraph(graph, () => ({ width: 200, height: 80 }))
    const x = (id: string) => at.get(id)?.x ?? NaN
    expect(x('resource:Ore')).toBeLessThan(x('recipe:Smelt'))
    expect(x('recipe:Smelt')).toBeLessThan(x('recipe:Press'))
    expect(x('recipe:Press')).toBeLessThan(x('product:Plate'))
  })
})
