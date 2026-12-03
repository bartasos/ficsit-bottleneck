<script lang="ts">
  import {
    Background,
    BackgroundVariant,
    Controls,
    MiniMap,
    Panel,
    SvelteFlow,
    type Edge,
    type Node,
    type Viewport,
  } from '@xyflow/svelte'
  import '@xyflow/svelte/dist/style.css'
  import { untrack, type Snippet } from 'svelte'
  import { layoutGraph, type ChainGraph, type Lines } from '../core/graph'
  import type { Module } from '../core/modules'
  import type { PackIndex } from '../core/pack'
  import { app } from '../state.svelte'
  import { card, getChain, setTrace, size } from './chain-context'
  import { rate, recipes } from './format'
  import HandTools from './HandTools.svelte'
  import IoNode from './nodes/IoNode.svelte'
  import ModuleNode from './nodes/ModuleNode.svelte'
  import PlanNode from './nodes/PlanNode.svelte'
  import RecipeNode from './nodes/RecipeNode.svelte'

  type Props = {
    graph: ChainGraph
    index: PackIndex
    modules: Module[]
    /** Which canvas this is, for cursors and selections in a shared plan: `chain` or a module id. */
    canvas: string
    /** The main canvas: a minimap, and recipe cards dropped on a module card join it. */
    main?: boolean
    /** Toolbar content while nothing is selected. */
    idle?: Snippet
  }
  let { graph, index, modules, canvas, main = false, idle }: Props = $props()

  const chain = getChain()
  const nodeTypes = { recipe: RecipeNode, module: ModuleNode, plan: PlanNode, io: IoNode }

  // belt or pipe shows in the unit: m³ flows run in pipes
  const linesLabel = (l: Lines | null) =>
    l ? ` · ${l.count > 1 ? `${l.count}× ` : ''}Mk.${l.mk}` : ''

  // one node selected: light up what feeds it and what it feeds
  let selected = $state<string[]>([])
  let selectedEdges = $state<string[]>([])

  // re-derived when the graph changes, keeping the selection; dragging a node overrides
  // it until then. Placed by hand, or laid out.
  let nodes = $derived.by(() => {
    const at = graph.at ?? layoutGraph(graph, size)
    const keep = untrack(() => new Set(selected))
    return graph.nodes.map((n): Node => ({
      id: n.id,
      type: card(n) ? n.kind : 'io',
      position: at.get(n.id) ?? { x: 0, y: 0 },
      data: { node: n },
      selected: keep.has(n.id),
      ...size(n),
    }))
  })
  const trace = $derived.by(() => {
    const focus = selected.length === 1 ? selected[0] : undefined
    if (!focus) return null
    const walk = (from: 'source' | 'target', to: 'source' | 'target') => {
      const seen = new Set([focus])
      for (const id of seen) for (const e of graph.edges) if (e[from] === id) seen.add(e[to])
      return seen
    }
    return { up: walk('target', 'source'), down: walk('source', 'target') }
  })
  const related = $derived(trace && new Set([...trace.up, ...trace.down]))
  const lit = (e: { source: string; target: string }) =>
    !trace ||
    (trace.up.has(e.source) && trace.up.has(e.target)) ||
    (trace.down.has(e.source) && trace.down.has(e.target))
  // what the others in a shared plan point at and have selected on this canvas
  const others = $derived(app.room?.others ?? [])
  const peers = $derived(
    new Map(
      others.flatMap((p) =>
        p.selected?.canvas === canvas ? p.selected.ids.map((id) => [id, p.color] as const) : [],
      ),
    ),
  )
  const cursors = $derived(
    others.flatMap((p) => (p.cursor?.canvas === canvas ? [{ ...p, at: p.cursor }] : [])),
  )
  setTrace({
    get related() {
      return related
    },
    get peers() {
      return peers
    },
  })

  // bound with a value from the start, or Svelte Flow keeps its viewport to itself
  let viewport = $state<Viewport>({ x: 0, y: 0, zoom: 1 })
  function point(e: PointerEvent) {
    const room = app.room
    if (!room) return
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const { x, y, zoom } = viewport
    room.point({
      canvas,
      x: (e.clientX - box.left - x) / zoom,
      y: (e.clientY - box.top - y) / zoom,
    })
  }
  // a canvas that goes away takes its selection with it
  $effect(() => () => app.room?.select(canvas, []))

  // the middle of the view, in canvas coordinates: where a node added by hand goes
  function centre() {
    const { x, y, zoom } = viewport
    return {
      x: ((el?.clientWidth ?? 0) / 2 - x) / zoom,
      y: ((el?.clientHeight ?? 0) / 2 - y) / zoom,
    }
  }

  // jumping to someone's pointer: centred here at the current zoom; a window opened for it
  // centres it instead of fitting its canvas to view
  let el = $state<HTMLElement>()
  const fit = untrack(() => app.jump?.canvas !== canvas)
  $effect(() => {
    const to = app.jump
    if (!to || !el) return
    const { clientWidth: width, clientHeight: height } = el
    untrack(() => {
      if (to.canvas === canvas) {
        const { zoom } = viewport
        viewport = { x: width / 2 - to.x * zoom, y: height / 2 - to.y * zoom, zoom }
        if (!main) chain.actions.raise(canvas)
        app.jump = null
      } else if (main && !chain.open.has(to.canvas)) {
        if (modules.some((m) => m.id === to.canvas)) chain.actions.toggle(to.canvas)
        else app.jump = null // a module this browser doesn't have
      }
    })
  })

  let edges = $derived(
    graph.edges.map((e): Edge => ({
      id: e.id,
      source: e.source,
      target: e.target,
      sourceHandle: `out:${e.itemId}`,
      targetHandle: `in:${e.itemId}`,
      label: rate(e.ratePerMin, index.items.get(e.itemId)?.form) + linesLabel(e.lines),
      class: lit(e) ? '' : 'dim',
    })),
  )

  // the recipes a selection stands for: a module node stands for all of its own
  const byId = $derived(new Map(graph.nodes.map((n) => [n.id, n])))
  const picked = $derived(
    selected.flatMap((id) => {
      const n = byId.get(id)
      return n?.kind === 'recipe' ? [n.id] : n?.kind === 'module' ? n.module.nodeIds : []
    }),
  )

  // a recipe card dropped on a module card of this canvas joins that module; a node
  // drawn by hand stays where it was dropped
  function drop({ nodes: dragged, event }: { nodes: Node[]; event: MouseEvent | TouchEvent }) {
    if (chain.hand) return chain.actions.move(dragged.map((n) => [n.id, n.position]))
    const at = 'changedTouches' in event ? event.changedTouches[0] : event
    const root = (event.target as Element | null)?.closest('.svelte-flow')
    if (!main || !at || !root) return
    const ids = new Set(dragged.map((n) => n.id))
    const hit = document
      .elementsFromPoint(at.clientX, at.clientY)
      .map((el) => el.closest<HTMLElement>('.svelte-flow__node-module'))
      .find((el) => el && root.contains(el) && !ids.has(el.dataset.id ?? ''))
    const target = hit?.dataset.id?.replace(/^module:/, '')
    const moving = dragged.filter((n) => n.type === 'recipe').map((n) => n.id)
    if (target && moving.length) chain.actions.assign(moving, target)
  }
</script>

<div
  class="flow"
  class:main
  role="presentation"
  bind:this={el}
  onpointermove={point}
  onpointerleave={() => app.room?.point(null)}
>
  <SvelteFlow
    bind:nodes
    bind:edges
    bind:viewport
    {nodeTypes}
    fitView={fit}
    minZoom={0.05}
    nodesConnectable={chain.hand}
    deleteKey={null}
    isValidConnection={(c) =>
      c.source !== c.target &&
      !!c.sourceHandle &&
      c.sourceHandle.slice(4) === c.targetHandle?.slice(3)}
    onbeforeconnect={(c) => {
      // the link goes into the plan; the edge comes back from it
      chain.actions.connect(c.source, c.target, c.sourceHandle?.slice(4) ?? '')
      return false
    }}
    onselectionchange={({ nodes, edges }) => {
      // Svelte Flow calls this inside its own effect: reading state here would make it a dependency
      const ids = nodes.map((n) => n.id)
      selected = ids
      selectedEdges = edges.map((e) => e.id)
      untrack(() => {
        app.room?.select(canvas, ids)
        // one recipe card picked: its settings open; picking anything else leaves them
        const [one] = ids
        if (ids.length === 1 && one?.startsWith('recipe:')) chain.actions.inspect(one.slice(7))
      })
    }}
    onpaneclick={() => chain.actions.inspect(null)}
    onnodedragstop={drop}
  >
    <Background variant={BackgroundVariant.Dots} gap={20} />
    <Controls showLock={false} />
    {#if main}
      <MiniMap pannable zoomable />
      <Panel position="top-center">
        <HandTools
          nodes={selected}
          edges={selectedEdges}
          {centre}
          onselect={(ids) => (selected = ids)}
        />
      </Panel>
    {/if}
    {#if (picked.length && !chain.hand) || idle}
      <Panel position="top-right">
        <div class="toolbar">
          {#if picked.length && !chain.hand}
            <span class="muted">{recipes(picked.length)}</span>
            <button onclick={() => chain.actions.assign(picked, 'new')}>Group</button>
            {#if modules.length}
              <select
                aria-label="Move to module"
                value=""
                onchange={(e) => chain.actions.assign(picked, e.currentTarget.value)}
              >
                <option value="" disabled>Move to…</option>
                {#each modules as m (m.id)}<option value={m.id}>{m.name}</option>{/each}
              </select>
            {/if}
            <button onclick={() => chain.actions.assign(picked, null)}>Ungroup</button>
          {:else if idle}
            {@render idle()}
          {/if}
        </div>
      </Panel>
    {/if}
  </SvelteFlow>
  {#each cursors as p (p.id)}
    <div
      class="cursor"
      style:--who="var(--person-{p.color})"
      style:translate="{p.at.x * viewport.zoom + viewport.x}px {p.at.y * viewport.zoom +
        viewport.y}px"
    >
      <svg width="16" height="18" viewBox="0 0 16 18" aria-hidden="true">
        <path d="M1 1v14l4-4 3 6 2.5-1-3-6H13z" />
      </svg>
      <span>{p.name}</span>
    </div>
  {/each}
</div>

<style>
  .flow {
    position: relative;
    height: 100%;
    container-type: inline-size;
    --xy-background-color: var(--bg);
    --xy-background-pattern-dots-color: var(--border);
    --xy-edge-stroke: var(--muted);
    --xy-edge-stroke-selected: var(--accent);
    --xy-edge-label-background-color: var(--raised);
    --xy-edge-label-color: var(--text);
    --xy-handle-background-color: var(--bg);
    --xy-handle-border-color: var(--muted);
    --xy-minimap-background-color: var(--panel);
    --xy-minimap-node-background-color: var(--raised);
    --xy-controls-button-background-color: var(--raised);
    --xy-controls-button-background-color-hover: var(--border);
    --xy-controls-button-color: var(--text);
    --xy-controls-button-border-color: var(--border);
    --xy-attribution-background-color: transparent;
  }
  /* a narrow chain canvas: the middle toolbar moves left, after the graph / table switch,
     and the corner toolbar goes below it */
  @container (max-width: 1200px) {
    .main :global(.svelte-flow__panel.top.center) {
      left: 120px;
      max-width: calc(100% - 140px);
      transform: none;
    }
    .main :global(.svelte-flow__panel.top.right) {
      top: 48px;
    }
  }
  .flow :global(.svelte-flow__edge-label) {
    font-size: 11px;
    padding: 1px 6px;
    border-radius: 999px;
    border: 1px solid var(--border);
  }
  .flow :global(.svelte-flow__edge.dim) {
    opacity: 0.12;
  }
  .flow :global(.svelte-flow__handle) {
    width: 10px;
    height: 10px;
    border-width: 2px;
  }
  .flow :global(.svelte-flow__node.selected > div) {
    border-color: var(--accent);
  }
  .cursor {
    position: absolute;
    top: 0;
    left: 0;
    z-index: 10;
    display: flex;
    align-items: flex-start;
    pointer-events: none;
    transition: translate 80ms linear;
  }
  .cursor path {
    fill: var(--who);
    stroke: var(--bg);
    stroke-width: 1.2;
  }
  .cursor span {
    margin: 14px 0 0 -2px;
    padding: 1px 6px;
    border-radius: 4px;
    background: var(--who);
    color: var(--bg);
    font-size: 11px;
    font-weight: 600;
    white-space: nowrap;
  }
  .toolbar {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 6px 8px;
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 8px;
    font-size: 12px;
  }
  .muted {
    color: var(--muted);
  }
</style>
