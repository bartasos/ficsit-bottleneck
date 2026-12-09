/** Reads Unreal's little-endian binary layouts from a byte array, moving `pos` along. */
export class Bytes {
  readonly data: Uint8Array
  pos: number
  private readonly view: DataView

  constructor(data: Uint8Array, pos = 0) {
    this.data = data
    this.view = new DataView(data.buffer, data.byteOffset, data.byteLength)
    this.pos = pos
  }

  /** Moves past `n` bytes and returns where they start. */
  skip(n: number): number {
    const at = this.pos
    if (n < 0 || at + n > this.data.length) {
      throw new Error(`Read of ${n} bytes at ${at} runs past the end (${this.data.length})`)
    }
    this.pos += n
    return at
  }

  u8 = () => this.view.getUint8(this.skip(1))
  u16 = () => this.view.getUint16(this.skip(2), true)
  u32 = () => this.view.getUint32(this.skip(4), true)
  i32 = () => this.view.getInt32(this.skip(4), true)
  u64 = () => this.view.getBigUint64(this.skip(8), true)
  f32 = () => this.view.getFloat32(this.skip(4), true)
  f64 = () => this.view.getFloat64(this.skip(8), true)

  bytes(n: number): Uint8Array {
    const at = this.skip(n)
    return this.data.subarray(at, at + n)
  }

  /** An `FString`: length with its terminator, negative for UTF-16. */
  string(): string {
    const len = this.i32()
    if (len === 0) return ''
    if (len > 0) return LATIN1.decode(this.bytes(len)).slice(0, -1)
    return UTF16.decode(this.bytes(-len * 2)).slice(0, -1)
  }

  /** `count` items read by `item`, after an int32 count when none is given. */
  array<T>(item: (b: Bytes) => T, count = this.i32()): T[] {
    return Array.from({ length: count }, () => item(this))
  }
}

/** `value`, or an error naming `what` when a file points somewhere that isn't there. */
export function must<T>(value: T | undefined, what: string): T {
  if (value === undefined) throw new Error(`Missing ${what}`)
  return value
}

export const LATIN1 = new TextDecoder('latin1')
export const UTF16 = new TextDecoder('utf-16le')
