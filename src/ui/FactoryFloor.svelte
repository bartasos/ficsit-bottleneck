<script lang="ts">
  import {
    Background,
    BackgroundVariant,
    Controls,
    MiniMap,
    Panel,
    SvelteFlow,
    ViewportPortal,
    type Node,
    type Viewport,
  } from '@xyflow/svelte'
  import '@xyflow/svelte/dist/style.css'
  import type { ChainEdge } from '../core/graph'
  import {
    nudge,
    placeAt,
    STACK,
    type Belt,
    type Factory,
    type Joint,
    type Part,
    type Place,
    type Point,
    type Stack,
  } from '../core/factory'
  import { FOUNDATION } from '../core/layout'
  import type { LoadedPack } from '../state.svelte'
  import BeltLine from './BeltLine.svelte'
  import { itemColour } from './colours.svelte'
  import FloorLegend from './FloorLegend.svelte'
  import { linesLabel, metres, rate } from './format'
  import PartNode, { CM } from './nodes/PartNode.svelte'

  /**
   * `reasons`: why a recipe drawn as a marker has no row. `preview`: the floor with one part
   * moved, quickly, while it is dragged. `moved`: whether any part was moved by hand;
   * `onmove` moves one, `onreset` puts all back.
   */
  type Props = {
    factory: Factory
    preview: (id: string, place: Place) => Factory
    reasons: Map<string, string>
    data: LoadedPack
    moved: boolean
    onmove: (id: string, place: Place) => void
    onreset: () => void
  }
  let { factory, preview, reasons, data, moved, onmove, onreset }: Props = $props()

  const nodeTypes = { part: PartNode }

  const item = (id: string) => data.index.items.get(id)
  const form = (itemId: string) => item(itemId)?.form
  const flows = (p: Part) =>
    [...p.node.inputs, ...p.node.outputs]
      .map((f) => `${item(f.itemId)?.name ?? f.itemId} ${rate(f.ratePerMin, form(f.itemId))}`)
      .join(', ')
  function name(p: Part) {
    const n = p.node
    if (n.kind === 'recipe') return n.recipe.name
    if (n.kind === 'plan') return n.run.embed.name
    const f = n.outputs[0] ?? n.inputs[0]
    return f ? (item(f.itemId)?.name ?? f.itemId) : n.kind
  }
  function title(p: Part) {
    const n = p.node
    if (n.kind === 'recipe') {
      const building = data.index.machines.get(n.recipe.machineIds[0] ?? '')?.name ?? '?'
      const why = reasons.get(n.id)
      return `${n.recipe.name}: ${n.build.count} × ${building}${why ? `. ${why}` : ''}`
    }
    if (n.kind === 'plan') return `${n.run.embed.name}: a plan used as a building`
    return `${n.kind}: ${flows(p)}`
  }
  const carries = (e: ChainEdge) =>
    `${item(e.itemId)?.name ?? e.itemId} · ${rate(e.ratePerMin, form(e.itemId))}${linesLabel(e.lines)}`
  const named = (e: ChainEdge) => item(e.itemId)?.name ?? e.itemId
  const kind = (j: Joint) =>
    form(j.itemId) !== 'solid' ? 'Pipe junction' : j.split ? 'Splitter' : 'Merger'
  const height = (level: number) =>
    level ? `level ${level}, ${metres(level * STACK)} up` : 'on the floor'
  const to = (level: number) =>
    level ? `level ${level}, ${metres(level * STACK)} up` : 'the floor'
  const on = (level: number) => (level ? `on ${to(level)}` : 'on the floor')
  const lineName = (itemId: string, n: number) =>
    form(itemId) === 'solid' ? (n === 1 ? 'belt' : 'belts') : n === 1 ? 'pipe' : 'pipes'
  function stacked(s: Stack) {
    const [low = 0, high = 0] = [s.levels[0], s.levels.at(-1)]
    const n = s.levels.length
    return `${item(s.itemId)?.name ?? s.itemId} · ${n} ${lineName(s.itemId, n)} stacked here, from ${to(low)} to ${to(high)}, ${s.split ? 'split off' : 'merged into'} the line at its row edge`
  }
  // a splitter's or merger's box; a lift's
  const JOINT = 400
  const LIFT = 200
  /** A belt in pieces, each a run of stretches on one level. */
  function pieces(b: Belt) {
    const out: { level: number; points: Point[] }[] = []
    b.levels.forEach((level, i) => {
      const [p, q] = [b.points[i], b.points[i + 1]]
      if (!p || !q) return
      const last = out.at(-1)
      if (last?.level === level) last.points.push(q)
      else out.push({ level, points: [p, q] })
    })
    return out.map((piece, i) => ({ ...piece, belt: b, key: `${b.edge.id}|${b.line}|${i}` }))
  }
  // low levels drawn first, so a higher belt bridges over a lower one
  const drawn = $derived(factory.belts.flatMap(pieces).sort((a, b) => a.level - b.level))
  const lineKind = (e: ChainEdge) =>
    e.lines?.kind ?? (form(e.itemId) === 'solid' ? ('belt' as const) : ('pipe' as const))
  // the last Mk of belts and of pipes in the game data: the widest and fastest drawn
  const top = $derived({
    belt: Math.max(1, ...data.pack.transports.filter((t) => t.kind === 'belt').map((t) => t.mk)),
    pipe: Math.max(1, ...data.pack.transports.filter((t) => t.kind === 'pipe').map((t) => t.mk)),
  })
  // the item whose lines are lit: pinned in the legend, else hovered there or on a line
  let hovered = $state<string | null>(null)
  let pinned = $state<string | null>(null)
  let paused = $state(false)
  const lit = $derived(pinned ?? hovered)
  // the one level shown, the rest stepped back; null: all
  let shown = $state<number | null>(null)
  const off = (low: number, high = low) => shown !== null && (shown < low || shown > high)

  // the part being dragged and the slot it would go to; where Svelte Flow holds it is kept
  // out of the state, so the nodes are not made again at every step of the pointer
  let dragged = $state<string | null>(null)
  let slot = $state.raw<Place | null>(null)
  let held: Point | null = null
  const ahead = $derived(dragged && slot ? preview(dragged, slot) : null)
  // the columns stay where they are while a part is dragged, so the one under the pointer
  // is the one lit: only the parts in them move
  const columns = $derived(new Map(factory.columns.map((c) => [c.column, c])))
  const xOf = (p: Part) => columns.get(p.column)?.x ?? p.x
  const landing = $derived(ahead?.parts.find((p) => p.node.id === dragged))
  const band = $derived(slot && columns.get(slot.column))

  // Svelte Flow writes a dropped node's last position in a microtask after the drop: the
  // nodes are made again after it
  let drops = $state(0)
  let nodes = $derived.by(() => {
    void drops
    return (ahead ?? factory).parts.map((p): Node => ({
      id: p.node.id,
      type: 'part',
      position: p.node.id === dragged && held ? held : { x: xOf(p) * CM, y: p.y * CM },
      width: p.width * CM,
      height: p.height * CM,
      data: { part: p, name: name(p), title: title(p) },
      ariaRole: 'button',
      ariaLabel: `Move ${name(p)}`,
    }))
  })

  // where a dragged node's centre is, cm
  const centre = (n: Node) => ({
    x: (n.position.x + (n.width ?? 0) / 2) / CM,
    y: (n.position.y + (n.height ?? 0) / 2) / CM,
  })
  const same = (a: Place | null, b: Place | null) =>
    a === b || (!!a && !!b && a.column === b.column && a.rank === b.rank)
  function pull({ targetNode }: { targetNode: Node | null }) {
    if (!targetNode || dragged === null) return
    held = targetNode.position
    const next = placeAt(factory, targetNode.id, centre(targetNode))
    if (!same(next, slot)) slot = next
  }
  let cancelled = false
  function drop({ targetNode }: { targetNode: Node | null }) {
    const place =
      cancelled || !targetNode ? null : placeAt(factory, targetNode.id, centre(targetNode))
    const id = dragged
    dragged = null
    slot = null
    held = null
    cancelled = false
    queueMicrotask(() => drops++)
    if (place && id) onmove(id, place)
  }
  // the arrow keys move the focused part (Svelte Flow's own keyboard moves are off); Escape
  // calls a drag off, as Svelte Flow's drag ends on a mouse up anywhere
  const ways = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' } as const
  let el = $state<HTMLElement>()
  function key(e: KeyboardEvent) {
    if (e.key === 'Escape' && dragged !== null) {
      cancelled = true
      // on an element: Svelte Flow asks whether the node holds the event's target
      document.body.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, view: window }))
      return
    }
    const way = ways[e.key as keyof typeof ways]
    const node = (e.target as HTMLElement | null)?.closest<HTMLElement>('.svelte-flow__node')
    const id = node && el?.contains(node) ? node.dataset.id : undefined
    if (!way || !id) return
    e.preventDefault()
    const place = nudge(factory, id, way)
    if (place) onmove(id, place)
  }

  // bound with a value from the start, or Svelte Flow keeps its viewport to itself
  let viewport = $state<Viewport>({ x: 0, y: 0, zoom: 1 })
  // zoomed out so far that a foundation is a few px: the rows' own grids go
  const far = $derived(FOUNDATION * CM * viewport.zoom < 6)
</script>

<svelte:window onkeydown={key} />

<div
  bind:this={el}
  class="flow"
  class:far
  class:paused
  role="application"
  aria-label="Floor plan of the whole chain: drag a row or press the arrow keys to move it"
  style:--zoom={viewport.zoom}
>
  <SvelteFlow
    bind:nodes
    bind:viewport
    {nodeTypes}
    fitView
    minZoom={0.01}
    maxZoom={8}
    nodesConnectable={false}
    elementsSelectable={false}
    disableKeyboardA11y
    deleteKey={null}
    onnodedragstart={({ targetNode }) => (dragged = targetNode?.id ?? null)}
    onnodedrag={pull}
    onnodedragstop={drop}
  >
    <ViewportPortal target="back">
      <svg
        class="belts"
        class:faded={dragged !== null}
        width={factory.width * CM}
        height={factory.height * CM}
        viewBox="0 0 {factory.width} {factory.height}"
        aria-hidden="true"
      >
        {#if band}
          <rect
            class="band"
            x={band.x}
            y={0}
            width={band.width}
            height={Math.max(factory.height, ahead?.height ?? 0)}
          />
        {/if}
        <g class="lines" class:focus={lit !== null}>
          {#each drawn as { belt: { edge, line }, level, points, key } (key)}
            <g
              class="edge up"
              class:lit={lit === edge.itemId}
              class:off={off(level)}
              style:--level={level}
              role="presentation"
              onpointerenter={() => (hovered = edge.itemId)}
              onpointerleave={() => (hovered = null)}
            >
              <title>
                {carries(edge)}{(edge.lines?.count ?? 1) > 1
                  ? ` · ${lineKind(edge)} ${line + 1} of ${edge.lines?.count}`
                  : ''} · {height(level)}
              </title>
              <BeltLine
                points={points.map((q) => `${q.x},${q.y}`).join(' ')}
                kind={lineKind(edge)}
                lines={edge.lines}
                top={top[lineKind(edge)]}
                colour={itemColour(edge.itemId)}
                cased={level > 0}
              />
            </g>
          {/each}
          {#each factory.joints as j, i (i)}
            <rect
              class="joint up {form(j.itemId) === 'solid' ? 'solid' : 'fluid'}"
              class:lit={lit === j.itemId}
              class:off={off(j.level)}
              style:--c={itemColour(j.itemId)}
              style:--level={j.level}
              x={j.x - JOINT / 2}
              y={j.y - JOINT / 2}
              width={JOINT}
              height={JOINT}
            >
              <title>{kind(j)} · {item(j.itemId)?.name ?? j.itemId} · {height(j.level)}</title>
            </rect>
          {/each}
          <!-- a square on each level it passes, so it reaches from the line below to the one above -->
          {#each factory.lifts as l, i (i)}
            <g
              class="lift {form(l.itemId) === 'solid' ? 'solid' : 'fluid'}"
              class:lit={lit === l.itemId}
              class:off={off(l.low, l.high)}
              style:--c={itemColour(l.itemId)}
            >
              <title>
                {form(l.itemId) === 'solid' ? 'Lift' : 'Pipe up'} · {item(l.itemId)?.name ??
                  l.itemId}
                · from {to(l.low)} to {to(l.high)}
              </title>
              {#each { length: l.high - l.low + 1 }, k (k)}
                <rect
                  class="up"
                  style:--level={l.low + k}
                  x={l.x - LIFT / 2}
                  y={l.y - LIFT / 2}
                  width={LIFT}
                  height={LIFT}
                />
              {/each}
            </g>
          {/each}
          {#each factory.crossings as c, i (i)}
            <circle class="crossing" class:off={off(c.level)} cx={c.x} cy={c.y}>
              <title>{named(c.over)} over {named(c.under)}, {height(c.level)}</title>
            </circle>
          {/each}
          {#each factory.clashes as c, i (i)}
            <circle class="clash" class:off={off(c.low, c.high)} cx={c.x} cy={c.y}>
              <title>
                {form(c.itemId) === 'solid' ? 'Lift' : 'Pipe up'} · {item(c.itemId)?.name ??
                  c.itemId} from {to(c.low)} to {to(c.high)}, in the way of {named(c.belt)}
                {on(c.level)}
              </title>
            </circle>
          {/each}
          <!-- a line's belts stacked at its row edge, how many: above the line end -->
          {#each factory.stacks as s, i (i)}
            <g
              class="stack"
              class:lit={lit === s.itemId}
              class:off={off(s.levels[0] ?? 0, s.levels.at(-1))}
              style:--c={itemColour(s.itemId)}
              transform="translate({s.x} {s.y})"
            >
              <title>{stacked(s)}</title>
              <g class="badge">
                <rect x={-12} y={-21} width={24} height={14} rx={3} />
                <text y={-10}>×{s.levels.length}</text>
              </g>
            </g>
          {/each}
        </g>
        {#if landing}
          <rect
            class="landing"
            x={xOf(landing)}
            y={landing.y}
            width={landing.width}
            height={landing.height}
          />
        {/if}
      </svg>
    </ViewportPortal>
    <Background variant={BackgroundVariant.Dots} gap={FOUNDATION * CM} />
    <Controls showLock={false} />
    <MiniMap pannable zoomable />
    {#if moved}
      <Panel position="top-left">
        <button onclick={onreset}>Reset layout</button>
      </Panel>
    {/if}
    <Panel position="top-right">
      <FloorLegend
        belts={factory.belts}
        clashes={factory.clashes.length > 0}
        {data}
        {top}
        bind:hovered
        bind:pinned
        bind:paused
        bind:shown
      />
    </Panel>
  </SvelteFlow>
</div>

<style>
  .flow {
    position: relative;
    flex: 1;
    min-height: 0;
    margin-top: 8px;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    overflow: hidden;
    --w: calc(1px / var(--zoom, 1));
  }
  /* parts slide to where they go; the one held follows the pointer */
  .flow :global(.svelte-flow__node:not(.dragging)) {
    transition: transform 200ms ease;
  }
  .flow :global(.svelte-flow__node:focus-visible) {
    outline: calc(2 * var(--w)) solid var(--accent);
    outline-offset: calc(2 * var(--w));
  }
  .far :global(.grid) {
    display: none;
  }
  .belts {
    position: absolute;
    overflow: visible;
    pointer-events: none;
    transition: opacity 150ms 200ms;
  }
  .belts * {
    vector-effect: non-scaling-stroke;
  }
  /* the belts fade while a part is dragged, and come back once the parts have slid */
  .belts.faded .lines {
    opacity: 0.2;
    transition: opacity 150ms;
  }
  .lines {
    transition: opacity 150ms 200ms;
  }
  .edge,
  .joint,
  .lift,
  .crossing,
  .clash,
  .stack {
    pointer-events: visiblePainted;
  }
  /* a level up drawn 3 px up and right on screen (in the belts' cm: 30 × --w), or 40 cm
     zoomed in so far that is more: lines stacked in one lane then stand apart */
  .up {
    --rise: calc(max(30 * var(--w), 40px) * var(--level, 0));
    transform: translate(var(--rise), calc(-1 * var(--rise)));
  }
  /* one item lit, or one level shown: the other lines step back */
  .focus .edge:not(.lit),
  .focus .joint:not(.lit),
  .focus .lift:not(.lit),
  .focus .stack:not(.lit),
  .off {
    opacity: 0.12;
  }
  .off {
    pointer-events: none;
  }
  .joint,
  .lift {
    fill: var(--panel);
    stroke-width: var(--w);
  }
  .solid {
    stroke: var(--c, var(--belt));
  }
  .fluid {
    stroke: var(--c, var(--pipe));
  }
  .lift {
    fill: var(--c, var(--belt));
    stroke: var(--bg);
  }
  /* a ring 3 m across, at least 6 px on screen; dashed round a lift in a belt's way */
  .crossing,
  .clash {
    r: max(150px, calc(30px / var(--zoom, 1)));
    fill: none;
    stroke: var(--text);
    stroke-width: var(--w);
  }
  .clash {
    stroke: var(--accent);
    stroke-width: calc(1.5 * var(--w));
    stroke-dasharray: calc(3 * var(--w)) calc(2 * var(--w));
  }
  /* the badge the same size on screen at any zoom: 1 px on screen is 10 cm at zoom 1 */
  .badge {
    transform: scale(calc(10 / var(--zoom, 1)));
  }
  .badge rect {
    fill: var(--c);
    stroke: var(--bg);
  }
  .badge text {
    fill: var(--bg);
    font-size: 10px;
    font-weight: 700;
    text-anchor: middle;
  }
  .band {
    fill: var(--accent);
    fill-opacity: 0.06;
  }
  .landing {
    fill: var(--accent);
    fill-opacity: 0.08;
    stroke: var(--accent);
    stroke-width: calc(1.5 * var(--w));
    stroke-dasharray: calc(6 * var(--w)) calc(4 * var(--w));
  }
</style>
