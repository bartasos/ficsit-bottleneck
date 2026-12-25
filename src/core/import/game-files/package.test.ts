import { expect, test } from 'vitest'
import { readProperties } from './package'
import { propertyWriter } from './property-writer'

test('reads the tagged property types ports need and skips the rest by size', () => {
  const w = propertyWriter()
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
