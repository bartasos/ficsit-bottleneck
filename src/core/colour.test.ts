import { describe, expect, it } from 'vitest'
import { css, iconColour, idColour } from './colour'

/** `n` pixels of one RGBA colour. */
const pixels = (n: number, rgba: number[]) => Array.from({ length: n }, () => rgba).flat()
const ORANGE = [200, 100, 20, 255]
const BLUE = [30, 80, 230, 255]

describe('item colours from icons', () => {
  it('takes the hue of a coloured icon, lifted for a dark canvas', () => {
    const c = iconColour(pixels(16, ORANGE))
    expect(c?.h).toBeCloseTo(27, 0)
    expect(c?.l).toBeGreaterThanOrEqual(0.55)
    expect(c?.s).toBeGreaterThanOrEqual(0.45)
  })

  it('lets the vivid pixels decide over grey shading', () => {
    // 4 × 4, blue in the middle four
    const grey = [150, 150, 150, 255]
    const row = (middle: number[]) => [...grey, ...middle, ...middle, ...grey]
    const c = iconColour([...row(grey), ...row(BLUE), ...row(BLUE), ...row(grey)])
    expect(c?.h).toBeGreaterThan(215)
    expect(c?.h).toBeLessThan(235)
  })

  it('goes by the middle of the icon: a pale fluid between vivid caps', () => {
    // 8 × 8: two rows of orange cap top and bottom, a pale blue fluid between
    const cap = pixels(16, ORANGE)
    expect(iconColour([...cap, ...pixels(32, [100, 150, 220, 255]), ...cap])?.h).toBeCloseTo(215, 0)
  })

  it('keeps a grey icon grey, as light as it is and faintly tinted as it is', () => {
    const black = iconColour(pixels(16, [20, 20, 22, 255]))
    expect(black?.l).toBeGreaterThanOrEqual(0.45)
    expect(black?.s).toBeLessThan(0.05)
    expect(iconColour(pixels(16, [190, 190, 190, 255]))?.l).toBeCloseTo(0.79, 2)
    const steel = iconColour(pixels(16, [120, 125, 135, 255]))
    expect(steel?.h).toBeCloseTo(220, 0)
    expect(steel?.s).toBeLessThanOrEqual(0.2)
  })

  it('passes over transparent pixels', () => {
    const icon = pixels(16, [255, 0, 0, 0])
    expect(iconColour(icon)).toBeNull()
    icon.splice(5 * 4, 4, 20, 200, 40, 255)
    expect(iconColour(icon)?.h).toBeCloseTo(126.7, 1)
  })

  it('gives an item without an icon the same colour every time', () => {
    expect(css(idColour('Desc_Water_C'))).toBe(css(idColour('Desc_Water_C')))
    expect(css({ h: 27.4, s: 0.8, l: 0.6 })).toBe('hsl(27 80% 60%)')
  })
})
