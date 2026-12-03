import type { Highs } from 'highs'

/**
 * A linear program in sparse columns: `columns[c]` maps a row to its coefficient.
 * Columns are bounded by `lower` and `upper`, rows by `rowLower` and `rowUpper`.
 */
export type Lp = {
  columns: Map<number, number>[]
  lower: number[]
  upper: number[]
  rowLower: number[]
  rowUpper: number[]
}

/** HiGHS model status; `x` and `value` are set only when it is OPTIMAL. */
export type Solution = { status: number; value: number; x: Float64Array }

export const OPTIMAL = 7
export const INFEASIBLE = 8

/** Below this (per min, or machines) a value is solver tolerance, not a flow. */
export const SHOWN = 1e-3

/** Room for solver tolerance when a found optimum becomes a constraint. */
export const loosen = (v: number) => v + 1e-6 * Math.max(1, Math.abs(v))

/** Solves `lp` for the objective `cost`, one coefficient per column. */
export function solveLp(highs: Highs, lp: Lp, cost: number[], maximize = false): Solution {
  const numRows = lp.rowLower.length
  const numCols = lp.columns.length
  const starts = [0]
  const indices: number[] = []
  const values: number[] = []
  for (const entries of lp.columns) {
    entries.forEach((v, r) => {
      if (v) (indices.push(r), values.push(v))
    })
    starts.push(indices.length)
  }
  const sense = highs.constants.objectiveSense
  return highs.withModel(
    {
      numCols,
      numRows,
      sense: maximize ? sense.maximize : sense.minimize,
      colCost: cost,
      colLower: lp.lower,
      colUpper: lp.upper,
      rowLower: lp.rowLower,
      rowUpper: lp.rowUpper,
      matrix: {
        format: 'csc',
        numRows,
        numCols,
        starts: Int32Array.from(starts),
        indices: Int32Array.from(indices),
        values: Float64Array.from(values),
      },
    },
    (model) => {
      model.options.set({ output_flag: false })
      model.run()
      const status = model.getModelStatus() as number
      return status === OPTIMAL
        ? { status, value: model.getObjectiveValue(), x: model.getSolution().colValue }
        : { status, value: NaN, x: new Float64Array() }
    },
  )
}

/** `lp` with one more row: the columns weighted by `coefs` add up to at most `upper`. */
export const capped = (lp: Lp, coefs: ReadonlyMap<number, number>, upper: number): Lp => {
  const r = lp.rowLower.length
  return {
    ...lp,
    columns: lp.columns.map((entries, c) => {
      const v = coefs.get(c)
      return v ? new Map(entries).set(r, v) : entries
    }),
    rowLower: [...lp.rowLower, -Infinity],
    rowUpper: [...lp.rowUpper, upper],
  }
}

export const sparse = (cost: number[]) => new Map(cost.flatMap((v, c) => (v ? [[c, v]] : [])))

/**
 * Minimizes each objective in turn, keeping the earlier ones at their optimum. Stops
 * at the first that isn't optimal and gives its status; `values` are the optima.
 */
export function lexMin(highs: Highs, lp: Lp, objectives: number[][]) {
  let kept = lp
  const values: number[] = []
  let x: Float64Array = new Float64Array()
  for (const cost of objectives) {
    const r = solveLp(highs, kept, cost)
    if (r.status !== OPTIMAL) return { status: r.status, values, x }
    values.push(r.value)
    kept = capped(kept, sparse(cost), loosen(r.value))
    x = r.x
  }
  return { status: OPTIMAL, values, x }
}
