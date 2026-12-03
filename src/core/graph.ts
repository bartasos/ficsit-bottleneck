import { Graph, layout } from '@dagrejs/dagre'
import { availableAtTier, type DataPack, type Flow, type Recipe } from './pack'
import type { Plan } from './planner'

type Ports = { id: string; inputs: Flow[]; outputs: Flow[] }

/** One box on the canvas; flows are its actual rates. */
export type ChainNode =
  | (Ports & { kind: 'recipe'; recipe: Recipe; machines: number })
  | (Ports & { kind: 'resource' | 'supply' | 'product' | 'byproduct' })

/** Lines of one belt or pipe tier that carry a connection. */
export type Lines = { kind: 'belt' | 'pipe'; mk: number; count: number }

export type ChainEdge = {
  id: string
  source: string
  target: string
  itemId: string
  ratePerMin: number
  /** Null for power, or when no belt or pipe is unlocked at the tier. */
  lines: Lines | null
}

export type ChainGraph = { nodes: ChainNode[]; edges: ChainEdge[] }

/** Below this a leftover is rounding, not a connection (the planner drops flows under 1e-3). */
const EPS = 1e-3

/**
 * The plan as nodes and connections: resources and materials to supply feed the
 * recipes, which feed products and byproducts. Where several nodes make and use one
 * item, each maker fills users in turn, so an item gets at most makers + users - 1
 * connections. Each connection gets the slowest belt or pipe unlocked at `tier`
 * that carries it, or several of the fastest.
 */
export function chainGraph(plan: Plan, pack: DataPack, tier: number): ChainGraph {
  const io = (kind: 'resource' | 'supply' | 'product' | 'byproduct', f: Flow): ChainNode => {
    const out = kind === 'resource' || kind === 'supply'
    return { id: `${kind}:${f.itemId}`, kind, inputs: out ? [] : [f], outputs: out ? [f] : [] }
  }
  const scale = (flows: Flow[], machines: number) =>
    flows.map((f) => ({ itemId: f.itemId, ratePerMin: f.ratePerMin * machines }))
  const nodes: ChainNode[] = [
    ...plan.used.map((f) => io('resource', f)),
    ...plan.supply.map((f) => io('supply', f)),
    ...plan.runs.map((r): ChainNode => ({
      id: `recipe:${r.recipe.id}`,
      kind: 'recipe',
      recipe: r.recipe,
      machines: r.machines,
      inputs: scale(r.recipe.inputs, r.machines),
      outputs: scale(r.recipe.outputs, r.machines),
    })),
    ...plan.products.map((f) => io('product', f)),
    ...plan.byproducts.map((f) => io('byproduct', f)),
  ]

  const ends = (side: 'inputs' | 'outputs') => {
    const byItem = new Map<string, { node: string; left: number }[]>()
    for (const n of nodes) {
      for (const f of n[side]) {
        byItem.set(f.itemId, [...(byItem.get(f.itemId) ?? []), { node: n.id, left: f.ratePerMin }])
      }
    }
    return byItem
  }
  const users = ends('inputs')
  const forms = new Map(pack.items.map((i) => [i.id, i.form]))
  const usable = pack.transports
    .filter((t) => availableAtTier(t, tier))
    .sort((a, b) => a.ratePerMin - b.ratePerMin)
  const lines = (itemId: string, rate: number): Lines | null => {
    const form = forms.get(itemId)
    if (form === 'power') return null // a power line, not a belt or pipe
    const kind = form === 'solid' ? 'belt' : 'pipe'
    const tiers = usable.filter((t) => t.kind === kind)
    const fit = tiers.find((t) => rate <= t.ratePerMin * (1 + 1e-9)) ?? tiers.at(-1)
    return fit ? { kind, mk: fit.mk, count: Math.ceil(rate / fit.ratePerMin - 1e-9) } : null
  }

  const edges: ChainEdge[] = []
  for (const [itemId, makers] of ends('outputs')) {
    const sinks = users.get(itemId) ?? []
    let j = 0
    for (const s of makers) {
      for (let t = sinks[j]; t && s.left > EPS; t = sinks[j]) {
        const rate = Math.min(s.left, t.left)
        s.left -= rate
        t.left -= rate
        if (rate > EPS) {
          edges.push({
            id: `${s.node}>${t.node}>${itemId}`,
            source: s.node,
            target: t.node,
            itemId,
            ratePerMin: rate,
            lines: lines(itemId, rate),
          })
        }
        if (t.left <= EPS) j++
      }
    }
  }
  return { nodes, edges }
}

export type Size = { width: number; height: number }

/** Top-left node positions, laid out in layers from left to right (dagre). */
export function layoutGraph(
  graph: ChainGraph,
  size: (node: ChainNode) => Size,
): Map<string, { x: number; y: number }> {
  const g = new Graph({ multigraph: true })
  g.setGraph({ rankdir: 'LR', nodesep: 24, ranksep: 160 }) // room for an edge label between layers
  g.setDefaultEdgeLabel(() => ({}))
  for (const n of graph.nodes) g.setNode(n.id, size(n))
  for (const e of graph.edges) g.setEdge(e.source, e.target, {}, e.id)
  layout(g)
  return new Map(
    graph.nodes.map((n) => {
      const { x = 0, y = 0, width, height } = g.node(n.id)
      return [n.id, { x: x - width / 2, y: y - height / 2 }]
    }),
  )
}
