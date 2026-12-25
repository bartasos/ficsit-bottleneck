import { createContext } from 'svelte'
import type { ChainNode } from '../core/graph'
import type { HandNode } from '../core/hand'
import type { Limit, PlanInput } from '../core/planner'

export type Box = { x: number; y: number; width: number; height: number }
/** An open window, a module's or an embedded plan's: where it floats over the canvas (px), and its stacking order. */
export type Win = Box & { id: string; z: number }
type At = { x: number; y: number }

/** Recipes, modules and plans are cards; the rest are small one-item nodes. */
export const card = (n: ChainNode) =>
  n.kind === 'recipe' || n.kind === 'module' || n.kind === 'plan'

/** A node's size on the canvas; must match the card CSS in nodes/: borders 2, header 60, labels 26, 54 per port row, footer 40. */
export const size = (n: ChainNode) =>
  card(n)
    ? { width: 440, height: 128 + 54 * Math.max(n.inputs.length, n.outputs.length) }
    : { width: 260, height: 60 }

/**
 * What the canvas asks of the plan. Recipe settings take its `key` (RecipeRun): the
 * recipe id, or the node id in a hand-drawn chain. Hand-drawn nodes and links go by
 * their canvas ids.
 */
export type ChainActions = {
  rate: (key: string, rate: number) => void
  /** Somersloops in each of a recipe's buildings. */
  sloops: (key: string, sloops: number) => void
  lock: (recipeId: string, on: boolean) => void
  /** Opens the comparison of the recipes that make an item. */
  compare: (itemId: string) => void
  /** A recipe's own max clock; null: the plan's. */
  clock: (key: string, clock: number | null) => void
  limit: (key: string, limit: Limit | null) => void
  /** How many buildings a recipe has; null: as many as needed. */
  count: (key: string, count: number | null) => void
  /** Exactly how many copies of an embedded plan run, by its `key` (EmbedRun); null: as many as needed. */
  copies: (key: string, copies: number | null) => void
  /** Shows a recipe's settings in the side panel; null closes them. */
  inspect: (key: string | null) => void
  /** Opens or closes a window: a module's, by its id, or an embedded plan's (`windowOf`). */
  toggle: (windowId: string) => void
  rename: (moduleId: string, name: string) => void
  dissolve: (moduleId: string) => void
  /** Moves recipe nodes into a module, a `'new'` one, or out of every module (null). */
  assign: (nodeIds: string[], target: string | null) => void
  /** Keeps where a window was moved or resized to. */
  place: (windowId: string, box: Box) => void
  /** Brings a window to the front. */
  raise: (windowId: string) => void
  closeAll: () => void
  reset: () => void
  /** Freezes the solved chain into a hand-drawn one. */
  draw: () => void
  /** Drops the hand-drawn chain: the solver builds it again. */
  undraw: () => void
  /** Adds a recipe or a saved plan (by id) or a node of an item, top left at `at`; freezes the solved chain first. */
  add: (kind: HandNode['kind'], ref: string, at: At) => void
  connect: (from: string, to: string, itemId: string) => void
  /** Deletes nodes, with their links, and links (by edge id). */
  remove: (nodeIds: string[], linkIds: string[]) => void
  move: (moved: [string, At][]) => void
  copy: (nodeIds: string[]) => void
  /** Pastes what was copied, a little apart; gives the new nodes' ids. */
  paste: () => string[]
  /** A hand-drawn supply's cap or product's target; null: none. */
  target: (nodeId: string, rate: number | null) => void
}

export type ChainView = {
  readonly actions: ChainActions
  /** The plan's input, for what the cards show of their settings. */
  readonly input: PlanInput
  readonly open: ReadonlySet<string>
  /** Recipe ids that new game data changed since the plan was last open. */
  readonly changed: ReadonlySet<string>
  /** The chain is drawn by hand: nodes and links are edited on the canvas. */
  readonly hand: boolean
  /** The chain inside an embedded plan: shown, not edited. */
  readonly readonly: boolean
  /** The window a plan card of this canvas opens. */
  readonly windowOf: (nodeId: string) => string
}
export const [getChain, setChain] = createContext<ChainView>()

/**
 * Per canvas: what the selected node feeds and is fed by (null when nothing is
 * traced), and the nodes others in a shared plan have selected, by signature colour.
 */
export type Trace = {
  readonly related: ReadonlySet<string> | null
  readonly peers: ReadonlyMap<string, number>
}
export const [getTrace, setTrace] = createContext<Trace>()
