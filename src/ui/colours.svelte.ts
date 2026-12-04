import { SvelteMap } from 'svelte/reactivity'
import { css, iconColour, idColour } from '../core/colour'
import { app } from '../state.svelte'

// each icon's colour by its object URL, read once from its pixels at 32 × 32
const colours = new SvelteMap<string, string>()
const reading = new Set<string>()

async function read(url: string) {
  const blob = await (await fetch(url)).blob()
  const bitmap = await createImageBitmap(blob, { resizeWidth: 32, resizeHeight: 32 })
  const pixels = new OffscreenCanvas(32, 32).getContext('2d')
  pixels?.drawImage(bitmap, 0, 0)
  const data = pixels?.getImageData(0, 0, 32, 32).data
  return data ? iconColour(data) : null
}

/**
 * An item's colour on belts, pipes and lines: from its icon, or from its id without one.
 * Null while its icon is being read: the line keeps its plain colour until then.
 */
export function itemColour(itemId: string): string | null {
  const item = app.current?.index.items.get(itemId)
  const url = item?.icon ? app.current?.iconUrls.get(item.icon) : undefined
  if (!url) return css(idColour(itemId))
  const known = colours.get(url)
  if (known) return known
  if (!reading.has(url)) {
    reading.add(url)
    const fallback = css(idColour(itemId))
    read(url).then(
      (c) => colours.set(url, c ? css(c) : fallback),
      () => colours.set(url, fallback),
    )
  }
  return null
}
