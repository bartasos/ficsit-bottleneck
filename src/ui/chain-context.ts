import { createContext } from 'svelte'

export type Box = { x: number; y: number; width: number; height: number }
/** An open module window: where it floats over the canvas (px), and its stacking order. */
export type Win = Box & { id: string; z: number }

export type ChainActions = {
  rate: (recipeId: string, rate: number) => void
  /** Fills or empties the somersloop slots of a recipe's buildings. */
  amplify: (recipeId: string) => void
  /** Opens or closes the module's window. */
  toggle: (moduleId: string) => void
  rename: (moduleId: string, name: string) => void
  dissolve: (moduleId: string) => void
  /** Moves recipe nodes into a module, a `'new'` one, or out of every module (null). */
  assign: (nodeIds: string[], target: string | null) => void
  /** Keeps where a window was moved or resized to. */
  place: (moduleId: string, box: Box) => void
  /** Brings a window to the front. */
  raise: (moduleId: string) => void
  closeAll: () => void
  reset: () => void
}

export type ChainView = {
  readonly actions: ChainActions
  readonly open: ReadonlySet<string>
  /** Recipe ids that new game data changed since the plan was last open. */
  readonly changed: ReadonlySet<string>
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
