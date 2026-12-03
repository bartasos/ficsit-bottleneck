<script lang="ts">
  import {
    Background,
    BackgroundVariant,
    Controls,
    MiniMap,
    SvelteFlow,
    type Edge,
    type Node,
  } from '@xyflow/svelte'
  import '@xyflow/svelte/dist/style.css'
  import { layoutGraph, type ChainGraph, type ChainNode, type Lines } from '../core/graph'
  import type { PackIndex } from '../core/pack'
  import { rate } from './format'
  import IoNode from './nodes/IoNode.svelte'
  import RecipeNode from './nodes/RecipeNode.svelte'

  type Props = {
    graph: ChainGraph
    index: PackIndex
    onrate: (recipeId: string, rate: number) => void
  }
  let { graph, index, onrate }: Props = $props()

  const nodeTypes = { recipe: RecipeNode, io: IoNode }

  // must match the card CSS in nodes/: borders 2, header 60, labels 26, 54 per port row, footer 40
  const size = (n: ChainNode) =>
    n.kind === 'recipe'
      ? { width: 440, height: 128 + 54 * Math.max(n.inputs.length, n.outputs.length) }
      : { width: 260, height: 60 }

  // belt or pipe shows in the unit: m³ flows run in pipes
  const linesLabel = (l: Lines | null) =>
    l ? ` · ${l.count > 1 ? `${l.count}× ` : ''}Mk.${l.mk}` : ''

  // re-derived when the plan changes; dragging a node overrides it until then
  let nodes = $derived.by(() => {
    const at = layoutGraph(graph, size)
    return graph.nodes.map((n): Node => ({
      id: n.id,
      type: n.kind === 'recipe' ? 'recipe' : 'io',
      position: at.get(n.id) ?? { x: 0, y: 0 },
      data: { node: n, onrate },
      ...size(n),
    }))
  })
  let edges = $derived(
    graph.edges.map((e): Edge => ({
      id: e.id,
      source: e.source,
      target: e.target,
      sourceHandle: `out:${e.itemId}`,
      targetHandle: `in:${e.itemId}`,
      label: rate(e.ratePerMin, index.items.get(e.itemId)?.form) + linesLabel(e.lines),
    })),
  )
</script>

<div class="canvas">
  <SvelteFlow
    bind:nodes
    bind:edges
    {nodeTypes}
    fitView
    minZoom={0.05}
    nodesConnectable={false}
    deleteKey={null}
  >
    <Background variant={BackgroundVariant.Dots} gap={20} />
    <Controls showLock={false} />
    <MiniMap pannable zoomable />
  </SvelteFlow>
</div>

<style>
  .canvas {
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
  .canvas :global(.svelte-flow__edge-label) {
    font-size: 11px;
    padding: 1px 6px;
    border-radius: 999px;
    border: 1px solid var(--border);
  }
  .canvas :global(.svelte-flow__handle) {
    width: 10px;
    height: 10px;
    border-width: 2px;
  }
  .canvas :global(.svelte-flow__node.selected > div) {
    border-color: var(--accent);
  }
</style>
