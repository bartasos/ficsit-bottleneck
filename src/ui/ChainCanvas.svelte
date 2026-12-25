<script lang="ts">
  import { planWindowId, type ChainGraph } from '../core/graph'
  import type { Module } from '../core/modules'
  import type { PackIndex } from '../core/pack'
  import type { EmbedRun, PlanInput } from '../core/planner'
  import { setChain, type ChainActions, type Win } from './chain-context'
  import ChainFlow from './ChainFlow.svelte'
  import ChainWindow from './ChainWindow.svelte'
  import { recipes } from './format'
  import ModuleName from './nodes/ModuleName.svelte'
  import PlanWindow from './PlanWindow.svelte'

  type Props = {
    /** The chain with every module as one node. */
    graph: ChainGraph
    index: PackIndex
    modules: Module[]
    windows: Win[]
    /** A module's own graph, for its window. */
    inner: (moduleId: string) => ChainGraph | null
    /** The embedded plan a window shows and the graph of one copy, if it is one's. */
    embedded: (windowId: string) => { run: EmbedRun; graph: ChainGraph } | null
    /** The grouping was edited by hand. */
    custom: boolean
    changed: ReadonlySet<string>
    actions: ChainActions
    input: PlanInput
    /** The chain is drawn by hand. */
    hand: boolean
  }
  let {
    graph,
    index,
    modules,
    windows,
    inner,
    embedded,
    custom,
    changed,
    actions,
    input,
    hand,
  }: Props = $props()

  const open = $derived(new Set(windows.map((w) => w.id)))
  setChain({
    get actions() {
      return actions
    },
    get open() {
      return open
    },
    get changed() {
      return changed
    },
    get input() {
      return input
    },
    get hand() {
      return hand
    },
    readonly: false,
    windowOf: (nodeId) => planWindowId('', nodeId),
  })
  const byId = $derived(new Map(modules.map((m) => [m.id, m])))
</script>

{#snippet idle()}
  <span class="muted">Click to trace · Shift-drag to select</span>
  {#if windows.length && !hand}<button onclick={actions.closeAll}>Close windows</button>{/if}
  {#if custom && !hand}
    <button title="Throw away your groups" onclick={actions.reset}>Auto groups</button>
  {/if}
{/snippet}

<!-- an open module or embedded plan floats over the chain in its own window -->
<div class="canvas">
  <ChainFlow {graph} {index} {modules} canvas="chain" main {idle} />
  {#each windows as win (win.id)}
    {@const module = byId.get(win.id)}
    {@const inside = module && inner(win.id)}
    {#if module && inside}
      <ChainWindow {win} graph={inside} {index} {modules} label={module.name}>
        {#snippet title()}
          <strong><ModuleName {module} /></strong>
          <span class="muted">{recipes(module.nodeIds.length)}</span>
        {/snippet}
      </ChainWindow>
    {:else}
      {@const plan = embedded(win.id)}
      {#if plan}<PlanWindow {win} run={plan.run} graph={plan.graph} {index} />{/if}
    {/if}
  {/each}
</div>

<style>
  .canvas {
    position: relative;
    height: 100%;
    overflow: hidden;
  }
  .muted {
    color: var(--muted);
  }
</style>
