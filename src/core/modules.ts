import type { ChainGraph } from './graph'

/** Recipe nodes (by node id) shown together: one box when collapsed, a frame when open. */
export type Module = { id: string; name: string; nodeIds: string[] }

/** Smaller chains read fine without modules. */
const AUTO_FROM = 12
/** A line of fewer recipes joins the base materials. */
const MIN_LINE = 3

/**
 * Splits a chain into lines: a recipe that feeds only one line belongs to it (its
 * post-dominator on the way to the products). Recipes that make a product stay
 * loose; what feeds them splits into lines of at least MIN_LINE recipes, named
 * after what the line makes, and one "Base materials" module for the small,
 * shared rest. Chains under AUTO_FROM recipes get none.
 */
export function autoModules(graph: ChainGraph, itemName: (id: string) => string): Module[] {
  const recipes = graph.nodes.filter((n) => n.kind === 'recipe')
  if (recipes.length < AUTO_FROM) return []
  const EXIT = ''
  const ids = recipes.map((n) => n.id)
  const next = new Map(ids.map((id) => [id, new Set<string>()]))
  const final = new Set<string>()
  for (const e of graph.edges) {
    const out = next.get(e.source)
    if (!out) continue
    if (next.has(e.target)) out.add(e.target)
    else if (e.target.startsWith('product:')) (out.add(EXIT), final.add(e.source))
  }
  for (const out of next.values()) if (out.size === 0) out.add(EXIT) // feeds byproducts only

  // what every path from a recipe to the products passes through, itself included
  const pdom = new Map<string, Set<string>>(ids.map((id) => [id, new Set([...ids, EXIT])]))
  pdom.set(EXIT, new Set([EXIT]))
  for (let changed = true; changed;) {
    changed = false
    for (const id of ids) {
      const [first, ...rest] = [...(next.get(id) ?? [])].map(
        (s) => pdom.get(s) ?? new Set<string>(),
      )
      const common = new Set([...(first ?? [])].filter((x) => rest.every((s) => s.has(x))))
      common.add(id)
      if (common.size !== pdom.get(id)?.size) (pdom.set(id, common), (changed = true))
    }
  }
  // the nearest one is the one with the most post-dominators of its own
  const depth = (id: string) => pdom.get(id)?.size ?? 0
  const children = new Map<string, string[]>()
  for (const id of ids) {
    const parent = [...(pdom.get(id) ?? [])]
      .filter((x) => x !== id)
      .reduce((a, b) => (depth(b) > depth(a) ? b : a), EXIT)
    children.set(parent, [...(children.get(parent) ?? []), id])
  }
  const subtree = (id: string): string[] => [id, ...(children.get(id) ?? []).flatMap(subtree)]

  const heads = (children.get(EXIT) ?? []).flatMap((id) =>
    final.has(id) ? (children.get(id) ?? []) : [id],
  )
  const modules: Module[] = []
  const base: string[] = []
  for (const head of heads) {
    const nodeIds = subtree(head)
    if (nodeIds.length < MIN_LINE) {
      base.push(...nodeIds)
      continue
    }
    const main = recipes.find((n) => n.id === head)?.recipe.outputs[0]?.itemId
    modules.push({ id: `auto:${head}`, name: main ? itemName(main) : head, nodeIds })
  }
  if (base.length > 1) modules.push({ id: 'auto:base', name: 'Base materials', nodeIds: base })
  return modules
}

/**
 * Moves recipe nodes into `target`, an existing module or a new one, or out of
 * every module when it is null. Modules left empty are dropped.
 */
export function assign(modules: Module[], nodeIds: string[], target: Module | null): Module[] {
  const moving = new Set(nodeIds)
  const out = modules.map((m) => {
    const kept = m.nodeIds.filter((id) => !moving.has(id))
    return { ...m, nodeIds: m.id === target?.id ? [...kept, ...nodeIds] : kept }
  })
  if (target && !modules.some((m) => m.id === target.id)) out.push({ ...target, nodeIds })
  return out.filter((m) => m.nodeIds.length > 0)
}

/** The modules with only the recipe nodes `graph` still has; emptied ones dropped. */
export function inGraph(modules: Module[], graph: ChainGraph): Module[] {
  const ids = new Set(graph.nodes.filter((n) => n.kind === 'recipe').map((n) => n.id))
  return modules
    .map((m) => ({ ...m, nodeIds: m.nodeIds.filter((id) => ids.has(id)) }))
    .filter((m) => m.nodeIds.length > 0)
}
