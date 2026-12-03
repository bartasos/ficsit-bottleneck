import { describe, expect, it } from 'vitest'
import type { ChainGraph, ChainNode } from './graph'
import { assign, autoModules, inGraph, type Module } from './modules'

const recipe = (id: string): ChainNode => {
  const outputs = [{ itemId: id.toUpperCase(), ratePerMin: 1 }]
  return {
    id: `recipe:${id}`,
    kind: 'recipe',
    key: id,
    recipe: {
      id,
      name: id,
      icon: null,
      alternate: false,
      durationSec: 1,
      inputs: [],
      outputs,
      machineIds: [],
      unlocks: [],
      special: false,
      note: null,
      rateRange: null,
      mod: 'Test',
    },
    machines: 1,
    build: { count: 1, clock: 1, shards: 0, sloops: 0, powerMW: 0 },
    inputs: [],
    outputs,
    powerMW: 0,
  }
}
const chain = (ids: string[], links: [string, string][]): ChainGraph => ({
  nodes: ids.map(recipe),
  edges: links.map(([a, b]) => {
    const source = a.includes(':') ? a : `recipe:${a}`
    const target = b.includes(':') ? b : `recipe:${b}`
    return { id: `${source}>${target}`, source, target, itemId: 'x', ratePerMin: 1, lines: null }
  }),
})
const sorted = (modules: Module[]) => modules.map((m) => [m.id, m.name, [...m.nodeIds].sort()])

// f makes the product; lines a (3) and b (4, with a shortcut b1 -> b3) feed only f;
// s1, s2 feed both lines; s3 feeds s1; c is a line of 2
const ids = ['f', 'a1', 'a2', 'a3', 'b1', 'b2', 'b3', 'b4', 's1', 's2', 's3', 'c1', 'c2']
const links: [string, string][] = [
  ['f', 'product:P'],
  ['a1', 'a2'],
  ['a2', 'a3'],
  ['a2', 'byproduct:X'],
  ['a3', 'f'],
  ['b1', 'b2'],
  ['b1', 'b3'],
  ['b2', 'b3'],
  ['b3', 'b4'],
  ['b4', 'f'],
  ['s1', 'a1'],
  ['s1', 'b1'],
  ['s2', 'a2'],
  ['s2', 'b2'],
  ['s3', 's1'],
  ['c1', 'c2'],
  ['c2', 'f'],
]
const name = (id: string) => `Item ${id}`

describe('autoModules', () => {
  it('groups what feeds only one line, the small shared rest as base materials', () => {
    expect(sorted(autoModules(chain(ids, links), name))).toEqual([
      ['auto:recipe:a3', 'Item A3', ['recipe:a1', 'recipe:a2', 'recipe:a3']],
      ['auto:recipe:b4', 'Item B4', ['recipe:b1', 'recipe:b2', 'recipe:b3', 'recipe:b4']],
      [
        'auto:base',
        'Base materials',
        ['recipe:c1', 'recipe:c2', 'recipe:s1', 'recipe:s2', 'recipe:s3'],
      ],
    ])
  })

  // SF+ burns waste steam in a turbine mid-line: the power it makes must not split the line
  it('keeps a generator in the line it serves', () => {
    const graph = chain(ids, links)
    const nodes = graph.nodes.map((n) =>
      n.id === 'recipe:a2' && n.kind === 'recipe' ? { ...n, powerMW: -100 } : n,
    )
    expect(sorted(autoModules({ ...graph, nodes }, name))).toEqual(sorted(autoModules(graph, name)))
  })

  it('leaves small chains alone', () => {
    expect(autoModules(chain(ids.slice(0, 8), links.slice(0, 10)), name)).toEqual([])
  })
})

describe('module edits', () => {
  const modules: Module[] = [
    { id: 'm1', name: 'One', nodeIds: ['a', 'b'] },
    { id: 'm2', name: 'Two', nodeIds: ['c'] },
  ]

  it('groups nodes into a new module, taking them from others', () => {
    expect(assign(modules, ['b', 'c'], { id: 'g', name: 'Group', nodeIds: [] })).toEqual([
      { id: 'm1', name: 'One', nodeIds: ['a'] },
      { id: 'g', name: 'Group', nodeIds: ['b', 'c'] },
    ])
  })

  it('moves nodes into an existing module and out of all of them', () => {
    const target = modules[1] ?? null
    expect(assign(modules, ['a'], target).map((m) => m.nodeIds)).toEqual([['b'], ['c', 'a']])
    expect(assign(modules, ['c'], null)).toEqual([modules[0]])
  })

  it('keeps only nodes the graph still has', () => {
    expect(inGraph(modules, chain(['a', 'x'], []))).toEqual([])
    expect(
      inGraph([{ id: 'm', name: 'M', nodeIds: ['recipe:a', 'recipe:z'] }], chain(['a'], [])),
    ).toEqual([{ id: 'm', name: 'M', nodeIds: ['recipe:a'] }])
  })
})
