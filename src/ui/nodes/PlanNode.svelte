<script lang="ts">
  import type { ChainNode } from '../../core/graph'
  import { app } from '../../state.svelte'
  import { copies, rate } from '../format'
  import Icon from '../Icon.svelte'
  import Card from './Card.svelte'
  import PowerChip from './PowerChip.svelte'

  type Props = { id: string; data: { node: Extract<ChainNode, { kind: 'plan' }> } }
  let { id, data }: Props = $props()

  const node = $derived(data.node)
  const run = $derived(node.run)
  const index = $derived(app.current?.index)
  // the plan's first product, which may be power (no port)
  const main = $derived(run.outputs[0])
  const item = $derived(index?.items.get(main?.itemId ?? ''))
</script>

<Card {id} inputs={node.inputs} outputs={node.outputs} stack>
  {#snippet header()}
    <span class="head-icon"><Icon path={item?.icon ?? null} size={32} /></span>
    <div class="title">
      <strong>{run.embed.name}</strong>
      <span>Plan · {copies(run.copies)}</span>
    </div>
    {#if main}
      <span class="pill">{rate(main.ratePerMin * run.copies, item?.form)}</span>
    {/if}
  {/snippet}
  {#snippet footer()}
    <PowerChip mw={node.powerMW} />
    <span class="chip" title="Buildings in one copy, as that plan builds them">
      {node.buildings} buildings each
    </span>
  {/snippet}
</Card>
