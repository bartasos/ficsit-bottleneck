import type { Form, Unlock } from '../core/pack'

const number = new Intl.NumberFormat('en', { maximumFractionDigits: 2 })

export const rate = (perMin: number, form: Form | undefined) =>
  form === 'power' ? power(perMin) : `${number.format(perMin)}${form === 'solid' ? '' : ' m³'}/min`

export const seconds = (sec: number) => `${number.format(sec)} s`

export const percent = (fraction: number) => `${number.format(fraction * 100)} %`

export const power = (mw: number) => `${number.format(mw)} MW`

export const recipes = (n: number) => `${n} recipe${n === 1 ? '' : 's'}`

const UNLOCK_LABELS = { research: 'MAM', alternate: 'Alt', shop: 'Shop', event: 'Event' } as const

export const unlockLabel = (u: Unlock) =>
  u.kind === 'milestone' ? `T${u.tier}` : UNLOCK_LABELS[u.kind]
