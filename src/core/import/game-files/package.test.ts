import { expect, test } from 'vitest'
import { readProperties } from './package'

type T = [string, ...T[]]

/** Writes tagged properties as Unreal Engine 5.6 does, collecting the names they use. */
function writer() {
  const names = ['None']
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

test('reads the tagged property types ports need and skips the rest by size', () => {
  const w = writer()
  w.out.push(0) // serialization control
  w.tag('RelativeLocation', ['StructProperty', ['Vector', ['/Script/CoreUObject']]], 0x08, () => {
    w.f64(0)
    w.f64(-300)
    w.f64(100)
  })
  w.tag('LightColor', ['StructProperty', ['Color', ['/Script/CoreUObject']]], 0x08, () => w.i32(-1))
  w.tag('mDirection', ['EnumProperty', ['EFactoryConnectionDirection'], ['ByteProperty']], 0, () =>
    w.name('EFactoryConnectionDirection::FCD_OUTPUT'),
  )
  w.tag('Mobility', ['ByteProperty', ['EComponentMobility']], 0, () =>
    w.name('EComponentMobility::Static'),
  )
  w.tag('bIsParentComponentNative', ['BoolProperty'], 0x10, () => {})
  w.tag('Title', ['TextProperty'], 0, () => w.out.push(1, 2, 3, 4, 5))
  w.tag('ChildNodes', ['ArrayProperty', ['ObjectProperty']], 0, () => {
    w.i32(2)
    w.i32(30)
    w.i32(-4)
  })
  w.tag('Records', ['ArrayProperty', ['StructProperty', ['ComponentOverrideRecord']]], 0, () => {
    w.i32(1)
    w.tag('ComponentKey', ['StructProperty', ['ComponentKey']], 0, () => {
      w.tag('SCSVariableName', ['NameProperty'], 0, () => w.name('Input0'))
      w.name('None')
    })
    w.name('None')
  })
  w.name('None')

  expect(readProperties(w.names, new Uint8Array(w.out))).toEqual({
    RelativeLocation: { X: 0, Y: -300, Z: 100 },
    mDirection: 'EFactoryConnectionDirection::FCD_OUTPUT',
    Mobility: 'EComponentMobility::Static',
    bIsParentComponentNative: true,
    ChildNodes: [{ ref: 30 }, { ref: -4 }],
    Records: [{ ComponentKey: { SCSVariableName: 'Input0' } }],
  })
})
