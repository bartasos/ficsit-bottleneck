import { describe, expect, it } from 'vitest'
import { readPresence } from './presence'

describe('readPresence', () => {
  const presence = {
    name: 'Ada',
    color: 3,
    cursor: { canvas: 'chain', x: 10.5, y: -4 },
    selected: { canvas: 'chain', ids: ['recipe:Press'] },
  }

  it('takes presence as sent', () => {
    expect(readPresence(presence)).toEqual(presence)
    expect(readPresence({ ...presence, cursor: null, selected: null, extra: 1 })).toEqual({
      ...presence,
      cursor: null,
      selected: null,
    })
  })

  it('refuses what is not presence', () => {
    expect(readPresence({ ...presence, color: 8 })).toBeNull()
    expect(readPresence({ ...presence, name: 'x'.repeat(41) })).toBeNull()
    expect(readPresence({ ...presence, cursor: { canvas: 'chain', x: 'left', y: 0 } })).toBeNull()
    expect(readPresence('hello')).toBeNull()
  })
})
