import { describe, expect, it } from 'vitest'
import { chainGraph, layoutGraph } from './graph'
import type { DataPack, Recipe, Transport } from './pack'
import type { Plan } from './planner'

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
const plan: Plan = {
  runs: [
    { recipe: smelt, machines: 4 },
    { recipe: press, machines: 3.5 },
  ],
  products: [flow('Plate', 70), flow('Ingot', 15)],
  supply: [flow('Ore', 20)],
  used: [flow('Ore', 100)],
  byproducts: [],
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

  it('carries power without belts or pipes', () => {
    const turbine = recipe('Turbine', 'Ore', 'power', 200)
    const power = {
      id: 'power',
      name: 'Power',
      form: 'power' as const,
      icon: null,
      stackSize: 0,
      sinkPoints: 0,
      mod: 'Test',
    }
    const graph = chainGraph(
      {
        runs: [{ recipe: turbine, machines: 2 }],
        products: [flow('power', 400)],
        supply: [],
        used: [flow('Ore', 60)],
        byproducts: [],
      },
      { ...pack, items: [...pack.items, power] },
      0,
    )
    expect(graph.edges.map((e) => [e.itemId, e.lines])).toEqual([
      ['Ore', { kind: 'belt', mk: 1, count: 1 }],
      ['power', null],
    ])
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
