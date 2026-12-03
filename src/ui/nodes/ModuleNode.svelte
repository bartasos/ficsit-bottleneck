<script lang="ts">
  import type { ChainNode } from '../../core/graph'
  import { planMachines } from '../../core/machines'
  import { app } from '../../state.svelte'
  import { getChain } from '../chain-context'
  import { recipes } from '../format'
  import Icon from '../Icon.svelte'
  import Card from './Card.svelte'
  import ModuleName from './ModuleName.svelte'
  import PowerChip from './PowerChip.svelte'

  type Props = { id: string; data: { node: Extract<ChainNode, { kind: 'module' }> } }
  let { id, data }: Props = $props()

  const chain = getChain()
  const node = $derived(data.node)
  const open = $derived(chain.open.has(node.module.id))
  const index = $derived(app.current?.index)
  const icon = $derived(index?.items.get(node.outputs[0]?.itemId ?? '')?.icon ?? null)
  const changed = $derived(node.members.filter((m) => chain.changed.has(m.recipe.id)).length)
  const buildings = $derived(
    node.members.reduce((sum, m) => sum + (planMachines(m.machines, 1)[0]?.count ?? 0), 0),
  )
</script>

<Card inputs={node.inputs} outputs={node.outputs} {id} stack active={open}>
  {#snippet header()}
    <span class="head-icon"><Icon path={icon} size={32} /></span>
    <div class="title">
      <ModuleName module={node.module} />
      <span>Module · {recipes(node.members.length)}</span>
    </div>
    <!-- opening is not selecting: the card would light up its trace and the toolbar -->
    <button
      class="pill nodrag"
      onclick={(e) => {
        e.stopPropagation()
        chain.actions.toggle(node.module.id)
      }}
    >
      {open ? 'Close' : 'Open'}
    </button>
  {/snippet}
  {#snippet footer()}
    <PowerChip mw={node.powerMW} />
    <span class="chip">{buildings} buildings</span>
    {#if changed}
      <span class="chip changed" title="New game data changed {recipes(changed)} in this module">
        Changed
      </span>
    {/if}
    <button
      class="chip end nodrag"
      title="Show its recipes loose"
      onclick={() => chain.actions.dissolve(node.module.id)}
    >
      Ungroup
    </button>
  {/snippet}
</Card>

<style>
  button {
    cursor: pointer;
  }
  .changed {
    border-color: var(--accent);
    color: var(--accent);
  }
</style>
