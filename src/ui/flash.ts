import type { Attachment } from 'svelte/attachments'
import { app } from '../state.svelte'

/**
 * Lights an element up in the colour of whoever just changed what it shows; `key` is
 * one of `changedKeys` (src/core/plans.ts). Runs again on every new change.
 */
export const flash =
  (key: string): Attachment<HTMLElement> =>
  (el) => {
    const f = app.flash
    if (!f?.keys.has(key)) return
    const color = `var(--person-${f.color})`
    el.animate([{ boxShadow: `0 0 0 2px ${color}` }, { boxShadow: '0 0 0 2px transparent' }], {
      duration: 2000,
      easing: 'ease-in',
    })
  }
