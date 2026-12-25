import type { Highs } from 'highs'
import type { ChainGraph } from './graph'
import { INFEASIBLE, lexMin, OPTIMAL, SHOWN, solveLp } from './lp'
import { boost, buildOf, clockOf } from './machines'
import { POWER, type DataPack, type Flow, type Recipe } from './pack'
import {
  amplify,
  machinesIn,
  merge,
  solveEmbeds,
  withRate,
  type Embed,
  type EmbedRun,
  type EmbedSolved,
  type Limit,
  type Plan,
  type PlanInput,
  type RecipeRun,
} from './planner'

/** Nodes of one item: they conserve it, put it in or take it out. */
export type ItemKind = 'splitter' | 'merger' | 'sink' | 'supply' | 'product'

/**
 * One node of a hand-drawn chain, top-left at x, y. `ratePerMin` caps a supply (none:
 * as much as needed) and is a product's target (none: it takes what reaches it). A plan
 * used as a building is one of the input's `embeds`; `copies` fixes how many run (none:
 * as many as needed).
 */
export type HandNode = { id: string; x: number; y: number } & (
  | { kind: 'recipe'; recipeId: string }
  | { kind: 'plan'; planId: string; copies?: number }
  | { kind: ItemKind; itemId: string; ratePerMin?: number }
)

/** An item going from an output of node `from` to an input of node `to`. */
export type HandLink = { from: string; to: string; itemId: string }

/** A chain drawn by hand: its nodes and links are fixed, the solver only balances flows. */
export type HandChain = { nodes: HandNode[]; links: HandLink[] }

export const linkId = (l: HandLink) => `${l.from}>${l.to}>${l.itemId}`

/** A free node id: `n` and a number. */
export const nextId = (hand: HandChain) =>
  `n${Math.max(0, ...hand.nodes.map((n) => Number(n.id.slice(1)) || 0)) + 1}`

/** The node's id on the canvas: its kind, a colon, its id (`recipe:n3`), as settings and modules expect. */
export const canvasId = (n: Pick<HandNode, 'id' | 'kind'>) => `${n.kind}:${n.id}`
export const handId = (canvas: string) => canvas.slice(canvas.indexOf(':') + 1)

/** The settings of recipe cards, keyed by recipe id, or by node id for a hand-drawn chain. */
export type Settings = Pick<PlanInput, 'rates' | 'clocks' | 'sloops' | 'limits' | 'counts'>

const settingsWith = (
  s: Settings,
  f: <T>(map: Record<string, T>) => Record<string, T>,
): Required<Settings> => ({
  rates: f(s.rates ?? {}),
  clocks: f(s.clocks ?? {}),
  sloops: f(s.sloops ?? {}),
  limits: f(s.limits ?? {}),
  counts: f(s.counts ?? {}),
})
const mergeSettings = (a: Settings, b: Required<Settings>): Required<Settings> => ({
  rates: { ...a.rates, ...b.rates },
  clocks: { ...a.clocks, ...b.clocks },
  sloops: { ...a.sloops, ...b.sloops },
  limits: { ...a.limits, ...b.limits },
  counts: { ...a.counts, ...b.counts },
})
/** The entries of `map` under new keys: old → new. */
const copied = <T>(map: Record<string, T>, ids: Map<string, string>) =>
  Object.fromEntries(
    [...ids].flatMap(([from, to]) => {
      const value = map[from]
      return value === undefined ? [] : [[to, value]]
    }),
  )
/** The settings without those of nodes `ids`. */
export const settingsWithout = (s: Settings, ids: Iterable<string>) => {
  const drop = new Set(ids)
  return settingsWith(s, (map) =>
    Object.fromEntries(Object.entries(map).filter(([id]) => !drop.has(id))),
  )
}

/**
 * A solved chain (`graph`, without modules) as a hand-drawn one, nodes at `at`:
 * resources become supply capped at what the plan has, materials to supply uncapped
 * supply, products products at their rate, byproducts products without one. Each
 * recipe node gets its recipe's settings, under its own id. Power has no links to pull
 * it, so where it is a product, what makes it keeps running as it does: a recipe gets a
 * limit (unless it has one), a plan used as a building a fixed number of copies. A number set before stays.
 */
export function freeze(
  graph: ChainGraph,
  at: ReadonlyMap<string, { x: number; y: number }>,
  input: PlanInput,
): { hand: HandChain; settings: Required<Settings> } {
  const ids = new Map(graph.nodes.map((n, i) => [n.id, `n${i + 1}`]))
  const recipes = new Map<string, string>()
  const have = new Map<string, number>()
  for (const r of input.resources) have.set(r.itemId, (have.get(r.itemId) ?? 0) + r.ratePerMin)
  const powered = input.targets.some((t) => t.itemId === POWER)
  const limits: Record<string, Limit> = {}
  const nodes = graph.nodes.map((n): HandNode => {
    const id = ids.get(n.id) ?? ''
    const { x = 0, y = 0 } = at.get(n.id) ?? {}
    const place = { id, x: Math.round(x), y: Math.round(y) }
    const itemId = (n.outputs[0] ?? n.inputs[0])?.itemId ?? ''
    switch (n.kind) {
      case 'recipe': {
        recipes.set(n.recipe.id, id)
        const made = n.recipe.outputs.find((f) => f.itemId === POWER)
        // rounded down: above what a building count allows, the limits would clash
        if (powered && made)
          limits[id] = {
            itemId: POWER,
            kind: 'min',
            ratePerMin: Math.floor(made.ratePerMin * n.machines * 1e3 + 1e-3) / 1e3,
          }
        return { ...place, kind: 'recipe', recipeId: n.recipe.id }
      }
      case 'plan': {
        const { planId } = n.run.embed
        const fixed = powered && n.run.outputs.some((f) => f.itemId === POWER)
        const copies = n.run.embed.copies ?? (fixed ? Math.round(n.run.copies * 1e6) / 1e6 : null)
        return { ...place, kind: 'plan', planId, ...(copies === null ? {} : { copies }) }
      }
      case 'resource':
        return { ...place, kind: 'supply', itemId, ratePerMin: have.get(itemId) ?? 0 }
      case 'supply':
        return { ...place, kind: 'supply', itemId }
      case 'product':
        return { ...place, kind: 'product', itemId, ratePerMin: n.inputs[0]?.ratePerMin ?? 0 }
      case 'byproduct':
        return { ...place, kind: 'product', itemId }
      default:
        throw new Error(`A ${n.kind} node is not part of a solved chain`)
    }
  })
  const links = graph.edges.map((e) => ({
    from: ids.get(e.source) ?? '',
    to: ids.get(e.target) ?? '',
    itemId: e.itemId,
  }))
  return {
    hand: { nodes, links },
    settings: mergeSettings(
      { ...input, limits: { ...input.limits, ...limits } },
      settingsWith(input, (map) => copied(map, recipes)),
    ),
  }
}

/** The chain without nodes `nodeIds` (and their links) and links `linkIds`, and the settings without theirs. */
export function removeFrom(
  hand: HandChain,
  input: Settings,
  nodeIds: string[],
  linkIds: string[],
): { hand: HandChain; settings: Required<Settings> } {
  const nodes = new Set(nodeIds)
  const links = new Set(linkIds)
  return {
    hand: {
      nodes: hand.nodes.filter((n) => !nodes.has(n.id)),
      links: hand.links.filter(
        (l) => !nodes.has(l.from) && !nodes.has(l.to) && !links.has(linkId(l)),
      ),
    },
    settings: settingsWithout(input, nodeIds),
  }
}

/**
 * Nodes, the links among them, their settings and the plans they use as buildings: what
 * copy puts aside for paste.
 */
export type Clip = HandChain & { settings: Required<Settings>; embeds: Embed[] }

export function copyOf(
  hand: HandChain,
  input: Settings & Pick<PlanInput, 'embeds'>,
  nodeIds: string[],
): Clip {
  const ids = new Set(nodeIds)
  const nodes = hand.nodes.filter((n) => ids.has(n.id))
  const plans = new Set(nodes.map((n) => (n.kind === 'plan' ? n.planId : '')))
  return {
    nodes,
    embeds: (input.embeds ?? [])
      .filter((e) => plans.has(e.planId))
      // a number fixed in this plan's solved chain is not the other plan's
      .map(({ copies: _, ...e }) => e),
    links: hand.links.filter((l) => ids.has(l.from) && ids.has(l.to)),
    settings: settingsWith(input, (map) => copied(map, new Map(nodeIds.map((id) => [id, id])))),
  }
}

/**
 * The chain with a copy of `clip` added, moved by `offset`, under new ids (returned), and
 * their settings. The clip's embedded plans are the caller's to add (`withEmbeds`).
 */
export function pasteInto(
  hand: HandChain,
  input: Settings,
  clip: Clip,
  offset: number,
): { hand: HandChain; settings: Required<Settings>; ids: string[] } {
  const ids = new Map<string, string>()
  let next = hand
  const nodes = clip.nodes.map((n) => {
    const node = { ...n, id: nextId(next), x: n.x + offset, y: n.y + offset }
    ids.set(n.id, node.id)
    next = { ...next, nodes: [...next.nodes, node] }
    return node
  })
  const links = clip.links.map((l) => ({
    from: ids.get(l.from) ?? '',
    to: ids.get(l.to) ?? '',
    itemId: l.itemId,
  }))
  return {
    hand: { nodes: next.nodes, links: [...hand.links, ...links] },
    settings: mergeSettings(
      input,
      settingsWith(clip.settings, (map) => copied(map, ids)),
    ),
    ids: nodes.map((n) => n.id),
  }
}

/** A balanced hand-drawn chain: a plan (runs keyed by node id, every recipe node, embeds too), plus its flows. */
export type HandPlan = Plan & {
  /** Flow on each link, by `linkId`. */
  links: Map<string, number>
  /** What each one-item node carries: supply out, products and sinks in, splitters and mergers through. */
  through: Map<string, number>
  /** What input ports miss, by node id: a recipe's or plan's inputs not fed, a product's target not met. */
  short: Map<string, Flow[]>
  sunk: Flow[]
  /** Nodes left out because their recipe or item is not in this game data, or their plan not in `embeds`. */
  lost: number
}

/**
 * Balances a hand-drawn chain (docs/planner.md): its nodes and links stay as they are;
 * the solver finds machines per recipe node, copies per plan used as a building, flow per link and so the splits. Least
 * shortfall first (product targets, then recipe inputs), then least supply, then fewest
 * machines. Settings are keyed by node id. Throws when limits on cards
 * clash, or a plan used as a building fails, naming it.
 */
export function balanceHand(
  highs: Highs,
  pack: DataPack,
  hand: HandChain,
  input: PlanInput,
): HandPlan {
  const recipesById = new Map(pack.recipes.map((r) => [r.id, r]))
  const items = new Set(pack.items.map((i) => i.id))
  const machines = new Map(pack.machines.map((m) => [m.id, m]))
  const machineOf = (r: Recipe) => machines.get(r.machineIds[0] ?? '')
  const clockFor = (id: string) => input.clocks?.[id] ?? input.clock ?? 1
  const goods = (f: Flow) => f.itemId !== POWER

  type Kept =
    | { node: Extract<HandNode, { kind: 'recipe' }>; recipe: Recipe }
    | { node: Extract<HandNode, { kind: 'plan' }>; solved: EmbedSolved }
    | { node: Extract<HandNode, { kind: ItemKind }> }
  const drawn = new Set(hand.nodes.map((n) => (n.kind === 'plan' ? n.planId : '')))
  const used = (input.embeds ?? []).filter((e) => drawn.has(e.planId))
  const solvedById = new Map(solveEmbeds(highs, pack, used).map((s) => [s.embed.planId, s]))
  const kept = hand.nodes.flatMap((node): Kept[] => {
    if (node.kind === 'plan') {
      const solved = solvedById.get(node.planId)
      return solved ? [{ node, solved }] : []
    }
    if (node.kind !== 'recipe') return items.has(node.itemId) ? [{ node }] : []
    const r = recipesById.get(node.recipeId)
    if (!r) return []
    const sloops = boost(machineOf(r), input.sloops?.[node.id] ?? 0)
    return [{ node, recipe: amplify(withRate(r, input.rates?.[node.id]), sloops) }]
  })
  const byId = new Map(kept.map((k) => [k.node.id, k]))
  /** The row of an input or output port of a node: each port of a recipe or plan has its own; other nodes have one. */
  const portOf = (id: string, side: 'in' | 'out', itemId: string) => {
    const k = byId.get(id)
    if (!k) return null
    if (!('recipe' in k) && !('solved' in k)) {
      const { kind } = k.node
      const through = kind === 'splitter' || kind === 'merger'
      const fits = side === 'in' ? kind !== 'supply' : kind === 'supply' || through
      return fits && k.node.itemId === itemId ? id : null
    }
    const ports = 'recipe' in k ? k.recipe : k.solved
    const flows = side === 'in' ? ports.inputs : ports.outputs
    return flows.some((f) => f.itemId === itemId && goods(f)) ? `${id}|${side}|${itemId}` : null
  }

  const rows = new Map<string, number>()
  const row = (key: string) => {
    if (!rows.has(key)) rows.set(key, rows.size)
    return rows.get(key) ?? -1
  }
  const columns: Map<number, number>[] = []
  const lower: number[] = []
  const upper: number[] = []
  const column = (entries: [string, number][], up = Infinity, lo = 0) => {
    columns.push(new Map(entries.map(([key, v]) => [row(key), v])))
    lower.push(lo)
    upper.push(up)
    return columns.length - 1
  }
  // every row: what comes into a port (or a node) equals what leaves it
  const cost = {
    targets: new Map<number, number>(),
    short: new Map<number, number>(),
    supply: new Map<number, number>(),
    have: new Map<number, number>(),
    machines: new Map<number, number>(),
    excess: new Map<number, number>(),
    flow: new Map<number, number>(),
  }
  const runs: { node: HandNode; recipe: Recipe; col: number }[] = []
  const embeds: { node: HandNode; solved: EmbedSolved; col: number }[] = []
  const shortCols: { id: string; itemId: string; col: number }[] = []
  const excessCols: { itemId: string; col: number }[] = []
  const ends: { node: Extract<HandNode, { kind: ItemKind }>; col: number }[] = []
  /** The column of a recipe's machines or a plan's copies, with what its ports miss and leave over. */
  const runColumn = (
    id: string,
    ports: Pick<Recipe, 'inputs' | 'outputs'>,
    lo: number,
    up: number,
    machines: number,
  ) => {
    const ins = ports.inputs.filter(goods)
    const outs = ports.outputs.filter(goods)
    const col = column(
      [
        ...ins.map((f): [string, number] => [`${id}|in|${f.itemId}`, -f.ratePerMin]),
        ...outs.map((f): [string, number] => [`${id}|out|${f.itemId}`, f.ratePerMin]),
      ],
      up,
      lo,
    )
    cost.machines.set(col, machines)
    for (const f of ins) {
      const c = column([[`${id}|in|${f.itemId}`, 1]])
      cost.short.set(c, 1)
      shortCols.push({ id, itemId: f.itemId, col: c })
    }
    for (const f of outs) {
      const c = column([[`${id}|out|${f.itemId}`, -1]])
      cost.excess.set(c, 1)
      excessCols.push({ itemId: f.itemId, col: c })
    }
    return col
  }
  for (const k of kept) {
    const { node } = k
    if ('solved' in k) {
      const { copies } = k.node
      // a copy without machines still weighs something, or any number of them would do
      const machines = machinesIn(k.solved.plan) || 1
      const col = runColumn(node.id, k.solved, copies ?? 0, copies ?? Infinity, machines)
      embeds.push({ node, solved: k.solved, col })
    } else if ('recipe' in k) {
      const r = k.recipe
      // a limit on a port bounds the node's machines, and so does a building count
      let lo = 0
      let up = Infinity
      const limit = input.limits?.[node.id]
      const port = limit && [...r.outputs, ...r.inputs].find((f) => f.itemId === limit.itemId)
      if (limit && port?.ratePerMin) {
        const bound = limit.ratePerMin / port.ratePerMin
        if (limit.kind !== 'max') lo = bound
        if (limit.kind !== 'min') up = bound
      }
      const count = input.counts?.[node.id]
      if (count) up = Math.min(up, count * clockOf(machineOf(r), clockFor(node.id)))
      runs.push({ node, recipe: r, col: runColumn(node.id, r, lo, up, 1) })
    } else if (node.kind === 'supply') {
      const col = column([[node.id, 1]], node.ratePerMin ?? Infinity)
      if (node.ratePerMin === undefined) cost.supply.set(col, 1)
      else if (node.ratePerMin > 0) cost.have.set(col, 1 / node.ratePerMin)
      ends.push({ node, col })
    } else if (node.kind === 'product' || node.kind === 'sink') {
      const target = node.kind === 'product' ? node.ratePerMin : undefined
      const col = column([[node.id, -1]], target ?? Infinity)
      if (target !== undefined) cost.targets.set(col, -1)
      ends.push({ node, col })
    } else row(node.id) // a splitter or merger: in = out
  }
  const links = new Map<string, number>()
  const linkCols = hand.links.flatMap((l) => {
    const from = portOf(l.from, 'out', l.itemId)
    const to = portOf(l.to, 'in', l.itemId)
    if (!from || !to || l.from === l.to || links.has(linkId(l))) return []
    links.set(linkId(l), 0)
    const col = column([
      [from, -1],
      [to, 1],
    ])
    cost.flow.set(col, 1)
    return [{ link: l, col }]
  })

  const n = columns.length
  const dense = (m: Map<number, number>) => Array.from({ length: n }, (_, c) => m.get(c) ?? 0)
  const zeros = new Array<number>(rows.size).fill(0)
  const lp = { columns, lower, upper, rowLower: zeros, rowUpper: zeros }
  const round = (v: number | undefined) => Math.round((v ?? 0) * 1e9) / 1e9
  const fail = (status: number) =>
    new Error(
      status === INFEASIBLE
        ? 'The limits on cards leave no way to balance the chain: loosen or remove one'
        : `Balancing the chain failed (HiGHS status ${status})`,
    )
  const best = (m: Map<number, number>) => {
    const r = solveLp(highs, lp, dense(m))
    if (r.status !== OPTIMAL) throw fail(r.status)
    return (c: number) => round(r.x[c])
  }
  let x: Float64Array = new Float64Array()
  if (n) {
    // 1. Least shortfall: product targets, then recipe inputs. Each keeps exactly what it
    //    got: a sum kept within a tolerance would let the next steps shave a met target.
    if (cost.targets.size) {
      const got = best(cost.targets)
      for (const c of cost.targets.keys()) lower[c] = Math.min(upper[c] ?? Infinity, got(c))
    }
    if (cost.short.size) {
      const got = best(cost.short)
      for (const c of cost.short.keys()) upper[c] = Math.max(0, got(c))
    }
    // 2. Least supply to get, then of what you have (capped), so that goes first; fewest
    //    machines; what can go somewhere goes there; no flow running in circles
    const objectives = [cost.supply, cost.have, cost.machines, cost.excess]
      .filter((m) => m.size)
      .concat([cost.flow])
      .map(dense)
    const solved = lexMin(highs, lp, objectives)
    if (solved.status !== OPTIMAL) throw fail(solved.status)
    x = solved.x
  }
  const value = (c: number) => {
    const v = round(x[c])
    return v > SHOWN ? v : 0
  }

  for (const { link, col } of linkCols) links.set(linkId(link), value(col))
  const through = new Map(ends.map(({ node, col }) => [node.id, value(col)]))
  for (const k of kept) {
    if (k.node.kind === 'splitter' || k.node.kind === 'merger') {
      const id = k.node.id
      const sum = linkCols.reduce((s, { link, col }) => s + (link.to === id ? value(col) : 0), 0)
      through.set(id, sum)
    }
  }
  const short = new Map<string, Flow[]>()
  const missing = (id: string, itemId: string, ratePerMin: number) => {
    if (ratePerMin > SHOWN) short.set(id, [...(short.get(id) ?? []), { itemId, ratePerMin }])
  }
  for (const s of shortCols) missing(s.id, s.itemId, value(s.col))
  const flows = (kind: ItemKind, pick: (node: HandNode & { kind: ItemKind }) => boolean) =>
    merge(
      ends
        .filter(({ node }) => node.kind === kind && pick(node))
        .map(({ node, col }) => ({ itemId: node.itemId, ratePerMin: value(col) })),
    ).filter((f) => f.ratePerMin > 0)
  for (const { node, col } of ends) {
    if (node.kind === 'product' && node.ratePerMin !== undefined)
      missing(node.id, node.itemId, node.ratePerMin - value(col))
  }
  const rated = (node: HandNode & { kind: ItemKind }) => node.ratePerMin !== undefined
  return {
    runs: runs.map(({ node, recipe, col }): RecipeRun => {
      const machines = value(col)
      const sloops = input.sloops?.[node.id] ?? 0
      const machine = machineOf(recipe)
      const build = buildOf(machines, machine, clockFor(node.id), sloops, input.counts?.[node.id])
      return { key: node.id, recipe, machines, build }
    }),
    products: flows('product', rated),
    supply: flows('supply', (node) => !rated(node)),
    used: flows('supply', rated),
    byproducts: merge([
      ...flows('product', (node) => !rated(node)),
      ...excessCols.map(({ itemId, col }) => ({ itemId, ratePerMin: value(col) })),
    ]).filter((f) => f.ratePerMin > 0),
    embeds: embeds.map(({ node, solved, col }): EmbedRun => ({
      ...solved,
      key: node.id,
      copies: value(col),
    })),
    links,
    through,
    short,
    sunk: flows('sink', () => true),
    lost: hand.nodes.length - kept.length,
  }
}
