<script lang="ts">
  import { planWindowId, type ChainGraph } from '../core/graph'
  import type { PackIndex } from '../core/pack'
  import type { EmbedRun } from '../core/planner'
  import { app } from '../state.svelte'
  import { getChain, setChain, type Win } from './chain-context'
  import ChainWindow from './ChainWindow.svelte'
  import { recipes } from './format'

  /** The chain of one copy of a plan used as a building, to look at: the copy is not edited here. */
  type Props = { win: Win; run: EmbedRun; graph: ChainGraph; index: PackIndex }
  let { win, run, graph, index }: Props = $props()

  const outer = getChain()
  // the cards inside show the copy's own settings, and open windows of their own
  setChain({
    get actions() {
      return outer.actions
    },
    get open() {
      return outer.open
    },
    get changed() {
      return outer.changed
    },
    get input() {
      return run.embed.input
    },
    hand: false,
    readonly: true,
    windowOf: (nodeId) => planWindowId(win.id, nodeId),
  })

  const saved = $derived(app.plans.some((p) => p.id === run.embed.planId))
</script>

<ChainWindow {win} {graph} {index} modules={[]} label={run.embed.name}>
  {#snippet title()}
    <strong><span class="name" title={run.embed.name}>{run.embed.name}</span></strong>
    <span class="muted">One copy · {recipes(run.plan.runs.length)}</span>
    {#if saved}
      <button
        class="open"
        title="Leave this plan and open the saved plan this copy came from, as it is now"
        onclick={() => app.openPlan(run.embed.planId)}
      >
        Open plan
      </button>
    {/if}
  {/snippet}
</ChainWindow>

<style>
  .name {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .open {
    flex: none;
    padding: 2px 8px;
  }
</style>
