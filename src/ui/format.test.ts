import { describe, expect, it } from 'vitest'
import type { Item } from '../core/pack'
import type { Totals } from '../core/totals'
import { shoppingList } from './format'

const items = new Map<string, Pick<Item, 'name' | 'form'>>([
  ['rotor', { name: 'Rotor', form: 'solid' }],
  ['water', { name: 'Water', form: 'liquid' }],
  ['plate', { name: 'Iron Plate', form: 'solid' }],
])
const sum: Totals = {
  buildings: [
    { machineId: 'assembler', count: 12 },
    { machineId: 'smelter', count: 3 },
  ],
  cost: [{ itemId: 'plate', amount: 1250 }],
  drawMW: 1234.5,
  madeMW: 0,
  shards: 0,
  sloops: 0,
  unlocks: [],
}
const list = (s: Totals, supply = [{ itemId: 'water', ratePerMin: 45 }]) =>
  shoppingList(
    'Rotors',
    { products: [{ itemId: 'rotor', ratePerMin: 7.5 }], supply },
    s,
    (id) => items.get(id),
    (id) => id.charAt(0).toUpperCase() + id.slice(1),
  )

describe('shoppingList', () => {
  it('lists products, buildings, cost, supply and power', () => {
    expect(list(sum)).toBe(
      [
        'Rotors',
        '',
        'Products',
        '- Rotor: 7.5/min',
        '',
        'Buildings (15)',
        '- Assembler: 12',
        '- Smelter: 3',
        '',
        'Build cost',
        '- Iron Plate: 1,250',
        '',
        'To supply',
        '- Water: 45 m³/min',
        '',
        'Power',
        '- Drawn: 1,234.5 MW',
        '',
      ].join('\n'),
    )
  })

  it('leaves out what is empty, adds power made, shards and somersloops when any', () => {
    const text = list({ ...sum, cost: [], madeMW: 300, shards: 4, sloops: 2 }, [])
    expect(text).not.toContain('Build cost')
    expect(text).not.toContain('To supply')
    expect(text).toContain('- Made: 300 MW\n- Power shards: 4\n- Somersloops: 2\n')
  })
})
