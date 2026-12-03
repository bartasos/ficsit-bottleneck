<script lang="ts">
  import type { Item } from '../core/pack'
  import Icon from './Icon.svelte'

  /** An item, or anything shown like one (a recipe); `search` is what a query matches, the name by default. */
  type Option = Pick<Item, 'id' | 'name' | 'icon'> & { search?: string }
  type Props = {
    items: Option[]
    value: string
    onpick: (id: string) => void
    /** Shown while nothing is picked; without it an empty pick is marked invalid. */
    placeholder?: string
  }
  let { items, value, onpick, placeholder }: Props = $props()

  const uid = $props.id()
  let open = $state(false)
  let query = $state('')
  let active = $state(0)
  let input: HTMLInputElement | undefined

  const current = $derived(items.find((i) => i.id === value))
  const matches = $derived.by(() => {
    const needle = query.trim().toLowerCase()
    return items.filter((i) => (i.search ?? i.name).toLowerCase().includes(needle))
  })

  function show(text: string) {
    query = text
    active = 0
    open = true
  }

  function pick(item: Option | undefined) {
    if (item) onpick(item.id)
    input?.blur()
  }

  function onkeydown(e: KeyboardEvent) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (!open) show('')
      const n = Math.max(matches.length, 1)
      active = (active + (e.key === 'ArrowDown' ? 1 : -1) + n) % n
    } else if (e.key === 'Enter') {
      if (open) pick(matches[active])
    } else if (e.key === 'Escape') {
      input?.blur()
    }
  }
</script>

<div class="picker">
  <Icon path={current?.icon ?? null} size={20} />
  <input
    bind:this={input}
    role="combobox"
    aria-label="Item"
    aria-expanded={open}
    aria-controls="{uid}-list"
    aria-autocomplete="list"
    aria-activedescendant={open && matches.length ? `${uid}-${active}` : undefined}
    placeholder={current?.name ?? placeholder ?? 'Item'}
    class:invalid={!current && !placeholder}
    value={open ? query : (current?.name ?? '')}
    onfocus={() => show('')}
    oninput={(e) => show(e.currentTarget.value)}
    onblur={() => (open = false)}
    {onkeydown}
  />
  {#if open}
    <ul id="{uid}-list" role="listbox">
      {#each matches as item, i (item.id)}
        <li
          id="{uid}-{i}"
          role="option"
          tabindex="-1"
          aria-selected={i === active}
          class:active={i === active}
          {@attach (el) => {
            if (i === active) el.scrollIntoView({ block: 'nearest' })
          }}
          onmousemove={() => (active = i)}
          onmousedown={(e) => {
            e.preventDefault() // keep focus, or blur closes the list before the pick
            pick(item)
          }}
        >
          <Icon path={item.icon} size={20} />
          {item.name}
        </li>
      {:else}
        <li class="none">Nothing matches</li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .picker {
    position: relative;
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 6px;
  }
  input {
    flex: 1;
    min-width: 0;
  }
  input:focus::placeholder {
    color: var(--muted);
  }
  .invalid {
    border-color: var(--danger);
  }
  ul {
    position: absolute;
    top: calc(100% + 2px);
    left: 26px;
    right: 0;
    z-index: 10;
    max-height: 280px;
    overflow-y: auto;
    margin: 0;
    padding: 4px;
    list-style: none;
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    box-shadow: 0 6px 20px rgb(0 0 0 / 0.4);
  }
  li {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 3px 6px;
    border-radius: 4px;
    cursor: pointer;
  }
  li.active {
    background: var(--raised);
  }
  .none {
    color: var(--muted);
    cursor: default;
  }
</style>
