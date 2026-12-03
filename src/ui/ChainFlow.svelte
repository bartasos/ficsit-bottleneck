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
  } from '@xyflow/svelte'
  import '@xyflow/svelte/dist/style.css'
  import type { Snippet } from 'svelte'
  import { layoutGraph, type ChainGraph, type ChainNode, type Lines } from '../core/graph'
  import type { Module } from '../core/modules'
  import type { PackIndex } from '../core/pack'
  import { getChain, setTrace } from './chain-context'
  import { rate, recipes } from './format'
  import IoNode from './nodes/IoNode.svelte'
  import ModuleNode from './nodes/ModuleNode.svelte'
  import RecipeNode from './nodes/RecipeNode.svelte'

  type Props = {
    graph: ChainGraph
    index: PackIndex
    modules: Module[]
    /** The main canvas: a minimap, and recipe cards dropped on a module card join it. */
    main?: boolean
    /** Toolbar content while nothing is selected. */
    idle?: Snippet
  }
  let { graph, index, modules, main = false, idle }: Props = $props()

  const chain = getChain()
  const nodeTypes = { recipe: RecipeNode, module: ModuleNode, io: IoNode }

  // must match the card CSS in nodes/: borders 2, header 60, labels 26, 54 per port row, footer 40
  const size = (n: ChainNode) =>
    n.kind === 'recipe' || n.kind === 'module'
      ? { width: 440, height: 128 + 54 * Math.max(n.inputs.length, n.outputs.length) }
      : { width: 260, height: 60 }

  // belt or pipe shows in the unit: m³ flows run in pipes
  const linesLabel = (l: Lines | null) =>
    l ? ` · ${l.count > 1 ? `${l.count}× ` : ''}Mk.${l.mk}` : ''

  // re-derived when the graph changes; dragging a node overrides it until then
  let nodes = $derived.by(() => {
    const at = layoutGraph(graph, size)
    return graph.nodes.map((n): Node => ({
      id: n.id,
      type: n.kind === 'recipe' || n.kind === 'module' ? n.kind : 'io',
      position: at.get(n.id) ?? { x: 0, y: 0 },
      data: { node: n },
      ...size(n),
    }))
  })

  // one node selected: light up what feeds it and what it feeds
  let selected = $state<string[]>([])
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
  setTrace({
    get related() {
      return related
    },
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

  // a recipe card dropped on a module card of this canvas joins that module
  function drop({ nodes: dragged, event }: { nodes: Node[]; event: MouseEvent | TouchEvent }) {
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

<div class="flow">
  <SvelteFlow
    bind:nodes
    bind:edges
    {nodeTypes}
    fitView
    minZoom={0.05}
    nodesConnectable={false}
    deleteKey={null}
    onselectionchange={({ nodes }) => (selected = nodes.map((n) => n.id))}
    onnodedragstop={drop}
  >
    <Background variant={BackgroundVariant.Dots} gap={20} />
    <Controls showLock={false} />
    {#if main}<MiniMap pannable zoomable />{/if}
    {#if picked.length || idle}
      <Panel position="top-right">
        <div class="toolbar">
          {#if picked.length}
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
</div>

<style>
  .flow {
    height: 100%;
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
