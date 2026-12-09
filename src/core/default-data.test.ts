import { expect, test } from 'vitest'
import { defaultParts, readDefaultParts } from './default-data'
import { PACK_SCHEMA_VERSION, type DataPack } from './pack'

const pack = {
  schemaVersion: PACK_SCHEMA_VERSION,
  source: { format: 'kdata', formatVersion: 2, dataVersion: 'v1' },
  mods: ['FactoryGame', 'SatisfactoryPlus'],
  machines: [{ icon: null }],
  items: [{ icon: '/Game/UI/Icon_256' }, { icon: '/Game/UI/Icon_256' }, { icon: '/Game/Gone' }],
} as unknown as DataPack
const icons = new Map([['/Game/UI/Icon_256', new Uint8Array([1, 2, 3])]])

test('a pack and its icons come back from their parts', () => {
  const { meta, parts, art } = defaultParts(pack, icons)
  expect(meta).toMatchObject({ id: 'v1', mods: pack.mods, parts: 1, art: 1 })
  expect(art).toEqual([...icons.values()])
  expect(meta.bytes).toBe(parts[0]?.length)
  // cut anywhere: the parts are joined before they are read
  const whole = parts[0] ?? new Uint8Array()
  const read = readDefaultParts([whole.subarray(0, 10), whole.subarray(10)])
  expect(read.pack).toEqual(pack)
  expect(read.icons).toEqual(icons)
})

test('refuses a pack of another schema and parts that are not a zip', () => {
  const { parts } = defaultParts({ ...pack, schemaVersion: PACK_SCHEMA_VERSION - 1 }, icons)
  expect(() => readDefaultParts(parts)).toThrow('another version of the app')
  expect(() => readDefaultParts([new Uint8Array([1, 2, 3])])).toThrow('try again')
})
