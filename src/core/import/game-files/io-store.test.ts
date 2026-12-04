import { expect, test } from 'vitest'
import { packageName, readChunk, type Container } from './io-store'

test('reads a chunk across blocks, stored and compressed', async () => {
  // blocks of 4 raw bytes: "abcd" stored, "efgh" compressed to 2 bytes, "ij" stored
  const cas = new Uint8Array(
    [...'abcd'].map((c) => c.charCodeAt(0)).concat([0xee, 0xff], [0x69, 0x6a]),
  )
  const c: Container = {
    name: 'test.utoc',
    chunkIds: new Uint8Array(12),
    offsets: [2],
    lengths: [7],
    blockSize: 4,
    blocks: [
      { offset: 0, compressed: 4, raw: 4, method: 0 },
      { offset: 4, compressed: 2, raw: 4, method: 1 },
      { offset: 6, compressed: 2, raw: 2, method: 0 },
    ],
    methods: ['Oodle'],
    cas: { path: 'test.ucas', size: cas.length, read: async (o, n) => cas.slice(o, o + n) },
    files: new Map(),
  }
  const decompress = (src: Uint8Array, raw: number) => {
    expect([...src, raw]).toEqual([0xee, 0xff, 4])
    return new Uint8Array([...'efgh'].map((ch) => ch.charCodeAt(0)))
  }
  const chunk = await readChunk(c, 0, decompress)
  expect(new TextDecoder().decode(chunk)).toBe('cdefghi')
})

test('maps container paths to package names', () => {
  expect(packageName('FactoryGame/Content/FactoryGame/Buildable/Build_X.uasset')).toBe(
    '/Game/FactoryGame/Buildable/Build_X',
  )
  expect(packageName('FactoryGame/Mods/KLib/Content/Assets/Build_Y.uasset')).toBe(
    '/KLib/Assets/Build_Y',
  )
  expect(packageName('FactoryGame/Mods/GameFeatures/Some/Content/Build_Z.umap')).toBe(
    '/Some/Build_Z',
  )
  expect(packageName('FactoryGame/Content/Paks/global.utoc')).toBeNull()
})
