import type { Lines } from '../core/graph'
import type { Flow, Form, Item, Unlock } from '../core/pack'
import type { Plan } from '../core/planner'
import type { Totals } from '../core/totals'

const number = new Intl.NumberFormat('en', { maximumFractionDigits: 2 })

export const rate = (perMin: number, form: Form | undefined) =>
  form === 'power' ? power(perMin) : `${number.format(perMin)}${form === 'solid' ? '' : ' m³'}/min`

export const seconds = (sec: number) => `${number.format(sec)} s`

export const percent = (fraction: number) => `${number.format(fraction * 100)} %`

export const power = (mw: number) => `${number.format(mw)} MW`

export const recipes = (n: number) => `${n} recipe${n === 1 ? '' : 's'}`

/** " · 2× Mk.3" to follow a rate; belt or pipe shows in the rate's unit (m³ flows run in pipes). */
export const linesLabel = (l: Lines | null) =>
  l ? ` · ${l.count > 1 ? `${l.count}× ` : ''}Mk.${l.mk}` : ''

export const metres = (cm: number) => `${number.format(cm / 100)} m`

export const copyCount = (n: number) => number.format(n)

export const copies = (n: number) => `${copyCount(n)} ${n === 1 ? 'copy' : 'copies'}`

/** The number of copies typed into a field, whole and at least 1; null, and the field emptied, for none. */
export function wholeCopies(field: { value: string; valueAsNumber: number }): number | null {
  const n = Math.round(field.valueAsNumber)
  const whole = Number.isFinite(n) ? Math.max(1, n) : null
  // typed 0 when it is 1 already changes nothing, so the field would keep the 0
  field.value = whole === null ? '' : String(whole)
  return whole
}

const UNLOCK_LABELS = { research: 'MAM', alternate: 'Alt', shop: 'Shop', event: 'Event' } as const

export const unlockLabel = (u: Unlock) =>
  u.kind === 'milestone' ? `T${u.tier}` : UNLOCK_LABELS[u.kind]

/** A solved plan as plain text to paste anywhere: products, buildings, build cost, supply, power. */
export function shoppingList(
  name: string,
  plan: Pick<Plan, 'products' | 'supply'>,
  sum: Totals,
  item: (id: string) => Pick<Item, 'name' | 'form'> | undefined,
  machine: (id: string) => string,
) {
  const flows = (fs: Flow[]) =>
    fs.map((f) => {
      const it = item(f.itemId)
      return `${it?.name ?? f.itemId}: ${rate(f.ratePerMin, it?.form)}`
    })
  const section = (title: string, lines: string[]) =>
    lines.length ? [title, ...lines.map((l) => `- ${l}`)].join('\n') : ''
  const buildings = sum.buildings.reduce((n, b) => n + b.count, 0)
  const sections = [
    name,
    section('Products', flows(plan.products)),
    section(
      `Buildings (${number.format(buildings)})`,
      sum.buildings.map((b) => `${machine(b.machineId)}: ${number.format(b.count)}`),
    ),
    section(
      'Build cost',
      sum.cost.map((c) => `${item(c.itemId)?.name ?? c.itemId}: ${number.format(c.amount)}`),
    ),
    section('To supply', flows(plan.supply)),
    section('Power', [
      `Drawn: ${power(sum.drawMW)}`,
      ...(sum.madeMW ? [`Made: ${power(sum.madeMW)}`] : []),
      ...(sum.shards ? [`Power shards: ${sum.shards}`] : []),
      ...(sum.sloops ? [`Somersloops: ${sum.sloops}`] : []),
    ]),
  ]
  return `${sections.filter(Boolean).join('\n\n')}\n`
}
