/** Expands one Oodle-compressed block to exactly `rawLength` bytes. */
export type Decompress = (src: Uint8Array, rawLength: number) => Uint8Array

type Kraken = {
  memory: WebAssembly.Memory
  alloc: (len: number) => number
  dealloc: (ptr: number, len: number) => void
  decompress: (src: number, srcLen: number, dst: number, dstLen: number) => number
}

/** Instantiates the Kraken decoder from the bytes of `kraken.wasm` (built from `tools/kraken-wasm`). */
export async function loadKraken(wasm: BufferSource): Promise<Decompress> {
  const { instance } = await WebAssembly.instantiate(wasm)
  const k = instance.exports as unknown as Kraken
  return (src, rawLength) => {
    const from = k.alloc(src.length)
    const to = k.alloc(rawLength)
    try {
      new Uint8Array(k.memory.buffer, from, src.length).set(src)
      const n = k.decompress(from, src.length, to, rawLength)
      if (n !== rawLength) {
        throw new Error(`Oodle block of ${src.length} bytes did not expand to ${rawLength} bytes`)
      }
      // a fresh view: decompressing may have grown the memory and replaced its buffer
      return new Uint8Array(k.memory.buffer, to, rawLength).slice()
    } finally {
      k.dealloc(from, src.length)
      k.dealloc(to, rawLength)
    }
  }
}
