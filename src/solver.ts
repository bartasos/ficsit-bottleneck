import type { Highs } from 'highs'
import wasmUrl from 'highs/runtime?url'

let loading: Promise<Highs> | undefined

/** The HiGHS LP solver, loaded once on first use, in its own chunk. */
export const loadSolver = () =>
  (loading ??= import('highs').then(({ default: load }) => load({ locateFile: () => wasmUrl })))
