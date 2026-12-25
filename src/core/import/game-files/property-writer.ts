type T = [string, ...T[]]

/**
 * Writes tagged properties as Unreal Engine 5.6 does, collecting the names they use, for
 * tests on hand-built packages.
 */
export function propertyWriter(names = ['None']) {
  const out: number[] = []
  const i32 = (n: number) => out.push(n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >> 24) & 255)
  const f64 = (n: number) => out.push(...new Uint8Array(new Float64Array([n]).buffer))
  const name = (s: string) => {
    const i = names.indexOf(s)
    i32(i < 0 ? names.push(s) - 1 : i)
    i32(0)
  }
  const type = ([n, ...inner]: T) => {
    name(n)
    i32(inner.length)
    inner.forEach(type)
  }
  const tag = (n: string, t: T, flags: number, body: () => void) => {
    name(n)
    type(t)
    const sizeAt = out.length
    i32(0)
    out.push(flags)
    const start = out.length
    body()
    const size = out.length - start
    out.splice(sizeAt, 4, size & 255, (size >> 8) & 255, (size >> 16) & 255, size >>> 24)
  }
  return { names, out, i32, f64, name, tag }
}
