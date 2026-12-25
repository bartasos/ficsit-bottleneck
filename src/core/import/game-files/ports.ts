import { rotate, tidy, type Port, type Quat, type Vec3 } from '../../pack'
import { must } from './bytes'
import { mount, type GameFile } from './io-store'
import type { Decompress } from './kraken'
import {
  Loader,
  readProperties,
  type ObjectIndex,
  type Package,
  type Props,
  type Value,
} from './package'

/** A component of a building's class: its class name, properties and the component it hangs off. */
export type Component = {
  cls: string
  props: Props
  parent: string | null
  /** The package that stored each property: its references are only good there. */
  from?: Record<string, Package>
}

/** Belt and pipe ports of each machine (by its package name), and the mods installed in the folder. */
export async function readPorts(
  files: GameFile[],
  decompress: Decompress,
  machineIds: string[],
): Promise<{ ports: Map<string, Port[]>; mods: string[]; warnings: string[] }> {
  const m = await mount(files)
  return { ...(await portsWith(await Loader.open(m, decompress), machineIds)), mods: m.mods }
}

/** The ports of each machine, from a folder already opened; a machine that can't be read is a warning. */
export async function portsWith(
  loader: Loader,
  machineIds: string[],
): Promise<{ ports: Map<string, Port[]>; warnings: string[] }> {
  const ports = new Map<string, Port[]>()
  const warnings: string[] = []
  for (const id of machineIds) {
    try {
      ports.set(id, portsOf(await components(loader, id)))
    } catch (e) {
      warnings.push(`${id}: ${(e as Error).message}`)
    }
  }
  return { ports, warnings }
}

const obj = (v: Value | undefined): { [key: string]: Value } | null =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as { [key: string]: Value }) : null
const list = (v: Value | undefined): Value[] => (Array.isArray(v) ? v : [])
const num = (v: Value | undefined): number => (typeof v === 'number' ? v : 0)
const strOf = (v: Value | undefined): string | null => (typeof v === 'string' ? v : null)
const refOf = (v: Value | undefined): number => num(obj(v)?.ref)
const strip = (name: string) => name.replace(/_GEN_VARIABLE$/, '')

/** The name of what an object index points to: a native class's or an export's. */
async function nameOf(loader: Loader, pkg: Package, index: ObjectIndex): Promise<string> {
  const to = await loader.resolve(pkg, index)
  if (!to) return ''
  if ('script' in to) return to.script.slice(to.script.lastIndexOf('.') + 1)
  return must(to.pkg.exports[to.index], 'an export').name
}

/** A Blueprint package and the class it holds. */
export async function blueprint(loader: Loader, name: string) {
  const pkg = await loader.package(name)
  if (!pkg) throw new Error('not in the game folder')
  const short = `${name.slice(name.lastIndexOf('/') + 1)}_C`
  const cls = pkg.exports.find((e) => e.name.toLowerCase() === short.toLowerCase())
  if (!cls) throw new Error(`no class ${short}`)
  return { pkg, cls }
}

/** What an export of `pkg` stores, as a component's properties. */
function stored(pkg: Package, data: Uint8Array): Required<Pick<Component, 'props' | 'from'>> {
  const props = readProperties(pkg.names, data)
  return { props, from: Object.fromEntries(Object.keys(props).map((k) => [k, pkg])) }
}

/** `c` with an override's properties over its own. */
function override(c: Component, pkg: Package, data: Uint8Array) {
  const over = stored(pkg, data)
  c.props = { ...c.props, ...over.props }
  c.from = { ...c.from, ...over.from }
}

/**
 * A Blueprint class's components the way the game builds them: its Blueprint parent's
 * first, then its own construction script, the overrides of inherited ones, and the
 * native components its class default object changes.
 */
export async function components(
  loader: Loader,
  name: string,
  depth = 0,
): Promise<Map<string, Component>> {
  const { pkg, cls } = await blueprint(loader, name)
  const types = await Promise.all(pkg.exports.map((e) => nameOf(loader, pkg, e.class)))
  const parent = await loader.resolve(pkg, cls.super)
  const comps =
    parent && 'pkg' in parent && depth < 20
      ? await components(loader, parent.pkg.name, depth + 1)
      : new Map<string, Component>()

  const nodes = new Map<number, Props>()
  types.forEach((t, i) => {
    if (t === 'SCS_Node')
      nodes.set(i, readProperties(pkg.names, must(pkg.exports[i], 'a node').data))
  })
  const parentNode = new Map<number, number>()
  for (const [i, p] of nodes) {
    for (const child of list(p.ChildNodes)) parentNode.set(refOf(child) - 1, i)
  }
  for (const [i, p] of nodes) {
    const t = refOf(p.ComponentTemplate) - 1
    const template = pkg.exports[t]
    const variable = strOf(p.InternalVariableName) ?? (template ? strip(template.name) : null)
    if (!variable) continue
    const up = parentNode.get(i)
    comps.set(variable, {
      cls: types[t] ?? '',
      ...(template ? stored(pkg, template.data) : { props: {} }),
      parent:
        up === undefined
          ? strOf(p.ParentComponentOrVariableName)
          : strOf(nodes.get(up)?.InternalVariableName),
    })
  }

  for (const [i, e] of pkg.exports.entries()) {
    if (types[i] === 'InheritableComponentHandler') {
      for (const r of list(readProperties(pkg.names, e.data).Records)) {
        const c = comps.get(strOf(obj(obj(r)?.ComponentKey)?.SCSVariableName) ?? '')
        const template = pkg.exports[refOf(obj(r)?.ComponentTemplate) - 1]
        if (c && template) override(c, pkg, template.data)
      }
    }
    const outer = e.outer.kind === 'export' ? pkg.exports[e.outer.index] : undefined
    const type = types[i] ?? ''
    if (outer?.name.startsWith('Default__') && portKind(type)) {
      const c = comps.get(e.name) ?? { cls: type, props: {}, parent: null }
      override(c, pkg, e.data)
      const attach = refOf(c.props.AttachParent)
      if (attach) c.parent = await nameOf(loader, pkg, Loader.refIndex(pkg, attach))
      comps.set(e.name, c)
    }
  }
  return comps
}

function portKind(cls: string): Port['kind'] | null {
  if (cls.includes('FactoryConnection')) return 'belt'
  if (cls.includes('PipeConnection')) return 'pipe'
  return null
}

const DIRECTIONS: Record<string, Port['direction']> = {
  FCD_INPUT: 'in',
  FCD_OUTPUT: 'out',
  PCT_CONSUMER: 'in',
  PCT_PRODUCER: 'out',
}

/** The belt and pipe ports among a class's components, placed in the building's frame. */
export function portsOf(comps: Map<string, Component>): Port[] {
  const out: Port[] = []
  for (const [name, c] of comps) {
    const kind = portKind(c.cls)
    if (!kind) continue
    // a belt connection left at its default is an input; a pipe one takes either way
    const d =
      strOf(c.props.mDirection ?? c.props.mPipeConnectionType) ??
      (kind === 'belt' ? 'FCD_INPUT' : '')
    const { position, rotation } = place(comps, name)
    out.push({
      kind,
      direction: DIRECTIONS[d.slice(d.lastIndexOf(':') + 1)] ?? 'any',
      name,
      position: tidy(position),
      facing: tidy(rotate(rotation, { x: 1, y: 0, z: 0 })),
    })
  }
  return out
}

// ponytail: RelativeScale3D is left out; no building with ports was seen to scale a parent
export function place(
  comps: Map<string, Component>,
  name: string,
  depth = 0,
): { position: Vec3; rotation: Quat } {
  const c = comps.get(name)
  if (!c || depth > 20)
    return { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0, w: 1 } }
  const position = vec(c.props.RelativeLocation)
  const rotation = rotator(c.props.RelativeRotation)
  if (!c.parent || c.parent === 'RootComponent') return { position, rotation }
  const p = place(comps, c.parent, depth + 1)
  return {
    position: add(p.position, rotate(p.rotation, position)),
    rotation: mul(p.rotation, rotation),
  }
}

const field = (v: Value | undefined, key: string) => num(obj(v)?.[key])

export const vec = (v: Value | undefined): Vec3 => ({
  x: field(v, 'X'),
  y: field(v, 'Y'),
  z: field(v, 'Z'),
})

/** `FRotator` to `FQuat`, as Unreal converts it (degrees; yaw turns X toward Y). */
function rotator(v: Value | undefined): Quat {
  const half = Math.PI / 360
  const [sp, cp] = [Math.sin(field(v, 'Pitch') * half), Math.cos(field(v, 'Pitch') * half)]
  const [sy, cy] = [Math.sin(field(v, 'Yaw') * half), Math.cos(field(v, 'Yaw') * half)]
  const [sr, cr] = [Math.sin(field(v, 'Roll') * half), Math.cos(field(v, 'Roll') * half)]
  return {
    x: cr * sp * sy - sr * cp * cy,
    y: -cr * sp * cy - sr * cp * sy,
    z: cr * cp * sy - sr * sp * cy,
    w: cr * cp * cy + sr * sp * sy,
  }
}

const add = (a: Vec3, b: Vec3): Vec3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z })

function mul(a: Quat, b: Quat): Quat {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  }
}
