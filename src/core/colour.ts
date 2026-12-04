/** Item colours for belts, pipes and lines on the floor plan, read from the items' icons. */

/** Hue 0–360, saturation and lightness 0–1. */
export type Hsl = { h: number; s: number; l: number }

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

function toHsl(r: number, g: number, b: number): Hsl & { c: number } {
  const [R, G, B] = [r / 255, g / 255, b / 255]
  const max = Math.max(R, G, B)
  const min = Math.min(R, G, B)
  const c = max - min
  const l = (max + min) / 2
  const s = c === 0 ? 0 : c / (1 - Math.abs(2 * l - 1))
  const h =
    c === 0
      ? 0
      : max === R
        ? 60 * (((G - B) / c + 6) % 6)
        : max === G
          ? 60 * ((B - R) / c + 2)
          : 60 * ((R - G) / c + 4)
  return { h, s, l, c }
}

const hue = (x: number, y: number) => ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360

/**
 * A square icon's colour from its RGBA pixels, lifted to show on a dark canvas: the hue its
 * most vivid pixels share (each weighs its chroma, so shading and highlights count little),
 * or for a grey icon a grey as light as it and faintly tinted as it is. Pixels count less
 * the further from the middle: an SF+ fluid's icon is a tube of it between copper caps.
 * Null when no pixel is opaque.
 */
export function iconColour(rgba: ArrayLike<number>): Hsl | null {
  // 10° buckets; a bucket adds up its pixels' weight, their hue as a vector, s and l
  const buckets = Array.from({ length: 36 }, () => ({ w: 0, x: 0, y: 0, s: 0, l: 0 }))
  const side = Math.sqrt(rgba.length / 4)
  const half = side / 2
  let n = 0
  let light = 0
  let chroma = 0
  for (let i = 0; i + 3 < rgba.length; i += 4) {
    if ((rgba[i + 3] ?? 0) < 128) continue
    const x = ((i / 4) % side) - half + 0.5
    const y = Math.floor(i / 4 / side) - half + 0.5
    const near = 1 - (x * x + y * y) / (half * half)
    if (near <= 0) continue
    const p = toHsl(rgba[i] ?? 0, rgba[i + 1] ?? 0, rgba[i + 2] ?? 0)
    n += near
    light += near * p.l
    chroma += near * p.c
    const b = buckets[Math.floor(p.h / 10) % 36]
    if (!b) continue
    const w = near * p.c
    const a = (p.h * Math.PI) / 180
    b.w += w
    b.x += w * Math.cos(a)
    b.y += w * Math.sin(a)
    b.s += w * p.s
    b.l += w * p.l
  }
  if (!n) return null
  if (chroma / n < 0.08) {
    const tint = buckets.reduce((t, b) => ({ x: t.x + b.x, y: t.y + b.y }), { x: 0, y: 0 })
    return {
      h: hue(tint.x, tint.y),
      s: Math.min(0.2, (3 * chroma) / n),
      l: clamp(0.42 + (0.5 * light) / n, 0.45, 0.85),
    }
  }
  // the busiest three neighbouring buckets
  const around = (i: number) => [35, 0, 1].map((d) => buckets[(i + d) % 36] ?? buckets[0])
  let best = 0
  let most = -1
  buckets.forEach((_, i) => {
    const w = around(i).reduce((sum, b) => sum + (b?.w ?? 0), 0)
    if (w > most) [best, most] = [i, w]
  })
  const sum = around(best).reduce(
    (t, b) => ({
      x: t.x + (b?.x ?? 0),
      y: t.y + (b?.y ?? 0),
      s: t.s + (b?.s ?? 0),
      l: t.l + (b?.l ?? 0),
    }),
    { x: 0, y: 0, s: 0, l: 0 },
  )
  return {
    h: hue(sum.x, sum.y),
    s: clamp(sum.s / most, 0.45, 0.95),
    l: clamp(0.45 + (0.6 * sum.l) / most, 0.55, 0.8),
  }
}

/** A colour for an item without an icon, from its id. */
export function idColour(id: string): Hsl {
  let hash = 0
  for (const ch of id) hash = (hash * 31 + (ch.codePointAt(0) ?? 0)) >>> 0
  return { h: hash % 360, s: 0.55, l: 0.65 }
}

export const css = ({ h, s, l }: Hsl) =>
  `hsl(${Math.round(h)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%)`
