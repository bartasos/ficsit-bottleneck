import { Graph, layout } from '@dagrejs/dagre'
import type { Build } from './machines'
import type { Module } from './modules'
import { availableAtTier, POWER, type DataPack, type Flow, type Recipe } from './pack'
import type { EmbedRun, Plan } from './planner'
import { totals } from './totals'

type Ports = { id: string; inputs: Flow[]; outputs: Flow[] }
/** What its buildings draw minus what they generate, MW: below zero, a surplus. */
type Power = { powerMW: number }
type RecipeNode = Ports & Power & { kind: 'recipe'; recipe: Recipe; machines: number; build: Build }
/** `in` and `out` are what crosses a module's edge, in the module's own graph. */
type IoKind = 'resource' | 'supply' | 'product' | 'byproduct' | 'in' | 'out'

/**
 * One box on the canvas; flows are its actual rates. A collapsed module shows its
 * net flows. Power is no flow here: it needs no belt or pipe, so it shows only as
 * the net `powerMW` of recipes and modules.
 */
export type ChainNode =
  | RecipeNode
  | (Ports & Power & { kind: 'module'; module: Module; members: RecipeNode[] })
  /** An embedded plan, all its copies; `buildings` per copy. */
  | (Ports & Power & { kind: 'plan'; run: EmbedRun; buildings: number })
  | (Ports & { kind: IoKind })

/** Lines of one belt or pipe tier that carry a connection. */
export type Lines = { kind: 'belt' | 'pipe'; mk: number; count: number }

export type ChainEdge = {
  id: string
  source: string
  target: string
  itemId: string
  ratePerMin: number
  /** Null when no belt or pipe is unlocked at the tier. */
  lines: Lines | null
}

export type ChainGraph = { nodes: ChainNode[]; edges: ChainEdge[] }

/** Below this a leftover is rounding, not a connection (the planner drops flows under 1e-3). */
const EPS = 1e-3

const goods = (f: Flow) => f.itemId !== POWER
/** Flows of one run times `n` runs, without power. */
const times = (flows: Flow[], n: number) =>
  flows.filter(goods).map((f) => ({ itemId: f.itemId, ratePerMin: f.ratePerMin * n }))

const io = (kind: IoKind, f: Flow): ChainNode => {
  const source = kind === 'resource' || kind === 'supply' || kind === 'in'
  return { id: `${kind}:${f.itemId}`, kind, inputs: source ? [] : [f], outputs: source ? [f] : [] }
}

/** The plan's recipe runs as nodes with actual rates and net power. */
function recipeNodes(plan: Plan): RecipeNode[] {
  return plan.runs.map((r) => {
    const made = r.recipe.outputs.filter((f) => !goods(f))
    return {
      id: `recipe:${r.recipe.id}`,
      kind: 'recipe',
      recipe: r.recipe,
      machines: r.machines,
      build: r.build,
      inputs: times(r.recipe.inputs, r.machines),
      outputs: times(r.recipe.outputs, r.machines),
      powerMW: r.build.powerMW - made.reduce((sum, f) => sum + f.ratePerMin * r.machines, 0),
    }
  })
}

/** What recipes take in and put out together, net, and their net power. */
function net(members: RecipeNode[]): Pick<Ports, 'inputs' | 'outputs'> & Power {
  const rates = new Map<string, number>()
  for (const n of members) {
    for (const f of n.outputs) rates.set(f.itemId, (rates.get(f.itemId) ?? 0) + f.ratePerMin)
    for (const f of n.inputs) rates.set(f.itemId, (rates.get(f.itemId) ?? 0) - f.ratePerMin)
  }
  const side = (sign: number) =>
    [...rates]
      .filter(([, rate]) => sign * rate > EPS)
      .map(([itemId, rate]) => ({ itemId, ratePerMin: Math.abs(rate) }))
  const powerMW = members.reduce((sum, n) => sum + n.powerMW, 0)
  return { inputs: side(-1), outputs: side(1), powerMW }
}

/**
 * Where several nodes make and use one item, each maker fills users in turn, so
 * an item gets at most makers + users - 1 connections. Each connection gets the
 * slowest belt or pipe unlocked at `tier` that carries it, or several of the fastest.
 */
function connect(nodes: ChainNode[], pack: DataPack, tier: number): ChainEdge[] {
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
    const kind = forms.get(itemId) === 'solid' ? 'belt' : 'pipe'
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
  return edges
}

/**
 * The plan as nodes and connections: resources and materials to supply feed the
 * recipes and embedded plans, which feed products and byproducts. Each of the
 * `collapsed` modules is one node with what its recipes take in and put out, net.
 */
export function chainGraph(
  plan: Plan,
  pack: DataPack,
  tier: number,
  collapsed: Module[] = [],
): ChainGraph {
  const recipes = recipeNodes(plan)
  const hidden = new Set(collapsed.flatMap((m) => m.nodeIds))
  const boxes = collapsed.flatMap((module): ChainNode[] => {
    const members = recipes.filter((n) => module.nodeIds.includes(n.id))
    const id = `module:${module.id}`
    return members.length ? [{ id, kind: 'module', module, members, ...net(members) }] : []
  })
  const plans = plan.embeds.map((run): ChainNode => {
    const each = totals(run.plan, pack, run.embed.input)
    return {
      id: `plan:${run.embed.planId}`,
      kind: 'plan',
      run,
      inputs: times(run.inputs, run.copies),
      outputs: times(run.outputs, run.copies),
      powerMW: (each.drawMW - each.madeMW) * run.copies,
      buildings: each.buildings.reduce((n, b) => n + b.count, 0),
    }
  })
  const nodes: ChainNode[] = [
    ...plan.used.filter(goods).map((f) => io('resource', f)),
    ...plan.supply.filter(goods).map((f) => io('supply', f)),
    ...recipes.filter((n) => !hidden.has(n.id)),
    ...boxes,
    ...plans,
    ...plan.products.filter(goods).map((f) => io('product', f)),
    ...plan.byproducts.filter(goods).map((f) => io('byproduct', f)),
  ]
  return { nodes, edges: connect(nodes, pack, tier) }
}

/**
 * One module on its own: its recipes, with what enters the module as `in` nodes
 * and what leaves it as `out` nodes.
 */
export function moduleGraph(plan: Plan, pack: DataPack, tier: number, module: Module): ChainGraph {
  const members = recipeNodes(plan).filter((n) => module.nodeIds.includes(n.id))
  const { inputs, outputs } = net(members)
  const nodes = [...inputs.map((f) => io('in', f)), ...members, ...outputs.map((f) => io('out', f))]
  return { nodes, edges: connect(nodes, pack, tier) }
}

export type Size = { width: number; height: number }

/** Lays the chain out in layers from left to right (dagre); returns top-left positions. */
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
