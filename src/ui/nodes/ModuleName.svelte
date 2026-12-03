<script lang="ts">
  import type { Module } from '../../core/modules'
  import { getChain } from '../chain-context'

  type Props = { module: Module }
  let { module }: Props = $props()

  const chain = getChain()
  let editing = $state(false)

  function commit(name: string) {
    const next = name.trim()
    if (editing && next && next !== module.name) chain.actions.rename(module.id, next)
    editing = false
  }
</script>

{#if editing}
  <input
    class="nodrag"
    aria-label="Module name"
    value={module.name}
    {@attach (el) => {
      el.focus()
      el.select()
    }}
    onkeydown={(e) => {
      if (e.key === 'Enter') commit(e.currentTarget.value)
      if (e.key === 'Escape') editing = false
    }}
    onblur={(e) => commit(e.currentTarget.value)}
  />
{:else}
  <button class="nodrag" title="Rename" onclick={() => (editing = true)}>{module.name}</button>
{/if}

<style>
  button {
    all: unset;
    cursor: text;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  button:hover {
    color: var(--accent);
  }
  input {
    min-width: 0;
    font: inherit;
    padding: 0 4px;
  }
</style>
