import type { Form, Unlock } from '../core/pack'

const number = new Intl.NumberFormat('en', { maximumFractionDigits: 2 })

export const rate = (perMin: number, form: Form | undefined) =>
  `${number.format(perMin)}${form === 'solid' ? '' : ' m³'}/min`

export const seconds = (sec: number) => `${number.format(sec)} s`

export const percent = (fraction: number) => `${number.format(fraction * 100)} %`

export const unlockLabel = (u: Unlock) =>
  u.kind === 'milestone'
    ? `T${u.tier}`
    : u.kind === 'research'
      ? 'MAM'
      : u.kind === 'alternate'
        ? 'Alt'
        : 'Event'
