import loadHighs, { type Highs } from 'highs'
import wasmUrl from 'highs/runtime?url'

let loading: Promise<Highs> | undefined

/** The HiGHS LP solver, loaded once on first use. */
export const loadSolver = () => (loading ??= loadHighs({ locateFile: () => wasmUrl }))
