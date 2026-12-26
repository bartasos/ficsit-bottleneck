/** Draws a finished building with three.js. Loaded with `import()` when first shown: three is large. */
import {
  ACESFilmicToneMapping,
  BackSide,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  Color,
  DirectionalLight,
  Euler,
  Float32BufferAttribute,
  Fog,
  Group,
  HemisphereLight,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  MOUSE,
  PerspectiveCamera,
  PMREMGenerator,
  Quaternion,
  Raycaster,
  RepeatWrapping,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Material,
} from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Building, Piece, Solid } from '../core/building'
import type { Palette, Tone } from '../core/styles'
import { EYES, flyControls } from './fly'

type Texture = Palette['texture'] | Palette['roofing'] | 'slab'
/** The scene is in metres, y up: a floor point (x, y, z) in cm is (x, z, y) / 100. */
const M = 0.01
const HAZE = '#c9d9e3'

/** `w` × `d` × `h` m, its bottom's middle at `x`, `y`, `z`; the top's far end `rise` higher. */
function block(
  w: number,
  d: number,
  h: number,
  [x, y, z]: [number, number, number] = [0, 0, 0],
  rise = 0,
  sheared = false,
) {
  const g = new BoxGeometry(w, 1, d) // stretched below: a ramp wall's near end has no height
  const p = g.getAttribute('position')
  for (let i = 0; i < p.count; i++) {
    const far = p.getX(i) > 0
    const top = p.getY(i) > 0
    p.setY(i, (p.getY(i) + 0.5) * h + (far && (top || sheared) ? rise : 0))
  }
  g.translate(x, z, y)
  if (rise) g.computeVertexNormals()
  return mapped(g)
}

/** Lays the texture on in metres, by the way each face looks. */
function mapped(g: BufferGeometry) {
  const p = g.getAttribute('position')
  const n = g.getAttribute('normal')
  const uv: number[] = []
  for (let i = 0; i < p.count; i++) {
    const [ax, ay, az] = [Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))]
    if (ay > ax && ay > az) uv.push(p.getZ(i), p.getX(i))
    else uv.push(ax > az ? p.getZ(i) : p.getX(i), p.getY(i))
  }
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  return g
}

/**
 * Two tall openings side by side in `w` × `d` × `h` m of wall, pointed at the top unless
 * `below` another such window: the wall around them, cut into upright strips, and the glass.
 */
function lancets(
  w: number,
  d: number,
  h: number,
  below: boolean,
): [BufferGeometry, BufferGeometry] {
  const [half, n] = [w * 0.15, 12]
  // each side of the point is an arc about the foot of the other side
  const under = (x: number) =>
    h - 0.4 + (Math.sqrt(4 * half ** 2 - (half + Math.abs(x)) ** 2) - Math.sqrt(3) * half)
  const middles = [-w / 4, w / 4]
  const strips = middles.flatMap((middle) =>
    Array.from({ length: below ? 0 : n }, (_, i) => {
      const [a, b] = [((2 * i) / n - 1) * half, ((2 * (i + 1)) / n - 1) * half]
      const strip = block(b - a, d, 1, [middle + (a + b) / 2, 0, 0])
      const at = strip.getAttribute('position')
      for (let k = 0; k < at.count; k++) {
        const x = at.getX(k) - middle
        at.setY(k, at.getY(k) > 0.5 ? h : under(Math.abs(x - a) < 1e-4 ? a : b))
      }
      strip.computeVertexNormals()
      return mapped(strip)
    }),
  )
  const side = w / 4 - half
  const sides = [-1, 1].map((s) => block(side, d, h, [s * (w / 2 - side / 2), 0, 0]))
  return [
    mergeGeometries([...sides, block(2 * side, d, h), ...strips]),
    mergeGeometries(middles.map((x) => block(2 * half, 0.08, h, [x, 0, 0]))),
  ]
}

function windowOf(p: Piece, w: number, d: number, h: number): [Tone, BufferGeometry][] {
  const bar = (wide: number, x: number, deep = 0.8) => block(wide, d * deep, h, [x, 0, 0])
  const rail = (tall: number, z: number, deep = 1) => block(w, d * deep, tall, [0, 0, z])
  const glass = block(w - 0.4, 0.08, h - 0.1, [0, 0, 0.05])
  switch (p.form) {
    case 'pane':
      return [
        [
          'frame',
          mergeGeometries([
            bar(0.12, 0),
            bar(0.2, 0.1 - w / 2),
            bar(0.2, w / 2 - 0.1),
            rail(0.25, 0),
          ]),
        ],
        ['glass', glass],
      ]
    case 'bars':
      return [
        [
          'frame',
          mergeGeometries(
            [-0.5, -0.3, -0.1, 0.1, 0.3, 0.5].map((k) => bar(0.18, k * (w - 0.18), 1.2)),
          ),
        ],
        [p.tone, rail(0.5, 0)],
        ['glass', glass],
      ]
    case 'slot':
      return [
        [
          p.tone,
          mergeGeometries([
            ...[-1, 1].map((s) => block(w * 0.36, d * 1.6, h, [s * w * 0.32, 0, 0])),
            block(w * 0.28, d, 0.4),
          ]),
        ],
        ['glass', block(w * 0.28, 0.08, h - 0.4, [0, 0, 0.4])],
      ]
    case 'lancet':
    case 'jambs': {
      const [wall, panes] = lancets(w, d, h, p.form === 'jambs')
      return [
        [p.tone, wall],
        ['frame', mergeGeometries([-0.25, 0.25].map((k) => bar(0.12, k * w, 0.4)))],
        ['glass', panes],
      ]
    }
    case 'louvre': {
      const slats = Array.from({ length: 9 }, (_, i) =>
        block(w, 0.3, 0.09, [0, 0, 0.2 + (i * (h - 0.4)) / 8]),
      )
      return [
        [
          'wall',
          mergeGeometries([...slats, bar(0.2, 0.1 - w / 2, 1.1), bar(0.2, w / 2 - 0.1, 1.1)]),
        ],
        ['glass', glass],
      ]
    }
  }
  const bars = [
    rail(0.45, 0),
    rail(0.3, h - 0.3),
    ...[-0.5, -0.25, 0, 0.25, 0.5].map((k) => bar(Math.abs(k) === 0.5 ? 0.5 : 0.14, k * (w - 0.5))),
    rail(0.12, h / 2, 0.7),
  ]
  return [
    ['frame', mergeGeometries(bars)],
    ['glass', block(w - 0.4, 0.08, h - 0.6, [0, 0, 0.35])],
  ]
}

/** A piece's geometry by tone, its bottom's middle at 0. */
function shapesOf(p: Piece): [Tone | 'shutter' | 'bark', BufferGeometry][] {
  const [w, d, h, rise] = [p.size.x * M, p.size.y * M, p.size.z * M, p.rise * M]
  if (p.kind === 'plant') {
    const trunk = new CylinderGeometry(w * 0.05, w * 0.07, h * 0.4, 6).translate(0, h * 0.2, 0)
    if (p.form === 'round') {
      // a shrub: its lower half in the ground
      return [['green', new IcosahedronGeometry(w / 2, 1).scale(1, (h * 2) / w, 1)]]
    }
    const crown =
      p.form === 'cone'
        ? [0, 1, 2].map((i) =>
            new ConeGeometry(w * (0.5 - i * 0.11), h * 0.42, 8).translate(
              0,
              h * (0.39 + i * 0.2),
              0,
            ),
          )
        : [
            [0, 0.66, 0, 0.34],
            [0.2, 0.52, 0.12, 0.27],
            [-0.18, 0.55, -0.14, 0.28],
            [0.02, 0.5, -0.22, 0.24],
          ].map(([x = 0, y = 0, z = 0, size = 0]) =>
            new IcosahedronGeometry(size * w, 1).translate(x * w, y * h, z * w),
          )
    return [
      ['bark', trunk],
      ['green', mergeGeometries(crown)],
    ]
  }
  if (p.form === 'round' || p.form === 'cone' || p.form === 'spire') {
    const [top, sides] = p.form === 'round' ? [w / 2, 20] : p.form === 'cone' ? [0, 20] : [0, 4]
    // a spire's four sides stand along the walls: its corners are further out
    const foot = p.form === 'spire' ? w / Math.SQRT2 : w / 2
    const g = new CylinderGeometry(top, foot, h, sides, 1).translate(0, h / 2, 0)
    return [[p.tone, mapped(p.form === 'spire' ? g.rotateY(Math.PI / 4).toNonIndexed() : g)]]
  }
  if (p.kind === 'window') return windowOf(p, w, d, h)
  if (p.kind === 'gate') {
    const slats = Array.from({ length: 8 }, (_, i) =>
      block(w - 1.4, 0.24, h / 8 - 0.06, [0, 0, (i * h) / 8]),
    )
    const frame = [-1, 1].map((s) => block(0.7, d * 1.5, h, [(s * (w - 0.7)) / 2, 0, 0]))
    return [
      ['shutter', mergeGeometries(slats)],
      [p.tone, mergeGeometries(frame)],
    ]
  }
  if (p.kind === 'railing') {
    const bars = [
      block(w, 0.07, 0.07, [0, 0, h - 0.07]),
      block(w, 0.05, 0.05, [0, 0, h / 2]),
      ...[0, 1, 2, 3].map((i) => block(0.07, 0.07, h, [(i / 4 - 0.5) * w, 0, 0])),
    ]
    return [[p.tone, mergeGeometries(bars)]]
  }
  if (p.kind === 'skylight') {
    const bars = [-0.5, 0, 0.5].map((k) => block(w, 0.25, 0.4, [0, k * (d - 0.25), 0], rise, true))
    const ends = [-1, 1].map((s) =>
      block(0.25, d, 0.4, [(s * (w - 0.25)) / 2, 0, s > 0 ? rise : 0]),
    )
    return [
      ['glass', block(w - 0.2, d - 0.2, 0.15, [0, 0, 0.12], rise, true)],
      ['frame', mergeGeometries([...bars, ...ends])],
    ]
  }
  return [[p.tone, block(w, d, h, [0, 0, 0], rise, p.kind === 'roof' || p.kind === 'beam')]]
}

/** A small repeating picture for a surface, light grey so that the tone's colour shows. */
function paint(kind: Texture): CanvasTexture {
  const size = 256
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const c = canvas.getContext('2d')
  if (!c) throw new Error('No 2D canvas for the building’s textures')
  let seed = 7
  const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const grey = (v: number) => `rgb(${v} ${v} ${v})`
  c.fillStyle = grey(235)
  c.fillRect(0, 0, size, size)
  if (kind === 'grass') {
    const tiles = [0, -size, size]
    for (let i = 0; i < 260; i++) {
      const [x, y, s] = [r() * size, r() * size, 10 + r() * 45]
      const shade = r() < 0.5 ? '40 50 30' : '255 245 200'
      // drawn again across the edges, so the tiles don't show
      for (const dx of tiles) {
        for (const dy of tiles) {
          const blot = c.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, s)
          blot.addColorStop(0, `rgb(${shade} / 0.05)`)
          blot.addColorStop(1, `rgb(${shade} / 0)`)
          c.fillStyle = blot
          c.fillRect(0, 0, size, size)
        }
      }
    }
  } else if (kind === 'brick') {
    c.fillStyle = grey(196)
    c.fillRect(0, 0, size, size)
    for (let row = 0; row < 16; row++) {
      for (let i = -1; i < 8; i++) {
        c.fillStyle = grey(212 + r() * 43)
        c.fillRect(i * 32 + (row % 2) * 16 + 1, row * 16 + 1, 30, 14)
      }
    }
  } else if (kind === 'timber') {
    for (let i = 0; i < 16; i++) {
      c.fillStyle = grey(200 + r() * 55)
      c.fillRect(i * 16, 0, 15, size)
      c.fillStyle = `rgb(60 40 20 / ${0.05 + r() * 0.08})`
      c.fillRect(i * 16 + 3 + r() * 8, 0, 1.5, size)
    }
    c.fillStyle = grey(120)
    for (let i = 0; i < 16; i++) c.fillRect(i * 16 + 15, 0, 1, size)
  } else if (kind === 'stone') {
    c.fillStyle = grey(180)
    c.fillRect(0, 0, size, size)
    for (let row = 0; row < 8; row++) {
      let x = row % 2 ? -24 : 0
      while (x < size) {
        const wide = Math.min(40 + r() * 34, size - x)
        c.fillStyle = grey(208 + r() * 47)
        c.fillRect(x + 1, row * 32 + 1, wide - 2, 30)
        x += wide
      }
    }
  } else if (kind === 'tiles') {
    for (let row = 0; row < 16; row++) {
      for (let i = -1; i < 11; i++) {
        c.fillStyle = grey(195 + r() * 60)
        c.fillRect(i * 25.6 + (row % 2) * 12.8, row * 16, 24.6, 14.5)
      }
    }
  } else if (kind === 'panel') {
    c.strokeStyle = 'rgb(70 80 90 / 0.55)'
    c.lineWidth = 2
    for (let i = 0; i < 4; i++) c.strokeRect((i % 2) * 128, i < 2 ? 0 : 128, 128, 128)
  } else if (kind === 'metal' || kind === 'ribs') {
    const step = kind === 'ribs' ? 32 : 16
    for (let i = 0; i < size; i += step) {
      const shade = c.createLinearGradient(i, 0, i + step, 0)
      shade.addColorStop(0, grey(190))
      shade.addColorStop(0.25, grey(255))
      shade.addColorStop(0.6, grey(232))
      shade.addColorStop(1, grey(190))
      c.fillStyle = shade
      c.fillRect(i, 0, step, size)
    }
  } else {
    for (let i = 0; i < 900; i++) {
      c.fillStyle = `rgb(120 120 120 / ${r() * 0.07})`
      const s = 4 + r() * 26
      c.fillRect(r() * size, r() * size, s, s)
    }
    c.strokeStyle = 'rgb(90 90 90 / 0.5)'
    c.lineWidth = kind === 'slab' ? 2 : 1.5
    c.strokeRect(0, 0, size, size)
  }
  const texture = new CanvasTexture(canvas)
  texture.wrapS = texture.wrapT = RepeatWrapping
  // the metres one picture covers
  const metres = {
    brick: 4,
    concrete: 4,
    metal: 4,
    panel: 4,
    timber: 4,
    stone: 5,
    ribs: 4,
    tiles: 4,
    slab: 8,
    grass: 260,
  }[kind]
  texture.repeat.set(1 / metres, 1 / metres)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

export type BuildingScene = {
  /** Shows a building; the camera moves only when `fit`. `colourOf`: an item's belts. */
  show: (building: Building, colourOf: (itemId: string) => string | null, fit: boolean) => void
  /** Takes away the roof and all storeys over `storey`, 0 the ground's; null puts them back. */
  open: (storey: number | null) => void
  fit: () => void
  dispose: () => void
}

/** A scene in `host`, filling it. Draws only when something changed. Throws without WebGL. */
export function buildingScene(host: HTMLElement): BuildingScene {
  const renderer = new WebGLRenderer({ antialias: true })
  renderer.setPixelRatio(Math.min(2, devicePixelRatio))
  renderer.shadowMap.enabled = true
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05
  host.append(renderer.domElement)

  const scene = new Scene()
  const dome = new SphereGeometry(1, 32, 48)
  const height = dome.getAttribute('position')
  const [low, top] = [new Color(HAZE), new Color('#3f7fb5')]
  const shades = Array.from({ length: height.count }, (_, i) =>
    low
      .clone()
      .lerp(top, Math.max(0, height.getY(i)) ** 0.6)
      .toArray(),
  )
  dome.setAttribute('color', new Float32BufferAttribute(shades.flat(), 3))
  const sky = new Mesh(
    dome,
    // three lays fog on after tone mapping: without either, sky and hazy land meet in one colour
    new MeshBasicMaterial({
      vertexColors: true,
      side: BackSide,
      depthWrite: false,
      fog: false,
      toneMapped: false,
    }),
  )
  const surroundings = new Scene()
  surroundings.add(sky)
  const pmrem = new PMREMGenerator(renderer)
  const environment = pmrem.fromScene(surroundings, 0, 0.1, 10)
  scene.environment = environment.texture
  scene.environmentIntensity = 0.55
  scene.add(sky)
  scene.add(new HemisphereLight('#dfe6ea', '#8a7f6c', 0.9))
  const sun = new DirectionalLight('#ffe4bd', 3.1)
  sun.castShadow = true
  sun.shadow.mapSize.set(4096, 4096)
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.12
  scene.add(sun, sun.target)
  const land = new Mesh(
    new CircleGeometry(1, 64).rotateX(-Math.PI / 2),
    new MeshStandardMaterial({ color: '#6b7355', roughness: 1, envMapIntensity: 0.4 }),
  )
  land.receiveShadow = true
  land.position.y = -0.6
  scene.add(land)

  const camera = new PerspectiveCamera(38, 1, 1, 10_000)
  const controls = new OrbitControls(camera, renderer.domElement)
  // left turns about the target, the middle button moves; the right one looks around (below)
  controls.mouseButtons = { LEFT: MOUSE.ROTATE, MIDDLE: MOUSE.PAN, RIGHT: null }
  controls.zoomToCursor = true

  let frame = 0
  const draw = () => {
    frame ||= requestAnimationFrame(() => {
      frame = 0
      sky.position.copy(camera.position)
      renderer.render(scene, camera)
    })
  }
  controls.addEventListener('change', () => {
    // panned or zoomed under the ground: back up, looking the same way
    const sunk = EYES - camera.position.y
    if (sunk > 0) {
      camera.position.y += sunk
      controls.target.y += sunk
    }
    draw()
  })

  const textures = new Map<Texture, CanvasTexture>()
  const texture = (kind: Texture) => {
    const made = textures.get(kind) ?? paint(kind)
    textures.set(kind, made)
    return made
  }
  const grass = texture('grass')
  land.material.map = grass
  let shown = new Group()
  let overhead = new Group()
  let storeys: Group[] = []
  let current: Building | null = null
  let inside: number | null = null

  const clear = () => {
    const materials = new Set<Material>()
    shown.traverse((o) => {
      if (!(o instanceof InstancedMesh)) return
      o.geometry.dispose()
      materials.add(o.material)
      o.dispose()
    })
    for (const m of materials) m.dispose()
    scene.remove(shown)
  }

  const look = () => {
    overhead.visible = inside === null
    storeys.forEach((g, i) => (g.visible = inside === null || i <= inside))
  }

  function show(building: Building, colourOf: (itemId: string) => string | null, fitted: boolean) {
    clear()
    current = building
    shown = new Group()
    overhead = new Group()
    storeys = building.cuts.map(() => new Group())
    shown.add(overhead, ...storeys)
    const storeyAt = (z: number) =>
      Math.max(
        0,
        building.cuts.findLastIndex((c) => c <= z),
      )
    look()

    const { colours, texture: wall, roofing } = building.style.palette
    const plain = (color: string, map: Texture | null, roughness = 0.85, metalness = 0) =>
      new MeshStandardMaterial({
        color,
        roughness,
        metalness,
        map: map && texture(map),
      })
    const materials: Record<Tone | 'shutter' | 'bark', Material> = {
      base: plain(colours.base, 'concrete'),
      wall: plain(colours.wall, wall),
      accent: plain(colours.accent, null, 0.6),
      frame: plain(colours.frame, null, 0.55, 0.3),
      roof:
        roofing === 'ribs'
          ? plain(colours.roof, roofing, 0.6, 0.25)
          : plain(colours.roof, roofing, 0.95),
      floor: plain(colours.floor, 'slab', 0.8),
      apron: plain(colours.apron, 'slab', 0.95),
      path: plain(colours.path, 'slab', 0.9),
      green: plain(colours.green, null, 1),
      bark: plain('#5b4636', null, 1),
      shutter: plain('#9a9ea1', null, 0.5, 0.4),
      light: new MeshBasicMaterial({ color: colours.light }),
      glass: new MeshStandardMaterial({
        color: colours.glass,
        roughness: 0.08,
        metalness: 0.35,
        transparent: true,
        opacity: 0.55,
        envMapIntensity: 1.8,
        depthWrite: false,
      }),
    }

    const alike = new Map<string, Piece[]>()
    for (const p of building.pieces) {
      const k = [
        p.kind,
        p.tone,
        p.form,
        p.size.x,
        p.size.y,
        p.size.z,
        p.rise,
        p.overhead,
        storeyAt(p.z),
      ].join()
      const same = alike.get(k)
      if (same) same.push(p)
      else alike.set(k, [p])
    }
    const matrix = new Matrix4()
    const one = new Vector3(1, 1, 1)
    for (const pieces of alike.values()) {
      const first = pieces[0]
      if (!first) continue
      for (const [tone, geometry] of shapesOf(first)) {
        const mesh = new InstancedMesh(geometry, materials[tone], pieces.length)
        pieces.forEach((p, i) => {
          matrix.compose(
            new Vector3(p.x, p.z, p.y).multiplyScalar(M),
            new Quaternion().setFromEuler(new Euler(0, (-p.turn * Math.PI) / 180, 0)),
            one,
          )
          mesh.setMatrixAt(i, matrix)
        })
        mesh.castShadow = tone !== 'glass' && tone !== 'light' && first.kind !== 'foundation'
        mesh.receiveShadow = tone !== 'light' && tone !== 'glass'
        ;(first.overhead ? overhead : storeys[storeyAt(first.z)])?.add(mesh)
      }
    }

    // what the floor holds: one unit box, stretched, a colour each
    const stand = (
      into: Group,
      solids: Solid[],
      material: Material,
      colour: (s: Solid) => string,
    ) => {
      const mesh = new InstancedMesh(new BoxGeometry(1, 1, 1), material, solids.length)
      const tint = new Color()
      solids.forEach(({ min, max, ...s }, i) => {
        matrix.compose(
          new Vector3(min.x + max.x, min.z + max.z, min.y + max.y).multiplyScalar(M / 2),
          new Quaternion(),
          // a hair in, so touching buildings read as several
          new Vector3((max.x - min.x) * M - 0.1, (max.z - min.z) * M, (max.y - min.y) * M - 0.1),
        )
        mesh.setMatrixAt(i, matrix)
        mesh.setColorAt(i, tint.set(colour({ min, max, ...s })))
      })
      mesh.castShadow = mesh.receiveShadow = true
      into.add(mesh)
    }
    const metal = new MeshStandardMaterial({ roughness: 0.55, metalness: 0.15 })
    storeys.forEach((into, storey) => {
      const here = building.solids.filter((s) => storeyAt(s.min.z) === storey)
      // three reads hsl() only in its older form, with commas
      stand(into, here, metal, (s) =>
        s.kind === 'machine'
          ? '#d98a3d'
          : (s.itemId && colourOf(s.itemId)?.replaceAll(' ', ',')) || '#c4c6cc',
      )
    })
    scene.add(shown)
    if (fitted) fit()
    draw()
  }

  function fit() {
    if (!current) return
    const { min, max } = current.bounds
    const middle = new Vector3(min.x + max.x, max.z, min.y + max.y).multiplyScalar(M / 2)
    const [w, d, h] = [(max.x - min.x) * M, (max.y - min.y) * M, max.z * M]
    const radius = Math.hypot(w, d, h) / 2
    const front = current.style.front
    // from a corner of the front, a little above the roofs, as near as every corner fits
    const back = new Vector3(0.75, 0.42, front).normalize()
    const right = new Vector3(0, 1, 0).cross(back).normalize()
    const up = back.clone().cross(right)
    const tall = Math.tan((camera.fov * Math.PI) / 360) * 0.9
    const halves = [-0.5, 0.5]
    const corners = halves.flatMap((x) =>
      halves.flatMap((y) => halves.map((z) => new Vector3(x * w, y * h, z * d))),
    )
    const far = Math.max(
      ...corners.map(
        (c) =>
          c.dot(back) +
          Math.max(Math.abs(c.dot(up)), Math.abs(c.dot(right)) / camera.aspect) / tall,
      ),
    )
    camera.position.copy(middle).addScaledVector(back, far)
    camera.near = Math.max(0.5, radius / 200)
    camera.far = radius * 40
    camera.updateProjectionMatrix()
    controls.target.copy(middle)
    controls.minDistance = 2
    controls.maxPolarAngle = Math.PI / 2 - 0.02
    controls.maxDistance = far * 4
    controls.update()
    sky.scale.setScalar(radius * 30)
    land.scale.setScalar(radius * 25)
    // the disc is stretched, its texture is not
    grass.repeat.setScalar((radius * 50) / 260)
    scene.fog = new Fog(HAZE, far * 1.3, radius * 16)
    // the sun low over the front's left shoulder, its shadow just covering the building
    sun.position
      .copy(middle)
      .add(new Vector3(-0.55, 0.75, 0.6 * front).normalize().multiplyScalar(radius * 2.5))
    sun.target.position.copy(middle)
    const c = sun.shadow.camera
    c.left = c.bottom = -radius * 1.15
    c.right = c.top = radius * 1.15
    c.near = radius * 0.5
    c.far = radius * 5
    c.updateProjectionMatrix()
    draw()
  }

  const resize = () => {
    const { clientWidth: w, clientHeight: h } = host
    if (!w || !h) return
    renderer.setSize(w, h)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    draw()
  }
  resize()
  const unfly = flyControls(camera, controls, renderer.domElement, {
    fit,
    depth() {
      const ray = new Raycaster()
      ray.setFromCamera(new Vector2(), camera)
      const seen = shown.children.filter((o) => o.visible)
      return ray.intersectObjects([land, ...seen])[0]?.distance ?? null
    },
  })
  const watch = new ResizeObserver(resize)
  watch.observe(host)

  return {
    show,
    fit,
    open(storey) {
      inside = storey
      look()
      draw()
    },
    dispose() {
      cancelAnimationFrame(frame)
      watch.disconnect()
      unfly()
      controls.dispose()
      clear()
      for (const t of textures.values()) t.dispose()
      environment.dispose()
      pmrem.dispose()
      for (const m of [sky, land]) {
        m.geometry.dispose()
        m.material.dispose()
      }
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}
