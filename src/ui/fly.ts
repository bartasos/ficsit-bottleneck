import { Euler, Vector3, type PerspectiveCamera } from 'three'
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

/** What each key moves along: right, up, forward. By place on the keyboard, whatever its layout. */
const KEYS: Record<string, [number, number, number]> = {
  KeyW: [0, 0, 1],
  KeyS: [0, 0, -1],
  KeyA: [-1, 0, 0],
  KeyD: [1, 0, 0],
  KeyQ: [0, -1, 0],
  KeyE: [0, 1, 0],
  ArrowUp: [0, 0, 1],
  ArrowDown: [0, 0, -1],
  ArrowLeft: [-1, 0, 0],
  ArrowRight: [1, 0, 0],
}
/** Metres a second at first; held on, it grows to `RUN` times that over `RAMP` seconds. */
const SPEED = 15
const RUN = 3
const RAMP = 2
const SHIFT = 4
/** Radians a pixel of mouse turns the view. */
const TURN = 0.003
/** The camera stays this far above the ground, m, however it moves. */
export const EYES = 1.7
/** With only sky ahead, the point to orbit is this far off, m. */
const FAR = 100
/** How far down orbiting goes on its own: just short of level. */
const LEVEL = Math.PI / 2 - 0.02

/**
 * Flies the camera as the Unity editor's Scene view does, beside what `controls` do: hold the
 * right button to look around, WASD or arrows to move, Q and E down and up, Shift faster,
 * the wheel while looking to set the speed, F for `fit`. Keys count while the canvas has the
 * focus, which a click gives it. `depth`: how far off what the camera looks at is, m, or null
 * for the sky. Returns what takes it all off again.
 */
export function flyControls(
  camera: PerspectiveCamera,
  controls: OrbitControls,
  canvas: HTMLElement,
  { fit, depth }: { fit: () => void; depth: () => number | null },
): () => void {
  const held = new Set<string>()
  let looking: number | null = null
  let pace = 1
  let frame = 0
  let last = 0
  let since = 0

  /** Puts the target `ahead` of the camera: the controls then turn about it from there. */
  const aim = (ahead: Vector3) => {
    controls.target.copy(camera.position).add(ahead)
    // looking up puts the target over the camera, which orbiting alone does not allow
    controls.maxPolarAngle = Math.max(LEVEL, ahead.clone().negate().angleTo(camera.up) + 1e-4)
    controls.update()
  }

  /** After a flight: turn about, and zoom toward, what is in the middle of the view. */
  const settle = () => {
    const ahead = controls.target.clone().sub(camera.position)
    aim(ahead.setLength(Math.max(controls.minDistance, depth() ?? FAR)))
  }

  const step = (now: number) => {
    frame = 0
    const way = new Vector3()
    for (const code of held) way.add(new Vector3(...(KEYS[code] ?? [0, 0, 0])))
    const moving = [...held].some((code) => code in KEYS)
    if (!moving) {
      last = 0
      if (looking === null) settle()
      return
    }
    if (!last) last = since = now
    const seconds = Math.min(0.1, (now - last) / 1000)
    last = now
    const ramp = 1 + (RUN - 1) * Math.min(1, (now - since) / 1000 / RAMP)
    const fast = held.has('ShiftLeft') || held.has('ShiftRight') ? SHIFT : 1
    if (way.lengthSq()) {
      const ahead = controls.target.clone().sub(camera.position)
      const right = new Vector3().crossVectors(ahead, camera.up).normalize()
      const move = right
        .multiplyScalar(way.x)
        .addScaledVector(camera.up, way.y)
        .addScaledVector(ahead.clone().normalize(), way.z)
        .setLength(SPEED * pace * ramp * fast * seconds)
      camera.position.add(move)
      camera.position.y = Math.max(EYES, camera.position.y)
      aim(ahead)
    }
    frame = requestAnimationFrame(step)
  }

  const down = (e: PointerEvent) => {
    canvas.focus({ preventScroll: true })
    if (e.button !== 2 || e.pointerType !== 'mouse') return
    looking = e.pointerId
    canvas.setPointerCapture(e.pointerId)
    canvas.style.cursor = 'none'
  }
  const move = (e: PointerEvent) => {
    if (e.pointerId !== looking) return
    const ahead = controls.target.clone().sub(camera.position)
    const { x, y, z } = ahead
    const steep = Math.PI / 2 - 0.02
    const pitch = Math.asin(y / ahead.length()) - e.movementY * TURN
    const yaw = Math.atan2(-x, -z) - e.movementX * TURN
    const turn = new Euler(Math.min(steep, Math.max(-steep, pitch)), yaw, 0, 'YXZ')
    aim(new Vector3(0, 0, -ahead.length()).applyEuler(turn))
  }
  const up = (e: PointerEvent) => {
    if (e.pointerId !== looking || (e.type === 'pointerup' && e.button !== 2)) return
    looking = null
    settle()
    canvas.style.cursor = ''
  }
  const wheel = (e: WheelEvent) => {
    if (looking === null) return
    // the speed, not the zoom, while looking
    e.preventDefault()
    e.stopImmediatePropagation()
    pace = Math.min(8, Math.max(0.1, pace * (e.deltaY < 0 ? 1.2 : 1 / 1.2)))
  }
  const press = (e: KeyboardEvent) => {
    // Ctrl+Z and the like stay the app's
    if (e.ctrlKey || e.metaKey) return
    if (e.code === 'KeyF') fit()
    if (!(e.code in KEYS) && !e.code.startsWith('Shift')) return
    e.preventDefault()
    held.add(e.code)
    frame ||= requestAnimationFrame(step)
  }
  const release = (e: KeyboardEvent) => {
    held.delete(e.code)
    // else letting go of Alt after an orbit opens the browser's menu
    if (e.key === 'Alt') e.preventDefault()
  }
  const rest = () => held.clear()

  canvas.tabIndex = 0
  canvas.addEventListener('pointerdown', down)
  canvas.addEventListener('pointermove', move)
  canvas.addEventListener('pointerup', up)
  canvas.addEventListener('pointercancel', up)
  canvas.addEventListener('wheel', wheel, { capture: true, passive: false })
  canvas.addEventListener('keydown', press)
  canvas.addEventListener('keyup', release)
  canvas.addEventListener('blur', rest)
  return () => {
    cancelAnimationFrame(frame)
    canvas.removeEventListener('pointerdown', down)
    canvas.removeEventListener('pointermove', move)
    canvas.removeEventListener('pointerup', up)
    canvas.removeEventListener('pointercancel', up)
    canvas.removeEventListener('wheel', wheel, { capture: true })
    canvas.removeEventListener('keydown', press)
    canvas.removeEventListener('keyup', release)
    canvas.removeEventListener('blur', rest)
  }
}
