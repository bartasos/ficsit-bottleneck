<script lang="ts">
  import type { HandNode } from '../core/hand'
  import { POWER } from '../core/pack'
  import { allowedIn } from '../core/alternates'
  import { app } from '../state.svelte'
  import { getChain } from './chain-context'
  import ItemPicker from './ItemPicker.svelte'

  type Props = {
    /** Node and edge ids selected on the canvas. */
    nodes: string[]
    edges: string[]
    /** The middle of the view, in canvas coordinates. */
    centre: () => { x: number; y: number }
    /** Selects nodes on the canvas: the ones just pasted. */
    onselect: (ids: string[]) => void
  }
  let { nodes, edges, centre, onselect }: Props = $props()

  const chain = getChain()
  const KINDS = {
    recipe: 'Recipe',
    plan: 'Plan',
    splitter: 'Splitter',
    merger: 'Merger',
    sink: 'Sink',
    supply: 'Supply',
    product: 'Product',
  } as const
  let kind = $state<HandNode['kind']>('recipe')

  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name)
  const items = $derived(
    (app.current?.pack.items ?? []).filter((i) => i.id !== POWER).toSorted(byName),
  )
  // recipes the plan's progress allows, found by their name or any item they make or use
  const recipes = $derived.by(() => {
    const index = app.current?.index
    const pack = app.current?.pack
    if (!pack) return []
    const name = (id: string) => index?.items.get(id)?.name ?? ''
    return pack.recipes
      .filter((r) => r.machineIds.length && allowedIn(r, chain.input, pack))
      .map((r) => ({
        id: r.id,
        name: r.name,
        icon: r.icon ?? index?.items.get(r.outputs[0]?.itemId ?? '')?.icon ?? null,
        search: [r.name, ...[...r.outputs, ...r.inputs].map((f) => name(f.itemId))].join('\n'),
      }))
      .toSorted(byName)
  })

  // the plans used in this one already (their saved plan may be gone), then the other saved ones
  const plans = $derived.by(() => {
    const used = (chain.input.embeds ?? []).map((e) => ({ id: e.planId, name: e.name }))
    const known = new Set([app.plan?.id, ...used.map((p) => p.id)])
    return [...used, ...app.plans.filter((p) => !known.has(p.id))].map(({ id, name }) => ({
      id,
      name,
      icon: null,
    }))
  })

  function add(id: string) {
    const { x, y } = centre()
    chain.actions.add(kind, id, { x: x - 130, y: y - 30 })
  }
  const paste = () => onselect(chain.actions.paste())

  // Ctrl+C, Ctrl+V and Delete act on the canvas, except while typing
  function keys(e: KeyboardEvent) {
    const typing = (e.target as Element | null)?.closest(
      'input, textarea, select, [contenteditable]',
    )
    if (typing || e.altKey) return
    const ctrl = e.ctrlKey || e.metaKey
    const key = e.key.toLowerCase()
    if (ctrl && key === 'c' && chain.hand && nodes.length && !getSelection()?.toString())
      chain.actions.copy(nodes)
    else if (ctrl && key === 'v' && app.clip) paste()
    else if (!ctrl && (key === 'delete' || key === 'backspace') && chain.hand) {
      if (nodes.length || edges.length) chain.actions.remove(nodes, edges)
    } else return
    e.preventDefault()
  }
</script>

<svelte:window onkeydown={keys} />

<div class="toolbar nowheel">
  {#if !chain.hand}
    <button
      title="Freeze this chain: its nodes and links become yours to change, the solver only balances the flows"
      onclick={chain.actions.draw}
    >
      Edit by hand
    </button>
  {/if}
  <select aria-label="Kind of node to add" bind:value={kind}>
    {#each Object.entries(KINDS) as [k, label] (k)}<option value={k}>{label}</option>{/each}
  </select>
  <span class="pick">
    <ItemPicker
      items={kind === 'recipe' ? recipes : kind === 'plan' ? plans : items}
      value=""
      placeholder={kind === 'recipe'
        ? 'Add a recipe: name or item…'
        : kind === 'plan'
          ? 'Add a saved plan…'
          : `Add a ${KINDS[kind].toLowerCase()} of…`}
      onpick={add}
    />
  </span>
  {#if chain.hand}
    <button
      disabled={!nodes.length}
      title="Copy (Ctrl+C)"
      onclick={() => chain.actions.copy(nodes)}
    >
      Copy
    </button>
  {/if}
  {#if chain.hand || app.clip}
    <button disabled={!app.clip} title="Paste (Ctrl+V)" onclick={paste}>Paste</button>
  {/if}
  {#if chain.hand}
    <button
      disabled={!nodes.length && !edges.length}
      title="Delete what is selected (Del)"
      onclick={() => chain.actions.remove(nodes, edges)}
    >
      Delete
    </button>
    <button
      title="Throw the hand-drawn chain away: the solver builds it from products and resources again"
      onclick={chain.actions.undraw}
    >
      Back to solved
    </button>
  {/if}
</div>

<style>
  .toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    padding: 6px 8px;
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: 8px;
    font-size: 12px;
  }
  button {
    white-space: nowrap;
  }
  .pick {
    display: flex;
    width: 200px;
  }
</style>
