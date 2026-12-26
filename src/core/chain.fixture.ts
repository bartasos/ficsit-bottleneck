/** Made-up buildings and chains for the tests of the floor's building. */
import type { ChainEdge, ChainGraph, ChainNode } from './graph'
import { rowLayout, type Row } from './layout'
import type { Item, Machine, Port } from './pack'

const port = (name: string, direction: 'in' | 'out', x: number, y: number): Port => ({
  kind: 'belt',
  direction,
  name,
  position: { x, y, z: 100 },
  facing: { x: 0, y: Math.sign(y), z: 0 },
})
/** An Assembler-like building, 10 × 15 m and `high` cm: two belts in, one out. */
const machine = (high: number) =>
  ({
    name: 'Assembler',
    footprint: { min: { x: -500, y: -750, z: 0 }, max: { x: 500, y: 750, z: high } },
    ports: [
      port('Input0', 'in', -200, -750),
      port('Input1', 'in', 200, -750),
      port('Output0', 'out', 0, 750),
    ],
  }) as Machine

const flow = (itemId: string) => ({ itemId, ratePerMin: 60 })
const node = (id: string, kind: string, inputs: string[], outputs: string[]) =>
  ({ id, kind, inputs: inputs.map(flow), outputs: outputs.map(flow) }) as ChainNode
export const edge = (source: string, target: string, itemId: string): ChainEdge => ({
  ...{ id: `${source}>${target}>${itemId}`, source, target, itemId },
  ...{ ratePerMin: 60, lines: null },
})
/** A recipe: its name, what it takes, how many buildings and how high they are, cm. */
export type Made = [id: string, takes: string[], count: number, high: number]

/**
 * A chain where each recipe makes the item of its own name; an item none makes is a resource,
 * one none takes a product.
 */
export function chain(made: Made[]): { graph: ChainGraph; rows: Map<string, Row> } {
  const ids = new Set(made.map(([id]) => id))
  const taken = new Set(made.flatMap(([, takes]) => takes))
  const raw = [...taken].filter((i) => !ids.has(i))
  const ends = [...ids].filter((i) => !taken.has(i))
  const items = new Map([...raw, ...ids].map((id) => [id, { id, form: 'solid' } as Item]))
  const rows = new Map<string, Row>()
  for (const [id, takes, count, high] of made) {
    const row = rowLayout(
      {
        recipe: { name: id, inputs: takes.map(flow), outputs: [flow(id)] },
        machines: count,
        build: { count },
      } as Parameters<typeof rowLayout>[0],
      machine(high),
      items,
      () => null,
    )
    if ('reason' in row) throw new Error(row.reason)
    rows.set(id, row)
  }
  return {
    rows,
    graph: {
      nodes: [
        ...raw.map((i) => node(`get ${i}`, 'resource', [], [i])),
        ...made.map(([id, takes]) => node(id, 'recipe', takes, [id])),
        ...ends.map((i) => node(`sell ${i}`, 'product', [i], [])),
      ],
      edges: [
        ...made.flatMap(([id, takes]) =>
          takes.map((i) => edge(ids.has(i) ? i : `get ${i}`, id, i)),
        ),
        ...ends.map((i) => edge(i, `sell ${i}`, i)),
      ],
    },
  }
}
