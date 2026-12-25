import { Graph, layout } from '@dagrejs/dagre'
import { canvasId, linkId, type HandChain, type HandPlan } from './hand'
import type { Build } from './machines'
import type { Module } from './modules'
import { availableAtTier, POWER, type DataPack, type Flow, type Recipe } from './pack'
import type { EmbedRun, Plan, RecipeRun } from './planner'
import { totals } from './totals'

/** `short`: what input ports miss, in a hand-drawn chain. */
type Ports = { id: string; inputs: Flow[]; outputs: Flow[]; short?: Flow[] }
/** What its buildings draw minus what they generate, MW: below zero, a surplus. */
type Power = { powerMW: number }
/** `key`: what its settings are keyed by (RecipeRun). */
type RecipeNode = Ports &
  Power & { kind: 'recipe'; key: string; recipe: Recipe; machines: number; build: Build }
/** An embedded plan, all its copies; `buildings` per copy. `fixed`: the copies set on a hand-drawn node. */
type PlanNode = Ports & Power & { kind: 'plan'; run: EmbedRun; buildings: number; fixed?: number }
/**
 * `in` and `out` are what crosses a module's edge, in the module's own graph; splitters,
 * mergers and sinks are drawn by hand.
 */
type IoKind =
  'resource' | 'supply' | 'product' | 'byproduct' | 'in' | 'out' | 'splitter' | 'merger' | 'sink'

/**
 * One box on the canvas; flows are its actual rates. A collapsed module shows its
 * net flows. Power is no flow here: it needs no belt or pipe, so it shows only as
 * the net `powerMW` of recipes and modules.
 */
export type ChainNode =
  | RecipeNode
  | (Ports & Power & { kind: 'module'; module: Module; members: RecipeNode[] })
  | PlanNode
  /** `limit`: a hand-drawn supply's cap, or a product's target. */
  | (Ports & { kind: IoKind; limit?: number })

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

/** `at`: where each node stands, top left, when placed by hand; else it is laid out. */
export type ChainGraph = {
  nodes: ChainNode[]
  edges: ChainEdge[]
  at?: Map<string, { x: number; y: number }>
}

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

/** A recipe run as a node with actual rates and net power. */
function recipeNode(r: RecipeRun): RecipeNode {
  const made = r.recipe.outputs.filter((f) => !goods(f))
  return {
    id: `recipe:${r.key}`,
    kind: 'recipe',
    key: r.key,
    recipe: r.recipe,
    machines: r.machines,
    build: r.build,
    inputs: times(r.recipe.inputs, r.machines),
    outputs: times(r.recipe.outputs, r.machines),
    powerMW: r.build.powerMW - made.reduce((sum, f) => sum + f.ratePerMin * r.machines, 0),
  }
}
const recipeNodes = (plan: Plan) => plan.runs.map(recipeNode)

/** An embedded plan's copies as a node with actual rates and net power. */
function planNode(run: EmbedRun, pack: DataPack): PlanNode {
  const each = totals(run.plan, pack, run.embed.input)
  return {
    id: planNodeId(run),
    kind: 'plan',
    run,
    inputs: times(run.inputs, run.copies),
    outputs: times(run.outputs, run.copies),
    powerMW: (each.drawMW - each.madeMW) * run.copies,
    buildings: each.buildings.reduce((n, b) => n + b.count, 0),
  }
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

/** The slowest belt or pipe unlocked at `tier` that carries a rate of an item, or several of the fastest. */
export function linesAt(pack: DataPack, tier: number) {
  const forms = new Map(pack.items.map((i) => [i.id, i.form]))
  const usable = pack.transports
    .filter((t) => availableAtTier(t, tier))
    .sort((a, b) => a.ratePerMin - b.ratePerMin)
  return (itemId: string, rate: number): Lines | null => {
    const kind = forms.get(itemId) === 'solid' ? 'belt' : 'pipe'
    const tiers = usable.filter((t) => t.kind === kind)
    const fit = tiers.find((t) => rate <= t.ratePerMin * (1 + 1e-9)) ?? tiers.at(-1)
    return fit ? { kind, mk: fit.mk, count: Math.ceil(rate / fit.ratePerMin - 1e-9) } : null
  }
}

/**
 * Where several nodes make and use one item, each maker fills users in turn, so
 * an item gets at most makers + users - 1 connections, each with its belts or pipes.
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
  const lines = linesAt(pack, tier)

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

const planNodeId = (run: EmbedRun) => `plan:${run.key}`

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
  const nodes: ChainNode[] = [
    ...plan.used.filter(goods).map((f) => io('resource', f)),
    ...plan.supply.filter(goods).map((f) => io('supply', f)),
    ...recipes.filter((n) => !hidden.has(n.id)),
    ...boxes,
    ...plan.embeds.map((run) => planNode(run, pack)),
    ...plan.products.filter(goods).map((f) => io('product', f)),
    ...plan.byproducts.filter(goods).map((f) => io('byproduct', f)),
  ]
  return { nodes, edges: connect(nodes, pack, tier) }
}

/** The window of plan node `nodeId` of the canvas in window `within` ('' = the main one). */
export const planWindowId = (within: string, nodeId: string) =>
  within ? `${within}>${nodeId}` : nodeId

/** The embedded plan a window shows, however deep, by its `planWindowId`; undefined when not in the chain. */
export function embedAt(plan: Plan, windowId: string): EmbedRun | undefined {
  let run: EmbedRun | undefined
  for (const nodeId of windowId.split('>')) {
    run = (run?.plan ?? plan).embeds.find((e) => planNodeId(e) === nodeId)
    if (!run) return undefined
  }
  return run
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

/**
 * A balanced hand-drawn chain as nodes, where they were placed, and its links with
 * their flows. Node ids are `canvasId`s, edge ids `linkId`s. Nodes and links the
 * balance left out (not in this game data) are left out here too.
 */
export function handGraph(
  plan: HandPlan,
  hand: HandChain,
  pack: DataPack,
  tier: number,
): ChainGraph {
  const runs = new Map(plan.runs.map((r) => [r.key, r]))
  const embeds = new Map(plan.embeds.map((e) => [e.key, e]))
  const ids = new Map<string, string>()
  const at = new Map<string, { x: number; y: number }>()
  const nodes = hand.nodes.flatMap((n): ChainNode[] => {
    const id = canvasId(n)
    const short = plan.short.get(n.id)
    let node: ChainNode | undefined
    if (n.kind === 'recipe') {
      const run = runs.get(n.id)
      if (run) node = { ...recipeNode(run), short }
    } else if (n.kind === 'plan') {
      const run = embeds.get(n.id)
      if (run) node = { ...planNode(run, pack), short, fixed: n.copies }
    } else {
      const rate = plan.through.get(n.id)
      const f = [{ itemId: n.itemId, ratePerMin: rate ?? 0 }]
      const through = n.kind === 'splitter' || n.kind === 'merger'
      // a product without a target takes what comes: a byproduct
      const kind = n.kind === 'product' && n.ratePerMin === undefined ? 'byproduct' : n.kind
      if (rate !== undefined) {
        node = {
          id,
          kind,
          inputs: n.kind === 'supply' ? [] : f,
          outputs: n.kind === 'supply' || through ? f : [],
          short,
          limit: n.ratePerMin,
        }
      }
    }
    if (!node) return []
    ids.set(n.id, id)
    at.set(id, { x: n.x, y: n.y })
    return [node]
  })
  const lines = linesAt(pack, tier)
  const edges = hand.links.flatMap((l): ChainEdge[] => {
    const rate = plan.links.get(linkId(l))
    const source = ids.get(l.from)
    const target = ids.get(l.to)
    if (rate === undefined || !source || !target) return []
    const id = linkId(l)
    return [
      {
        id,
        source,
        target,
        itemId: l.itemId,
        ratePerMin: rate,
        lines: rate > 0 ? lines(l.itemId, rate) : null,
      },
    ]
  })
  return { nodes, edges, at }
}

/** What feeds node `focus` (`up`) and what it feeds (`down`), however far, both with `focus`. */
export function traceOf(edges: { source: string; target: string }[], focus: string) {
  const walk = (from: 'source' | 'target', to: 'source' | 'target') => {
    const seen = new Set([focus])
    for (const id of seen) for (const e of edges) if (e[from] === id) seen.add(e[to])
    return seen
  }
  return { up: walk('target', 'source'), down: walk('source', 'target') }
}

export type Size = { width: number; height: number }

/**
 * Lays the chain out in layers from left to right (dagre); returns top-left positions.
 * `spacing`: between nodes in a layer, and between layers; by default, the canvas's px.
 */
export function layoutGraph(
  graph: ChainGraph,
  size: (node: ChainNode) => Size,
  // room for an edge label between layers
  spacing = { node: 24, rank: 160 },
): Map<string, { x: number; y: number }> {
  const g = new Graph({ multigraph: true })
  g.setGraph({ rankdir: 'LR', nodesep: spacing.node, ranksep: spacing.rank })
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
