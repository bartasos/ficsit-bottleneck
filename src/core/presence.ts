import * as v from 'valibot'

/** How many signature colours there are: `--person-0` … `--person-7` in app.css. */
export const COLORS = 8

/**
 * What one person in a shared plan shows the others, live and never stored. Canvas
 * positions are in that canvas's own coordinates, so they land on the same spot
 * whatever each person's zoom; `canvas` is `chain` or the id of a module's window.
 */
export type Presence = {
  name: string
  /** Index of the signature colour. */
  color: number
  cursor: { canvas: string; x: number; y: number } | null
  /** Node ids selected (or traced) on one canvas. */
  selected: { canvas: string; ids: string[] } | null
}

const Num = v.pipe(v.number(), v.finite())
const Canvas = v.pipe(v.string(), v.maxLength(200))
const PresenceFields = v.object({
  name: v.pipe(v.string(), v.trim(), v.maxLength(40)),
  color: v.pipe(v.number(), v.integer(), v.minValue(0), v.maxValue(COLORS - 1)),
  cursor: v.nullable(v.object({ canvas: Canvas, x: Num, y: Num })),
  selected: v.nullable(
    v.object({
      canvas: Canvas,
      ids: v.pipe(v.array(v.pipe(v.string(), v.maxLength(300))), v.maxLength(500)),
    }),
  ),
})

/** Checks what someone else sent; null when it is not presence. */
export function readPresence(value: unknown): Presence | null {
  const presence = v.safeParse(PresenceFields, value)
  return presence.success ? presence.output : null
}
