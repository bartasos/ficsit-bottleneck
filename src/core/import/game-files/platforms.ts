import { bounds, movedBox, rotate, type Box, type Vec3 } from '../../pack'
import { obj, refPackage } from './cleaner'
import type { Mount } from './io-store'
import { readProperties, type Loader, type Package } from './package'
import { blueprint, components, place, vec, type Component } from './ports'

/** A building's boxes in its own frame, and the bounds of them all. */
export type Size = { footprint: Box; boxes: Box[] }

/** A spot on a platform: what fits there (an attachment class's package) and where it stands. */
type Spot = { fits: string; at: ReturnType<typeof place> }
type Platform = { box: Box; spots: Spot[] }

// ponytail: found by folder, like the Filtrator's assets (cleaner.ts)
const PLATFORM = /\/mpplatforms\/[^/]+\/build_[^/]+$/

/**
 * Sizes of the buildings among `machineIds` that stand on one of Refined Power's platforms
 * (turbines, boilers), which have no clearance boxes: the bounds of their mesh and of the
 * smallest platform they fit on (docs/game-data.md#platforms). Others are left out.
 */
export async function platformBoxes(
  mount: Mount,
  loader: Loader,
  machineIds: string[],
): Promise<{ sizes: Map<string, Size>; warnings: string[] }> {
  const sizes = new Map<string, Size>()
  const warnings: string[] = []
  const attempt = async (id: string, read: () => Promise<void>) => {
    try {
      await read()
    } catch (e) {
      warnings.push(`${id}: size not read (${(e as Error).message})`)
    }
  }
  const standing: { id: string; fits: string }[] = []
  for (const id of machineIds) {
    await attempt(id, async () => {
      const fits = await classRef(loader, id, 'mPlatformAttachmentClass')
      if (fits) standing.push({ id, fits: fits.name })
    })
  }
  if (!standing.length) return { sizes, warnings }

  const platforms: Platform[] = []
  for (const path of [...mount.paths.keys()].filter((p) => PLATFORM.test(p)).sort()) {
    await attempt(path, async () => {
      platforms.push(await platform(loader, path))
    })
  }
  const area = ({ box: { min, max } }: Platform) => (max.x - min.x) * (max.y - min.y)
  platforms.sort((a, b) => area(a) - area(b))
  for (const { id, fits } of standing) {
    await attempt(id, async () => {
      const on = platforms.find((p) => p.spots.some((s) => s.fits === fits))
      const spot = on?.spots.find((s) => s.fits === fits)
      if (!on || !spot) throw new Error('no platform for it')
      // ponytail: what else stands on the platform is left out; of the generators only the
      // Super HV one reaches past it, by 0.8 m at the end away from the turbine's inputs
      const boxes = [await meshBox(loader, await components(loader, id)), from(spot, on.box)]
      sizes.set(id, { footprint: bounds(boxes.flatMap((b) => [b.min, b.max])), boxes })
    })
  }
  return { sizes, warnings }
}

/** A box of the platform's frame in the frame of the building on `spot`. */
const from = ({ at: { position: p, rotation: q } }: Spot, box: Box): Box =>
  movedBox(box, (c) =>
    rotate({ x: -q.x, y: -q.y, z: -q.z, w: q.w }, { x: c.x - p.x, y: c.y - p.y, z: c.z - p.z }),
  )

/** A platform's mesh, and the spots its decorator (the preview while building) shows. */
async function platform(loader: Loader, name: string): Promise<Platform> {
  const box = await meshBox(loader, await components(loader, name))
  const decorator = await classRef(loader, name, 'mDecoratorClass')
  const spots: Spot[] = []
  if (decorator) {
    const comps = await components(loader, decorator.name)
    for (const [key, c] of comps) {
      const fits = await refOf(loader, c, 'mAttachmentClass')
      if (fits) spots.push({ fits: fits.name, at: place(comps, key) })
    }
  }
  return { box, spots }
}

const refOf = async (loader: Loader, c: Component, prop: string): Promise<Package | null> => {
  const pkg = c.from?.[prop]
  return pkg ? refPackage(loader, pkg, c.props[prop]) : null
}

/** What a class default of a Blueprint class refers to, its own or else its Blueprint parents'. */
async function classRef(
  loader: Loader,
  name: string,
  prop: string,
  depth = 0,
): Promise<Package | null> {
  const { pkg, cls } = await blueprint(loader, name)
  const defaults = pkg.exports.find((e) => e.name.startsWith('Default__'))
  const props = defaults ? readProperties(pkg.names, defaults.data) : {}
  if (prop in props) return refPackage(loader, pkg, props[prop])
  const parent = await loader.resolve(pkg, cls.super)
  return parent && 'pkg' in parent && depth < 20
    ? classRef(loader, parent.pkg.name, prop, depth + 1)
    : null
}

/** The bounds of a class's static meshes, each where its component stands. */
async function meshBox(loader: Loader, comps: Map<string, Component>): Promise<Box> {
  const corners: Vec3[] = []
  for (const [key, c] of comps) {
    const mesh = await refOf(loader, c, 'StaticMesh')
    // the asset bears its package's name; the other exports are its collision and the like
    const asset = mesh?.exports.find((e) => mesh.name.endsWith(`/${e.name}`))
    const size = mesh && asset && obj(readProperties(mesh.names, asset.data).ExtendedBounds)
    if (!size) continue
    const [o, half] = [vec(size.Origin), vec(size.BoxExtent)]
    const { position: p, rotation: q } = place(comps, key)
    const box = {
      min: { x: o.x - half.x, y: o.y - half.y, z: o.z - half.z },
      max: { x: o.x + half.x, y: o.y + half.y, z: o.z + half.z },
    }
    const { min, max } = movedBox(box, (v) => {
      const r = rotate(q, v)
      return { x: r.x + p.x, y: r.y + p.y, z: r.z + p.z }
    })
    corners.push(min, max)
  }
  if (!corners.length) throw new Error('no mesh with bounds')
  return bounds(corners)
}
