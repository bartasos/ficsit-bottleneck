<script lang="ts">
  import { Background, Controls, SvelteFlow, type Edge, type Node } from '@xyflow/svelte'
  import '@xyflow/svelte/dist/style.css'

  let nodes = $state.raw<Node[]>([
    { id: 'ore', position: { x: 0, y: 0 }, data: { label: 'Iron Ore' } },
    { id: 'smelter', position: { x: 0, y: 120 }, data: { label: 'Smelter: Iron Ingot' } },
  ])
  let edges = $state.raw<Edge[]>([{ id: 'ore-smelter', source: 'ore', target: 'smelter' }])
</script>

<SvelteFlow bind:nodes bind:edges fitView>
  <Background />
  <Controls />
</SvelteFlow>
