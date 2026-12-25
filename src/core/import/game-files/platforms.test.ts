import { expect, test } from 'vitest'
import type { Mount } from './io-store'
import type { Export, Loader, ObjectIndex, Package } from './package'
import { platformBoxes } from './platforms'
import { propertyWriter } from './property-writer'

const NONE: ObjectIndex = { kind: 'null' }
type Stored = Record<string, number | number[] | { origin: number[]; extent: number[] }>

/** A numbered reference to an import (`ref`), a vector, a rotator (`…Rotation`) or a mesh's bounds. */
function exportData(names: string[], props: Stored): Uint8Array {
  const w = propertyWriter(names)
  const vector = (name: string, v: number[], type = 'Vector') =>
    w.tag(name, ['StructProperty', [type, ['/Script/CoreUObject']]], 0x08, () => v.forEach(w.f64))
  w.out.push(0)
  for (const [name, v] of Object.entries(props)) {
    if (typeof v === 'number') w.tag(name, ['ObjectProperty'], 0, () => w.i32(v))
    else if (Array.isArray(v)) vector(name, v, name.endsWith('Rotation') ? 'Rotator' : 'Vector')
    else
      w.tag(name, ['StructProperty', ['BoxSphereBounds', ['/Script/CoreUObject']]], 0, () => {
        vector('Origin', v.origin)
        vector('BoxExtent', v.extent)
        w.name('None')
      })
  }
  w.name('None')
  return new Uint8Array(w.out)
}

/** A mod in memory: Blueprint classes with components, and meshes. References are package names. */
function mod() {
  const packages = new Map<string, Package>()
  const add = (name: string, build: (to: (pkg: string) => number, names: string[]) => Export[]) => {
    const targets: string[] = []
    const names = ['None']
    const to = (pkg: string) => {
      targets.push(pkg)
      return -targets.length
    }
    const exports = build(to, names)
    const imports = targets.map((_, i): ObjectIndex => ({ kind: 'import', pkg: i, hash: 0 }))
    const pkg = { name, names, imports, exports, importedHashes: [], importedPackages: targets }
    packages.set(name.toLowerCase(), pkg)
  }
  const exported = (
    name: string,
    data: Uint8Array = new Uint8Array(),
    more: Partial<Export> = {},
  ) => ({
    ...{ name, outer: NONE, class: NONE, super: NONE, publicHash: 0n },
    ...more,
    data,
  })
  const last = (name: string) => name.slice(name.lastIndexOf('/') + 1)
  return {
    mesh: (name: string, origin: number[], extent: number[]) =>
      add(name, (_, names) => [
        exported(last(name), exportData(names, { ExtendedBounds: { origin, extent } })),
      ]),
    /** `defaults` and `components` as stored; a string in them names a package. */
    blueprint: (
      name: string,
      defaults: Record<string, string>,
      components: Record<string, string | number[]>[],
      parent?: string,
    ) =>
      add(name, (to, names) => {
        const refs = (props: Record<string, string | number[]>): Stored =>
          Object.fromEntries(
            Object.entries(props).map(([k, v]) => [k, typeof v === 'string' ? to(v) : v]),
          )
        const above: Partial<Export> = parent
          ? { super: { kind: 'import', pkg: -to(parent) - 1, hash: 0 } }
          : {}
        const nodes = components.flatMap((props, i) => [
          exported(`Part${i}_GEN_VARIABLE`, exportData(names, refs(props))),
          exported(`SCS_Node_${i}`, exportData(names, { ComponentTemplate: 3 + i * 2 }), {
            class: { kind: 'script', id: 1n },
          }),
        ])
        return [
          exported(`${last(name)}_C`, undefined, above),
          exported(`Default__${last(name)}_C`, exportData(names, refs(defaults))),
          ...nodes,
        ]
      }),
    open: () => {
      const loader = {
        package: async (name: string) => packages.get(name.toLowerCase()) ?? null,
        resolve: async (pkg: Package, index: ObjectIndex) => {
          if (index.kind === 'script') return { script: '/Script/Engine.SCS_Node' }
          if (index.kind !== 'import') return null
          const target = packages.get((pkg.importedPackages[index.pkg] ?? '').toLowerCase())
          return target ? { pkg: target, index: 0 } : null
        },
      } as unknown as Loader
      const mount = { paths: new Map([...packages.keys()].map((p) => [p, 0n])) } as Mount
      return { loader, mount }
    },
  }
}

test('sizes a building on a platform by both meshes, in its own frame', async () => {
  const m = mod()
  m.mesh('/M/SM_Turbine', [0, 200, 300], [400, 500, 300])
  m.mesh('/M/SM_Small', [0, 0, 60], [460, 1130, 60])
  m.mesh('/M/SM_Large', [0, 0, 60], [1600, 2400, 60])
  m.blueprint('/M/Attach_Turbine', {}, [])
  // the attachment class sits on the turbines' shared parent
  m.blueprint('/M/Turbines', { mPlatformAttachmentClass: '/M/Attach_Turbine' }, [])
  m.blueprint('/M/Turbine', {}, [{ StaticMesh: '/M/SM_Turbine' }], '/M/Turbines')
  m.blueprint('/M/Constructor', {}, [{ StaticMesh: '/M/SM_Turbine' }])
  const spot = (RelativeLocation: number[], RelativeRotation = [0, 0, 0]) => ({
    ...{ mAttachmentClass: '/M/Attach_Turbine', RelativeLocation, RelativeRotation },
  })
  m.blueprint('/M/Deco_Large', {}, [spot([0, 0, 0])])
  m.blueprint('/M/Deco_Small', {}, [spot([0, 385, 20], [0, 90, 0])])
  for (const size of ['Large', 'Small'])
    m.blueprint(`/M/MPPlatforms/${size}/Build_${size}`, { mDecoratorClass: `/M/Deco_${size}` }, [
      { StaticMesh: `/M/SM_${size}` },
    ])

  const { loader, mount } = m.open()
  const { sizes, warnings } = await platformBoxes(mount, loader, ['/M/Turbine', '/M/Constructor'])
  expect(warnings).toEqual([])
  expect([...sizes.keys()]).toEqual(['/M/Turbine'])
  expect(sizes.get('/M/Turbine')).toEqual({
    boxes: [
      { min: { x: -400, y: -300, z: 0 }, max: { x: 400, y: 700, z: 600 } },
      // the smaller platform, 385 cm off and turned a quarter
      { min: { x: -1515, y: -460, z: -20 }, max: { x: 745, y: 460, z: 100 } },
    ],
    footprint: { min: { x: -1515, y: -460, z: -20 }, max: { x: 745, y: 700, z: 600 } },
  })
})

test('warns about a building whose platform is not in the folder', async () => {
  const m = mod()
  m.blueprint('/M/Attach', {}, [])
  m.blueprint('/M/Turbine', { mPlatformAttachmentClass: '/M/Attach' }, [])
  const { loader, mount } = m.open()
  const { sizes, warnings } = await platformBoxes(mount, loader, ['/M/Turbine'])
  expect(sizes.size).toBe(0)
  expect(warnings).toEqual(['/M/Turbine: size not read (no platform for it)'])
})
