<script lang="ts">
  import type { ChainNode } from '../../core/graph'
  import { app } from '../../state.svelte'
  import { getChain } from '../chain-context'
  import { copies, copyCount, rate, wholeCopies } from '../format'
  import Icon from '../Icon.svelte'
  import Card from './Card.svelte'
  import PowerChip from './PowerChip.svelte'

  type Props = { id: string; data: { node: Extract<ChainNode, { kind: 'plan' }> } }
  let { id, data }: Props = $props()

  const chain = getChain()
  const node = $derived(data.node)
  const run = $derived(node.run)
  // drawn by hand, each card has its own number
  const fixed = $derived(chain.hand ? node.fixed : run.embed.copies)
  const windowId = $derived(chain.windowOf(id))
  const open = $derived(chain.open.has(windowId))
  const index = $derived(app.current?.index)
  // the plan's first product, which may be power (no port)
  const main = $derived(run.outputs[0])
  const item = $derived(index?.items.get(main?.itemId ?? ''))
</script>

<Card {id} inputs={node.inputs} outputs={node.outputs} short={node.short} stack active={open}>
  {#snippet header()}
    <span class="head-icon"><Icon path={item?.icon ?? null} size={32} /></span>
    <div class="title">
      <strong>{run.embed.name}</strong>
      <span>
        Plan · {copies(run.copies)}{#if fixed}<span
            class="set"
            title="Set by hand: exactly this many run, needed or not"
          >
            &nbsp;· Fixed
          </span>{/if}
      </span>
    </div>
    {#if main}
      <span class="pill">{rate(main.ratePerMin * run.copies, item?.form)}</span>
    {/if}
    <!-- opening is not selecting: the card would light up its trace -->
    <button
      class="pill nodrag"
      title="The chain inside one copy"
      onclick={(e) => {
        e.stopPropagation()
        chain.actions.toggle(windowId)
      }}
    >
      {open ? 'Close' : 'Open'}
    </button>
  {/snippet}
  {#snippet footer()}
    <PowerChip mw={node.powerMW} />
    <span class="chip" title="Buildings in one copy, as that plan builds them">
      {node.buildings} buildings each
    </span>
    {#if !chain.readonly}
      <label
        class="chip end"
        title="Run exactly this many copies; empty: as many as the chain needs"
      >
        <input
          class="nodrag nowheel"
          type="number"
          min="1"
          step="1"
          placeholder={copyCount(run.copies)}
          value={fixed ?? ''}
          onchange={(e) => chain.actions.copies(run.key, wholeCopies(e.currentTarget))}
        />
        copies
      </label>
    {/if}
  {/snippet}
</Card>

<style>
  input {
    width: 56px;
    padding: 0 4px;
  }
  button {
    cursor: pointer;
  }
  .set {
    color: var(--accent);
  }
</style>
